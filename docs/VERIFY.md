# VERIFY.md —— 30 秒验证手册

目标是回答一个问题：**倍速到底有没有加速被认可的进度**。
三条硬指标，任一为真即可定论。

---

## 准备

打开视频页（`https://www.xuetangx.com/learn/space/SIGN/SIGN/CLASSROOM/video/LEAF_ID`），
先粘贴 `src/xt-rate-core.js`，确认控制台出现 `[xt-rate] 5x installed`。

```js
__XT_RATE.probe();
// → { currentTime: 12.4, duration: 621.3, playbackRate: 5, nativeRate: 5, paused: false, muted: true, target: 5 }
```

---

## 指标 ① 本地实测倍率

证明「倍速真的生效、没被回写」。

```js
(() => {
  const v = document.querySelector('video');
  const t0 = performance.now(), c0 = v.currentTime;
  setTimeout(() => {
    const wall = (performance.now() - t0) / 1000;
    const dCur = v.currentTime - c0;
    console.log(
      '墙钟 Δt      =', wall.toFixed(2), 's',
      '\n媒体 Δt     =', dCur.toFixed(2), 's',
      '\n实测倍率     =', (dCur / wall).toFixed(2),
      '\nplaybackRate =', v.playbackRate
    );
  }, 5000);
})();
```

| 输出 | 判定 |
|---|---|
| 实测倍率 5.00 ± 0.15 | 通过 |
| 实测倍率 2.00 | 被回写，检查是否主世界注入 |
| 实测倍率 1.00 | setter 拦到了但页面自己又 reset，看 `__XT_RATE.probe().nativeRate` |
| `playbackRate` 显示 5 但实测 1.0 | 播放器在内部重新 `load()` 了新的 `<video>`，看 `document.querySelectorAll('video').length` |

---

## 指标 ② 抓真实心跳包

证明「上报用的是 `currentTime`」，并检查 `sp` 是否自洽。

```js
(() => {
  const ox = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__u = u; return ox.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) {
    if (/video-log\/heartbeat/.test(this.__u || '') && typeof b === 'string') {
      try {
        const j = JSON.parse(b);
        console.log('[HB]', j.heart_data.length, '条');
        console.table(j.heart_data.map(x => ({
          et: x.et, cp: +(+x.cp).toFixed(1), sp: x.sp, sq: x.sq, d: x.d, ts: x.ts
        })));
      } catch (e) { console.warn('parse fail', e); }
    }
    return os.call(this, b);
  };
  console.log('[HB] 钩子已装，等 30~40 秒');
})();
```

### 判读

正常 5x 的一包大致长这样（单包约 30 条，`cp` 间隔稳定 5.0）：

```
┌─────────┬────────────┬───────┬──────┬────┬───────┬───────────────┐
│ (index) │     et     │  cp   │  sp  │ sq │   d   │      ts       │
├─────────┼────────────┼───────┼──────┼────┼───────┼───────────────┤
│    0    │ 'play'     │  0.0  │  5   │ 1  │ 621.3 │ '1732…'       │
│    1    │ 'heartbeat'│  5.1  │  5   │ 2  │ 621.3 │ '1732…'       │
│    2    │ 'heartbeat'│ 10.2  │  5   │ 3  │ 621.3 │ '1732…'       │
│  …      │  …         │  …    │  …   │ …  │  …    │  …            │
│   29    │ 'heartbeat'│150.4  │  5   │ 30 │ 621.3 │ '1732…'       │
└─────────┴────────────┴───────┴──────┴────┴───────┴───────────────┘
```

| 现象 | 含义 | 动作 |
|---|---|---|
| `cp` 间隔 ≈ 5.0（媒体秒），墙钟 30 秒一包 | **上报吃 `currentTime`，倍速有效** | 直接看指标 ③ |
| `cp` 间隔 ≈ 5.0，但墙钟 6 秒一包（条数 1） | 站点改成逐条发 | 同样有效 |
| `cp` 间隔 ≈ 5.0 且与倍速无关（真实倍速 5，`cp` 只涨 1.0） | **上报吃墙钟** | 转 `RISKS.md` 的 forge 段 |
| `sp` = 5 一致 | L4 生效 | — |
| `sp` 里混着 2 | XtPlayer 版 `getParams` 没被拦到 | 确认请求走 `fetch` 还是 `XHR`；本项目两者都拦 |
| 出现 `et:'seeking'` 且 `tp - fp` 是 5 / 10 这种小值 | 播放器缓冲跳洞，后端会丢 | 降倍速 |
| 单包条数 > 45 | 队列积压，`getOrSetLocalStorage` 上限 50 | 降倍速让队列追上 |

---

## 指标 ③ 服务端 `rate` 回写

证明「服务端接受了」。

```js
const seg = location.pathname.split('/');   // learn/space/SIGN/SIGN/CLASSROOM/video/LEAF
const leaf = seg[seg.length - 1];
const classroom = seg[5];
const url = `/video-log/get_video_watch_progress/?video_type=video&vtype=rate&video_id=${leaf}&classroom_id=${classroom}&snapshot=1&term=latest`;

async function snap(tag) {
  const j = await fetch(url, { credentials: 'include' }).then(r => r.json());
  const r = j[leaf];
  console.log(tag, { rate: r && r.rate, last_point: r && r.last_point });
  return r;
}

(async () => {
  const a = await snap('[T0]');
  await new Promise(r => setTimeout(r, 90000));   // 90 秒墙钟 @5x ≈ 450 秒媒体
  const b = await snap('[T90s]');
  console.log('Δrate =', b.rate - a.rate,
              '| Δlast_point =', b.last_point - a.last_point,
              '| 理论 Δlast_point @5x ≈ 450');
})();
```

| 输出 | 判定 |
|---|---|
| `Δlast_point ≈ 450`、`Δrate ≈ 450/d` | **5x 完全生效** |
| `Δlast_point ≈ 90`、`Δrate ≈ 90/d` | 服务端按墙钟算，倍速无效 |
| `Δlast_point` 有但 `rate` 不动 | 时长被接受但未计入完成度（可能不足整节阈值） |
| 两者都不动 | 被拒（`sp` 越界 / 异常检测） |

---

## 指标 ④（可选）直接看 network 面板

F12 → Network → filter `heartbeat` → 点开任一条：

- **Payload**：确认 `heart_data[].sp` 与 `cp`
- **Headers → Request Headers**：`xtbz` 与 `X-CSRFToken` 是否都在
- **Response**：`{"success": true, ...}` 或含 `anomaly` 的 message

Response 里出现 `anomaly` 就是被服务端回滚了（第三方脚本里的 `if 'anomaly' in message: video_frame = 0` 处理的就是这个）。

---

## 一键自检脚本（把 ①②③ 串起来）

```js
(() => {
  const seg = location.pathname.split('/');
  const leaf = seg[seg.length - 1], classroom = seg[5];
  const url = `/video-log/get_video_watch_progress/?video_type=video&vtype=rate&video_id=${leaf}&classroom_id=${classroom}&snapshot=1&term=latest`;
  const v = document.querySelector('video');
  if (!v) return console.warn('没有 <video>');

  const c0 = v.currentTime, t0 = performance.now();
  fetch(url, { credentials: 'include' }).then(r => r.json()).then(j0 => {
    setTimeout(async () => {
      const wall = (performance.now() - t0) / 1000;
      const dCur = v.currentTime - c0;
      const j1 = await fetch(url, { credentials: 'include' }).then(r => r.json());
      const a = j0[leaf] || {}, b = j1[leaf] || {};
      console.table({
        '墙钟秒':  +wall.toFixed(1),
        '媒体秒':  +dCur.toFixed(1),
        '本地倍率': +(dCur / wall).toFixed(2),
        'rate 前': a.rate, 'rate 后': b.rate, 'Δrate': +(b.rate - a.rate).toFixed(4),
        'last_point Δ': +((b.last_point || 0) - (a.last_point || 0)).toFixed(1),
        '结论': (b.rate - a.rate) > (a.rate * 0 + 0.001) ? '服务端在记账' : '未记账/被拒'
      });
    }, 60000);
  });
})();
```

60 秒后出表：`本地倍率 ≈ 5` 且 `Δlast_point ≈ 300` ⇒ 收工。
