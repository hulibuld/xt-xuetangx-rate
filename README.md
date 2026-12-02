# xt-xuetangx-rate

学堂在线 / 雨课堂视频任意倍速，默认 5x。

XtPlayer 每秒把 `playbackRate` 强写回选中档位、上限 2x，裸改活不过 1 秒。本脚本拦截 setter + 复读 + 250ms 看门狗压住回写，并把心跳上报的 `sp` 字段对齐。进度上报走 `POST /video-log/heartbeat/`，`cp = video.currentTime`，所以倍速加速的是真实进度。

## 用法

任选一种。

**Console**。视频页 F12 → Console → 粘贴 [`src/xt-rate-core.js`](src/xt-rate-core.js) 全文 → 回车，默认 5x。

**Chrome 扩展**。`chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `extension/`。

**油猴**。安装 [`userscript/xt-rate.user.js`](userscript/xt-rate.user.js)。

控制台命令：

```js
__XT_RATE.set(4)        // 换倍速
__XT_RATE.setSpCap(4.9) // sp 上报上限
__XT_RATE.probe()       // 看当前状态
__XT_RATE.hud()         // 右上角状态窗
__XT_RATE.stop()        // 停止看门狗
```

## 三层压制

setter 拦截改写 `playbackRate` 的赋值入口，`ratechange` 事件复读回目标值，250ms 看门狗兜住漏网的写法。三层任意一层单独都能被压过去，三层叠起来播放器改不动。

## 心跳对齐

上报接口是 `POST /video-log/heartbeat/`，进度字段 `cp` 取 `video.currentTime`。倍速改的是真实播放位置，所以进度跟着走。`sp` 字段是对外声明的速度，脚本把它对齐到目标倍速，否则服务端按 2x 记账、对不上实际进度。

## 文档

- [进度上报链路](docs/PROTOCOL.md)：接口、字段、频率、检测逻辑、置信度
- [播放器回写机制分析](docs/PLAYER-ANALYSIS.md)
- [30 秒验证手册](docs/VERIFY.md)
- [风险点](docs/RISKS.md)

## 构建

```bash
node scripts/build.mjs   # src/xt-rate-core.js → extension/main-world.js + userscript/xt-rate.user.js
```

## 许可

MIT。本项目为前端行为研究与可复现验证，使用者需自行确认平台使用条款。
