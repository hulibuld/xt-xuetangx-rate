# PLAYER-ANALYSIS.md —— XtPlayer 倍速机制与插件对照

> 对象：`src/assets/xtplayer/XtPlayer.min-exposed.js`（学堂在线/雨课堂自研播放器，非 video.js / xgplayer）
> 以及视频页里并存的 media-log 心跳模块。

## 1. 播放器身份

```
webpack chunk 名: src_assets_xtplayer_XtPlayer_min-exposed_js
导出:            __webpack_exports__["default"] = XtPlayer
DOM 前缀:        .xt_video_player_container / .xt_video_player_controls / …
内部依赖:        hls.js（HLS）+ flv.js（FLV）+ jQuery 封装的事件代理
```

**不是** video.js，**不是** xgplayer。它自带 `$video`（jQuery 包装的 `<video>`）事件系统，
自定义事件如 `heartbeatPlay` / `xt.progress.seek` / `heartback`。

---

## 2. 倍速档位（硬编码）

```js
// defaultOptions
speed: { show: true, value: 1, speedValue: [2, 1.5, 1.25, 1, 0.5] }
```

渲染成菜单：

```js
this.options.speed.speedValue.forEach(function (e) {
  a += e == d
    ? '<li data-speed="' + e + '" class="xt_video_player_common_active" keyt="' + e.toFixed(2) + '">' + e.toFixed(2) + 'X</li>'
    : '<li data-speed="' + e + '" keyt="' + e.toFixed(2) + '">' + e.toFixed(2) + 'X</li>';
});
```

⇒ UI 只能选到 2.00X。要更高只能绕过后端菜单。

---

## 3. 三条回写路径（必须全压）

### 路径 1：每秒看门狗 `unRatehandler`

```js
// 菜单点击回调内定义 i()
i = function () {
  if (t.video.playbackRate != h) {           // h = 当前选中档位
    t.options.speed.value = h;
    t.video.playbackRate  = h;               // 强写
    $(c).find("ul[data-type='speed'] li[data-speed='" + h + "']")
      .addClass('xt_video_player_common_active').siblings()
      .removeClass('xt_video_player_common_active');
  }
};

// 每次 timeupdate 重挂一个 1 秒 interval
this.$video.on('timeupdate.h5speed', function () {
  this.unRatehandler && (clearInterval(this.unRatehandler), this.unRatehandler = null);
  r && (this.unRatehandler = setInterval(i, 1000), i());
});
```

`timeupdate` 在播放时约 4Hz（Chrome 通常 250ms 一次），所以这个 interval 会被**不断重置再立刻执行**，
实际效果接近「每 250ms~1s 检查一次」，**直接赋值必然被打回**。

### 路径 2：`loadedmetadata` 恢复

```js
this.options.speed.value && (h = d = this.options.speed.value,
  this.$video.on('loadedmetadata.h5speed', function () {
    this.playbackRate = d;                   // 直接赋值，走 setter
    r = true;
  }));
```

### 路径 3：心跳模块的 `setRate()`

```js
var _lastRate = lastRate;
function setRate() {
  if (mediaElement && _lastRate) {
    try { mediaElement.playbackRate = _lastRate; } catch (e) { … }
  }
}
setRate();                                    // 模块初始化时
// events[] 里 loadedmetadata 分支也会调一次：
events[loadedmetadata].listener → setRate(); setCurrentTimeByLastCurrentTime(...)
```

⇒ 只要 `<video>` 换了 src / 切章 / 重载，就有一轮新的回写。

---

## 4. 压制方案（本项目 L1–L3）

```js
/* L1: 拦 setter —— 挡住路径 2、3 与任何直接赋值 */
var base = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
  configurable: true,
  get() { return S.lock ? forced.get(this) : base.get.call(this); },
  set(v) {
    if (!S.lock) { base.set.call(this, v); forced.set(this, v); return; }
    var want = S.target;
    base.set.call(this, want);     // 站点要写 2 → 我们写 5
    forced.set(this, want);
  }
});

/* L2: ratechange 复读 —— 挡住绕过 setter 的写法（如 defineProperty 在实例上） */
document.addEventListener('ratechange', function (e) {
  if (!S.lock) return;
  if (Math.abs(e.target.playbackRate - S.target) > 1e-3) base.set.call(e.target, S.target);
}, true);

/* L3: 250ms 看门狗 —— 挡住路径 1 的 interval 与切章换元素 */
setInterval(function () {
  document.querySelectorAll('video').forEach(function (el) {
    if (Math.abs(el.playbackRate - S.target) > 1e-3) base.set.call(el, S.target);
    if (el.defaultPlaybackRate !== S.target) el.defaultPlaybackRate = S.target;
  });
}, 250);
```

### 为什么三种手段缺一不可

| 只做 | 后果 |
|---|---|
| 只 L1 | 路径 2 在 `loadedmetadata` 时用的是实例属性写入，会走我们的 setter ⇒ 其实也能挡；但若播放器改为 `Object.defineProperty(video, 'playbackRate')` 就地覆写，L1 失效 |
| 只 L2 | 路径 1 的 interval 每秒直接写 `video.playbackRate`，`ratechange` 虽然触发但时序上会闪跳（观感上是 1 秒卡一下） |
| 只 L3 | 每次纠正后到下一次检查之间，播放器可能已经把档位写回，`ratechange` 上报里 `sp` 会跳变 |
| L1+L2+L3 | 稳定 |

---

## 5. 上报值 `sp` 的两个来源（本项目的 L4 存在理由）

| 实现 | `sp` 取值 | 覆写倍速后的表现 |
|---|---|---|
| 视频页封装层 | `mediaElement.playbackRate \|\| 1`（**真实值**） | 自动变成 5，无需干预 |
| XtPlayer `getParams` | `this.options.speed.value`（**UI 档位**） | 仍是 2，与真实 5x 不符 ⇒ 必须改写 |

```js
// L4: 拦 XHR / fetch，把 heart_data[].sp 统一改成目标值
XMLHttpRequest.prototype.send = function (body) {
  if (/\/video-log\/heartbeat\/?/.test(this.__xt_url || '') && typeof body === 'string') {
    var j = JSON.parse(body);
    if (Array.isArray(j.heart_data)) {
      j.heart_data.forEach(function (it) { it.sp = S.target; });
      body = JSON.stringify(j);
    }
  }
  return origSend.call(this, body);
};
```

---

## 6. 主流插件的真实实现对照

| 插件 | 注入方式 | 核心代码形态 | 在 XtPlayer 上的结果 |
|---|---|---|---|
| **Video Speed Controller** | `content_scripts`（`all_frames: true`, `run_at: document_idle`），纯 isolated world；仅在 `optional_permissions` 动态启用时用 `chrome.scripting.registerContentScripts` | `document.querySelectorAll('video,audio').forEach(el => el.playbackRate = rate)`；`MutationObserver` 接管新元素；**不拦 setter** | 1 秒内被打回 2.00 |
| **Global Speed** | `document_start` 注入 + 主世界执行（`world: 'MAIN'`，或 `<script>` 注入） | `Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {get,set})`，用 Map 存期望值；`ratechange` 再确认；同开 `defaultPlaybackRate` | 可用（与本项目 L1–L3 同构） |
| **本项目的 xt-rate** | MV3 `<script src=chrome.runtime.getURL('main-world.js')>` 主世界注入 / 油猴 Blob URL 注入 | L1 setter + L2 ratechange + L3 250ms 看门狗 + **L4 心跳 sp 改写** | 5x 稳定，且上报自洽 |

### 6.1 MV3 的 world 问题（最常见的失败点）

`manifest.json` 的 `content_scripts` 只能跑在 isolated world，改不到页面 `HTMLMediaElement.prototype`。
两条正确写法：

```js
// 写法 A（推荐，document_start 时序最好）
var s = document.createElement('script');
s.src = chrome.runtime.getURL('main-world.js');
s.async = false;
s.onload = function () { s.remove(); };
(document.head || document.documentElement).appendChild(s);
// 需 web_accessible_resources 放行 main-world.js
```

```js
// 写法 B（需 scripting 权限 + host_permissions）
chrome.scripting.executeScript({
  target: { tabId: tab.id, allFrames: true },
  world: 'MAIN',
  files: ['main-world.js']
});
```

油猴同理：`@grant none` 下虽能直连页面 DOM，但仍跑在 isolated world，需要 Blob URL 注入。

---

## 7. 倍速与播放器其他机制的交互

| 机制 | 5x 下的表现 | 处理 |
|---|---|---|
| `preservesPitch` | Chrome 默认 `true`，5x 下音高维持但 CPU 开销高 | 本项目在 `rate ≥ 4` 时设 `false` 并静音 |
| hls.js 缓冲 | 5x 消耗码率约为 1x 的 5 倍，弱网会频繁 `waiting` / `stalled`，触发大量 `et=waiting` 上报 | 降到 3–4x，或先让播放器预缓冲 30s |
| `_trySkipBufferHole` | 缓冲跳洞会改 `currentTime` ⇒ 产生小跨度 `seeking`（`tp-fp < 30s`）⇒ 后端丢弃 | 无解，只能降低倍速减少跳洞 |
| 字幕/讲稿滚动 | 按媒体时间推进，正常 | — |
| AI 数字人/讲义联动 | 有独立 `digital_human` 分支，5x 下不同步 | 关闭右侧联动 |
