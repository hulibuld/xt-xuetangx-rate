# RISKS.md —— 可能被服务端拒绝的每一步

按「翻车概率」排序。每条给出：**现象 / 触发条件 / 降级动作**。

---

## 1. `sp` 与真实倍速不一致 ★最易翻车

**现象**：`rate` 不动，或 Response 里出现 `anomaly`。
**原因**：两套心跳实现的 `sp` 来源不同：

```js
// 视频页封装层：读真实值
function setLogDataSp(){ _logData.sp = mediaElement.playbackRate || 1; }

// XtPlayer：读 UI 档位
getParams: function () { this.params.sp = this.options.speed.value; }
```

不拦 `sp` 时可能出现「真实 5x 播放、`sp` 上报 2」，形成异常样本。
**降级**：确认 L4 生效（`__XT_RATE.spFix(true)`），看指标 ② 里 `sp` 是否全为 5。

---

## 2. `sp > 5` ★边界

**现象**：`rate` 不动 / `anomaly`。
**原因**：源码注释原文「当前播放倍速，**倍速范围 0 - 5**」。若服务端是开区间 `(0,5)`，`sp=5` 也会被拒。
**降级**：

```js
__XT_RATE.setSpCap(4.9);   // 上报上限降到 4.9
__XT_RATE.set(4.9);        // 播放倍速同步降——两者必须一起降
```

**不要**只降上报值不降真实值（那就是「5 倍进度、4.9 倍声明」，差值会被斜率校验抓到）。

---

## 3. `seeking` 段被丢弃 ★高频

**现象**：跑了很久但 `rate` 增长远低于预期；心跳里出现大量 `et=seeking`，且 `tp - fp` 很小。
**原因**：

```js
// 源码注释：seeking 的 fp 和 tp 间隔必须大于 30 秒，后端才会统计
function seekingFunction({ fp, tp }) {
  if (fp === tp) return;
  _logData.et = 'seeking'; _logData.cp = fp;   // cp 写起点
  _logData.fp = fp; _logData.tp = tp;
  postLogData(getPostLogData(_logData));
}
```

三个来源：① 手动拖动进度条；② hls.js `_trySkipBufferHole` 缓冲跳洞；③ 倍速下解码跟不上触发的纠偏。
**降级**：降倍速（3–4x），减少跳洞；播放前让它预缓冲 20–30 秒再提速。

---

## 4. `timeNoUpdateNum > 10` 强制暂停 ★后台标签页必撞

**现象**：切到别的窗口几分钟回来，发现视频已暂停、`rate` 停了。
**原因**：

```js
// XtPlayer.sendEvents
0 < round10(currentTime) - round10(preHeartLogTime) || isMouseDraging || isKeySeeking
  ? (timeNoUpdateNum = 0) : (timeNoUpdateNum++);
timeNoUpdateNum <= 10 ? send() : $video.trigger('playBtn.toggle', { xtStateType: 'pause' });
```

后台标签页里 `timeupdate` 被节流 / `currentTime` 停止推进 ⇒ 10 个周期后自杀。
**缓解**：保持窗口在前台；或用画中画（`video.requestPictureInPicture()`）维持前台渲染。

---

## 5. `i` 最小 5 秒（客户端已钳制）

```js
function checkLogDataI() { _logData.i = Math.max(_logData.i, 5); }
```

想靠「改小 `i` 多报几条」刷时长的路在客户端就断了。要伪造只能自己造 `heart_data`，见第 8 节。

---

## 6. `ts` 伪造痕迹

**现象**：`anomaly`，或 `rate` 不涨。
**原因**：服务端有 `ts` + `last_point` 双轨。常见错误写法（开源脚本里大量存在）：

```js
// ❌ 单包 50 条同一个 ts
for (var i = 0; i < 50; i++) heart_data.push({..., ts: String(Date.now())});
```

**正确形态**：包内 `ts` 必须与 `cp` 同斜率（`Δts ≈ Δcp / sp × 1000`）。

---

## 7. 标识字段填错 ⇒ 按 lesson 归档直接丢包

| 字段 | 要求 |
|---|---|
| `pg` | `<leaf_id>_<随机base36>`，切视频必须重新生成 |
| `sq` | 从 1 递增，换页归零；跳号会被判乱序 |
| `cc` | 必须等于 `playurl/{ccid}` 里的 ccid |
| `classroomid` | 路由第 5 段（`CLASSROOM`），不是 `course_id` |
| `skuid` | 班级 + 服务等级，取 `leaf_info` 的 `content_info.sku_id` |
| `c` | `course_id`（`leaf_info.content_info.course_id`） |
| `v` | leaf_id；介绍视频固定字符串 `intro_video` |
| `d` | 必须 ≈ `video.duration`，差太多会被判时长不符 |

---

## 8. 墙钟累计的兜底：构造上报（仅在验证 ② 确认走墙钟时用）

> 前置条件：指标 ② 显示 `cp` 步进与倍速无关。当前版本（1.6.383）**不是**墙钟，此节属备用方案。

从站点自己的队列里捞模板（真实字段值一次到位）：

```js
const store = JSON.parse(localStorage.getItem('media-log-data-store-' + location.host) || '[]');
const tpl = store[store.length - 1];
console.log('模板', tpl);
```

批量构造：

```js
async function forge(startSec, stepSec, count, sp) {
  const store = JSON.parse(localStorage.getItem('media-log-data-store-' + location.host) || '[]');
  const tpl = store[store.length - 1];
  if (!tpl) return console.warn('队列为空，先播 40 秒');

  const now = Date.now();
  const rows = Array.from({ length: count }, (_, k) => ({
    ...tpl,
    i: 5,
    et: 'heartbeat',
    p: 'web',
    cp: +(startSec + stepSec * k).toFixed(1),
    fp: 0, tp: 0,
    sp: sp,
    ts: String(now - (count - k) * (stepSec / sp) * 1000),   // 与 cp 同斜率
    sq: tpl.sq + 1 + k
  }));

  const r = await fetch('/video-log/heartbeat/', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      xtbz: 'ykt',
      'X-CSRFToken': (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || ''
    },
    body: JSON.stringify({ heart_data: rows })
  });
  console.log('[FORGE]', r.status, await r.text());
}

// forge(0, 20, 10, 5)   // 10 条 × 20 秒 = 200 秒观看，声明 5x
```

**验证**：跑完调指标 ③，`last_point` 应变成最后一包的 `cp`。不涨 = 被拒（`ts` 斜率 / `sq` 连续性 / `sp` 一致性任一）。

---

## 9. 鉴权层

| 错误 | 表现 | 排查 |
|---|---|---|
| 缺 `X-CSRFToken` | 403，响应是 HTML 而非 JSON | cookie 里 `csrftoken` 与 header 必须同值 |
| `xtbz` 值不对 | 403 或空响应 | `ykt`（雨课堂）/ `xt`（主站）/ `cloud*`；按站点域名推 |
| `sessionid` 过期 | 401 / 跳登录 | — |
| 跨域 | CORS 报错 | 必须在视频页同源上下文里发 |

---

## 10. 逾期（deadline）

纯服务端课程配置判定，前端无任何对应逻辑。**倍速不能把过期章节救回来。**

---

## 11. 音频与性能

| 现象 | 原因 | 处理 |
|---|---|---|
| 5x 下声音变尖 / 变调 | Chrome 默认保持音高，但 5x 超出算法舒适区 | 本项目 `rate ≥ 4` 时 `preservesPitch = false` + 静音 |
| 5x 下卡顿 / 频繁 `waiting` | 码率需求 ×5 | 降到 3–4x；或先用 1x 缓冲 30 秒再提速 |
| CPU 占用高 | 音频时间伸缩 + 高码率解码 | 静音（已默认） |

---

## 12. 合规

本仓库提供的是**前端机制说明与可复现验证**。倍速播放本身是浏览器标准能力；是否影响课程考核、是否违反平台条款，由使用者自行判断与承担。
