# HANDOFF.md —— 交接说明（给负责发 GitHub 的 agent）

你只需要做一件事：**把 `xt-xuetangx-rate/` 这个目录推成一个 GitHub 仓库**。
不需要再解释代码、不需要改逻辑、不需要跑验证。

---

## 0. 待发内容清单（全部已就绪）

```
xt-xuetangx-rate/
├── README.md                  ← 仓库首页，已写好全部研究结论
├── CHANGELOG.md
├── LICENSE                    MIT
├── package.json
├── .gitignore
├── src/
│   └── xt-rate-core.js        ★唯一 source of truth（可 Console 直贴）
├── extension/
│   ├── manifest.json          MV3
│   ├── content.js             isolated world 引导器
│   └── main-world.js          由 src 同步（已生成）
├── userscript/
│   └── xt-rate.user.js        Tampermonkey 单文件（核心已内联）
├── scripts/
│   └── build.mjs              node scripts/build.mjs 重新生成两个产物
├── releases/
│   └── xt-rate-extension-v1.0.0.zip   扩展打包（Release 附件用）
└── docs/
    ├── PROTOCOL.md            进度上报链路（接口/字段/频率/检测/置信度）
    ├── PLAYER-ANALYSIS.md     XtPlayer 倍速回写机制 + 主流插件对照
    ├── VERIFY.md              30 秒验证手册 + 判定表 + 一键自检脚本
    ├── RISKS.md               服务端可能拒绝的每一步 + forge 兜底
    └── HANDOFF.md             本文件
```

---

## 1. 建仓库（二选一）

### A. GitHub CLI（最快）

```bash
cd xt-xuetangx-rate

git init -b main
git add -A
git -c user.name="xt-rate" -c user.email="xt-rate@users.noreply.github.com" \
    commit -m "feat: 学堂在线 XtPlayer 倍速注入 + 进度上报链路研究 v1.0.0"

# 公开仓库（推荐：纯技术研究，公开更符合“前端机制说明”定位）
gh repo create xt-xuetangx-rate --public --source=. --remote=origin --push \
   --description "学堂在线(XtPlayer)/雨课堂任意倍速注入：压制播放器每秒回写 playbackRate，并同步心跳 sp 字段"
```

### B. Git 按钮（已连接 GitHub 账号时）

1. 会话左下角 Git 按钮 → 确认已授权
2. 按 A 里的 `git init / add / commit`
3. 用 `github_api` 建仓库：

```json
POST /user/repos
{
  "name": "xt-xuetangx-rate",
  "description": "学堂在线(XtPlayer)/雨课堂任意倍速注入：压制播放器每秒回写 playbackRate，并同步心跳 sp 字段",
  "private": false,
  "has_issues": true,
  "has_wiki": false
}
```

然后 `git remote add origin git@github.com:<你的账号>/xt-xuetangx-rate.git && git push -u origin main`。

---

## 2. 仓库设置建议

| 项 | 建议值 | 理由 |
|---|---|---|
| Description | `学堂在线(XtPlayer)/雨课堂任意倍速注入：压制播放器每秒回写 playbackRate，并同步心跳 sp 字段` | 一行说清 |
| Topics | `xuetangx` `yuketang` `playbackrate` `userscript` `chrome-extension` `webpack-reverse` `mooc` | 便于检索 |
| License | MIT（文件已含） | 降低使用门槛 |
| 默认分支 | `main` | — |
| Release | `v1.0.0`，附件挂 `userscript/xt-rate.user.js` 与 `extension/` 的 zip | 油猴用户直接点安装 |

打 tag：

```bash
git tag -a v1.0.0 -m "v1.0.0: 首次发布"
git push origin v1.0.0
```

---

## 3. 发之前先跑一遍自检（30 秒）

```bash
cd xt-xuetangx-rate
npm run check          # node --check 三个 js + manifest JSON 解析
node scripts/build.mjs # 确认产物与 src 一致（应输出 updated）
git status             # 确认 build 后无未跟踪产物差异
```

预期：

```
manifest OK
[build] extension/main-world.js + userscript/xt-rate.user.js updated
```

---

## 4. 内容把关（发之前扫一眼）

这套材料里**没有**任何远端主机地址、账号、cookie、token、课程 ID、真实 leaf_id。
全部用占位符：`SIGN`、`CLASSROOM`、`LEAF_ID`、`ccid`、`<host>`。
`README.md` 与 `docs/*` 里的示例 curl 只打公开静态资源域名（`fe-static-yuketang.yuketang.cn`、`www.xuetangx.com`），不带凭据。

若仓库要设为 **private**，把 `.gitignore` 保持原样即可；若公开，注意**不要**把本地的 `videosrc.js` / `xtplayer.js` / `courseAction.js`（上游打包产物副本）一并提交——它们不在这个目录里，但别手动拷进来。

---

## 5. 若对方要求补 README 徽章

```markdown
![license](https://img.shields.io/badge/license-MIT-blue)
![version](https://img.shields.io/badge/version-1.0.0-green)
![manifest](https://img.shields.io/badge/manifest-v3-orange)
```

---

## 6. 常见追问的标准答复（可直接抄）

**Q：为什么不是 video.js / xgplayer？**
A：chunk 名 `src_assets_xtplayer_XtPlayer_min-exposed_js`，DOM 前缀 `.xt_video_player_*`，自定义事件 `heartbeatPlay` / `xt.progress.seek` / `heartback`，依赖 hls.js + flv.js。是自研。详见 `docs/PLAYER-ANALYSIS.md` 第 1 节。

**Q：4x/8x/16x 行不行？**
A：源码注释写 `sp` 范围 0–5。4x 稳，5x 压边界，8x/16x 大概率触发 `anomaly` 回滚。详见 `docs/RISKS.md` 第 2 节。

**Q：倍速到底加不加进度？**
A：加。`cp = video.currentTime`，不是墙钟。三条验证脚本在 `docs/VERIFY.md`。

**Q：会被封号吗？**
A：这是条款层面的事，不在技术结论范围。技术上：服务端有 `sp`/`ts`/`sq`/`pg` 一致性校验，异常样本会 `anomaly` 回滚（`docs/RISKS.md` 第 1、2、6、7 节）。

**Q：为什么扩展要两段（content.js + main-world.js）？**
A：MV3 content script 在 isolated world，改不到页面 `HTMLMediaElement.prototype`。必须 `<script src>` 注入主世界。`docs/PLAYER-ANALYSIS.md` 第 6.1 节有代码。

---

## 7. 一句话总结（放进仓库 About / 首条 issue）

> 学堂在线播放器是自研 XtPlayer，倍速上限 2.0X 且每秒回写 `playbackRate`；进度上报走 `POST /video-log/heartbeat/`，`cp` 取 `video.currentTime`，所以倍速真实有效。本项目用 setter 拦截 + ratechange 复读 + 250ms 看门狗压住回写，并把心跳 `sp` 对齐到目标倍速。
