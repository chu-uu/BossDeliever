// 浏览器本地存储：IndexedDB 替代 SQLite（jobs/kv），接口语义对齐 src/db.rs
(() => {
  "use strict";
  const C = globalThis.BossConfig;
  const DB_NAME = "bossdeliever";
  const DB_VERSION = 2;
  const statsCache = new Map();
  let active = "default";
  const databases = new Map();

  function openDb(id = active) {
    if (databases.has(id)) return databases.get(id);
    const dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(id==="default" ? DB_NAME : DB_NAME+"-"+id, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("jobs")) {
          const jobs = db.createObjectStore("jobs", { keyPath: "id", autoIncrement: true });
          jobs.createIndex("platform", "platform", { unique: false });
          jobs.createIndex("platform_job_key", ["platform", "job_key"], { unique: true });
        }
        const jobs = req.transaction.objectStore("jobs");
        jobs.createIndex("company", ["platform", "company"]);
        jobs.createIndex("status", ["platform", "status"]);
        jobs.createIndex("by_day", ["platform", "status", "delivered_at"]);
        jobs.createIndex("queued", ["platform", "queued", "status"]);
        if (!db.objectStoreNames.contains("kv")) {
          db.createObjectStore("kv", { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("打开本地数据库失败"));
    });
    databases.set(id,dbPromise);
    dbPromise.catch(()=>databases.delete(id));
    return dbPromise;
  }

  function reqP(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("数据库操作失败"));
    });
  }

  async function tx(stores, mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let result;
      let fnError = null;
      t.oncomplete = () => {
        if (mode === "readwrite") statsCache.clear();
        resolve(result);
      };
      t.onerror = () => reject(fnError || t.error || new Error("数据库事务失败"));
      t.onabort = () => reject(fnError || t.error || new Error("数据库事务中止"));
      Promise.resolve()
        .then(() => fn(t))
        .then(value => { result = value; })
        .catch(err => {
          fnError = err;
          try { t.abort(); } catch {}
        });
    });
  }

  function nowStr() {
    const d = new Date();
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function todayPrefix() {
    const d = new Date();
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function lowerRules(rules) {
    return (rules || []).map(w => String(w || "").trim().toLowerCase()).filter(Boolean);
  }

  function isBlocked(company, rules) {
    const c = String(company || "").toLowerCase();
    return lowerRules(rules).some(w => c.includes(w));
  }

  function bucketOf(row, rules) {
    if (row.status !== "pending") return row.status;
    return isBlocked(row.company, rules) ? "blocked" : "pending";
  }

  async function getRulesInTx(t) {
    const entry = await reqP(t.objectStore("kv").get("company_rules"));
    return Array.isArray(entry?.value) ? entry.value : [];
  }

  async function getAllJobsInTx(t, platform) {
    return reqP(t.objectStore("jobs").index("platform").getAll(platform || C.PLATFORM_BOSS));
  }

  async function kvGet(key, fallback = null, profile = active) {
    const db = await openDb(profile);
    const t = db.transaction("kv", "readonly");
    const entry = await reqP(t.objectStore("kv").get(key));
    return entry ? entry.value : fallback;
  }

  async function kvSet(key, value, profile = active) {
    const db = await openDb(profile);
    const t = db.transaction("kv", "readwrite");
    t.objectStore("kv").put({ key, value });
    await new Promise((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error || new Error("保存设置失败"));
      t.onabort = () => reject(t.error || new Error("保存设置中止"));
    });
  }

  // Keep the catalogue in the original database. Existing jobs never move.
  const catalogKey = "localProfiles.v1";
  async function profiles() {
    return kvGet(catalogKey,{active:"default",items:[{id:"default",name:"默认用户"}]},"default");
  }

  async function initProfiles() {
    const catalog = await profiles();
    if (!catalog.items.some(p=>p.id===catalog.active)) throw Error("找不到当前用户");
    await openDb(catalog.active);
    active=catalog.active;
    statsCache.clear();
  }

  async function changeProfile({action,name,id}) {
    const catalog=await profiles();
    if (action==="switch") {
      if (!catalog.items.some(p=>p.id===id)) throw Error("未找到用户");
      catalog.active=id;
    } else if (action==="create" || action==="rename") {
      const label=String(name||"").trim();
      if (!label || label.length>32) throw Error("用户名请输入 1–32 个字符");
      if (catalog.items.some(p=>p.name===label && (action==="create" || p.id!==active))) throw Error("用户名已存在");
      if (action==="create") {
        catalog.active=crypto.randomUUID();
        catalog.items.push({id:catalog.active,name:label});
      } else catalog.items.find(p=>p.id===active).name=label;
    } else throw Error("未知用户操作");
    await openDb(catalog.active);
    await kvSet(catalogKey,catalog,"default");
    active=catalog.active;
    statsCache.clear();
    return catalog;
  }

  // Keep transitions on the same row so status and history commit atomically.
  function eventsFor(row) {
    if (row.events) return row.events;
    const events=[];
    if (row.collected_at) events.push({at:row.collected_at,status:"pending"});
    if (row.delivered_at) events.push({at:row.delivered_at,status:"delivered"});
    return events;
  }

  function transition(row,status,at=nowStr()) {
    row.events=eventsFor(row);
    row.events.push({at,status});
    row.status=status;
    row.status_at=at;
  }

  async function activity(platform) {
    return tx(["jobs"],"readonly",async t=>{
      const rows=await getAllJobsInTx(t,platform);
      return rows.flatMap(row=>eventsFor(row)
        .filter(e=>["pending","held","delivered"].includes(e.status))
        .map(e=>({...e,id:row.id,title:row.title,company:row.company,url:row.url})))
        .sort((a,b)=>b.at.localeCompare(a.at)||b.id-a.id);
    });
  }

  async function loadConfig() {
    const raw = await kvGet("config", null);
    return C.normalizeConfig(raw);
  }

  async function saveConfig(cfg) {
    await kvSet("config", C.normalizeConfig(cfg));
  }

  async function rules() {
    const list = await kvGet("company_rules", []);
    return Array.isArray(list) ? list : [];
  }

  async function setRules(words) {
    const seen = new Set();
    const out = [];
    for (const raw of words || []) {
      const w = String(raw || "").trim();
      if (!w) continue;
      const k = w.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(w);
    }
    await kvSet("company_rules", out);
    statsCache.clear();
  }

  async function searchCursor(key) {
    const raw = await kvGet(key, null);
    if (!raw || typeof raw !== "object") return { seen: [], pending: [] };
    return {
      seen: Array.from(new Set(Array.isArray(raw.seen) ? raw.seen : [])),
      pending: Array.isArray(raw.pending) ? raw.pending : [],
    };
  }

  async function unseen(items) {
    return tx(["jobs", "kv"], "readonly", async t => {
      const index = t.objectStore("jobs").index("platform_job_key");
      const known = new Set();
      await Promise.all(items.map(async item => {
        const key = C.dedupKey(item.url);
        const row = await reqP(index.get([C.PLATFORM_BOSS, key]));
        if (row && row.status !== "released") known.add(key);
      }));
      const r = await getRulesInTx(t);
      const lr = lowerRules(r);
      const seenNow = new Set();
      const out = [];
      for (const item of items) {
        const key = C.dedupKey(item.url);
        if (seenNow.has(key)) continue;
        seenNow.add(key);
        if (known.has(key)) continue;
        const company = String(item.company || "").toLowerCase();
        if (lr.some(w => company.includes(w))) continue;
        out.push(item);
      }
      return out;
    });
  }

  async function storeBatch(platform, items, limit, filters, cursorInfo) {
    return tx(["jobs", "kv"], "readwrite", async t => {
      const jobsStore = t.objectStore("jobs");
      const kvStore = t.objectStore("kv");
      const byKey = jobsStore.index("platform_job_key");
      const companies = new Map();
      await Promise.all([...new Set(items.map(j => j.company).filter(Boolean))].map(async company => {
        companies.set(company, await reqP(jobsStore.index("company").getAll([platform, company])));
      }));
      const rawRules = await getRulesInTx(t);
      const lr = lowerRules(rawRules);
      const f = filters && typeof filters === "object" ? filters : {};
      const cap = name => {
        const n = parseInt(f[name], 10);
        return Number.isFinite(n) && n > 0 ? n : 0;
      };
      const companyCap = cap("companyLimit");
      const personCap = cap("recruiterLimit");
      const now = nowStr();
      let inserted = 0;
      let consumed = 0;

      for (const item of items) {
        if (inserted >= limit) break;
        consumed++;
        const key = C.dedupKey(item.url);
        const cleanTitle = C.cleanBossTitle(item.title || "");
        if (!cleanTitle) continue;
        const existing = await reqP(byKey.get([platform, key]));
        const all = companies.get(item.company) || [];
        if (existing && existing.status !== "released") {
          if (item.cohort_hint && existing.status !== "delivered" && existing.cohort_hint !== item.cohort_hint) {
            existing.cohort_hint = item.cohort_hint;
            await reqP(jobsStore.put(existing));
          }
          continue;
        }
        const recruiter = item.meta?.recruiter || "";
        if (companyCap > 0 || personCap > 0) {
          if (!item.company || (personCap > 0 && !recruiter)) continue;
          const sameCompany = all.filter(j =>
            j.platform === platform && j.company === item.company &&
            ["pending", "delivered", "contacted", "archived"].includes(j.status));
          const companyN = sameCompany.length;
          const personN = sameCompany.filter(j => (j.meta?.recruiter || "") === recruiter).length;
          if ((companyCap > 0 && companyN >= companyCap) || (personCap > 0 && personN >= personCap)) continue;
        }
        const meta = item.meta && typeof item.meta === "object" ? { ...item.meta } : {};
        if (item.company) {
          meta.similar = all.some(j =>
            j.platform === platform && j.company === item.company &&
            j.title === cleanTitle && j.city_code === (item.city_code || "") && j.job_key !== key);
        }
        const row = {
          platform,
          job_key: key,
          url: item.url,
          title: cleanTitle,
          company: item.company || "",
          salary: C.decodeBossSalary(item.salary || ""),
          area: item.area || "",
          city_code: item.city_code || "",
          keyword: item.keyword || "",
          status: "pending",
          collected_at: now,
          status_at: now,
          events: [{at:now,status:"pending"}],
          delivered_at: null,
          fail_count: 0,
          cohort_hint: item.cohort_hint || "",
          meta,
        };
        if (existing) {
          row.id = existing.id;
          row.events = [...eventsFor(existing), ...row.events];
          if (existing.company === row.company) {
            for (const field of ["size","funding"])
              if (needsFact(meta[field]) && existing.meta?.[field]) meta[field]=existing.meta[field];
          }
        }
        const id = await reqP(jobsStore.put(row));
        row.id = id;
        cursorInfo?.insertedIds?.add(id);
        all.push(row);
        const blocked = lr.some(w => String(item.company || "").toLowerCase().includes(w));
        if (!blocked) inserted++;
      }

      if (cursorInfo) {
        const remaining = items.slice(consumed);
        const cur = cursorInfo.cursor || { seen: [], pending: [] };
        if (!Array.isArray(cur.pending)) cur.pending = [];
        if (remaining.length) cur.pending = [...remaining, ...cur.pending];
        if (!Array.isArray(cur.seen)) cur.seen = [];
        await reqP(kvStore.put({ key: cursorInfo.key, value: cur }));
      }
      return inserted;
    });
  }

  function rowToJob(row) {
    return {
      id: row.id,
      bucket: row.bucket,
      meta: row.meta && typeof row.meta === "object" ? row.meta : {},
      area: row.area || "",
      url: row.url,
      title: row.platform === C.PLATFORM_BOSS ? C.cleanBossTitle(row.title) : (row.title || ""),
      cohort_hint: row.cohort_hint || "",
      company: row.company || "",
      salary: row.platform === C.PLATFORM_BOSS ? C.decodeBossSalary(row.salary || "") : (row.salary || ""),
      city_code: row.city_code || "",
      keyword: row.keyword || "",
      collected_at: row.collected_at || "",
      status_at: row.status_at || (row.status==="delivered" ? row.delivered_at : row.status==="pending" ? row.collected_at : null) || null,
      delivered_at: row.delivered_at || null,
      fail_count: row.fail_count || 0,
    };
  }

  async function listJobRows(platform, includeHistory) {
    return tx(["jobs", "kv"], "readonly", async t => {
      const all = await getAllJobsInTx(t, platform);
      const r = await getRulesInTx(t);
      return all
        .map(j => ({ ...j, bucket: bucketOf(j, r) }))
        .filter(j => !["archived","released"].includes(j.status) && (includeHistory || !["delivered", "deleted"].includes(j.status)))
        .sort((a, b) =>
          String(a.city_code).localeCompare(String(b.city_code)) ||
          String(a.keyword).localeCompare(String(b.keyword)) ||
          (a.id - b.id))
        .map(rowToJob);
    });
  }

  async function selectedJobs(platform, ids) {
    const wanted = new Set((ids || []).map(Number));
    return tx(["jobs", "kv"], "readonly", async t => {
      const r = await getRulesInTx(t);
      const all = await Promise.all([...wanted].map(id => reqP(t.objectStore("jobs").get(id))));
      return all.filter(Boolean)
        .map(j => ({ ...j, bucket: bucketOf(j, r) }))
        .filter(j => j.platform === platform && j.bucket === "pending" && wanted.has(Number(j.id)))
        .sort((a, b) => a.id - b.id)
        .map(j => ({
          meta: {},
          url: j.url,
          title: C.cleanBossTitle(j.title || ""),
          company: j.company || "",
          salary: C.decodeBossSalary(j.salary || ""),
          area: j.area || "",
          city_code: j.city_code || "",
          keyword: j.keyword || "",
          cohort_hint: j.cohort_hint || "",
        }));
    });
  }

  // A durable selection is independent of the current search/configuration.
  async function rememberDelivery(ids) {
    return tx(["jobs","kv"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const rules = await getRulesInTx(t);
      await Promise.all(ids.map(async id => {
        const row = await reqP(store.get(id));
        if (!row || row.platform !== C.PLATFORM_BOSS || bucketOf(row,rules) !== "pending")
          throw Error("岗位状态已更新，请刷新后重新确认");
        row.queued = 1;
        await reqP(store.put(row));
      }));
    });
  }

  async function deliveryIds() {
    return tx(["jobs"], "readonly", t =>
      reqP(t.objectStore("jobs").index("queued").getAllKeys([C.PLATFORM_BOSS,1,"pending"])));
  }

  async function claimDelivery(platform, url) {
    return tx(["jobs","kv"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const row = await reqP(store.index("platform_job_key").get([platform,C.dedupKey(url)]));
      if (!row?.queued || bucketOf(row,await getRulesInTx(t)) !== "pending") return false;
      row.events = eventsFor(row);
      row.status = "review";
      row.before_claim_at = row.status_at || row.collected_at;
      row.status_at = nowStr();
      row.inFlight = true;
      await reqP(store.put(row));
      return true;
    });
  }

  async function markDelivered(platform, url, source) {
    const key = C.dedupKey(url);
    return tx(["jobs"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const row = await reqP(store.index("platform_job_key").get([platform, key]));
      if (!row) return;
      delete row.inFlight;
      delete row.queued;
      transition(row,"delivered");
      row.delivered_at = row.status_at;
      row.fail_count = 0;
      const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
      meta.delivery_source = source;
      row.meta = meta;
      await reqP(store.put(row));
    });
  }

  async function setAside(platform, url, status) {
    const key = C.dedupKey(url);
    return tx(["jobs"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const row = await reqP(store.index("platform_job_key").get([platform, key]));
      if (!row || (row.status !== "pending" && !row.inFlight)) return;
      delete row.inFlight;
      if (status !== "pending") delete row.queued;
      if (status==="pending" && row.before_claim_at) {
        row.status="pending";
        row.status_at=row.before_claim_at;
      } else transition(row,status);
      delete row.before_claim_at;
      await reqP(store.put(row));
    });
  }

  async function changeBucket(platform, ids, action) {
    const idSet = new Set((ids || []).map(Number));
    return tx(["jobs", "kv"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const all = await getAllJobsInTx(t, platform);
      const r = await getRulesInTx(t);
      let changed = 0;
      const released = new Set();
      for (const job of all) {
        if (!idSet.has(Number(job.id))) continue;
        const bucket = bucketOf(job, r);
        let next = null;
        if (action === "release" && ["pending","held","deleted"].includes(bucket) && !job.inFlight && !job.delivered_at) {
          next = "released";
          released.add(new URL(job.url).pathname);
        } else if (action === "hold" && bucket === "pending") next = "held";
        else if (action === "restore" && ["held", "closed", "review", "contacted", "cohort", "deleted"].includes(bucket)) {
          next = "pending";
          job.fail_count = 0;
        } else if (action === "remove" && ["pending", "held", "closed", "review", "contacted", "cohort"].includes(bucket)) {
          next = "deleted";
        }
        if (!next) continue;
        delete job.inFlight;
        delete job.queued;
        delete job.before_claim_at;
        transition(job,next);
        await reqP(store.put(job));
        changed++;
      }
      if (released.size) {
        const kv=t.objectStore("kv");
        for (const entry of await reqP(kv.getAll(IDBKeyRange.bound("boss-search-cursor:", "boss-search-cursor:\uffff")))) {
          const cursor=entry.value;
          if (!Array.isArray(cursor?.seen)) continue;
          const seen=cursor.seen.filter(path=>!released.has(path));
          if (seen.length!==cursor.seen.length) await reqP(kv.put({...entry,value:{...cursor,seen}}));
        }
      }
      return changed;
    });
  }

  function countStats(platform) {
    const today = todayPrefix();
    const key = platform + today;
    if (statsCache.has(key)) return statsCache.get(key);
    const result = tx(["jobs", "kv"], "readonly", async t => {
      const jobs = t.objectStore("jobs");
      const status = jobs.index("status");
      const rules = lowerRules(await getRulesInTx(t));
      const count = name => reqP(status.count([platform,name]));
      const dated = name => reqP(jobs.index("by_day").count(IDBKeyRange.bound(
        [platform,name,today], [platform,name,today+"~"])));
      const [pending, delivered, contacted, sent, archived] = await Promise.all([
        rules.length ? reqP(status.getAll([platform,"pending"])).then(rows =>
          rows.filter(j => !rules.some(w => j.company?.toLowerCase().includes(w))).length)
          : count("pending"),
        count("delivered"), count("contacted"), dated("delivered"), dated("archived")
      ]);
      return {pending, delivered, today:sent+archived, history:delivered+contacted};
    });
    statsCache.set(key, result);
    result.catch(() => statsCache.delete(key));
    return result;
  }

  async function countDeliveryHistory(platform) {
    return (await countStats(platform)).history;
  }

  async function clearDelivered(platform) {
    return tx(["jobs"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const all = await getAllJobsInTx(t, platform);
      let changed = 0;
      for (const j of all) {
        if (j.status !== "delivered") continue;
        j.status = "archived";
        await reqP(store.put(j));
        changed++;
      }
      return changed;
    });
  }

  const needsFact = value => !value || ["未读取","未说明"].includes(value);
  async function jobsMissingCompanyFacts(platform, ids) {
    return tx(["jobs"], "readonly", async t => {
      const all = ids ? await Promise.all([...ids].map(id=>reqP(t.objectStore("jobs").get(id)))) : await getAllJobsInTx(t, platform);
      const out = [];
      const retry = [];
      for (const j of all) {
        if (!j || j.platform !== platform || ["deleted","archived","released"].includes(j.status)) continue;
        if (!String(j.url || "").startsWith("https://www.zhipin.com/job_detail/")) continue;
        const meta = j.meta && typeof j.meta === "object" ? j.meta : {};
        if (needsFact(meta.size) || needsFact(meta.funding)) {
          const queue = meta.facts_checked_at ? retry : out;
          queue.push([j.url, j.company || ""]);
        }
      }
      return out.concat(retry);
    });
  }

  async function updateCompanyFacts(platform, url, size, funding) {
    const key = C.dedupKey(url);
    return tx(["jobs"], "readwrite", async t => {
      const store = t.objectStore("jobs");
      const row = await reqP(store.index("platform_job_key").get([platform, key]));
      if (!row) return false;
      const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
      if (size && needsFact(meta.size) && !needsFact(size)) { meta.size = size; }
      if (funding && needsFact(meta.funding) && !needsFact(funding)) { meta.funding = funding; }
      if (!size && !funding) meta.facts_unlisted = true;
      else delete meta.facts_unlisted;
      meta.facts_checked_at = nowStr();
      row.meta = meta;
      await reqP(store.put(row));
      return {size:needsFact(meta.size) ? "" : meta.size, funding:needsFact(meta.funding) ? "" : meta.funding};
    });
  }

  globalThis.BossStore = {
    profiles, initProfiles, changeProfile, activity,
    activeProfile:()=>active,
    loadConfig,
    saveConfig,
    rules,
    setRules,
    searchCursor,
    unseen,
    storeBatch,
    listJobRows,
    selectedJobs,
    rememberDelivery,
    deliveryIds,
    claimDelivery,
    markDelivered,
    setAside,
    changeBucket,
    countStats,
    countDeliveryHistory,
    clearDelivered,
    jobsMissingCompanyFacts,
    updateCompanyFacts,
    kvGet,
    kvSet,
  };
})();
