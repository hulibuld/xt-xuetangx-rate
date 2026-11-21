/* content.js —— isolated world 引导器
 * MV3 的 content script 在 isolated world 执行，改不到页面的
 * HTMLMediaElement.prototype。必须把 main-world.js 注入主世界。
 * 用 <script src=chrome.runtime.getURL(...)> 而不是
 * chrome.scripting.executeScript({world:'MAIN'})：后者需要额外
 * scripting 权限 + host_permissions，且 document_start 时序更差。
 */
(function () {
  var s = document.createElement('script');
  s.src = chrome.runtime.getURL('main-world.js');
  s.async = false;
  s.onload = function () { s.remove(); };
  (document.head || document.documentElement).appendChild(s);
})();
