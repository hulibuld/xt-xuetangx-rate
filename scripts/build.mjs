#!/usr/bin/env node
/* 构建：src/xt-rate-core.js -> extension/main-world.js + userscript/xt-rate.user.js
 * 用法: node scripts/build.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = await readFile(path.join(root, 'src/xt-rate-core.js'), 'utf8');

await writeFile(path.join(root, 'extension/main-world.js'), core);

const lines = [
  '// ==UserScript==',
  '// @name         xt-rate | 学堂在线 XtPlayer 任意倍速',
  '// @namespace    https://github.com/xt-xuetangx-rate',
  '// @version      1.0.0',
  '// @description  学堂在线 / 雨课堂视频任意倍速(默认 5x)：压制 XtPlayer 每秒回写 playbackRate，并同步心跳 sp 字段',
  '// @author       xt-xuetangx-rate',
  '// @match        https://www.xuetangx.com/learn/*',
  '// @match        https://*.yuketang.cn/*',
  '// @match        https://*.xuetangx.com/*',
  '// @run-at       document-start',
  '// @grant        none',
  '// ==/UserScript==',
  '',
  '(function () {',
  "  'use strict';",
  '  // 油猴同样在 isolated world，必须注入页面主世界才能改 HTMLMediaElement.prototype。',
  '  var CORE = ' + JSON.stringify(core) + ';',
  "  var url = URL.createObjectURL(new Blob([CORE], { type: 'text/javascript' }));",
  "  var s = document.createElement('script');",
  '  s.src = url;',
  '  s.onload = function () { s.remove(); URL.revokeObjectURL(url); };',
  "  (document.head || document.documentElement).appendChild(s);",
  '})();',
  ''
];
await writeFile(path.join(root, 'userscript/xt-rate.user.js'), lines.join('\n'));
console.log('[build] extension/main-world.js + userscript/xt-rate.user.js updated');
