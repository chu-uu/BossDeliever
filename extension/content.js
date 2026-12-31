/**
 * content.js —— Chrome 扩展注入网页的脚本
 *
 * 运行在浏览器的隔离世界（Isolated World）中：
 * - 与当前网页共享同一棵 DOM 树，可以实现元素定位、滚动、点击、输入、上传文件与静态快照导出；
 * - JS 全局作用域与网页隔离，网页脚本无法读取这里的 refMap 等变量，也不需要打开 F12。
 */

(() => {
  // 防重复加载守卫：如果 background.js 动态补注入过一次，避免重复注册监听器
  if (window.__MINI_CHROME_AGENT_LOADED__) return;
  window.__MINI_CHROME_AGENT_LOADED__ = true;

  // 内存映射表：保存 "@e1" -> 真实 DOM 节点对象，供 click / type 直接取用
  const refMap = new Map();
  // 缓存最近一次 observe 扫描得到的元素列表（包含坐标），供 snapshot 导出遮罩使用
  let lastObservedElements = [];

  /** 异步等待指定毫秒数 */
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * 判断一个 DOM 元素在屏幕上是否真的可见
   * 过滤掉隐藏菜单、宽高为 0 的占位节点
   */
  function isElementVisible(el) {
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /**
   * 提取元素上最能代表它含义的简短文字
   * 优先级：可见文本 > aria-label > placeholder > title > value > 父元素 aria-label/title
   */
  function getElementLabel(el) {
    const raw =
      el.innerText ||
      el.getAttribute("aria-label") ||
      el.getAttribute("placeholder") ||
      el.getAttribute("title") ||
      el.value ||
      el.parentElement?.getAttribute("aria-label") ||
      el.parentElement?.getAttribute("title") ||
      "";
    return raw.replace(/\s+/g, " ").trim().slice(0, 50);
  }

  /**
   * 动作 1：observe（观察当前页面可交互元素）
   * limit 默认 200（传入 <= 0 表示不限制数量）。
   * 特殊处理：保留隐藏的 <input type="file">（如聊天栏“发送图片”按钮内部的文件上传控件），
   *          如果它本身宽高为 0，则用其可见父容器的坐标供 preview 遮罩定位。
   */
  function handleObserve(limit = 200) {
    refMap.clear();

    const selector = [
      "a",
      "button",
      "input",
      "textarea",
      "select",
      '[role="button"]',
      '[role="link"]',
      '[contenteditable="true"]',
      "div.btn-sendimg",
      '[aria-label="发送图片"]'
    ].join(", ");

    const nodes = document.querySelectorAll(selector);
    const elements = [];

    for (const el of nodes) {
      if (limit > 0 && elements.length >= limit) break;

      const tag = el.tagName.toLowerCase();
      const inputType = tag === "input" ? (el.getAttribute("type") || "text").toLowerCase() : "";
      const isFileInput = tag === "input" && inputType === "file";

      // 除 <input type="file"> 外，其余不可见元素一律跳过
      if (!isFileInput && !isElementVisible(el)) continue;

      const label = getElementLabel(el);

      // 过滤“既没有文字、又不是输入类控件”的无语义空元素
      if (!label && !["input", "textarea", "select"].includes(tag) && !el.isContentEditable) {
        continue;
      }

      const ref = `@e${elements.length + 1}`;
      refMap.set(ref, el);

      // 读取元素坐标；如果文件输入框本身隐藏（宽高为 0），则取其父容器坐标
      let r = el.getBoundingClientRect();
      if ((r.width === 0 || r.height === 0) && el.parentElement) {
        r = el.parentElement.getBoundingClientRect();
      }

      elements.push({
        ref,
        tag: inputType ? `${tag}[${inputType}]` : tag,
        text: label || "(无文字)",
        href: tag === "a" ? el.getAttribute("href") || "" : "",
        rect: {
          left: Math.round(r.left + window.scrollX),
          top: Math.round(r.top + window.scrollY),
          width: Math.round(r.width),
          height: Math.round(r.height)
        }
      });
    }

    lastObservedElements = elements;

    return {
      ok: true,
      title: document.title,
      url: location.href,
      count: elements.length,
      elements
    };
  }

  /**
   * 动作 1.5：snapshot（导出离线静态 HTML 快照）
   * 在内存中克隆 DOM 树，不修改原网页任何节点；移除脚本标签并补充 <base href>。
   */
  function handleSnapshot(limit = 200) {
    if (lastObservedElements.length === 0) {
      handleObserve(limit);
    }

    const clone = document.documentElement.cloneNode(true);
    clone.querySelectorAll('script, noscript, meta[http-equiv="refresh" i]').forEach((node) => {
      node.remove();
    });

    let head = clone.querySelector("head");
    if (!head) {
      head = document.createElement("head");
      clone.insertBefore(head, clone.firstChild);
    }
    head.querySelectorAll("base").forEach((b) => b.remove());
    const base = document.createElement("base");
    base.setAttribute("href", location.href);
    head.insertBefore(base, head.firstChild);

    return {
      ok: true,
      title: document.title,
      url: location.href,
      html: "<!DOCTYPE html>\n" + clone.outerHTML,
      elements: lastObservedElements
    };
  }

  /**
   * 解码 Boss 直聘薪资自定义混淆字体（Private Use Area 码点 U+E031..U+E03A 及 U+E8F0..U+E8F9）
   * 避免采集到终端/数据库后显示为乱码方块
   */
  function decodeBossSalary(raw) {
    if (!raw) return "";
    let out = "";
    for (const ch of raw) {
      const code = ch.codePointAt(0);
      if (code >= 0xe031 && code <= 0xe03a) {
        out += String(code - 0xe031);
      } else if (code >= 0xe8f0 && code <= 0xe8f9) {
        out += String(code - 0xe8f0);
      } else if (code >= 0xe000 && code <= 0xf8ff) {
        // 丢弃其他无法直接渲染的私有区占位字符
      } else {
        out += ch;
      }
    }
    return out.replace(/\s+/g, " ").trim();
  }

  /**
   * 从当前 DOM 中提取已加载的岗位卡片信息，按详情页 URL 去重写入 Map
   */
  function matchesCohort(req, text) {
    if (!req.graduation_year) return true;
    const evidence = [req.title,req.cohort_hint,text].filter(Boolean).join("\n");
    return classifyGraduation(evidence, req.graduation_year) !== "earlier";
  }

  function handleClick(ref) {
    const el = refMap.get(ref);
    if (!el) {
      return { ok: false, error: `找不到编号 ${ref}，请先执行 observe 重新扫描页面。` };
    }
    if (!el.isConnected) {
      return { ok: false, error: `元素 ${ref} 已从页面消失（可能页面刷新了），请重新 observe。` };
    }

    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus();
    el.click();

    return {
      ok: true,
      message: `已点击 ${ref} (${getElementLabel(el) || el.tagName.toLowerCase()})`
    };
  }

  /**
   * 动作 3：type（按 @eN 编号输入文字，兼容 React / Vue 受控输入框和 contenteditable）
   */
  function setElementText(el, text) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus();

    if (el.isContentEditable) {
      el.textContent = text;
    } else if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (nativeSetter) {
        nativeSetter.call(el, text);
      } else {
        el.value = text;
      }
    } else {
      return false;
    }

    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function handleType(ref, text = "") {
    const el = refMap.get(ref);
    if (!el) {
      return { ok: false, error: `找不到编号 ${ref}，请先执行 observe 重新扫描页面。` };
    }
    if (!setElementText(el, text)) {
      return { ok: false, error: `${ref} (${el.tagName}) 不是输入框，无法输入文字。` };
    }
    return { ok: true, message: `已在 ${ref} 输入内容（长度 ${text.length}）` };
  }

  /**
   * 动作 4：read（读取页面可见正文）
   */
  function handleRead(maxChars = 1500) {
    const text = (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim();
    return {
      ok: true,
      title: document.title,
      url: location.href,
      text: text.slice(0, maxChars),
      truncated: text.length > maxChars
    };
  }

  /**
   * 动作 5：scroll（滚动页面）
   */
  function handleScroll(direction = "down", pixels = 600) {
    const delta = direction === "up" ? -Math.abs(pixels) : Math.abs(pixels);
    window.scrollBy({ top: delta, behavior: "smooth" });
    return { ok: true, message: `已向${direction === "up" ? "上" : "下"}滚动 ${Math.abs(delta)} 像素` };
  }

  const CHAT_INPUT = '#chat-input[contenteditable="true"],textarea#chat-input,textarea.input-area';
  const normalizeMessage = value => String(value || "").replace(/[\u200b\ufeff]/g,"").replace(/\s+/g," ").trim();
  const inputText = el => normalizeMessage(el.value ?? el.innerText);
  const failChat = error => ({ok:false,error});
  // 版本号只从 manifest 读取（manifest 由程序在释放扩展时用程序版本写入）。
  function extVersion(){try{return chrome.runtime.getManifest().version}catch{return ""}}
  // 页面 → 本地服务的结果码：上层只按 code 决策，不解析中文提示。
  function classifyCollectError(message) {
    if (/登录失效|手动验证|要求登录|请先登录/.test(message)) return "CHALLENGE";
    if (/城市核对|回显|筛选|条件丢失|关键词|不一致|已重新加载|批次过期|首批已处理/.test(message)) return "MISMATCH";
    if (/超时|未继续加载/.test(message)) return "STALLED";
    return "ERROR";
  }

  function sameChat(ctx) {
    return !!ctx && ctx.url === location.href && ctx.editor.isConnected &&
      ctx.editor === Array.from(document.querySelectorAll(CHAT_INPUT)).find(isElementVisible) &&
      (!ctx.panel || ctx.panel.isConnected) &&
      (!ctx.identity || ctx.identity === chatHeader(ctx.panel).identity);
  }

  const jobKey = s => normalizeMessage(s).normalize("NFKC").replace(/\s/g,"").toLowerCase();
  function chatHeader(panel) {
    const get = selector => jobKey(panel?.querySelector(".top-info-content "+selector)?.textContent);
    const title = get(".position-name"), company = get(".base-info > span:not(.base-title)");
    const name = get(".name-text");
    return {title,company,name,identity:JSON.stringify([name,company,title])};
  }

  // "继续沟通" can mean an empty conversation. Wait for this job's header
  // and history, then recheck before any send. Never count the editor as a row.
  function historyList(panel) {
    if (!panel || Array.from(panel.querySelectorAll(".pre-loading,[aria-busy=true]")).some(isElementVisible)) return null;
    const lists = panel.querySelectorAll(".chat-message > .im-list");
    if (lists.length !== 1 || lists[0].checkVisibility?.({visibilityProperty:true}) === false) return null;
    return lists[0];
  }

  // BOSS renders its competition analysis as an incoming card. Do not
  // classify ordinary chat text, a quotation or an unrelated card as a hint.
  function isCompetitionCard(row) {
    if (!row.matches(".message-item.item-friend") ||
        row.querySelector(".quote-message,.text-content,.message-image-content,.voice,.item-resume")) return false;
    const cards = row.querySelectorAll(".message-card-wrap");
    if (cards.length !== 1) return false;
    const card = cards[0];
    const title = jobKey(card.querySelector(".message-card-top-title")?.textContent);
    const buttons = card.querySelectorAll(".message-card-buttons .card-btn");
    if (!/^[你您]与该职位竞争者pk情况$/.test(title) || buttons.length !== 1 ||
        jobKey(buttons[0].textContent) !== "查看详细分析") return false;
    const rest = row.cloneNode(true);
    rest.querySelectorAll(".item-time,.message-card-wrap").forEach(el=>el.remove());
    return !normalizeMessage(rest.textContent);
  }

  // BOSS 首次沟通在对方回复前只能发送一条消息。
  // - 空会话：返回 null，由插件发送唯一一条配置招呼语；
  // - 仅有己方消息（通常是平台自动发出的预设招呼）：记为 platform_sent，不再发第二条；
  // - 已有对方消息或历史多条己方消息：记为 contacted，不自动发送。
  function inspectFirstContact(ctx) {
    const list = historyList(ctx.panel);
    if (!list || ctx.list !== list) return failChat("聊天记录尚未加载完成");
    const own = [];
    let incoming = false;
    for (const row of list.children) {
      if (row.matches(".message-item.item-system")) continue;
      if (row.matches(".message-item.item-myself")) {
        if (row.querySelector(".status-error,.send-failed,.status-loading,.sending,[aria-label='发送失败']"))
          return failChat("聊天中有发送失败或仍在发送的消息，请先核对");
        if (!row.querySelector(".status-read,.status-delivery") && !row.innerText.trim() && !row.querySelector("img.message-image"))
          return failChat("无法确认已有消息的发送状态");
        own.push(row);
        continue;
      }
      if (!row.matches(".message-item.item-friend")) return failChat("无法识别聊天记录");
      if (isCompetitionCard(row)) continue;
      if (!row.querySelector(".item-jobdesc")) incoming = true;
    }
    if (incoming) return {ok:true,status:"contacted"};
    if (own.length === 1) return {ok:true,status:"platform_sent"};
    if (own.length > 1) return {ok:true,status:"contacted"};
    return null;
  }

  async function checkExistingChat(ctx,req) {
    const until=Date.now()+6500;
    let stableSince=0, previous="";
    do {
      if (!sameChat(ctx)) return failChat("会话已切换");
      const header=chatHeader(ctx.panel), list=historyList(ctx.panel);
      if (!list || !header.name || !header.title || !header.company ||
          header.title!==jobKey(req.title) || header.company!==jobKey(req.company)) {
        stableSince=0;
      } else {
        const signature=JSON.stringify([header.identity,list.childElementCount,list.lastElementChild?.dataset.mid]);
        if (!stableSince || list!==ctx.list || previous!==signature) {
          stableSince=Date.now();
          previous=signature;
          ctx.list=list;
        } else if (Date.now()-stableSince>=1600) {
          ctx.identity=header.identity;
          return inspectFirstContact(ctx);
        }
      }
      await sleep(180);
    } while (Date.now()<until);
    return failChat("无法确认聊天中的公司、岗位或记录是否加载完成");
  }

  // The first-contact editor lives on /job_detail/, without the full chat's
  // image control. Never type into it or click its Send button.
  function verifyFirstPopup(req) {
    const target = new URL(req.url);
    if (target.origin !== "https://www.zhipin.com" || location.origin !== target.origin ||
        !target.pathname.startsWith("/job_detail/") || target.pathname !== location.pathname)
      return failChat("职位页面已切换，未刷新");
    const editors = Array.from(document.querySelectorAll("#chat-input,textarea.input-area")).filter(isElementVisible);
    if (editors.length !== 1 || editors[0].closest(".chat-conversation"))
      return failChat("无法确认首次沟通弹窗，未刷新");
    if (inputText(editors[0])) return failChat("首次沟通弹窗有草稿，已保留原文，未刷新");
    return {ok:true,status:"first_popup"};
  }

  // 首次沟通完全依赖 BOSS 账号内设置的预设招呼：插件只核对会话状态，不再填写或发送任何文字/图片。
  async function prepareChat(req) {
    if (location.pathname !== "/web/geek/chat")
      return failChat("未进入完整聊天页，无法核对平台预设招呼");
    const inputs = Array.from(document.querySelectorAll(CHAT_INPUT)).filter(isElementVisible);
    if (inputs.length !== 1 || inactive(inputs[0])) return failChat("未找到唯一可用的聊天输入框");
    const editor = inputs[0];
    const ctx = {editor,url:location.href,panel:editor.closest(".chat-conversation"),phase:"ready"};
    if (req.reopen || req.title || req.company) {
      const prior = await checkExistingChat(ctx,req);
      if (prior) return prior;
      if (!sameChat(ctx)) return failChat("会话已切换");
    }
    return failChat("未检测到平台自动发出的预设招呼，本岗位未发送。请在 BOSS 账号内设置并开启打招呼语后重试。");
  }

  /**
   * 动作 7：按 CSS 选择器（及可选文本过滤）检查、点击或输入元素
   * 当传入 textContains 时，优先返回文字最精确/最紧致的内层匹配节点，避免误点包含该文字的外层父容器 div。
   */
  function findBySelector(selector, textContains = "", requireVisible = true) {
    const nodes = document.querySelectorAll(selector);
    let best = null;
    for (const el of nodes) {
      if (requireVisible && !isElementVisible(el)) continue;
      const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (!textContains) {
        return { el, text };
      }
      if (!text.includes(textContains)) continue;
      if (text === textContains) {
        // 精确相等时优先取最内层（后出现的子元素通常比外层 div 更精确）
        best = { el, text };
      } else if (!best || text.length < best.text.length) {
        best = { el, text };
      }
    }
    return best;
  }

  // Match live job controls, never the text of a recommended job or a hidden button.
  const CLOSED = /(?:职位|岗位|招聘|该职务|该实习)(?:信息)?(?:已|已经)?(?:停止招聘|结束|下线|关闭|过期|失效|暂停|停止|招满|不存在|截止|撤销)|停止招聘|暂停招聘|不再招聘|已招满|已下架|已下线|已停止招人/;
  const PREVIOUS = /^(?:继续沟通|继续聊|已沟通|已投递|已申请|已投简历)/;
  function inactive(el) {
    return !el || !el.isConnected || !isElementVisible(el) || el.disabled ||
      el.closest('[disabled],[aria-disabled="true"],.disabled,.is-disabled') ||
      window.getComputedStyle(el).pointerEvents === "none";
  }

  // On BOSS, descriptions, footers and recommendations can contain words
  // like "已下线". Only a complete status label for this vacancy is evidence.
  const BOSS_CLOSED = /^(?:(?:该|此|本)?(?:职位|岗位|招聘|职务|实习)(?:信息)?)?(?:已(?:经)?)?(?:停止招聘|暂停招聘|不再招聘|结束招聘|招聘结束|结束|下线|下架|关闭|过期|失效|招满|不存在|截止|撤销|停止招人)[。！!]?$/;
  const OTHER_JOBS = ".recommend,.recommend-list,.job-recommend,.similar-job,.job-recommend-box,.job-card-wrapper,.job-list-box,.job-list,.related-jobs";
  function bossClosedLabel(controlSelector) {
    const selector = controlSelector + ",.job-status,.job-state,.job-banner .job-closed,.job-banner .job-offline,.job-op .btn-disabled,.job-detail .job-offline,.job-detail .job-closed";
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest(OTHER_JOBS + ",.job-sec-text,.job-description,.job-detail-section,footer,aside,[aria-hidden=true]") ||
          !isElementVisible(el)) continue;
      const label = el.innerText.replace(/\s/g, "");
      if (BOSS_CLOSED.test(label) && /已|职位|岗位|招聘|职务|实习|停止招人/.test(label)) return label;
    }
    return "";
  }

  function communicationLimitVisible() {
    const notices = document.querySelectorAll('[role="dialog"],[role="alert"],.dialog-wrap,.dialog-container,.toast,.toast-content,.greet-boss-dialog,.job-banner .btn-container');
    return [...notices].some(el => isElementVisible(el) &&
      /(?:今日|今天|每日).{0,12}(?:沟通|打招呼|开聊).{0,12}(?:上限|用完|用尽|已满)|(?:沟通|打招呼|开聊)(?:次数|数量|名额|额度).{0,8}(?:上限|用完|用尽)/.test(el.innerText.replace(/\s/g,"")));
  }

  function checkJob(req) {
    const done = status => ({ok:true,status});
    const target = new URL(req.url);
    if (target.origin !== location.origin || target.pathname !== location.pathname)
      return done("loading");
    if (communicationLimitVisible()) return done("quota");
    // 本版只运行 BOSS 直聘，其他平台的按钮规则已移除，避免误判 BOSS 页面。
    const text = (document.body?.innerText || "").replace(/[ \t]/g, "");
    const controls = {
      boss: ["a.btn-startchat, a.op-btn-chat", /^(立即沟通|立即聊聊|立即开聊)$/]
    };
    if (!controls[req.platform]) return done("review");
    const [selector, valid] = controls[req.platform];
    const reopen = el => req.platform === "boss" && /^(继续沟通|继续聊|已沟通)$/.test(el.innerText.replace(/\s/g,""));
    const closedLabel = req.platform === "boss" ? bossClosedLabel(selector) : "";
    const candidates = [];
    for (const el of document.querySelectorAll(selector)) {
      if (!isElementVisible(el) || el.closest(req.platform === "boss" ? OTHER_JOBS + ",aside,footer,[aria-hidden=true]" : ".recommend,.recommend-list,.job-recommend,.similar-job")) continue;
      const label = (el.innerText || "").replace(/\s/g,"");
      if (PREVIOUS.test(label) && !reopen(el)) return closedLabel ? {ok:true,status:"review",closed_label:closedLabel} : done("contacted");
      if ((valid.test(label) || reopen(el)) && !inactive(el) && !candidates.some(parent => parent.contains(el)))
        candidates.push(el);
    }
    if (closedLabel) {
      // Contradictory signals must never trigger a click or a definitive closure.
      return {ok:true, status:candidates.length ? "review" : "closed", closed_label:closedLabel};
    }
    if (!candidates.length) return done("loading");
    if (candidates.length !== 1) return done("review");
    if (req.graduation_year) {
      const desc = Array.from(document.querySelectorAll(
        ".job-sec-text,.job-detail-section .text,.job-description,.job-intro,.job-detail-content,.job_msg,.job-detail-box .job-detail"
      )).filter(isElementVisible).map(el=>el.innerText).join("\n");
      const main = desc || text.split(/相似职位|推荐职位|猜你喜欢|其他职位/)[0];
      if (!matchesCohort(req,document.title+"\n"+main)) return done("cohort");
    }
    const existing = reopen(candidates[0]);
    // Check again synchronously with the click. A refresh can briefly render
    // the original "立即沟通" button while loading the saved contact state.
    if (req.require_reopen && (!existing ||
        !/^(继续沟通|继续聊)$/.test(candidates[0].innerText.replace(/\s/g,"")) ||
        Array.from(document.querySelectorAll("#chat-input,textarea.input-area")).some(isElementVisible)))
      return done("loading");
    if (!req.click) return {...done("ready"),reopen:existing};
    if (req.platform !== "boss") return done("review");
    candidates[0].click();
    return {...done("clicked"),reopen:existing};
  }

  function handleQuerySelector(req) {
    if (req.watch_quota && communicationLimitVisible()) return {ok:true,found:false,quota:true};
    const found = findBySelector(req.selector, req.text_contains || "", req.require_visible !== false);
    if (!found) {
      return { ok: true, found: false, url: location.href, title: document.title };
    }

    if (req.action === "click") {
      if (inactive(found.el)) return {ok:true,found:false};
      found.el.scrollIntoView({ behavior: "smooth", block: "center" });
      found.el.focus();
      found.el.click();
    } else if (req.action === "type") {
      setElementText(found.el, req.text || "");
    }

    return {
      ok: true,
      found: true,
      text: found.text.slice(0, 80),
      url: location.href,
      title: document.title
    };
  }

  /**
   * 动作 8：在页面顶部显示/移除醒目的验证提醒横幅
   * 当流程检测到预期元素缺失（判定为风控验证）时调用，验证通过后自动移除
   */
  function handleBanner(show = true, message = "检测到风控验证或页面异常，请手动完成验证，完成后脚本会自动继续。") {
    const BANNER_ID = "__mini_agent_alert_banner__";
    const existing = document.getElementById(BANNER_ID);
    if (!show) {
      if (existing) existing.remove();
      return { ok: true };
    }
    if (existing) {
      existing.textContent = message;
      return { ok: true };
    }
    const bar = document.createElement("div");
    bar.id = BANNER_ID;
    bar.textContent = message;
    Object.assign(bar.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "100%",
      padding: "12px 16px",
      background: "#dc2626",
      color: "#ffffff",
      fontSize: "15px",
      fontWeight: "700",
      textAlign: "center",
      zIndex: "2147483647",
      boxShadow: "0 2px 10px rgba(0,0,0,0.35)"
    });
    document.documentElement.appendChild(bar);
    return { ok: true };
  }

  /**
   * 跨平台登录拦截 / 风控验证检测：
   * - kind: "login" 表示需要重新登录（登录页跳转、猎聘 .ant-modal / 51job / 智联 / 牛客 / 实习僧登录弹窗、顶栏未登录按钮）
   * - kind: "risk"  表示出现滑块/图形验证码/安全检查
   * 用于区分“页面正常但岗位已下线/无投递按钮（跳过并保留）”与“需要人工登录/验证（置顶提醒并等待恢复）”。
   */
  function handleCheckRiskChallenge(checkHeaderLogin = false) {
    const href = location.href || "";
    const title = document.title || "";

    // 1. 明确的登录页 URL 跳转（本版只运行 BOSS 直聘）
    if (/\/login|\/signin|\/passport/i.test(href)) {
      return {
        ok: true,
        is_challenge: true,
        kind: "login",
        reason: `页面已跳转至登录页: ${href.slice(0, 80)}`
      };
    }

    // 2. 明确的风控验证页 URL 跳转
    if (/\/verify|\/captcha|\/slider|sec\.zhipin\.com|verify-slider/i.test(href)) {
      return {
        ok: true,
        is_challenge: true,
        kind: "risk",
        reason: `页面已跳转至验证地址: ${href.slice(0, 80)}`
      };
    }

    // 3. 页面标题检测
    if (/滑动验证|访问验证|安全验证|人机验证|行为验证|安全检查|验证页面/.test(title)) {
      return { ok: true, is_challenge: true, kind: "risk", reason: `页面标题显示验证提示: ${title}` };
    }
    if (/请先登录|请登录|用户登录|账号登录|登录-/.test(title)) {
      return { ok: true, is_challenge: true, kind: "login", reason: `页面标题显示需要登录: ${title}` };
    }

    const h1 = document.querySelector("h1");
    if (h1 && isElementVisible(h1)) {
      const h1t = (h1.innerText || "").trim();
      if (/访问验证|安全验证|滑动验证|人机验证|安全检查/.test(h1t)) {
        return { ok: true, is_challenge: true, kind: "risk", reason: `页面主标题提示: ${h1t}` };
      }
    }

    // 4. 检测常见验证码/滑块组件
    const riskWidgets = [
      ".geetest_panel",
      ".geetest_popup_box",
      ".nc_wrapper",
      ".nc-container",
      "#nc_1_n1z",
      ".tcaptcha-transform",
      ".verify-slider",
      ".captcha-verify-container",
      "iframe[src*='captcha']",
      "iframe[src*='verify']",
      "iframe[src*='tcaptcha']"
    ];
    for (const sel of riskWidgets) {
      const el = document.querySelector(sel);
      if (el && isElementVisible(el)) {
        return { ok: true, is_challenge: true, kind: "risk", reason: `检测到风控验证组件 (${sel})` };
      }
    }

    // 5. 只认明确的登录弹窗容器和登录专用文案。
    //    不再匹配 [role=dialog] / [class*=verify] / .ant-modal 这类宽泛选择器：
    //    BOSS 自己的提示弹窗会被误判成风控，把本可跳过的岗位升级成整批停止。
    const loginWidgets = [
      ".zp-passport-widget",
      "[class*='login-modal']",
      "[class*='login-dialog']",
      "[class*='login-box']",
      "[class*='login-pop']",
      "[class*='passport-modal']"
    ];
    const loginTextRe =
      /短信登录|密码登录|扫码登录|验证码登录|手机号登录|微信扫码登录|立即登录|请先登录|重新登录|登录\/注册|注册\/登录|获取验证码|手机验证码/;
    const riskTextRe = /滑动完成验证|拖动滑块|点击完成验证|请完成安全验证|人机验证|访问验证/;

    for (const sel of loginWidgets) {
      const nodes = document.querySelectorAll(sel);
      for (const m of nodes) {
        if (!isElementVisible(m)) continue;
        const t = (m.innerText || "").replace(/\s+/g, " ").trim();
        if (t.length === 0 || t.length > 600) continue;
        if (riskTextRe.test(t)) {
          return { ok: true, is_challenge: true, kind: "risk", reason: `检测到验证弹窗: ${t.slice(0, 60)}` };
        }
        if (loginTextRe.test(t)) {
          return { ok: true, is_challenge: true, kind: "login", reason: `检测到登录弹窗: ${t.slice(0, 60)}` };
        }
      }
    }

    // 6. 顶栏未登录态检测（按需开启，避免误判已登录页面）
    if (checkHeaderLogin) {
      const headerEls = document.querySelectorAll(
        "header a, header button, [class*='header'] a, [class*='header'] button, [class*='topbar'] a, #header-quick-menu-login, a[href*='login']"
      );
      for (const el of headerEls) {
        if (!isElementVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        // 仅检查页面顶部导航区（y < 140px）的显式登录/注册入口
        if (rect.top < 0 || rect.top > 140) continue;
        const t = (el.innerText || "").replace(/\s+/g, "").trim();
        if (/^(登录|登录\/注册|注册\/登录|立即登录|请登录|求职者登录)$/.test(t)) {
          return {
            ok: true,
            is_challenge: true,
            kind: "login",
            reason: `页面顶栏显示未登录入口「${t}」`
          };
        }
      }
    }

    return { ok: true, is_challenge: false, kind: "", reason: "" };
  }

  // 注册消息监听器：支持同步指令与异步指令（collect_jobs）
  chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
    if (req.cmd === "boss_verify_popup") {
      try { sendResponse(verifyFirstPopup(req)); }
      catch { sendResponse(failChat("无法验证首次沟通弹窗")); }
      return false;
    }
    if (req.cmd === "boss_prepare") {
      if (location.hostname !== "www.zhipin.com") {
        sendResponse(failChat("当前页面不是 BOSS 直聘，已取消核对"));
        return false;
      }
      prepareChat(req).then(sendResponse).catch(()=>sendResponse(failChat("聊天页面状态异常，请手动核对")));
      return true;
    }
    if (req.cmd === "check_job") {
      try { sendResponse(checkJob(req)); }
      catch { sendResponse({ok:false,status:"review"}); }
      return false;
    }
    if(req.cmd==="start_search"){
      const risk=handleCheckRiskChallenge();
      if(risk.is_challenge){sendResponse({ok:false,error:"请先登录或完成验证"});return false;}
      const input=document.querySelector('.job-search-form input,.search-input-box input,input.ipt-search,input[name="query"],.search-input input,.search-form input[type="text"],input[placeholder*="搜索职位"],input[placeholder*="搜索岗位"],input[placeholder*="职位、公司"]');
      const button=document.querySelector(".search-box .btn-search,.search-form .btn-search,button.btn-search,.search-btn,.search-button,.search-box button[type=submit]");
      if(!input || !button || !isElementVisible(input) || !isElementVisible(button)){
        sendResponse({ok:true,fallback:true});return false;
      }
      const clear=document.querySelector(".c-filter-condition .clear-search-btn");
      if(clear && isElementVisible(clear) && document.querySelector(".c-filter-condition li.active,.c-filter-condition li.selected"))clear.click();
      setElementText(input,req.keyword);
      sendResponse({ok:true});
      setTimeout(()=>{if(input.value.trim()===req.keyword && button.isConnected) button.click()},150);
      return false;
    }
    if(req.cmd==="boss_sidebar"){
      (async()=>{
        const started=performance.now();
        for(let i=0;i<12;i++){
          if(location.pathname!==req.path || handleCheckRiskChallenge().is_challenge)
            return {stop:true,error:"详情页跳转或要求验证"};
          const facts=globalThis.bossCollector.sidebar(document);
          // A dynamically mounted sidebar can appear after document_idle.
          if (facts.absent && document.readyState==="complete" &&
              /客户公司[：:]/.test(document.body.innerText)) {
            return {...facts,undisclosed:true,error:"猎头岗位未展示客户公司信息"};
          }
          const elapsed=performance.now()-started;
          if ((facts.size && facts.funding_known) || i===11 ||
              elapsed >= (facts.absent ? 2000 : 700)) return facts;
          await sleep(180);
        }
      })().then(sendResponse).catch(()=>sendResponse({error:"右栏解析失败"}));
      return true;
    }
    if(req.cmd==="boss_company_facts"){
      (async()=>{
        // 补查阶段允许读取本次搜索之外、但已入库的岗位地址。
        if(!req.loose && !globalThis.bossCollector.owns(req.group,req.url))return {stop:true,error:"岗位不属于本次搜索"};
        const url=new URL(req.url);
        const response=await fetch(url,{mode:"same-origin",redirect:"manual",signal:AbortSignal.timeout(6000)});
        if(response.status===404)return {error:"岗位已下架"};
        if([401,403,429].includes(response.status))return {stop:true,error:"详情访问受限 "+response.status};
        if(!response.ok){
          // 详情请求被跳转或受限时，改用后台标签页渲染一次；仍拿不到才算受限。
          const fallback=await chrome.runtime.sendMessage({internal:"company_sidebar",url:url.href})
            .catch(()=>({error:"右栏加载失败"}));
          if(fallback?.stop)return {stop:true,error:fallback.error||"详情请求跳转或受限 "+response.status};
          if (fallback?.size || fallback?.funding_known)
            return {size:fallback.size||"", funding:fallback.funding_known?fallback.funding:""};
          if (fallback?.undisclosed || fallback?.absent===false)
            return {undisclosed:true,error:fallback.error||"详情页未展示公司人数及融资"};
          return {stop:true,error:"详情请求跳转或受限 "+response.status};
        }
        const template=document.createElement("template");
        template.innerHTML=await response.text();
        const root=template.content;
        if(/安全验证|访问异常|请先登录/.test(root.querySelector("title")?.textContent||""))
          return {stop:true,error:"详情页要求验证"};
        const facts=globalThis.bossCollector.sidebar(root);
        if(facts.size && facts.funding_known)return {size:facts.size,funding:facts.funding};
        const rendered=await chrome.runtime.sendMessage({internal:"company_sidebar",url:url.href})
          .catch(()=>({error:"右栏加载失败"}));
        if(rendered?.stop)return {stop:true,error:rendered.error||"详情页要求验证"};
        const size=rendered?.size||facts.size;
        const funding=rendered?.funding_known?rendered.funding:(facts.funding_known?facts.funding:"");
        if(size && funding)return {size,funding};
        if (!size && !funding) return {undisclosed:!!rendered?.undisclosed,error:rendered?.error || facts.error || "公司信息未加载"};
        return {size,funding,error:rendered?.error};
      })().then(sendResponse).catch(e=>sendResponse({error:e.name==="TimeoutError"?"详情请求超时":"详情请求失败"}));
      return true;
    }
    if (req.cmd === "collect_jobs") {
      globalThis.bossCollector.run(req,{setElementText,decodeBossSalary,handleCheckRiskChallenge,classifyGraduation})
        .then(r=>sendResponse({...r, ext_version: extVersion()}))
        .catch(e=>sendResponse({ok:false,code:classifyCollectError(String(e)),error:String(e)}));
      return true;
    }
    try {
      if (req.cmd === "observe") {
        sendResponse(handleObserve(req.limit ?? 200));
      } else if (req.cmd === "snapshot") {
        sendResponse(handleSnapshot(req.limit ?? 200));
      } else if (req.cmd === "click") {
        sendResponse(handleClick(req.ref));
      } else if (req.cmd === "type") {
        sendResponse(handleType(req.ref, req.text || ""));
      } else if (req.cmd === "read") {
        sendResponse(handleRead(req.max_chars || 1500));
      } else if (req.cmd === "scroll") {
        sendResponse(handleScroll(req.direction || "down", req.pixels || 600));
      } else if (req.cmd === "query_selector") {
        sendResponse(handleQuerySelector(req));
      } else if (req.cmd === "banner") {
        sendResponse(handleBanner(req.show !== false, req.message));
      } else if (req.cmd === "check_risk_challenge") {
        sendResponse(handleCheckRiskChallenge(Boolean(req.check_header_login)));
      } else {
        sendResponse({ ok: false, error: `未知指令: ${req.cmd}` });
      }
    } catch (err) {
      sendResponse({ ok: false, error: `页面执行出错: ${err?.message || err}` });
    }
    return true;
  });
})();
