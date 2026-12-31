// Offscreen 文档：承载长时间运行的采集/投递引擎（避免 MV3 Service Worker 被回收）
(() => {
  "use strict";
  let port = null;

  function onMessage(msg) {
    if (msg?.type !== "api") return;
    Promise.resolve()
      .then(() => globalThis.BossEngine.ready)
      .then(() => globalThis.BossEngine.dispatch(msg.path, msg.query || {}, msg.method || "GET", msg.body ?? null))
      .then(result => {
        try { port.postMessage({ type: "reply", id: msg.id, result }); } catch {}
      })
      .catch(err => {
        try {
          port.postMessage({
            type: "reply",
            id: msg.id,
            result: { ok: false, error: String(err?.message || err) },
          });
        } catch {}
      });
  }

  function connect() {
    try {
      port = chrome.runtime.connect({ name: "engine" });
      port.onMessage.addListener(onMessage);
      port.onDisconnect.addListener(() => {
        port = null;
        // Service Worker 休眠/重启后重新连接，不刷新页面，保留正在运行的任务
        setTimeout(connect, 1000);
      });
    } catch {
      setTimeout(connect, 1000);
    }
  }
  connect();
})();
