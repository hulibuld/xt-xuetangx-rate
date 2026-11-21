# PROTOCOL.md —— 学堂在线视频进度上报完整链路

> 来源：`fe-static-yuketang.yuketang.cn/fe/static/xt/1.6.383/xtassets/` 下三份实际运行包
> （视频页 chunk、`XtPlayer.min-exposed.js`、`src_api_courseAction`）。
> 标注 **[确定]** 的均为源码原文；**[推断]** 为基于字段关系的合理推导。

## 0. 一句话

`cp` = `video.currentTime`（视频时间轴秒）。服务端按 `cp` 的增量累计观看时长，除以 `d`（视频总时长）得到 `rate`。**倍速因此真实有效**。

---

## 1. 页面生命周期里的四次接口

```
进入 /learn/space/SIGN/SIGN/CLASSROOM/video/LEAF_ID
  │
  ├─ 1) GET /api/v1/lms/service/playurl/{ccid}/?appid=10000        [确定]
  │      → data.sources.quality10[0] 等，取视频/CDN 地址；ccid 来自
  │        leaf_info 的 content_info.media.ccid
  │
  ├─ 2) GET /api/v1/lms/service/s_t_c/{leaf_id}/                   [确定]
  │      → 字幕配置：data.d_l（默认语言 0/1）
  │      ⚠ 与进度无关，是字幕初始化
  │
  ├─ 3) POST /api/v1/lms/service/s_t_g_p/   body {c_d: ccid}       [确定]
  │      → 字幕文件地址：data[].data / data[].lang
  │      ⚠ 与进度无关，同上（名字里的 s_t = subtitle）
  │
  ├─ 4) GET /video-log/get_video_watch_progress/?...               [确定·路径] [推断·query]
  │      → 读进度：{ <leaf_id>: { rate, last_point, ... } }
  │
  └─ 循环) POST /video-log/heartbeat/  body {heart_data:[…]}       [确定]
         → 写进度：每 5 秒媒体时间攒一条，每 30 秒墙钟发一包
```

### 关于 `s_t_g_p` 的双重身份（容易误判）

网上有教程把 `POST /api/v1/lms/service/s_t_g_p/` 当成“上报进度”，因为它的 body 里也有 `c_d`。
**实测结论**：它在视频页里由 `fetchCaptions()` 调用，只取字幕，`response.data[].data` 是字幕文件 URL。
真正的进度写入只有 `/video-log/heartbeat/`。判定依据：

```js
// 视频页 chunk，fetchCaptions() 内的调用点
response = await s_t_g_p({ c_d: ccid });
captions  = response.data.map(item => ({
  lang: Number(item.lang) === 0 ? 'zh' : 'en',
  name: Number(item.lang) === 0 ? '中文' : 'English',
  src : item.data            // ← 字幕文件地址
}));
```

而进度侧走的是另一个函数：`fetchVideoProgress()` → `getVideoCurrentTimeByCcid()`。

---

## 2. 读进度接口

```http
GET /video-log/get_video_watch_progress/
    ?cid=<course_id>
    &user_id=<uid>
    &classroom_id=<CLASSROOM>
    &video_type=video
    &vtype=rate
    &video_id=<LEAF_ID>
    &snapshot=1
    &term=latest
```

调用点（源码原文）：

```js
getVideoCurrentTimeByCcid({
  cid:          detail.course_id,      // ← 注意是 course_id，不是 classroom_id
  user_id:      detail.user_id,
  classroom_id: proxy.$route.params.classroom_id,
  video_type:   'video',
  vtype:        'rate',
  video_id:     leafId                 // 路由里的 LEAF_ID
});
```

响应消费：

```js
record = response && response[leafId];
rate   = Number(record && record.rate);
state.progressRate = isFinite(rate) && rate > 0 ? rate : 0;   // 饼图
lastPoint = Number(record && record.last_point);
state.startTime = isFinite(lastPoint) && lastPoint > 0 ? lastPoint : 0;  // 续播
```

- `rate` ∈ [0,1]，前端只读不写 ⇒ 服务端算的。
- `last_point` 秒，回填播放器 `startTime`；播放器在 `loadedmetadata` 时 seek 到它，并补发一条 `et=seeking`（`isInitSeeking`）。

---

## 3. 写进度接口

```http
POST /video-log/heartbeat/
Content-Type: application/json
X-CSRFToken: <csrftoken cookie 值>
xtbz: ykt

{"heart_data":[
  {"i":5,"et":"heartbeat","p":"web","n":"ws","lob":"ykt",
   "cp":125.3,"fp":0,"tp":0,"sp":5,"ts":"1732000000000",
   "u":50275,"c":0,"skuid":"","classroomid":"123456",
   "v":"789012","cc":"ABCD1234…","d":600.0,"pg":"789012_k3j9x",
   "sq":7,"t":"video","uip":""}
]}
```

### 3.1 字段表（源码注释逐字抄录）

| 字段 | 类型 | 说明 |
|---|---|---|
| `i` | number | 心跳间隔，源码 `Math.max(i,5)`，**最小 5 秒** |
| `et` | string | `play / playing / seeking / pause / videoend / heartbeat / ratechange / loadstart / loadeddata / stalled / waiting / error` |
| `p` | string | `web / android / iphone / ipad / wx_app` |
| `n` | string | CDN：`cc / ws / bd / sjy / qiniu / school / other` |
| `lob` | string | `plat / cloud2 / cloud3 / cloud4 / plat2 / zyk_web / ytk_web / junzhi / mtc`，**必填** |
| `cp` | number | 操作发生时的视频位置（秒），保留 1 位小数 |
| `fp` | number | 拖拽起点（仅 `et=seeking`） |
| `tp` | number | 拖拽终点（仅 `et=seeking`） |
| `sp` | number | 当前播放倍速，注释「0 - 5」 |
| `ts` | string | `Date.now()+''`，字符串毫秒 |
| `u` | number | user_id |
| `c` | number | course_id |
| `skuid` | string | 班级 + 服务等级 |
| `classroomid` | string | 班级 id |
| `v` | number|string | leaf 视频 id；介绍视频为 `intro_video` |
| `cc` | string | CC 存储 id（= playurl 的 hash） |
| `d` | number | 视频时长（秒） |
| `pg` | string | `<videoid>_<随机 base36>`，切视频重新生成 |
| `sq` | number | 序列号，从 1 递增，换页归零 |
| `t` | string | `video / live / playback / video_audio / live_audio / playback_audio` |
| `uip` | string | 前端留空，网关填 |

### 3.2 组装与清洗（`getPostLogData`）

```js
function getPostLogData(data) {
  var now = Date.now();
  data.sq++;                                  // sq 是全局自增，改源对象
  var payload = Object.assign({}, data);
  payload.cp = Math.round(payload.cp * 10) / 10;
  payload.d  = Math.round(payload.d  * 10) / 10;
  payload.ts = now + '';
  if (payload.et === 'seeking') {
    payload.fp = Math.round(payload.fp * 10) / 10;
    payload.tp = Math.round(payload.tp * 10) / 10;
  } else {
    payload.fp = 0;
    payload.tp = 0;
  }
  checkLogDataI();                            // i = Math.max(i, 5)
  return payload;
}
```

### 3.3 两条发送路径

| 路径 | 触发 | 攒批 | 节流 |
|---|---|---|---|
| 视频页封装层 `postLogData` | `timeupdate` 累计 ≥5s 媒体时间 | 队列 → localStorage | `postDataDelay=30` 秒；`immediatePost` 绕过 |
| XtPlayer `newHeartlog.sendEvents` | 同上 + 各 DOM 事件 | `nhd` localStorage | `sendInterval=30` 秒，首次发送后可缩到 1 秒窗 |

**队列上限**：XtPlayer 版 `getOrSetLocalStorage` 单次最多吐 **50 条**（`s < 50`），超出部分留在 localStorage 等下一轮。
**并发锁**：`isPosting` + `sleep(100)`，一次一包。
**队列 key**：`media-log-data-store-<location.host>`（封装层）/ `nhd`（XtPlayer）。

### 3.4 请求头

```js
var headers = {};
if (options.heartBeat.headers) Object.assign(headers, options.heartBeat.headers);
if (lobGroup) headers['xtbz'] = lobGroup;          // ykt / xt / cloud / zyk / mtc
if (csrftoken) headers['X-CSRFToken'] = csrftoken; // 来自 cookie
```

`lobGroup` 由 `lob` 推导：`plat2|plat|xt → xt`，`ykt → ykt`，`cloud* → cloud`，`zyk_web → zyk`，`mtc → mtc`。

---

## 4. 频率与触发事件矩阵

| 事件 | `et` | 是否立即发 | 是否立即推点 |
|---|---|---|---|
| `loadstart` | `loadstart` | 否 | 是 |
| `loadedmetadata` | `loadeddata`（源码把 loadedmetadata 映射成 loadeddata） | 否 | 是 |
| `loadeddata` | `loadeddata` | 否 | 是 |
| `play` | `play` | **是** | **是** |
| `playing` | `playing` | 否 | 是 |
| `pause` | `pause` | 否 | 是 |
| `ended` | `videoend`（`cp=d` 强制） | **是** | **是** |
| `ratechange` | `ratechange` | 否 | 是 |
| `seeking` | `seeking`（带 fp/tp） | 否 | 是 |
| `stalled` / `waiting` / `error` | 同名 | 否 | 是 |
| 定时器（每 `i` 秒） | `heartbeat` | 否 | **是** |

`ended` 分支还会重置：`lastUpdateCurrentTime = 0; lastPushHeartbeatTime = 0;`

---

## 5. 三段「不计进度」的判定逻辑

### 5.1 拖拽（seeking）

```js
function seekingFunction({ fp, tp }) {
  if (fp === tp) return;                 // 原地不动，直接丢
  _logData.et = 'seeking';
  _logData.cp = fp;                      // ← cp 写的是起点，不是终点
  _logData.fp = fp;
  _logData.tp = tp;
  postLogData(getPostLogData(_logData));
}
```
源码注释：「**seeking 的 fp 和 tp 间隔必须大于 30 秒，后端才会统计**」。
⇒ 小步长 seek（含缓冲跳洞、倍速下的纠偏）**整条不计**，但会占 `sq`。

### 5.2 挂机（currentTime 不推进）

```js
// XtPlayer.sendEvents
0 < Math.round(10*video.currentTime)/10 - Math.round(10*preHeartLogTime)/10
   || isMouseDraging || isKeySeeking
     ? timeNoUpdateNum = 0
     : timeNoUpdateNum++;

timeNoUpdateNum <= 10
  ? ( /* 正常发 */ )
  : $video.trigger('playBtn.toggle', { xtStateType: 'pause' });   // 停发 + 强制暂停
```
⇒ 连续 **10 个上报周期** `currentTime` 零增量 → 停止上报并暂停。后台标签页被节流最容易撞这条。

### 5.3 逾期

deadline 由服务端课程配置决定，前端完全无感知。倍速只影响「单位墙钟换多少媒体时间」，不能把过期章节救回来。

---

## 6. 服务端算 rate 的模型（推断，附验证法）

**推断**：`rate = Σ(有效 cp 增量) / d`，过滤规则包括

- `cp` 单调递增（回退不计）
- 单条 `Δcp ≤ 某阈值`（防一次跳满）
- `sp ≤ 5`
- `ts` 与 `cp` 斜率与 `sp` 大致自洽
- `et=seeking` 且 `tp-fp < 30s` 的条目不参与累计

**验证法**（不需要猜测）：

```js
// 让视频以 5x 播 60 秒墙钟（≈300 秒媒体时间），分别在 0s / 60s / 120s 拉三次 rate
const leaf = location.pathname.split('/').pop();
const classroom = location.pathname.split('/')[5];
const url = `/video-log/get_video_watch_progress/?video_type=video&vtype=rate&video_id=${leaf}&classroom_id=${classroom}&snapshot=1&term=latest`;
for (const t of [0, 60000, 120000]) {
  setTimeout(() => fetch(url, {credentials:'include'}).then(r=>r.json())
    .then(j => console.log(new Date().toISOString(), j[leaf] && j[leaf].rate, j[leaf] && j[leaf].last_point)), t);
}
```

- `rate` 增长 ≈ 300×倍率/d ⇒ 按 `cp` 累计（倍速有效）
- `rate` 增长 ≈ 60/d ⇒ 按墙钟累计（倍速无效）

---

## 7. 鉴权

| 环节 | 需要 |
|---|---|
| `playurl/{ccid}/` | 无需（公开） |
| `s_t_c/{leaf_id}/`、`s_t_g_p/` | 无需（公开） |
| `leaf_info/{cid}/{leaf}/?sign=` | **需登录**（`sessionid` cookie） |
| `get_video_watch_progress/` | 需登录 |
| `heartbeat/` | 需登录 + `X-CSRFToken` + `xtbz` |

`*` 历史教程里提过用 `headers: { xtbz: 'xt', cookies: 'sessionid=…' }` 即可，但那属于更早期的域名布局；当前前端固定发 `X-CSRFToken`。
