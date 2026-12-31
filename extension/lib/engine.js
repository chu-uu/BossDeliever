// 浏览器扩展后台引擎：移植自 src/worker.rs / main.rs，使用 IndexedDB 与 chrome.* API 运行
(() => {
  "use strict";
  const C = globalThis.BossConfig;
  const S = globalThis.BossStore;
  const PLATFORM = "boss";


  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  const status = {
    phase: "idle",
    running: false,
    paused: false,
    waiting_verification: false,
    verification_msg: "",
    queue_total: 0,
    delivered_total: 0,
    delivered_today: 0,
    daily_limit: 150,
    session_success: 0,
    current_task: "",
    city_progress: [],
    platform_tasks: [],
  };
  let logs = [];
  let stopFlag = false;
  let pauseFlag = false;
  let skipOnError = true;
  let manualResolved = false;
  // { tabId, cursorKey, group }
  let searchPosition = null;

  function nowTime() {
    const d = new Date();
    const p = n => String(n).padStart(2, "0");
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function secondsSince(from) {
    return ((Date.now() - from) / 1000).toFixed(1);
  }

  function statusCopy() {
    return JSON.parse(JSON.stringify(status));
  }

  async function pushLog(level, text) {
    const entry = { time: nowTime(), level: String(level || "info"), text: String(text ?? "") };
    logs.push(entry);
    if (logs.length > 400) logs = logs.slice(-400);
  }

  function pushPlatformLog(platform, multiMode, level, text) {
    if (multiMode) return pushLog(level, `[${C.platformLabel(platform)}] ${text}`);
    return pushLog(level, text);
  }

  async function setPhase(phase, currentTask) {
    status.phase = phase;
    status.running = phase !== "idle";
    status.paused = phase === "paused";
    status.current_task = String(currentTask ?? "");
    if (phase !== "waiting_verification") {
      status.waiting_verification = false;
      status.verification_msg = "";
    }
  }

  async function refreshCountsFor(platform) {
    const p = C.normalizePlatform(platform);
    const cfg = await S.loadConfig();
    const stats = await S.countStats(p);
    status.queue_total = stats.pending;
    status.delivered_total = stats.delivered;
    status.delivered_today = stats.today;
    status.daily_limit = cfg.daily_limit;
    const task = status.platform_tasks.find(t => t.platform === p);
    if (task) task.pending_count = stats.pending;
  }

  async function refreshCounts() {
    const cfg = await S.loadConfig();
    await refreshCountsFor(cfg.platform);
  }

  async function initPlatformTasks(platforms) {
    const list = [];
    for (const p of platforms) {
      const stats = await S.countStats(p);
      list.push({
        platform: C.normalizePlatform(p),
        label: C.platformLabel(p),
        phase: "pending",
        detail: "准备启动...",
        collected_new: 0,
        delivered_ok: 0,
        pending_count: stats.pending,
      });
    }
    status.platform_tasks = list;
  }

  async function updatePlatformTask(platform, phase, detail) {
    const p = C.normalizePlatform(platform);
    const item = status.platform_tasks.find(t => t.platform === p);
    if (item) {
      item.phase = phase;
      item.detail = String(detail ?? "");
      item.pending_count = status.queue_total;
    }
  }

  async function addPlatformCollected(delta) {
    const item = status.platform_tasks.find(t => t.platform === PLATFORM);
    if (item) {
      item.collected_new += delta;
      item.pending_count = status.queue_total;
    }
  }

  async function addPlatformDelivered(delta) {
    const item = status.platform_tasks.find(t => t.platform === PLATFORM);
    if (item) {
      item.delivered_ok += delta;
      item.pending_count = status.queue_total;
    }
  }

  function requestStop() {
    stopFlag = true;
    pauseFlag = false;
  }

  function replyCode(v) {
    return v && typeof v.code === "string" ? v.code : "";
  }

  function isChallengeReply(v) {
    const code = replyCode(v);
    if (code) return code === "CHALLENGE";
    const reason = String(v?.error || "");
    return reason.includes("登录失效") || reason.includes("手动验证") || reason.includes("要求登录");
  }

  function isStalledReply(v) {
    return replyCode(v) === "STALLED";
  }

  async function call(cmd, params = {}, timeoutSecs = 20) {
    return new Promise(resolve => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, error: `指令 ${cmd} 等待超过 ${timeoutSecs} 秒无响应` });
      }, Math.max(1, timeoutSecs) * 1000);
      chrome.runtime.sendMessage({ type: "browser_cmd", ...params, cmd })
        .then(result => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result ?? { ok: false, error: "扩展后台无响应" });
        })
        .catch(err => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, error: String(err?.message || err) });
        });
    });
  }

  async function waitIfPaused(reason) {
    if (!pauseFlag) return !stopFlag;
    const prevPhase = status.phase;
    const prevTask = status.current_task;
    status.phase = "paused";
    status.paused = true;
    await pushLog("warn", reason || "任务已暂停，已保存当前进度。");
    while (pauseFlag && !stopFlag) await sleep(300);
    if (stopFlag) return false;
    status.phase = prevPhase === "paused" ? "delivering" : prevPhase;
    status.paused = false;
    status.current_task = prevTask;
    await pushLog("info", "任务已继续执行。");
    return true;
  }

  async function closeSearchPosition() {
    const saved = searchPosition;
    searchPosition = null;
    if (saved) await call("close_tab", { tab_id: saved.tabId }, 1);
  }

  // ============================================================
  // 采集
  // ============================================================

  async function writeCompanyFacts(platform, company, url, facts) {
    if (facts.stop === true) {
      throw new Error(facts.error || "详情请求受限");
    }
    const reason = typeof facts.error === "string" ? facts.error : "";
    let size = typeof facts.size === "string" ? facts.size : "";
    let funding = typeof facts.funding === "string" ? facts.funding : "";
    if (reason) await pushLog("warn", `${company} · ${reason}`);
    if (!size || size==="未说明") size="";
    if (!funding || funding==="未说明") funding="";
    if (!size && !funding) {
      if (facts.undisclosed) await S.updateCompanyFacts(platform,url,"","");
      return null;
    }
    const updated = await S.updateCompanyFacts(platform, url, size, funding);
    if (!updated) return null;
    return { unknown: !updated.size || !updated.funding, ...updated };
  }

  async function collectAllKeywords(cfg, insertedIds = new Set()) {
    const info = await call("ext_info", {}, 6);
    if (!info.ok || !info.ext_version) throw Error("无法从扩展后台读取版本，未启动采集");
    const expectedVersion = info.ext_version;
    const platform = PLATFORM;
    const keywords = C.splitKeywords(cfg.keywords);
    if (!keywords.length) throw new Error("请至少填写一个岗位搜索关键词");
    const cities = C.effectiveCities(platform, cfg);
    if (cfg.graduation_year) {
      await pushLog("info", `只跳过明确限定在 ${cfg.graduation_year} 届之前的岗位。未注明届别的岗位会保留。`);
    }
    const perKw = Math.max(1, Number(cfg.per_keyword_count) || 1);
    const openActive = true;
    let retained = searchPosition;
    searchPosition = null;
    let position = null;
    let searchTabId = null;
    let sessionNewTotal = 0;
    status.city_progress = [];

    let conditions = JSON.parse(JSON.stringify(cfg.boss_filters || {}));
    if (conditions && typeof conditions === "object") {
      for (const key of ["resume", "continue_search", "presets", "days", "priority", "exact"]) {
        delete conditions[key];
      }
    }
    const matchTitles = C.requiresTitleKeyword(cfg);
    const resume = !(cfg.boss_filters && cfg.boss_filters.continue_search === false);
    const graduationYear = cfg.graduation_year ?? null;

    try {
      for (let cityIdx = 0; cityIdx < cities.length; cityIdx++) {
        if (!(await waitIfPaused())) break;
        const cityCode = cities[cityIdx];
        const cityName = C.cityDisplayName(platform, cfg, cityCode);
        await pushLog("info", `开始采集「${cityName}」的岗位`);
        status.city_progress.push({
          city_code: cityCode,
          city_name: cityName,
          done: false,
          total_after_city: sessionNewTotal,
          keywords: [],
        });

        for (const kw of keywords) {
          if (!(await waitIfPaused())) break;
          const queries = C.searchQueries(kw, matchTitles);
          let newCount = 0;
          let groupFailed = false;

          const searches = queries.map(query => ({query, filters:conditions}));
          for (const {query, filters, subset} of searches) {
            if (subset && !stopFlag && newCount < perKw)
              await pushLog("info", `保持 ${cityName} · ${kw}，按工作经验「${subset}」补搜，还差 ${perKw-newCount} 个`);
            if (!(await waitIfPaused()) || newCount >= perKw) break;
            if (query !== kw) {
              await pushLog("info", `${cityName} · ${kw} 还差 ${perKw - newCount} 个，保留原筛选补搜「${query}」`);
            }
            const searchUrl = C.buildSearchUrl(platform, cfg, cityCode, query);
            const matchMode = queries.length > 1 ? ["agent-v3", kw] : (matchTitles ? "all-terms-v2" : false);
            const cursorKey = "boss-search-cursor:" + JSON.stringify([searchUrl, filters, graduationYear, matchMode]);
            const cursor = await S.searchCursor(cursorKey);
            if (!resume) { cursor.seen = []; cursor.pending = []; }
            const seenSet = new Set(cursor.seen);
            let cached = cursor.pending;
            cursor.pending = [];

            if (cached.length) {
              const added = await S.storeBatch(platform, cached, perKw - newCount, conditions, { key: cursorKey, cursor, insertedIds });
              newCount += added;
              sessionNewTotal += added;
              await addPlatformCollected(added);
              await pushLog("info", `${cityName} · ${kw} 优先处理上次候选，新增 ${newCount}/${perKw}，余 ${cursor.pending.length} 个`);
              if (newCount >= perKw) break;
            }

            const detail = `采集中「${cityName}」- 关键词「${kw}」`;
            await updatePlatformTask(platform, "collecting", detail);
            await setPhase("collecting", detail);

            const groupStart = Date.now();
            const landing = C.buildSearchUrl(platform, cfg, cityCode, "");
            let resumeGroup = null;
            if (resume && retained && retained.cursorKey === cursorKey) {
              const saved = retained;
              retained = null;
              if (searchTabId != null) await call("close_tab", { tab_id: searchTabId }, 5);
              searchTabId = saved.tabId;
              resumeGroup = saved.group;
            } else if (!resume && searchTabId == null && retained) {
              searchTabId = retained.tabId;
              retained = null;
            }
            position = null;

            let tabId;
            if (searchTabId != null && resumeGroup != null) {
              tabId = searchTabId;
            } else if (searchTabId == null) {
              const res = await call("open_tab", { url: landing, search: true, active: openActive }, 20);
              if (!res.ok) throw new Error("打开搜索标签页失败: " + (res.error || "未知错误"));
              tabId = res.tab_id || 0;
              searchTabId = tabId;
            } else {
              const tid = searchTabId;
              const res = await call("goto", { tab_id: tid, url: landing }, 20);
              if (!res.ok) {
                const reopen = await call("open_tab", { url: landing, search: true, active: openActive }, 20);
                if (!reopen.ok) throw new Error("重新打开搜索标签页失败");
                tabId = reopen.tab_id || 0;
                searchTabId = tabId;
              } else {
                tabId = tid;
              }
            }

            if (resumeGroup != null) {
              await pushLog("info", `${cityName} · ${kw} 尝试从上次搜索位置继续，已保存 ${cursor.seen.length} 个处理结果`);
            } else {
              const native = await call("start_search", { tab_id: tabId, keyword: query, url: searchUrl }, 25);
              if (native.ok !== true) throw new Error("搜索启动失败：" + (native.error || "扩展未响应"));
              if (native.fallback === true) await pushLog("info", "已切换至搜索链接，将核对关键词和城市后采集");
            }

            const group = `${tabId}-${Date.now() * 1000 + Math.floor(Math.random() * 1000)}`;
            let scanned = 0;
            let history = 0;
            let rejected = 0;
            const start = Date.now();
            const expected = {};
            for (const pair of (searchUrl.split("?")[1] || "").split("&")) {
              if (!pair) continue;
              const eq = pair.indexOf("=");
              if (eq < 0) continue;
              const k = pair.slice(0, eq);
              if (k === "city" || k === "query") continue;
              try { expected[k] = decodeURIComponent(pair.slice(eq + 1)); } catch { expected[k] = pair.slice(eq + 1); }
            }
            let resultsExhausted = false;
            let stallRecoveries = 0;
            let hardReloadDone = false;
            let inlineRetry = false;
            let lastSeenTotal = cursor.seen.length;
            const MAX_GROUP_STALL_RECOVERIES = 2;
            const rejectBreakdown = {};
            const rejectSamples = [];

            for (let seq = 0; seq < 1000; seq++) {
              if (!(await waitIfPaused())) break;
              const request = {
                tab_id: tabId,
                platform,
                keyword: query,
                city: cityCode,
                city_name: cityName,
                graduation_year: graduationYear,
                filters,
                group,
                batch: seq,
                expected,
              };
              if (seq === 0 && (cursor.seen.length || resumeGroup != null)) {
                request.restore = [...cursor.seen];
                if (resumeGroup != null) request.resume_group = resumeGroup;
              }

              let res;
              for (;;) {
                const response = await call("collect_jobs", request, 90);
                if (response.ok === true) { res = response; break; }
                if (stopFlag) { res = response; break; }
                const reason = response.error || "扩展无响应";
                if (isChallengeReply(response)) {
                  pauseFlag = true;
                  await pushLog("warn", `${reason}，请在 BOSS 完成验证后点击继续，已保存 ${newCount}/${perKw}`);
                  if (!(await waitIfPaused())) { res = response; break; }
                  inlineRetry = false;
                  continue;
                }
                if (isStalledReply(response) && !inlineRetry && response.retry_here === true) {
                  inlineRetry = true;
                  request.resume_group = group;
                  request.restore = [...cursor.seen];
                  await pushLog("warn", `${reason}。保留当前搜索位置再试一次。`);
                  continue;
                }
                // A fully traversed, quiet footer can repeat the same ranked list.
                // Split only within the original experience selection, never on a timeout or challenge.
                if (isStalledReply(response) && response.retry_here === false &&
                    response.matchedIds >= 300 && cursor.seen.length >= 300) {
                  const groups = conditions.experience?.length ? conditions.experience :
                    ["1-3年","3-5年","经验不限","5-10年","应届生","在校生","1年以内","10年以上"];
                  if (!subset && groups.length > 1) {
                    for (const name of groups) searches.push({query, subset:name, filters:{...conditions,experience:[name]}});
                  }
                  if (subset || groups.length > 1) {
                    resultsExhausted=true;
                    position=null;
                    await pushLog("info", `已核对列表 ${response.matchedIds} 条，页底无新增，切换至下一组原生筛选。`);
                    break;
                  }
                }
                const stallLike = isStalledReply(response) || replyCode(response) === "STALE";
                if (stallLike) {
                  if (stallRecoveries >= MAX_GROUP_STALL_RECOVERIES) { res = response; break; }
                  stallRecoveries++;
                } else {
                  if (hardReloadDone) { res = response; break; }
                  hardReloadDone = true;
                }
                inlineRetry = false;
                delete request.resume_group;
                request.restore = [...cursor.seen];
                request.batch = seq;
                await pushLog("warn", `${reason}。重新打开搜索页继续，跳过已处理 ${cursor.seen.length} 个（第 ${stallRecoveries}/${MAX_GROUP_STALL_RECOVERIES} 次无进展恢复）`);
                const nav = await call("goto", { tab_id: tabId, url: searchUrl }, 25);
                if (nav.ok !== true) {
                  const opened = await call("open_tab", { url: searchUrl, search: true, active: openActive }, 20);
                  if (!(opened.ok === true && opened.tab_id)) { res = response; break; }
                  tabId = opened.tab_id;
                  searchTabId = tabId;
                  request.tab_id = tabId;
                }
              }

              if (resultsExhausted) break;
              if (res.ok !== true) {
                if (stopFlag) break;
                const reason = res.error || "扩展无响应";
                if (isChallengeReply(res)) throw new Error(`「${kw}」${reason}`);
                if (isStalledReply(res) || replyCode(res) === "STALE") {
                  const detail = Object.entries(rejectBreakdown).map(([k, v]) => `${k} ${v}`).join("、");
                  await pushLog("warn", `${cityName} · ${kw} 已保存 ${newCount}/${perKw}，${reason}。连续重开 ${stallRecoveries} 次仍未加载出新岗位，本组先结束，进度和去重记录已保留，可稍后或放宽筛选后续采。${detail ? `本轮不符分布：${detail}。` : ""}`);
                  groupFailed = true;
                } else {
                  await pushLog("error", `${cityName} · ${kw} 已保存 ${newCount}/${perKw}，${reason}。本组已停止，已入库岗位和去重记录保留，可勾选续采重试。`);
                  groupFailed = true;
                }
                break;
              }

              if (res.group !== group || res.batch !== seq || res.ext_version !== expectedVersion ||
                  res.filtered_year !== graduationYear || !Array.isArray(res.jobs)) {
                throw new Error(`搜索响应校验失败：组匹配 ${res.group===group}，批次 ${res.batch}/${seq}，页面/后台版本 ${res.ext_version}/${expectedVersion}，届别 ${res.filtered_year}/${graduationYear}，岗位数组 ${Array.isArray(res.jobs)}`);
              }

              position = { tabId, cursorKey, group };
              if (!res.end && !res.jobs.length && res.processed?.length===0 && cursor.seen.length) {
                await pushLog("info", "正在恢复列表位置，已识别历史岗位 "+res.matchedIds+" 个");
                inlineRetry=false;
                continue;
              }
              const batch = [];
              let titleRejected = 0;
              for (const item of res.jobs) {
                if (!item || typeof item.url !== "string") continue;
                const rawSalary = typeof item.salary === "string" ? item.salary : "";
                const rawTitle = typeof item.title === "string" ? item.title : "";
                const title = C.cleanBossTitle(rawTitle);
                if (matchTitles && !C.matchesTitleKeyword(title, kw)) {
                  titleRejected++;
                  rejectBreakdown["标题不匹配"] = (rejectBreakdown["标题不匹配"] || 0) + 1;
                  if (rejectSamples.length < 20) rejectSamples.push([title.slice(0, 40), "标题"]);
                  continue;
                }
                batch.push({
                  meta: item.meta && typeof item.meta === "object" ? item.meta : {},
                  cohort_hint: typeof item.cohort_hint === "string" ? item.cohort_hint : "",
                  url: item.url,
                  title: title || "(未命名岗位)",
                  company: typeof item.company === "string" ? item.company : "",
                  salary: C.decodeBossSalary(rawSalary),
                  area: typeof item.area === "string" ? item.area : "",
                  city_code: cityCode,
                  keyword: kw,
                });
              }

              const recoveredThisBatch = stallRecoveries > 0 || inlineRetry;
              if (Array.isArray(res.processed)) {
                for (const p of res.processed) {
                  if (typeof p === "string" && !seenSet.has(p)) {
                    seenSet.add(p);
                    cursor.seen.push(p);
                  }
                }
              }
              if (cursor.seen.length > lastSeenTotal) { stallRecoveries = 0; hardReloadDone = false; }
              lastSeenTotal = cursor.seen.length;
              inlineRetry = false;
              if (recoveredThisBatch) {
                await pushLog("info", `已恢复并核对原生筛选 ${JSON.stringify(res.native ?? null)}`);
              }
              if (seq === 0) {
                await pushLog("info", `${cityName} · ${kw} 原生筛选 ${JSON.stringify(res.native ?? null)}，首批 ${secondsSince(start)} 秒`);
              }
              if (res.rejected && typeof res.rejected === "object") {
                for (const [k, v] of Object.entries(res.rejected)) {
                  const n = Number(v) || 0;
                  if (n > 0) rejectBreakdown[k] = (rejectBreakdown[k] || 0) + n;
                }
              }
              if (Array.isArray(res.rejectedSamples)) {
                for (const sample of res.rejectedSamples) {
                  if (rejectSamples.length >= 20) break;
                  const t = String(sample?.title || "").slice(0, 40);
                  const reason = String(sample?.reason || "不符");
                  if (t) rejectSamples.push([t, reason]);
                }
              }
              const resRejectedTotal = Object.values(res.rejected && typeof res.rejected === "object" ? res.rejected : {})
                .reduce((sum, v) => sum + (Number(v) || 0), 0);
              const excluded = resRejectedTotal + titleRejected;
              scanned += batch.length + excluded;
              rejected += excluded;

              const count = batch.length;
              const unseen = await S.unseen(batch);
              history += count - unseen.length;
              const fresh = [...cursor.pending, ...unseen];
              cursor.pending = [];
              const freshCount = fresh.length;
              const remaining = perKw - newCount;

              // Commit the jobs and cursor together before any optional enrichment.
              const limit = stopFlag ? 0 : remaining;
              const added = await S.storeBatch(platform, fresh, limit, conditions, { key: cursorKey, cursor, insertedIds });
              const overflow = cursor.pending.length;
              const consumed = freshCount - overflow;
              history += consumed - added;
              newCount += added;
              sessionNewTotal += added;
              await addPlatformCollected(added);
              await refreshCountsFor(platform);

              const matched = Number(res.matchedIds) || 0;
              const visible = Number(res.visibleIds) || 0;
              const pageState = typeof res.visibility === "string" ? res.visibility : "结束";
              const moves = Number(res.moves) || 0;
              const clicks = Number(res.clicks) || 0;
              const throttled = Number(res.throttled) || 0;
              const wakes = Number(res.wakes) || 0;
              const container = typeof res.container === "string" ? res.container : "";
              const progress = `${cityName} · ${kw} 新增 ${newCount}/${perKw}，扫描 ${scanned}，列表识别 ${matched}/${visible}，历史或受限 ${history}，已保存候选 ${overflow}，不符 ${rejected}，页面 ${pageState}，滚动 ${moves} 次，翻页点击 ${clicks} 次，后台限速 ${throttled} 次，唤醒 ${wakes} 次，滚动容器 ${container}，采集 ${secondsSince(start)} 秒，整组 ${secondsSince(groupStart)} 秒`;
              await setPhase("collecting", progress);
              await pushLog("info", progress);

              if (newCount >= perKw) {
                await pushLog("ok", "已达到本组新增目标");
                break;
              }
              if (typeof res.end === "string" && res.end) {
                if (res.end.includes("超时")) {
                  await pushLog("error", `${cityName} · ${kw} 已保存 ${newCount}/${perKw}，${res.end}。本组已停止，已入库岗位和去重记录保留，可勾选续采重试。`);
                  groupFailed = true;
                  break;
                }
                if (res.footer_stable !== true) position = null;
                resultsExhausted = true;
                await pushLog("info", `${cityName} · ${query} ${res.end}。该列表已识别 ${matched} 个岗位，本轮筛查 ${scanned} 个，其中不符 ${rejected} 个、历史或受限 ${history} 个。本组累计新增 ${newCount}/${perKw}。`);
                break;
              }
              if (seq === 999) throw new Error("达到1000批扫描保护上限");
            }

            if (!stopFlag && rejected > 0) {
              const detail = Object.entries(rejectBreakdown).map(([k, v]) => `${k} ${v}`).join("、");
              const samples = rejectSamples.slice(0, 5).map(([title, reason]) => `「${title}」${reason}`).join("；");
              const titleN = (rejectBreakdown["标题不匹配"] || 0) + (rejectBreakdown["标题"] || 0);
              const hint = titleN > 0 && titleN * 2 >= rejected
                ? "多数岗位卡在标题关键词匹配：可在控制台关闭“标题须包含全部关键词片段”，或补充“AI应用开发/大模型/智能体”等近义词后重试。"
                : "";
              await pushLog("info", `${cityName} · ${query} 本轮不符 ${rejected} 个（${detail}）。样例：${samples}。${hint}`);
            }

            await call("search_restore", { tab_id: tabId }, 8);
            if (groupFailed || !resultsExhausted || newCount >= perKw) break;
          }

          if (!groupFailed && !stopFlag && newCount < perKw) {
            await pushLog("warn", `${cityName} · ${kw} 可用搜索词已查完，新增 ${newCount}/${perKw}，仍缺 ${perKw - newCount} 个`);
          }
          const cp = status.city_progress.find(c => c.city_code === cityCode);
          if (cp) {
            cp.keywords.push({ keyword: kw, new_count: newCount, done: true });
            cp.total_after_city = sessionNewTotal;
          }
          await pushPlatformLog(platform, false, groupFailed ? "warn" : "ok",
            groupFailed
              ? `- 关键词「${kw}」，本组未完成，已保存${newCount}个新岗位（进度和去重记录已保留）`
              : `- 关键词「${kw}」，搜索到${newCount}个新岗位`);
        }

        if (stopFlag) break;
        const cp = status.city_progress.find(c => c.city_code === cityCode);
        if (cp) { cp.done = true; cp.total_after_city = sessionNewTotal; }
        await pushLog("info", `${cityName}的岗位搜索完毕，目前累计${sessionNewTotal}个。`);
      }
    } finally {
      let saved = position && position.tabId === searchTabId ? position : null;
      if (!saved && searchTabId != null) {
        await call("close_tab", { tab_id: searchTabId }, 5);
      }
      if (retained) {
        if (saved) await call("close_tab", { tab_id: retained.tabId }, 5);
        else saved = retained;
      }
      searchPosition = saved;
      await refreshCountsFor(platform);
    }
  }

  // ============================================================
  // 投递
  // ============================================================

  function requireChatStatus(response, expected) {
    if (response && response.ok === true && response.status === expected) return;
    throw new Error((response && typeof response.error === "string" && response.error) || "没有收到聊天页面确认");
  }

  function receiptMatches(res, url) {
    return res && res.ok === true && res.found === true &&
      typeof res.url === "string" &&
      res.url.startsWith("https://www.zhipin.com/job_detail/") &&
      C.dedupKey(res.url) === C.dedupKey(url);
  }

  async function bossGreetingReceipt(tabId, url) {
    for (const [selector, text] of [
      [".greet-boss-dialog, [role=dialog], [class*=dialog], [class*=greet], h3, h4, p, span", "已向BOSS发送消息"],
      ["button,a,span,[class*=btn],[class*=dialog]", "留在此页"],
    ]) {
      const res = await call("query_selector", { tab_id: tabId, selector, text_contains: text, action: "check" }, 5);
      if (!receiptMatches(res, url)) return false;
    }
    return true;
  }

  async function waitIfLoginOrRiskChallenge(tabId, platform, checkHeaderLogin) {
    const check = await call("check_risk_challenge", { tab_id: tabId, check_header_login: checkHeaderLogin }, 6);
    if (check.is_challenge !== true) return true;
    const recheck = await call("check_risk_challenge", { tab_id: tabId, check_header_login: checkHeaderLogin }, 6);
    if (recheck.is_challenge !== true) return true;
    const kind = typeof recheck.kind === "string" ? recheck.kind : "risk";
    const reason = typeof recheck.reason === "string" ? recheck.reason : "需要手动完成验证或登录";
    const pname = C.platformLabel(platform);
    const prevPhase = status.phase;
    const msg = kind === "login"
      ? `⚠️ 检测到 [${pname}] 需要重新登录（${reason}），已置顶浏览器标签页，请手动登录完成后自动继续。`
      : `⚠️ 检测到 [${pname}] 出现风控验证（${reason}），已置顶浏览器标签页，请手动完成后自动继续。`;
    status.phase = "waiting_verification";
    status.waiting_verification = true;
    status.verification_msg = msg;
    await pushLog("warn", msg);
    await call("focus_tab", { tab_id: tabId }, 5);
    await call("notify", { tab_id: tabId, title: kind === "login" ? `${pname} 需要重新登录` : `${pname} 需要人工验证`, message: msg }, 5);
    await call("banner", { tab_id: tabId, show: true, message: msg }, 5);
    for (;;) {
      for (let i = 0; i < 5; i++) {
        await sleep(300);
        if (manualResolved) {
          await call("banner", { tab_id: tabId, show: false }, 5);
          status.phase = prevPhase;
          status.waiting_verification = false;
          status.verification_msg = "";
          return true;
        }
        if (stopFlag) {
          await call("banner", { tab_id: tabId, show: false }, 5);
          return false;
        }
      }
      if (!(await waitIfPaused())) {
        await call("banner", { tab_id: tabId, show: false }, 5);
        return false;
      }
      const poll = await call("check_risk_challenge", { tab_id: tabId, check_header_login: checkHeaderLogin }, 6);
      const still = poll.is_challenge === true;
      if (poll.ok === true && !still) {
        await call("banner", { tab_id: tabId, show: false }, 5);
        status.phase = prevPhase;
        status.waiting_verification = false;
        status.verification_msg = "";
        await pushLog("ok", `[${pname}] ${kind === "login" ? "重新登录" : "风控验证"}已完成，自动继续投递。`);
        await sleep(800);
        return true;
      }
    }
  }

  async function waitUntilElementPresent(tabId, selector, label, textContains, initialTimeoutSecs, firstContactUrl) {
    let start = Date.now();
    let checkedAgain = false;
    let alerted = false;
    const prevPhase = status.phase;
    for (;;) {
      if (manualResolved) {
        if (alerted) {
          await call("banner", { tab_id: tabId, show: false }, 5);
          status.phase = prevPhase;
          status.waiting_verification = false;
          status.verification_msg = "";
        }
        return null;
      }
      if (!(await waitIfPaused())) return null;

      let res = await call("query_selector", { tab_id: tabId, selector, text_contains: textContains, action: "check", watch_quota: true }, 10);
      if (res.quota) return res;
      if (firstContactUrl && typeof res.url === "string" &&
          C.dedupKey(res.url) === C.dedupKey(firstContactUrl) &&
          await bossGreetingReceipt(tabId, firstContactUrl)) {
        res = { ok: true, found: true, platform_sent: true };
      }
      if (res.ok === true && res.found === true) {
        if (alerted) {
          await call("banner", { tab_id: tabId, show: false }, 5);
          status.phase = prevPhase;
          status.waiting_verification = false;
          status.verification_msg = "";
          await pushLog("ok", `已重新检测到【${label}】，验证通过，继续执行。`);
        }
        return res;
      }

      if (!alerted && Date.now() - start >= initialTimeoutSecs * 1000) {
        if (initialTimeoutSecs > 0) {
          const risk = await call("check_risk_challenge", { tab_id: tabId, check_header_login: true }, 6);
          if (risk.ok === true && risk.is_challenge !== true) {
            if (stopFlag) return null;
            if (checkedAgain) return {unconfirmed:true};
            const msg = "等待【"+label+"】超时，已暂停。请查看 BOSS 页面并手动处理弹窗，再回控制台点「继续任务」复查。若额度已用完，请停止任务。";
            checkedAgain = true;
            pauseFlag = true;
            status.current_task = msg;
            await call("focus_tab", {tab_id:tabId}, 5);
            await call("notify", {tab_id:tabId,title:"投递暂停，请检查 BOSS 页面",message:msg}, 5);
            if (!(await waitIfPaused(msg))) return null;
            status.current_task = "正在复查当前岗位的沟通结果";
            start = Date.now();
            continue;
          }
        }
        const recheck = await call("query_selector", { tab_id: tabId, selector, text_contains: textContains, action: "check" }, 8);
        if (recheck.ok === true && recheck.found === true) return recheck;
        alerted = true;
        const msg = `未检测到【${label}】，疑似出现登录或风控验证，请在已置顶的浏览器标签页中手动完成，完成后自动继续。`;
        status.phase = "waiting_verification";
        status.waiting_verification = true;
        status.verification_msg = msg;
        await pushLog("warn", msg);
        await call("focus_tab", { tab_id: tabId }, 5);
        await call("notify", { tab_id: tabId, title: "简历自动投递：需要人工验证", message: msg }, 5);
        await call("banner", { tab_id: tabId, show: true, message: msg }, 5);
      }

      if (alerted) {
        for (let i = 0; i < 5; i++) {
          await sleep(300);
          if (manualResolved || stopFlag) break;
        }
      } else {
        await sleep(1500);
      }
    }
  }

  async function enterBossFullChat(tabId, job, graduationYear) {
    if (!(await waitIfPaused())) throw new Error("已停止，未刷新职位。");
    await pushLog("info", "检测到首次沟通弹窗。平台可能已发出预设招呼，助手正在打开完整会话核对。");
    const refresh = await call("boss_refresh_detail", { tab_id: tabId, url: job.url }, 20);
    try {
      requireChatStatus(refresh, "refreshed");
    } catch (e) {
      throw new Error(`未能切换到完整聊天页。${e.message}`);
    }
    if (!(await waitIfLoginOrRiskChallenge(tabId, "boss", true))) {
      throw new Error("检查职位时已停止。");
    }
    const request = {
      tab_id: tabId,
      platform: "boss",
      url: job.url,
      require_reopen: true,
      graduation_year: graduationYear,
      title: job.title,
      cohort_hint: job.cohort_hint,
    };
    const deadline = Date.now() + 8000;
    for (;;) {
      if (!(await waitIfPaused())) throw new Error("已停止，未点击继续沟通。");
      const check = await call("check_job", request, 4);
      if (check.ok === true && check.status === "ready" && check.reopen === true) break;
      if ((check.ok === true && check.status !== "loading") || Date.now() >= deadline) {
        throw new Error("未确认同一职位的“继续沟通”按钮，不会再次发起沟通。");
      }
      await sleep(450);
    }
    if (!(await waitIfPaused())) throw new Error("已停止，未点击继续沟通。");
    const clickReq = { ...request, click: true };
    const clicked = await call("check_job", clickReq, 6);
    if (clicked.ok !== true || clicked.status !== "clicked" || clicked.reopen !== true) {
      throw new Error("继续沟通按钮或页面已变化，未发送。");
    }
    const editor = await waitUntilElementPresent(
      tabId,
      ".chat-conversation #chat-input, .chat-conversation textarea.input-area",
      "完整聊天页的输入框",
      "",
      10,
      null
    );
    if (editor?.quota || editor?.unconfirmed) throw Object.assign(new Error(editor.quota ? "平台沟通额度已用完" : "复查仍未找到聊天输入框"),{haltBatch:true});
    if (!editor) throw new Error("点击继续沟通后未找到完整聊天页，未发送。");
    await pushLog("info", "已从首次弹窗进入完整聊天页，正在核对公司、岗位和聊天记录。");
  }

  async function sendBossMessages(tabId, job) {
    if (!(await waitIfPaused())) throw new Error("核对平台预设招呼前已停止。");
    const prepared = await call("boss_prepare", {
      tab_id: tabId,
      reopen: true,
      title: job.title,
      company: job.company,
    }, 19);
    if (prepared.ok === true && prepared.status === "platform_sent") {
      await pushLog("info", "检测到平台已发出预设招呼，本次首次沟通完成，不再发送第二条消息。");
      return "PlatformSent";
    }
    if (prepared.ok === true && prepared.status === "contacted") {
      return "AlreadyContacted";
    }
    throw new Error(
      (typeof prepared.error === "string" && prepared.error) ||
      "未检测到平台自动发出的预设招呼，本岗位未发送。请在 BOSS 账号内设置并开启打招呼语后重试。"
    );
  }

  async function dailyLimitReached(platform, limit) {
    const stats = await S.countStats(platform);
    if (stats.today < limit) return false;
    await pushLog("warn", `今日已投递 ${stats.today}/${limit} 个岗位，已达到每日上限，停止投递。待投列表剩余 ${stats.pending} 个岗位。`);
    return true;
  }

  async function deliverQueue(cfg) {
    const platform = C.normalizePlatform(cfg.platform);
    const pending = await S.selectedJobs(platform, cfg.delivery_ids || []);
    if (!pending.length) {
      await pushLog("info", "所选岗位已不在待投列表，请刷新后查看。");
      return;
    }
    await pushLog("info", `开始批量投递：待投递 ${pending.length} 个岗位，间隔 ${cfg.interval_secs} 秒，单标签页复用（${cfg.background_tab ? "后台静默" : "前台可见"}）。`);

    const total = pending.length;
    let deliverTabId = null;
    let platformCount = 0, contactedCount = 0, reviewCount = 0, manualCount = 0;

    let deferred = 0;
    try {
      for (let idx = 0; idx < pending.length; idx++) {
        const job = pending[idx];
        if (!(await waitIfPaused())) {
          await pushLog("warn", "收到停止指令，已安全中止投递。");
          break;
        }
        if (await dailyLimitReached(platform, cfg.daily_limit)) break;

        const seq = idx + 1;
        const salaryDisplay = job.salary ? ` (${job.salary})` : "";
        const detail = `[${seq}/${total}] ${job.title} | ${job.company}`;
        await updatePlatformTask(platform, "delivering", detail);
        await setPhase("delivering", detail);
        await pushLog("info", `[${seq}/${total}] ${job.title} | ${job.company}${salaryDisplay}`);

        const jobStarted = Date.now();
        let tabId;
        if (deliverTabId == null) {
          const openRes = await call("open_tab", { url: job.url, active: !cfg.background_tab }, 20);
          if (openRes.ok !== true) {
            await pushLog("warn", `打开投递标签页失败: ${openRes.error || "未知错误"}`);
            deferred++;
            await pushLog("warn", "页面未打开，保留在待投队列。");
            continue;
          }
          tabId = openRes.tab_id || 0;
          deliverTabId = tabId;
        } else {
          const tid = deliverTabId;
          const goRes = await call("goto", { tab_id: tid, url: job.url }, 20);
          if (goRes.ok !== true) {
            const reopen = await call("open_tab", { url: job.url, active: !cfg.background_tab }, 20);
            if (reopen.ok !== true) {
              deferred++;
              await pushLog("warn", "重开页面失败，保留在待投队列。");
              continue;
            }
            tabId = reopen.tab_id || 0;
            deliverTabId = tabId;
          } else {
            tabId = tid;
          }
        }

        manualResolved = false;
        if (!(await waitIfLoginOrRiskChallenge(tabId, platform, true))) break;
        if (!(await waitIfPaused())) break;

        let aside = null;
        let closedLabel = null;
        let reopen = false;
        let existingMessage = false;
        let ready = false;
        let stopCheck = false;
        for (let attempt = 0; attempt < 8 && !stopCheck; attempt++) {
          if (!(await waitIfPaused())) break;
          if (attempt === 4) {
            // Only retry navigation before a click, never retry an uncertain send.
            await pushLog("info", "页面尚未就绪，重新加载当前岗位一次。");
            const retry = await call("goto", {tab_id:tabId, url:job.url}, 20);
            if (!retry.ok) break;
            if (!(await waitIfLoginOrRiskChallenge(tabId, platform, true))) return;
            if (!(await waitIfPaused())) break;
          }
          const res = await call("check_job", {
            tab_id: tabId,
            platform,
            url: job.url,
            graduation_year: cfg.graduation_year ?? null,
            title: job.title,
            cohort_hint: job.cohort_hint,
          }, 4);
          switch (res.status) {
            case "ready":
              if (res.ok === true) {
                ready = true;
                reopen = res.reopen === true;
                stopCheck = true;
              } else {
                await sleep(450);
              }
              break;
            case "cohort":
              aside = "cohort";
              stopCheck = true;
              break;
            case "closed":
              if (res.ok === true) {
                if (platform === "boss") {
                  const label = typeof res.closed_label === "string" ? res.closed_label : "";
                  if (label) {
                    await sleep(550);
                    if (!(await waitIfPaused())) { stopCheck = true; break; }
                    const again = await call("check_job", { tab_id: tabId, platform, url: job.url }, 4);
                    if (again.ok === true && again.status === "closed" && again.closed_label === label) {
                      closedLabel = label;
                      aside = "closed";
                    }
                  }
                  stopCheck = true;
                } else {
                  aside = "closed";
                  stopCheck = true;
                }
              } else {
                await sleep(450);
              }
              break;
            case "contacted":
              aside = "contacted";
              stopCheck = true;
              break;
            case "quota":
              await pushLog("warn", "平台提示今日沟通额度已用完，剩余岗位保留在队列。");
              return;
            case "review":
              aside = "review";
              closedLabel = typeof res.closed_label === "string" ? res.closed_label : null;
              stopCheck = true;
              break;
            default:
              await sleep(450);
          }
        }
        if (!(await waitIfPaused())) break;

        let stopDeliveryLoop = false;
        let deliveredOk = false;
        if (!ready) {
          deliveredOk = false;
        } else if (manualResolved) {
          deliveredOk = true;
        } else {
          // Commit uncertainty before the first potentially irreversible click.
          if (!(await S.claimDelivery(platform, job.url))) continue;
          if (!(await waitIfPaused())) {
            await S.setAside(platform, job.url, "pending");
            break;
          }
          aside = "review";
          const check = await call("check_job", {
            tab_id: tabId,
            platform,
            url: job.url,
            click: true,
            graduation_year: cfg.graduation_year ?? null,
            title: job.title,
            cohort_hint: job.cohort_hint,
          }, 6);
          if (check.status === "quota" || check.status === "loading") {
            await S.setAside(platform, job.url, "pending");
            if (check.status === "quota") {
              await pushLog("warn", "平台提示沟通额度已用完，保留未点击岗位。");
              break;
            }
            aside = null;
          }
          if (check.ok === true && check.status === "clicked") {
            reopen = reopen || check.reopen === true;
            if (reopen) await pushLog("info", "岗位已有聊天窗口，正在核对公司、岗位和聊天记录。");
            const chatInputSelector = "div#chat-input.chat-input[contenteditable='true'], #chat-input, textarea.input-area";
            const inputFound = await waitUntilElementPresent(
              tabId, chatInputSelector, "聊天输入框", "", 10, !reopen ? job.url : null
            );
            if (inputFound?.unconfirmed) {
              await S.setAside(platform,job.url,"review");
              reviewCount++;
              await refreshCountsFor(platform);
              await pushLog("warn","复查后仍无法确认，当前岗位待核实，已停止本批，后续岗位保留待投。");
              break;
            }
            if (inputFound?.quota) {
              await S.setAside(platform,job.url,"review");
              reviewCount++;
              await pushLog("warn", "平台提示沟通已达上限，已点击的岗位留待核实，停止本批。");
              break;
            }
            if (manualResolved) {
              deliveredOk = true;
            } else {
              let outcome = null;
              let failure = null;
              try {
                if (inputFound && inputFound.platform_sent === true) {
                  outcome = "PlatformSent";
                } else if (!inputFound) {
                  throw new Error("未找到聊天输入框，未核对平台预设招呼。");
                } else {
                  const url = typeof inputFound.url === "string" ? inputFound.url : "";
                  if (url.startsWith("https://www.zhipin.com/job_detail/")) {
                    if (reopen) throw new Error("点击继续沟通后仍然显示职位弹窗，未核对平台预设招呼。");
                    await enterBossFullChat(tabId, job, cfg.graduation_year ?? null);
                  }
                  outcome = await sendBossMessages(tabId, job);
                }
              } catch (err) {
                failure = err;
              }
              if (outcome === "PlatformSent") {
                deliveredOk = true;
              } else if (outcome === "AlreadyContacted") {
                existingMessage = true;
                aside = "contacted";
                deliveredOk = false;
              } else if (failure) {
                const reason = failure.message || String(failure);
                let keepGoing = !stopFlag && !failure.haltBatch && skipOnError;
                if (!keepGoing && !stopFlag) await pushLog("warn",reason+"。当前岗位待核实，已停止本批，后续岗位保留待投。");
                if (keepGoing) {
                  const risk = await call("check_risk_challenge", { tab_id: tabId, check_header_login: true }, 6);
                  if (risk.is_challenge === true && !(await waitIfLoginOrRiskChallenge(tabId, platform, true))) {
                    keepGoing = false;
                  }
                }
                if (keepGoing) {
                  await pushLog("warn", `[${seq}/${total}] ${job.company} · ${job.title}。${reason} 已记为待核实，不重试发送，继续下一岗位。`);
                } else {
                  await S.setAside(platform, job.url, "review");
                  await refreshCountsFor(platform);
                  stopDeliveryLoop = true;
                }
                deliveredOk = false;
              }
            }
          } else {
            closedLabel = typeof check.closed_label === "string" ? check.closed_label : null;
            if (check.status === "cohort") aside = "cohort";
            if (check.status === "contacted") aside = "contacted";
            deliveredOk = false;
          }
        }

        const resolvedManually = manualResolved;
        manualResolved = false;
        if (resolvedManually && ready) {
          deliveredOk = true;
          stopDeliveryLoop = false;
        }

        if (deliveredOk) {
          let source, label;
          if (resolvedManually && ready) {
            manualCount++;
            source = "manual";
            label = "手动确认已投递";
          } else {
            platformCount++;
            source = "platform";
            label = "平台已发送预设招呼，已记为投递";
          }
          await S.markDelivered(platform, job.url, source);
          status.session_success++;
          await addPlatformDelivered(1);
          await refreshCountsFor(platform);
          await pushLog("ok", `[${seq}/${total}] ${label}：${job.title} | ${job.company}${salaryDisplay}`);
          if (status.delivered_today >= cfg.daily_limit && await dailyLimitReached(platform,cfg.daily_limit)) break;

        } else if (!aside) {
          deferred++;
          await pushLog("warn", `[${seq}/${total}] 页面未就绪，未点击，保留待投供下次重试。`);
        } else if (!stopDeliveryLoop && !stopFlag) {
          if (aside === "review") reviewCount++;
          if (aside === "contacted") contactedCount++;
          await S.setAside(platform, job.url, aside);
          await addPlatformDelivered(0);
          await refreshCountsFor(platform);
          let label;
          if (aside === "cohort") label = "招聘要求限定了更早的毕业届别，已跳过";
          else if (aside === "closed") label = "招聘已结束，已跳过";
          else if (aside === "contacted" && existingMessage) label = "会话已有对方回复或多条历史消息，已跳过";
          else if (aside === "contacted") label = "已沟通或已申请，已跳过";
          else label = "无法确认岗位或投递结果，已移至待核实，请先到平台查看";
          const detailText = aside === "closed" && closedLabel
            ? `（岗位状态显示“${closedLabel}”）`
            : aside === "review" && closedLabel
              ? `（曾显示“${closedLabel}”，但沟通按钮可用或状态有变化）`
              : "";
          await pushLog("warn", `[${seq}/${total}] ${label}${detailText} · ${job.company} · ${job.title}`);
        }

        if (stopDeliveryLoop) break;
        if (seq < total && !stopFlag) {
          const targetGap = Math.max(1, cfg.interval_secs) * 1000;
          const remainingGap = Math.max(250, targetGap - (Date.now() - jobStarted));
          await sleep(remainingGap);
        }
      }

    } finally {
      if (deliverTabId != null) await call("close_tab", { tab_id: deliverTabId }, 5);
      await pushLog("info", `投递统计 · 平台已发送 ${platformCount}，手动确认 ${manualCount}，已有沟通或申请 ${contactedCount}，待核实 ${reviewCount}，未就绪保留待投 ${deferred}。可在待投列表勾选未完成项。`);
    }
  }

  // ============================================================
  // 历史补查
  // ============================================================

  async function backfillCompanyFacts(ids) {
    const targets = await S.jobsMissingCompanyFacts(PLATFORM, ids);
    const total = targets.length;
    if (!total) {
      await pushLog("ok", "没有缺少公司信息的岗位，无需补查。");
      return;
    }
    await pushLog("info", `公司补查开始：${total} 个岗位缺少公司规模或融资阶段，将逐个读取详情页右栏（只读，不发送任何消息或简历）`);
    const opened = await call("open_tab", { url: "https://www.zhipin.com/web/geek/jobs", active: false }, 25);
    const tabId = opened.tab_id;
    if (opened.ok !== true || !tabId) {
      await pushLog("error", `打开补查标签页失败：${opened.error || "扩展无响应"}`);
      return;
    }
    let filled = 0, unknown = 0, failed = 0, done = 0, index = 0, sizes = 0, stages = 0;
    while (index < total) {
      if (!(await waitIfPaused()) || stopFlag) {
        await pushLog("warn", `补查已停止，剩余 ${total - index} 个岗位保留原信息`);
        break;
      }
      const [url, company] = targets[index];
      await setPhase("collecting", `补查公司信息 ${index + 1}/${total}`);
      const facts = await call("boss_company_facts", { tab_id: tabId, group: "backfill", url, loose: true }, 25);
      try {
        const res = await writeCompanyFacts(PLATFORM, company, url, facts);
        if (res) {
          if (res.unknown) unknown++; else filled++;
          if (res.size) sizes++;
          if (res.funding) stages++;
          if (index<5) await pushLog("info", `${company} · 人数 ${res.size||"未获取"} · 融资 ${res.funding||"未获取"}`);
        }
        else { failed++; }
      } catch (err) {
        await pushLog("warn", `${company} · ${err.message}，补查暂停，剩余 ${total-index} 个岗位保留原信息。请核对页面后重新启动补查。`);
        break;
      }
      index++;
      done++;
      if (done % 10 === 0 || index === total) {
        await pushLog("info", `补查进度 ${index}/${total}：人数 ${sizes}，融资 ${stages}，两项齐全 ${filled}，仅有一项 ${unknown}，未获取 ${failed}`);
      }
      await sleep(600);
    }
    await call("close_tab", { tab_id: tabId }, 8);
    await pushLog(done===total ? "ok" : "warn", `公司补查结束：处理 ${done}/${total}，人数 ${sizes}，融资 ${stages}，两项齐全 ${filled}，仅有一项 ${unknown}，未获取 ${failed}。`);
    await refreshCounts();
  }

  async function runJobMode(cfg, mode) {
    manualResolved = false;
    skipOnError = cfg.skip_on_error !== false;
    status.session_success = 0;
    status.city_progress = [];
    try {
      await initPlatformTasks(["boss"]);
      if (mode === "collect") {
        const insertedIds = new Set();
        await collectAllKeywords(cfg, insertedIds);
        if (!stopFlag && insertedIds.size) {
          await pushLog("info", "岗位已入库，开始补查本次新增岗位的公司人数和融资阶段。");
          await backfillCompanyFacts(insertedIds);
        }
        if (!stopFlag) await pushLog("ok", "采集结束，请在待投岗位中查看。");
        await updatePlatformTask(PLATFORM, stopFlag ? "stopped" : "done", stopFlag ? "已停止" : "已完成");
      } else if (mode === "deliver") {
        await deliverQueue(cfg);
        if (!stopFlag) {
          const count = status.session_success;
          await pushLog(count === 0 ? "warn" : "ok", `本批结束，程序记录完成 ${count} 个。已跳过和待核实的岗位不计入完成数。`);
        }
        await updatePlatformTask(PLATFORM, stopFlag ? "stopped" : "done", stopFlag ? "已停止" : "已完成");
      } else {
        throw new Error("请选择采集或投递任务");
      }
    } catch (err) {
      const message = String(err?.message || err);
      if (stopFlag) {
        await updatePlatformTask(PLATFORM, "stopped", "已停止");
      } else {
        await updatePlatformTask(PLATFORM, "error", message);
        await pushLog("error", message);
      }
    } finally {
      pauseFlag = false;
      await setPhase("idle", "");
      await refreshCountsFor(PLATFORM);
    }
  }

  // ============================================================
  // API
  // ============================================================

  async function apiStatus(query) {
    const cfg = await S.loadConfig();
    const platform = C.normalizePlatform(query?.platform || cfg.platform);
    const stats = await S.countStats(platform);
    const st = statusCopy();
    st.queue_total = stats.pending;
    st.delivered_total = stats.delivered;
    st.delivered_today = stats.today;
    const history = stats.history;
    return {
      connected: true,
      env: { extension_dir: chrome.runtime.getURL("") },
      delivery_history_total: history,
      status: st,
      logs: logs.slice(),
    };
  }

  let starting = false;
  async function apiStart(body) {
    if (starting) return {ok:false,error:"任务正在启动"};
    starting = true;
    try { return await startConfirmed(body); } finally { starting = false; }
  }

  async function startConfirmed(body) {
    if (status.running) return { ok: false, error: "已有任务正在运行。" };
    const mode = body?.mode;
    if (mode !== "collect" && mode !== "deliver") {
      return { ok: false, error: "请选择采集或投递任务" };
    }
    const cfg = C.normalizeConfig(body.config || {});
    if (Array.isArray(body.platforms) && body.platforms.length) cfg.selected_platforms = body.platforms;
    if (cfg.platform !== "boss" || cfg.selected_platforms.some(p => p !== "boss")) {
      return { ok: false, error: "当前版本仅支持 BOSS 直聘" };
    }
    cfg.selected_platforms = ["boss"];
    if (mode === "deliver") {
      const ids = (body.ids || []).map(Number);
      if (!body.confirmed || !ids.length) return { ok: false, error: "先选择岗位并确认投递。" };
      const items = await S.selectedJobs("boss", ids);
      if (items.length !== ids.length) {
        return { ok: false, error: "部分岗位已移出待投列表。请刷新后重新确认。" };
      }
      if (C.requiresTitleKeyword(cfg) && items.some(job => !C.matchesTitleKeyword(job.title, job.keyword))) {
        return { ok: false, error: "部分岗位标题不包含采集关键词，请刷新待投列表后重新勾选。" };
      }
      await S.rememberDelivery(ids);
      cfg.delivery_ids = ids;
    }
    const {delivery_ids, ...settings} = cfg;
    await S.saveConfig(settings);
    status.daily_limit = cfg.daily_limit;
    status.running = true;
    status.phase = mode === "deliver" ? "delivering" : "collecting";
    stopFlag = false;
    pauseFlag = false;
    // 不等待任务结束，立即返回给控制台
    setTimeout(() => { runJobMode(cfg, mode); }, 0);
    return { ok: true };
  }

  async function apiPendingJobs(query) {
    const cfg = await S.loadConfig();
    const platform = C.normalizePlatform(query?.platform || cfg.platform);
    const includeHistory = query?.include_history === true || query?.include_history === "true";
    const rows = await S.listJobRows(platform, includeHistory);
    const items = rows.map(r => ({
      meta: r.meta,
      id: r.id,
      bucket: r.bucket,
      cohort_hint: r.cohort_hint,
      area: r.area,
      url: r.url,
      title: r.title,
      company: r.company,
      salary: r.salary,
      city_code: r.city_code,
      city_name: C.cityDisplayName(platform, cfg, r.city_code),
      keyword: r.keyword,
      title_keyword_match: C.matchesTitleKeyword(r.title, r.keyword),
      collected_at: r.collected_at,
      status_at: r.status_at,
      delivered_at: r.delivered_at,
      fail_count: r.fail_count,
    }));
    return {
      ok: true,
      platform,
      total: items.length,
      jobs: items,
      queued: await S.deliveryIds(),
      words: await S.rules(),
    };
  }

  let switching=false, requests=0;
  async function dispatch(path, query = {}, method = "GET", body = null) {
    const editing=path==="/api/profiles" && method==="POST";
    if (switching) return {ok:false,error:"用户切换中，请稍后再试"};
    if ((path!=="/api/profiles" || editing) && query.profile!==S.activeProfile())
      return {ok:false,stale:true,error:"当前用户已变更，请刷新控制台"};
    if (editing) {
      if (requests || starting || status.running) return {ok:false,error:"请等任务完成或停止后再切换用户"};
      switching=true;
      try {
        const catalog=await S.changeProfile(body||{});
        await closeSearchPosition();
        logs=[];
        Object.assign(status,{city_progress:[],platform_tasks:[],session_success:0,verification_msg:"",waiting_verification:false});
        await refreshCounts();
        return {ok:true,...catalog};
      } catch(err) {return {ok:false,error:err.message};}
      finally { switching=false; }
    }
    requests++;
    try {return await route(path,query,method,body);}
    finally {requests--;}
  }

  async function route(path,query,method,body) {
    const m = String(method || "GET").toUpperCase();
    switch (path) {
      case "/api/profiles": return {ok:true,...await S.profiles()};
      case "/api/activity": return {ok:true,events:await S.activity(PLATFORM)};
      case "/api/status":
        return apiStatus(query);
      case "/api/config": {
        if (m === "GET") return S.loadConfig();
        const cfg = C.normalizeConfig(body || {});
        await S.saveConfig(cfg);
        const platform = C.normalizePlatform(cfg.platform);
        await refreshCountsFor(platform);
        const cities = C.effectiveCities(platform, cfg);
        const kws = C.splitKeywords(cfg.keywords);
        const previewUrls = [];
        for (const c of cities) for (const kw of kws) previewUrls.push(C.buildSearchUrl(platform, cfg, c, kw));
        return { ok: true, preview_urls: previewUrls };
      }
      case "/api/launch": {
        if (body?.platform && body.platform !== "boss") return { ok: false, error: "仅支持 BOSS 直聘" };
        const res = await call("open_tab", { url: "https://www.zhipin.com/web/geek/jobs", active: true }, 25);
        if (res.ok !== true) {
          const err = res.error || "启动浏览器失败";
          await pushLog("error", err);
          return { ok: false, error: err };
        }
        const msg = `已打开 BOSS 直聘搜索页（${body?.browser === "chrome" ? "Chrome" : "Edge"}）`;
        await pushLog("ok", msg);
        return { ok: true, message: msg };
      }
      case "/api/open-ext-folder":
        return { ok: true, dir: chrome.runtime.getURL("") };
      case "/api/start":
        return apiStart(body || {});
      case "/api/backfill-facts": {
        if (status.running || starting) return { ok: false, error: "已有任务正在运行。" };
        status.running = true;
        status.phase = "collecting";
        stopFlag = false;
        pauseFlag = false;
        setTimeout(async () => {
          try { await backfillCompanyFacts(); }
          catch (err) { await pushLog("error", String(err?.message || err)); }
          finally {
            await setPhase("idle", "");
            status.running = false;
            await refreshCounts();
          }
        }, 0);
        return { ok: true };
      }
      case "/api/pause":
        pauseFlag = true;
        return { ok: true };
      case "/api/resume":
        pauseFlag = false;
        return { ok: true };
      case "/api/stop":
        requestStop();
        await pushLog("warn", "已发出停止指令，正在保存并结束当前任务...");
        return { ok: true };
      case "/api/resolve-verification":
        manualResolved = true;
        status.waiting_verification = false;
        status.verification_msg = "";
        await pushLog("ok", "已点击「已解决」，将当前岗位标记为投递完成并继续下一个岗位...");
        return { ok: true };
      case "/api/pending-jobs":
        return apiPendingJobs(query);
      case "/api/queue": {
        if (m === "GET") return { ok: true, words: await S.rules() };
        if (status.running || starting) return { ok: false, error: "任务进行中，请停止或等任务结束后再调整岗位。" };
        const platform = C.normalizePlatform(body?.platform);
        if (body?.action === "rules") {
          await S.setRules(body.words || []);
          await refreshCountsFor(platform);
          return { ok: true, count: 0 };
        }
        const count = await S.changeBucket(platform, body?.ids || [], body?.action);
        if (count && body.action==="release") await closeSearchPosition();
        await refreshCountsFor(platform);
        return { ok: true, count };
      }
      case "/api/clear-delivered": {
        const cfg = await S.loadConfig();
        const platform = C.normalizePlatform(body?.platform || cfg.platform);
        await S.clearDelivered(platform);
        await refreshCountsFor(platform);
        await pushLog("info", `已清空平台 [${platform}] 的历史投递去重记录。`);
        return { ok: true };
      }
      case "/api/shutdown": {
        requestStop();
        await closeSearchPosition();
        await pushLog("info", "已停止任务并关闭后台标签页。");
        return { ok: true };
      }
      default:
        return { ok: false, error: "未知接口: " + path };
    }
  }

  async function init() {
    await S.initProfiles?.();
    const cfg = await S.loadConfig();
    status.daily_limit = cfg.daily_limit;
    await refreshCountsFor(PLATFORM);
    await pushLog("info", "BossDeliever 浏览器扩展已启动（数据保存在浏览器本地 IndexedDB）");
  }

  globalThis.BossEngine = {
    ready: init(),
    dispatch,
  };
})();
