# Changelog

## 1.0.0 — 2026-11-21

首个版本。基于 xuetangx 前端 `fe-static-yuketang.yuketang.cn/fe/static/xt/1.6.383/xtassets/` 逆向：

- 三层压制 XtPlayer 的倍速回写（setter 拦截 / ratechange 复读 / 250ms 看门狗）
- 心跳 `POST /video-log/heartbeat/` 的 `sp` 字段对齐到目标倍速
- 提供 Console 片段、MV3 扩展、Tampermonkey 脚本三种分发形态
- 附完整字段表、频率、检测逻辑与验证流程（docs/）
