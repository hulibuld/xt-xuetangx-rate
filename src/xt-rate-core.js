/* ============================================================
 * xt-rate-core.js —— 学堂在线 / 雨课堂 XtPlayer 任意倍速注入核心
 * version: 1.0.0   license: MIT
 *
 * 依据（前端 fe-static-yuketang .../xt/1.6.383/xtassets/ 实测）:
 *   1) XtPlayer 倍速档位硬编码 speedValue:[2,1.5,1.25,1,.5]
 *   2) xtplayer.js 在 timeupdate.h5speed 内挂 setInterval(i,1000)，
 *      每秒把 playbackRate 强写回当前选中档位（变量 unRatehandler）
 *   3) loadedmetadata.h5speed: this.playbackRate = d 再写一次
 *   4) 心跳 POST /video-log/heartbeat/ 的 sp 字段取自
 *      options.speed.value，不读真实 playbackRate
 *   5) 源码注释: sp「倍速范围 0 - 5」
 * 结论：三层压制 + 一层上报对齐。
 *
 * 用法（Console 整段粘贴回车）:
 *   __XT_RATE.set(5)         设置倍速
 *   __XT_RATE.setSpCap(4.9)  设置 sp 上报上限
 *   __XT_RATE.spFix(false)   关闭 sp 改写
 *   __XT_RATE.probe()        读当前状态
 *   __XT_RATE.hud()          右上角状态窗
 *   __XT_RATE.unlock() / .lock() / .stop()
 * ============================================================ */
(function () {
  'use strict';
  if (window.__XT_RATE) { window.__XT_RATE.set(window.__XT_RATE.target || 5); return; }

  var S = { target: 5, spCap: 5, lock: true, verbose: true };

  var proto  = HTMLMediaElement.prototype;
  var base   = Object.getOwnPropertyDescriptor(proto, 'playbackRate');
  var forced = new WeakMap();
  var clampRate = function (v) { return Math.min(16, Math.max(0.0625, Number(v) || 1)); };
  var clampSp   = function (v) { return Math.min(S.spCap, Math.max(0, Number(v) || 1)); };
  var writeNative = function (el, v) { base.set.call(el, v); forced.set(el, v); };
  var log = function (m) { if (S.verbose) console.log('%c[xt-rate] ' + m, 'color:#0a0'); };

  /* ---------- L1: 拦截 playbackRate setter ---------- */
  Object.defineProperty(proto, 'playbackRate', {
    configurable: true,
    enumerable: base.enumerable,
    get: function () {
      return S.lock ? (forced.get(this) != null ? forced.get(this) : S.target) : base.get.call(this);
    },
    set: function (v) {
      if (!S.lock) { writeNative(this, clampRate(v)); return; }
      var want = clampRate(S.target);
      if (S.verbose && Math.abs(clampRate(v) - want) > 1e-6) {
        console.debug('%c[xt-rate] 拦截回写 ' + v + ' -> ' + want, 'color:#e67');
      }
      writeNative(this, want);
    }
  });

  /* ---------- L2: ratechange 复读 ---------- */
  function onRateChange(e) {
    var el = e.target;
    if (!S.lock || !(el instanceof HTMLMediaElement)) return;
    var want = clampRate(S.target);
    if (Math.abs(el.playbackRate - want) > 1e-3) base.set.call(el, want);
    forced.set(el, want);
  }
  document.addEventListener('ratechange', onRateChange, true);

  /* ---------- L3: 250ms 看门狗 + 接管新 <video> ---------- */
  var seen = new WeakSet();
  function kick(el) {
    if (!(el instanceof HTMLVideoElement)) return;
    if (!seen.has(el)) { seen.add(el); el.addEventListener('ratechange', onRateChange); }
    if (!S.lock) return;
    var want = clampRate(S.target);
    if (Math.abs(el.playbackRate - want) > 1e-3) { base.set.call(el, want); forced.set(el, want); }
    if (el.defaultPlaybackRate !== want) el.defaultPlaybackRate = want;
    if (want >= 4) { try { el.preservesPitch = false; el.muted = true; } catch (_) {} }
  }
  var timer = setInterval(function () { document.querySelectorAll('video').forEach(kick); }, 250);

  /* ---------- L4: 心跳 sp 改写 (XHR + fetch) ---------- */
  var spFix = { on: true };
  function patchBody(bodyText) {
    if (!spFix.on || typeof bodyText !== 'string') return bodyText;
    try {
      var j = JSON.parse(bodyText);
      if (!Array.isArray(j.heart_data)) return bodyText;
      j.heart_data.forEach(function (it) { it.sp = clampSp(S.target); });
      log('心跳 sp -> ' + clampSp(S.target) + ' (' + j.heart_data.length + ' 条)');
      return JSON.stringify(j);
    } catch (_) { return bodyText; }
  }
  var HB = new RegExp('/video-log/heartbeat/?');

  var oOpen = XMLHttpRequest.prototype.open, oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__xt_url = String(u); return oOpen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) {
    if (HB.test(this.__xt_url || '')) b = patchBody(b);
    return oSend.call(this, b);
  };
  var oFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (HB.test(url) && init && typeof init.body === 'string') {
        init = Object.assign({}, init, { body: patchBody(init.body) });
      }
    } catch (_) {}
    return oFetch.call(this, input, init);
  };

  /* ---------- HUD ---------- */
  var hudEl = null;
  function hud(on) {
    if (on === false) { if (hudEl) hudEl.remove(); hudEl = null; return; }
    if (hudEl) return;
    hudEl = document.createElement('div');
    hudEl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:2147483647;background:rgba(0,0,0,.82);color:#0f0;font:12px/1.5 Menlo,monospace;padding:6px 10px;border-radius:6px;pointer-events:none;white-space:pre';
    document.body.appendChild(hudEl);
    setInterval(function () {
      var v = document.querySelector('video'); if (!v || !hudEl) return;
      var d = v.duration || 0, c = v.currentTime || 0;
      hudEl.textContent =
        'rate : ' + v.playbackRate.toFixed(2) + 'x  (target ' + S.target + ')\n' +
        'pos  : ' + c.toFixed(1) + ' / ' + d.toFixed(1) + ' s  (' + (d ? (c / d * 100).toFixed(1) : 0) + '%)\n' +
        'left : ' + (d ? ((d - c) / S.target / 60).toFixed(1) : 0) + ' min @ ' + S.target + 'x\n' +
        'sp   : ' + (spFix.on ? clampSp(S.target) : 'raw');
    }, 500);
  }

  /* ---------- API ---------- */
  window.__XT_RATE = {
    target: S.target,
    set: function (n) {
      S.target = clampRate(n);
      window.__XT_RATE.target = S.target;
      S.lock = true;
      document.querySelectorAll('video').forEach(function (v) {
        base.set.call(v, S.target); forced.set(v, S.target);
      });
      console.log('%c[xt-rate] target = ' + S.target + 'x', 'color:#0a0;font-weight:bold');
      return S.target;
    },
    setSpCap: function (n) { S.spCap = Math.max(0, Number(n) || 5); log('sp cap = ' + S.spCap); },
    spFix: function (on) { spFix.on = !!on; log('sp rewrite ' + (spFix.on ? 'ON' : 'OFF')); },
    probe: function () {
      var v = document.querySelector('video'); if (!v) return null;
      return {
        currentTime: +v.currentTime.toFixed(2),
        duration: v.duration ? +v.duration.toFixed(2) : null,
        playbackRate: v.playbackRate,
        nativeRate: base.get.call(v),
        paused: v.paused, muted: v.muted, target: S.target
      };
    },
    hud: hud,
    unlock: function () { S.lock = false; log('unlocked'); },
    lock: function () { S.lock = true; this.set(S.target); },
    stop: function () { clearInterval(timer); S.lock = false; log('watchdog stopped'); }
  };

  window.__XT_RATE.set(5);
  console.log('%c[xt-rate] 5x installed | __XT_RATE.probe() / .hud() / .set(4) / .stop()', 'color:#0a0;font-weight:bold');
})();
