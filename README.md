# xt-xuetangx-rate

学堂在线 / 雨课堂视频**任意倍速**（默认 5x）。

XtPlayer 每秒把 `playbackRate` 强写回选中档位、上限 2x，裸改活不过 1 秒。本脚本拦截 setter + 复读 + 250ms 看门狗压住回写，并把心跳上报的 `sp` 字段对齐。进度上报走 `POST /video-log/heartbeat/`，`cp = video.currentTime`，所以倍速加速的是真实进度。

## 用法

任选一种：

1. **Console**：视频页 F12 → Console → 粘贴 [`src/xt-rate-core.js`](src/xt-rate-core.js) 全文 → 回车（默认 5x）
2. **Chrome 扩展**：`chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `extension/`
3. **油猴**：安装 [`userscript/xt-rate.user.js`](userscript/xt-rate.user.js)

控制台命令：

```js
__XT_RATE.set(4)        // 换倍速
__XT_RATE.setSpCap(4.9) // sp 上报上限
__XT_RATE.probe()       // 看当前状态
__XT_RATE.hud()         // 右上角状态窗
__XT_RATE.stop()        // 停止看门狗
```

## 文档

- [进度上报链路](docs/PROTOCOL.md)（接口 / 字段 / 频率 / 检测逻辑 / 置信度）
- [播放器回写机制分析](docs/PLAYER-ANALYSIS.md)
- [30 秒验证手册](docs/VERIFY.md)
- [风险点](docs/RISKS.md)

## 构建

```bash
node scripts/build.mjs   # src/xt-rate-core.js → extension/main-world.js + userscript/xt-rate.user.js
```

## License

MIT。本项目为前端行为研究与可复现验证，使用者需自行确认平台使用条款。
