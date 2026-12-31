/**
 * background.js —— 纯浏览器扩展版后台（运行在浏览器 Service Worker 中）
 *
 * 职责：
 * 1. 提供标签页/通知/内容脚本操作（handleCommand），供 offscreen 引擎调用；
 * 2. 管理 offscreen 文档（长时间运行的采集/投递引擎）并在控制台页面与引擎之间转发 API；
 * 3. 响应 content.js 的 search_wake / company_sidebar 内部消息；
 * 4. 点击扩展图标打开控制台页面 console.html。
 */

const OFFSCREEN_PATH = "offscreen.html";
const CONSOLE_PATH = "console.html";
// Search tab id -> tab that was active before the collector asked to be woken.
const woken = new Map();
let enginePort = null;
let offscreenCreating = false;
const pendingApi = new Map();
let apiSeq = 1;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function waitTabLoaded(tabId, timeoutMs = 15000) {
  return new Promise(resolve => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      clearTimeout(timer);
      resolve();
    };
    const onUpdated = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") done();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then(t => {
      if (t && t.status === "complete") done();
    }).catch(() => {});
    const timer = setTimeout(done, timeoutMs);
  });
}

async function handleCommand(req) {
  try {
    if (req.cmd === "ext_info") {
      return {
        ok: true,
        ext_version: chrome.runtime.getManifest().version,
        search_cursor: true,
        extension_id: chrome.runtime.id,
      };
    }
    if (req.cmd === "reload_extension") {
      setTimeout(() => { try { chrome.runtime.reload(); } catch {} }, 120);
      return { ok: true, message: "扩展即将重新加载" };
    }
    if (req.cmd === "focus_tab") {
      if (req.tab_id) {
        try {
          const updated = await chrome.tabs.update(req.tab_id, { active: true });
          if (updated?.windowId) await chrome.windows.update(updated.windowId, { focused: true });
          return { ok: true, tab_id: req.tab_id };
        } catch (err) {
          return { ok: false, error: String(err?.message || err) };
        }
      }
      return { ok: false, error: "缺少 tab_id 参数" };
    }
    if (req.cmd === "tabs") {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      return {
        ok: true,
        tabs: tabs.map(t => ({ id: t.id, active: t.active, title: t.title, url: t.url })),
      };
    }
    if (req.cmd === "open_tab") {
      if (!req.url) return { ok: false, error: "缺少 url 参数" };
      const search = req.search === true;
      const tab = await chrome.tabs.create({ url: search ? "about:blank" : req.url, active: req.active !== false });
      if (search) {
        await chrome.tabs.update(tab.id, { autoDiscardable: false });
        await waitTabLoaded(tab.id, 2000);
        await chrome.tabs.update(tab.id, { url: req.url });
      }
      await waitTabLoaded(tab.id, req.timeout_ms || 15000);
      return { ok: true, tab_id: tab.id, url: req.url };
    }
    if (req.cmd === "close_tab") {
      let targetId = req.tab_id;
      if (!targetId) {
        const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        targetId = activeTab?.id;
      }
      if (!targetId) return { ok: false, error: "未找到可关闭的标签页" };
      try { await chrome.tabs.remove(targetId); } catch {}
      return { ok: true, message: `已关闭标签页 ${targetId}` };
    }
    if (req.cmd === "notify") {
      if (req.tab_id) {
        try {
          const updated = await chrome.tabs.update(req.tab_id, { active: true });
          if (updated?.windowId) await chrome.windows.update(updated.windowId, { focused: true });
        } catch {}
      }
      const iconUrl =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
      try {
        chrome.notifications.create({
          type: "basic",
          iconUrl,
          title: req.title || "BossDeliever 需要人工验证",
          message: req.message || "当前页面未检测到预期元素，请在浏览器完成验证后等待脚本自动继续。",
          priority: 2,
        });
      } catch {}
      return { ok: true };
    }

    let tab;
    if (req.tab_id) {
      tab = await chrome.tabs.get(req.tab_id);
    } else {
      const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      tab = activeTab;
    }
    if (!tab || !tab.id) {
      return { ok: false, error: "没找到目标浏览器标签页，请先打开 BOSS 直聘页面。" };
    }

    if (req.cmd === "test_console_foreground") {
      const url = chrome.runtime.getURL(CONSOLE_PATH);
      const existing = (await chrome.tabs.query({ windowId: tab.windowId }))
        .find(t => (t.url || "").startsWith(url));
      const consoleTab = existing
        ? await chrome.tabs.update(existing.id, { active: true })
        : await chrome.tabs.create({ windowId: tab.windowId, url, active: true });
      await waitTabLoaded(consoleTab.id, 8000);
      return { ok: (await chrome.tabs.get(consoleTab.id)).active && !(await chrome.tabs.get(tab.id)).active };
    }
    if (req.cmd === "reload_search") {
      if (!req.tab_id || new URL(tab.url).hostname !== "www.zhipin.com") return { ok: false };
      await chrome.tabs.reload(tab.id);
      await waitTabLoaded(tab.id, 12000);
      return { ok: true };
    }
    if (req.cmd === "goto") {
      if (!req.url) return { ok: false, error: "缺少 url 参数" };
      await chrome.tabs.update(tab.id, { url: req.url, autoDiscardable: false });
      await waitTabLoaded(tab.id, req.timeout_ms || 15000);
      return { ok: true, tab_id: tab.id, message: `已跳转到 ${req.url}` };
    }
    if (req.cmd === "search_restore") {
      const previous = req.tab_id ? woken.get(req.tab_id) : undefined;
      if (req.tab_id) woken.delete(req.tab_id);
      if (!previous) return { ok: true, restored: false };
      try {
        const target = await chrome.tabs.get(previous);
        await chrome.tabs.update(previous, { active: true });
        await chrome.windows.update(target.windowId, { focused: true });
        return { ok: true, restored: true };
      } catch {
        return { ok: true, restored: false };
      }
    }

    if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("edge://")) {
      return {
        ok: false,
        error: `当前标签页是浏览器内部页面（${tab.url || "未知"}），无法读取内容。请切到一个普通网页再试。`,
      };
    }

    if (req.cmd === "boss_refresh_detail") {
      const target = new URL(req.url), live = new URL(tab.url);
      if (!req.tab_id || target.origin !== "https://www.zhipin.com" ||
          live.origin !== target.origin || live.pathname !== target.pathname ||
          !live.pathname.startsWith("/job_detail/")) return { ok: false, error: "职位页面已切换" };
      const guard = await chrome.tabs.sendMessage(tab.id, { cmd: "boss_verify_popup", url: req.url });
      if (!guard?.ok || guard.status !== "first_popup") return guard || { ok: false, error: "弹窗未确认" };
      await chrome.tabs.reload(tab.id);
      await waitTabLoaded(tab.id);
      return { ok: true, status: "refreshed" };
    }

    if (req.cmd === "start_search") {
      if (new URL(tab.url).origin !== "https://www.zhipin.com") return { ok: false, error: "请检查 BOSS 登录状态" };
      const native = await sendToContentScript(tab.id, req);
      if (!native?.ok) return native;
      if (!native.fallback) {
        for (let step = 0; step < 25; step++) {
          await sleep(200);
          const current = await chrome.tabs.get(tab.id);
          const url = new URL(current.url);
          if (/login|verify|security-check/.test(url.pathname)) return { ok: false, error: "搜索需要登录或验证" };
          if (current.status === "complete" && url.searchParams.get("query") === req.keyword) {
            await sleep(500);
            const finalUrl = new URL((await chrome.tabs.get(tab.id)).url);
            const requested = new URL(req.url).searchParams;
            if ([...requested].every(([k, v]) => finalUrl.searchParams.get(k) === v)) return { ok: true };
            break;
          }
        }
      }
      await chrome.tabs.update(tab.id, { url: req.url });
      await waitTabLoaded(tab.id);
      return { ok: true, fallback: true };
    }
    if (req.cmd === "collect_jobs") {
      try {
        return await chrome.tabs.sendMessage(tab.id, req);
      } catch {
        await waitTabLoaded(tab.id, 8000);
        return { ok: false, code: "STALE", recover: true, error: "搜索页通信中断" };
      }
    }
    if (req.cmd.startsWith("boss_") || (req.cmd === "check_job" && req.click)) {
      if (!req.tab_id || new URL(tab.url).hostname !== "www.zhipin.com") {
        return { ok: false, error: "聊天标签页已切换" };
      }
      return await chrome.tabs.sendMessage(tab.id, req);
    }
    return await sendToContentScript(tab.id, req);
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

async function sendToContentScript(tabId, req) {
  try {
    return await chrome.tabs.sendMessage(tabId, req);
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["graduation.js", "boss.js", "content.js"],
    });
    return await chrome.tabs.sendMessage(tabId, req);
  }
}

// ============================================================
// Offscreen 引擎管理与 API 转发
// ============================================================

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "engine") return;
  enginePort = port;
  port.onMessage.addListener(msg => {
    if (msg?.type !== "reply") return;
    const pending = pendingApi.get(msg.id);
    if (pending) {
      pendingApi.delete(msg.id);
      pending.resolve(msg.result);
    }
  });
  port.onDisconnect.addListener(() => {
    if (enginePort === port) enginePort = null;
    for (const [, pending] of pendingApi) {
      pending.resolve({ ok: false, error: "后台引擎连接已重置，请重试" });
    }
    pendingApi.clear();
  });
});

async function ensureOffscreen() {
  if (enginePort) return;
  let exists = false;
  try {
    if (chrome.runtime.getContexts) {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ["OFFSCREEN_DOCUMENT"],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
      });
      exists = contexts.length > 0;
    }
  } catch {}
  if (!exists && !offscreenCreating) {
    offscreenCreating = true;
    try {
      const create = reasons => chrome.offscreen.createDocument({
        url: OFFSCREEN_PATH,
        reasons,
        justification: "BossDeliever 需要持续运行采集与投递后台任务（不使用本地程序）",
      });
      try { await create(["WORKERS"]); }
      catch { await create(["DOM_SCRAPING"]); }
    } catch (err) {
      const msg = String(err?.message || err);
      if (!/single offscreen|already/i.test(msg)) {
        offscreenCreating = false;
        throw err;
      }
    } finally {
      offscreenCreating = false;
    }
  }
  const start = Date.now();
  while (!enginePort && Date.now() - start < 4000) await sleep(50);
  if (!enginePort) throw new Error("后台引擎未启动，请重新加载扩展后重试");
}

async function callEngine(path, query, method, body) {
  await ensureOffscreen();
  const id = apiSeq++;
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      pendingApi.delete(id);
      resolve({ ok: false, error: "后台引擎响应超时" });
    }, 120000);
    pendingApi.set(id, {
      resolve: result => {
        clearTimeout(timer);
        resolve(result);
      },
    });
    try {
      enginePort.postMessage({ type: "api", id, path, query, method, body });
    } catch (err) {
      clearTimeout(timer);
      pendingApi.delete(id);
      resolve({ ok: false, error: String(err?.message || err) });
    }
  });
}

// ============================================================
// 消息入口
// ============================================================

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "api") {
    callEngine(msg.path, msg.query, msg.method, msg.body)
      .then(reply)
      .catch(err => reply({ ok: false, error: String(err?.message || err) }));
    return true;
  }
  if (msg?.type === "browser_cmd") {
    handleCommand(msg)
      .then(reply)
      .catch(err => reply({ ok: false, error: String(err?.message || err) }));
    return true;
  }
  if (msg?.internal === "search_wake") {
    (async () => {
      const tabId = sender.tab?.id;
      if (!tabId) return { ok: false };
      const tab = await chrome.tabs.get(tabId);
      const [previous] = await chrome.tabs.query({ windowId: tab.windowId, active: true });
      if (previous && previous.id !== tabId) woken.set(tabId, previous.id);
      await chrome.tabs.update(tabId, { active: true, autoDiscardable: false });
      await chrome.windows.update(tab.windowId, { focused: true, state: "normal" });
      return { ok: true };
    })().then(reply).catch(() => reply({ ok: false }));
    return true;
  }
  if (msg?.internal === "company_sidebar") {
    (async () => {
      const url = new URL(msg.url);
      if (sender.origin !== "https://www.zhipin.com" || url.origin !== sender.origin ||
          !/^\/job_detail\/[^/]+\.html$/.test(url.pathname)) return { error: "详情地址不匹配" };
      const tab = await chrome.tabs.create({ url: "about:blank", active: false });
      try {
        await waitTabLoaded(tab.id, 1500);
        await chrome.tabs.update(tab.id, { url: url.href });
        await waitTabLoaded(tab.id, 6000);
        return await chrome.tabs.sendMessage(tab.id, { cmd: "boss_sidebar", path: url.pathname });
      } finally {
        await chrome.tabs.remove(tab.id).catch(() => {});
      }
    })().then(reply).catch(() => reply({ error: "右栏未加载" }));
    return true;
  }
  return false;
});

// ============================================================
// 扩展图标 / 生命周期
// ============================================================

async function openConsole() {
  const url = chrome.runtime.getURL(CONSOLE_PATH);
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find(t => (t.url || "").startsWith(url));
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    try { await chrome.windows.update(existing.windowId, { focused: true }); } catch {}
  } else {
    await chrome.tabs.create({ url });
  }
}

try {
  if (chrome.action?.onClicked) chrome.action.onClicked.addListener(() => { openConsole(); });
} catch {}

const KEEPALIVE_ALARM = "bossdeliever-engine";
try {
  Promise.resolve(chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.5 })).catch(() => {});
} catch {}
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name !== KEEPALIVE_ALARM) return;
  ensureOffscreen().catch(() => {});
});
chrome.runtime.onInstalled?.addListener(() => { ensureOffscreen().catch(() => {}); });
chrome.runtime.onStartup?.addListener(() => { ensureOffscreen().catch(() => {}); });
// 后台启动时预热引擎
setTimeout(() => { ensureOffscreen().catch(() => {}); }, 500);
