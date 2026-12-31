// 配置、搜索 URL、标题匹配与 BOSS 薪资字体解码（由 src/config.rs 移植）
(() => {
  "use strict";

  const PLATFORM_BOSS = "boss";

  const DEFAULT_CONFIG = {
    boss_filters: {},
    platform: "boss",
    selected_platforms: ["boss"],
    keywords: "AI应用开发",
    per_keyword_count: 30,
    cities: ["100010000"],
    custom_cities: [],
    positions: [],
    position_custom: "",
    job_type: "",
    degree: [],
    greeting: "",
    image_path: "",
    liepin_cities: ["060020"],
    liepin_custom_cities: [],
    liepin_pub_time: "3",
    liepin_work_year: "2",
    liepin_edu_level: "040",
    sxs_cities: ["南京"],
    sxs_custom_cities: [],
    sxs_type: "intern",
    sxs_degree: "本科",
    sxs_days: "",
    sxs_months: "",
    sxs_official: "",
    job51_cities: ["070200"],
    job51_custom_cities: [],
    job51_degree: "",
    job51_workyear: "",
    zhilian_cities: ["635"],
    zhilian_custom_cities: [],
    zhilian_et: "",
    zhilian_edu: "",
    zhilian_workexp: "",
    nowcoder_cities: ["南京"],
    nowcoder_custom_cities: [],
    nowcoder_recruit_type: "2",
    interval_secs: 2,
    daily_limit: 150,
    background_tab: true,
    skip_on_error: true,
  };

  function defaultConfig() {
    return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }

  function normalizePlatform(raw) {
    const v = String(raw || "").trim().toLowerCase();
    if (v === "liepin") return "liepin";
    if (v === "shixiseng") return "shixiseng";
    if (v === "job51" || v === "51job") return "job51";
    if (v === "zhilian") return "zhilian";
    if (v === "nowcoder") return "nowcoder";
    return "boss";
  }

  function platformLabel(raw) {
    switch (normalizePlatform(raw)) {
      case "liepin": return "猎聘";
      case "shixiseng": return "实习僧";
      case "job51": return "51job";
      case "zhilian": return "智联招聘";
      case "nowcoder": return "牛客网";
      default: return "BOSS直聘";
    }
  }

  const BOSS_CITY_NAMES = {
    "100010000": "全国",
    "101190100": "南京",
    "101020100": "上海",
    "101010100": "北京",
    "101210100": "杭州",
    "101190400": "苏州",
    "101280600": "深圳",
    "101280100": "广州",
    "101270100": "成都",
    "101200100": "武汉",
    "101110100": "西安",
    "101220100": "合肥",
    "101250100": "长沙",
    "101040100": "重庆",
    "101030100": "天津",
    "101190200": "无锡",
    "101210400": "宁波",
    "101230200": "厦门",
    "101120100": "济南",
    "101120200": "青岛",
    "101180100": "郑州",
  };

  function cityDisplayName(platform, cfg, code) {
    const c = String(code || "").trim();
    if (!c) return "不限城市";
    const custom = (cfg.custom_cities || []).find(item => String(item.code || "").trim() === c);
    if (custom && String(custom.name || "").trim()) return String(custom.name).trim();
    return BOSS_CITY_NAMES[c] || c;
  }

  function decodeBossSalary(raw) {
    let out = "";
    for (const ch of String(raw || "")) {
      const code = ch.codePointAt(0);
      if (code >= 0xe031 && code <= 0xe03a) {
        out += String.fromCharCode(48 + (code - 0xe031));
      } else if (code >= 0xe8f0 && code <= 0xe8f9) {
        out += String.fromCharCode(48 + (code - 0xe8f0));
      } else if (code >= 0xe000 && code <= 0xf8ff) {
        // 过滤其他私有区字符
      } else {
        out += ch;
      }
    }
    return out.trim();
  }

  function looksLikeSalary(text) {
    const t = Array.from(String(text || "")).filter(c => !/\s/.test(c)).join("");
    if (!t) return false;
    if (["面议", "薪资面议", "待遇面议"].includes(t)) return true;
    if (!/^[0-9]/.test(t)) return false;
    const allowed = /^[0-9~\-·KkWw元/天时月薪*.,]+$/;
    return allowed.test(t) && /[KkWw元薪]/.test(t);
  }

  function stripTrailingSalary(line) {
    const chars = Array.from(line);
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] >= "0" && chars[i] <= "9") {
        const suffix = chars.slice(i).join("");
        if (looksLikeSalary(suffix)) return chars.slice(0, i).join("").trimEnd();
      }
    }
    return line;
  }

  function cleanBossTitle(raw) {
    if (!raw) return "";
    const parts = [];
    for (const line of String(raw).split("\n")) {
      const decoded = decodeBossSalary(line);
      const stripped = stripTrailingSalary(decoded);
      const trimmed = stripped.trim();
      if (!trimmed || looksLikeSalary(trimmed)) continue;
      parts.push(trimmed);
    }
    if (!parts.length) return decodeBossSalary(raw).replace(/\n/g, " ").trim();
    return parts.join(" ").trim();
  }

  function normalizeTitleText(text) {
    return Array.from(String(text || ""))
      .filter(ch => !/\s/.test(ch) && ch !== "\u200b" && ch !== "\ufeff")
      .map(ch => {
        const code = ch.codePointAt(0);
        if (code >= 0xff01 && code <= 0xff5e) return String.fromCharCode(code - 0xfee0);
        return ch;
      })
      .join("")
      .toLowerCase();
  }

  function isAgentDevelopment(keyword) {
    return ["agent开发", "agent研发", "智能体开发", "智能体研发"].includes(normalizeTitleText(keyword));
  }

  function searchQueries(keyword, expand) {
    const queries = [keyword];
    if (expand && isAgentDevelopment(keyword)) {
      for (const term of ["智能体开发", "Agent研发", "智能体研发", "AI Agent", "智能体"]) {
        if (normalizeTitleText(term) !== normalizeTitleText(keyword)) queries.push(term);
      }
      if (normalizeTitleText(keyword) !== "agent开发") queries.splice(1, 0, "Agent开发");
    }
    return queries;
  }

  function matchesTitleKeyword(title, keyword) {
    const titleN = normalizeTitleText(title);
    if (isAgentDevelopment(keyword)) {
      return (titleN.includes("agent") || titleN.includes("智能体")) &&
        (titleN.includes("开发") || titleN.includes("研发"));
    }
    const kwN = normalizeTitleText(keyword);
    if (!kwN) return true;
    if (titleN.includes(kwN)) return true;
    return String(keyword).split(/\s+/).filter(Boolean).every(word => {
      const w = normalizeTitleText(word);
      if (!w) return true;
      // 保持 C++、.NET、GPT-4 等技术名词完整，同时允许中文与英文片段分开出现
      const pieces = [];
      let start = 0;
      let prevAscii = null;
      for (let i = 0; i < w.length; i++) {
        const ascii = w.charCodeAt(i) < 128;
        if (prevAscii !== null && prevAscii !== ascii) {
          pieces.push(w.slice(start, i));
          start = i;
        }
        prevAscii = ascii;
      }
      pieces.push(w.slice(start));
      return pieces.every(p => !p || titleN.includes(p));
    });
  }

  function requiresTitleKeyword(cfg) {
    const f = cfg && cfg.boss_filters;
    return !(f && typeof f === "object" && f.exact === false);
  }

  function splitKeywords(raw) {
    const seen = new Set();
    const out = [];
    for (const part of String(raw || "").split(/[,，、\n;；]/)) {
      const trimmed = part.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
      }
    }
    return out;
  }

  function mergedPositions(cfg) {
    const seen = new Set();
    const out = [];
    for (const p of cfg.positions || []) {
      const t = String(p || "").trim();
      if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    }
    for (const p of String(cfg.position_custom || "").split(/[,，、\s;；]/)) {
      const t = p.trim();
      if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    }
    return out.join(",");
  }

  function effectiveCities(platform, cfg) {
    const src = Array.isArray(cfg.cities) ? cfg.cities : [];
    const seen = new Set();
    const out = [];
    for (const c of src) {
      for (const part of String(c || "").split(/[,，、\s]/)) {
        const t = part.trim();
        if (t && !seen.has(t)) { seen.add(t); out.push(t); }
      }
    }
    return out.length ? out : [""];
  }

  function buildBossSearchUrl(cfg, cityCode, keyword) {
    const params = [];
    const city = String(cityCode || "").trim();
    if (city) params.push("city=" + encodeURIComponent(city));
    const pos = mergedPositions(cfg);
    if (pos) params.push("position=" + pos);
    const jt = String(cfg.job_type || "").trim();
    if (jt) params.push("jobType=" + encodeURIComponent(jt));
    const deg = (cfg.degree || []).map(s => String(s || "").trim()).filter(Boolean).join(",");
    if (deg) params.push("degree=" + deg);
    const kw = String(keyword || "").trim();
    if (kw) params.push("query=" + encodeURIComponent(kw));
    return params.length
      ? "https://www.zhipin.com/web/geek/jobs?" + params.join("&")
      : "https://www.zhipin.com/web/geek/jobs";
  }

  function buildSearchUrl(platform, cfg, cityCode, keyword) {
    return buildBossSearchUrl(cfg, cityCode, keyword);
  }

  function dedupKey(url) {
    const raw = String(url || "");
    const hashIdx = raw.indexOf("#");
    if (hashIdx >= 0) {
      for (const part of raw.slice(hashIdx + 1).split("&")) {
        if (part.startsWith("job51_id=") && part.length > "job51_id=".length)
          return "job51:" + part.slice("job51_id=".length);
        if (part.startsWith("zl_id=") && part.length > "zl_id=".length)
          return "zhilian:" + part.slice("zl_id=".length);
      }
    }
    return raw.split(/[?#]/)[0] || raw;
  }

  function normalizeConfig(raw) {
    const base = defaultConfig();
    if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        if (value === undefined) continue;
        base[key] = value;
      }
      if (Array.isArray(raw.selected_platforms)) base.selected_platforms = ["boss"];
    }
    base.platform = "boss";
    base.selected_platforms = ["boss"];
    base.greeting = "";
    base.image_path = "";
    if (!base.boss_filters || typeof base.boss_filters !== "object") base.boss_filters = {};
    const limit = Number(base.daily_limit);
    base.daily_limit = !Number.isFinite(limit) || limit === 0 ? 150 : Math.min(150, Math.max(1, Math.trunc(limit)));
    base.per_keyword_count = Math.max(1, Number(base.per_keyword_count) || 30);
    base.interval_secs = Math.max(1, Number(base.interval_secs) || 1);
    return base;
  }

  globalThis.BossConfig = {
    PLATFORM_BOSS,
    defaultConfig,
    normalizeConfig,
    normalizePlatform,
    platformLabel,
    cityDisplayName,
    decodeBossSalary,
    cleanBossTitle,
    matchesTitleKeyword,
    requiresTitleKeyword,
    searchQueries,
    isAgentDevelopment,
    splitKeywords,
    effectiveCities,
    mergedPositions,
    buildBossSearchUrl,
    buildSearchUrl,
    dedupKey,
    normalizeTitleText,
  };
})();
