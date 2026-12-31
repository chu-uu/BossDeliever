
    const catalogReady=chrome.runtime.sendMessage({type:"api",path:"/api/profiles",method:"GET",query:{}});
    async function localApi(url, options = {}) {
      if (!url.startsWith("/api/")) throw Error("仅支持本地请求");
      const u = new URL(url, location.origin);
      const catalog=await catalogReady;
      if (!catalog?.active) throw Error("本地用户加载失败，请刷新控制台");
      const query = {profile:catalog.active};
      for (const [k, v] of u.searchParams) query[k] = v;
      const method = (options.method || "GET").toUpperCase();
      let body = null;
      if (options.body != null) {
        if (typeof options.body === "string") {
          try { body = JSON.parse(options.body); } catch { body = options.body; }
        } else {
          body = options.body;
        }
      }
      const result = await chrome.runtime.sendMessage({ type: "api", path: u.pathname, query, method, body });
      if (result?.stale) { location.reload(); throw Error(result.error); }
      if (result === undefined) throw Error("扩展后台无响应，请在扩展管理页重新加载扩展");
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    // The selected year is a cutoff. An unknown year or preference must not hide a role.
// Return "earlier" only if every hard graduation constraint ends before the cutoff.
globalThis.classifyGraduation = (input, target) => {
  if (!target) return "unfiltered";
  target = Number(target);
  const year = "(?:(?:19|20|21)?[0-9]{2})";
  // Treat an abbreviated cohort as the closest year to the selected cutoff.
  const resolveYear = raw => raw.length===4 ? Number(raw) :
    Number(raw)+100*Math.round((target-Number(raw))/100);
  const text = String(input || "").normalize("NFKC")
    .replace(/[ \t]/g,"")
    .replace(new RegExp("("+year+")年(及以前|及之前|以前|之前|及以后|及之后|以后|之后)毕业","g"),"$1届$2")
    .replace(new RegExp("("+year+")届?\\(含(?:本届)?\\)(以前|之前|前)","g"),"$1届及以前");
  if (/毕业年份不限|不限毕业年份|不限届别|不限届数|届别不限|毕业时间不限|各届均可|不限毕业时间/.test(text)) return "keep";

  const marker = "(?:年?届|年(?:[0-9]{1,2}月)?(?:应届)?毕业)";
  const sep = "(?:以及|或者|[、,/&+及和或与—–~至到-])";
  const exp = new RegExp("(?<![0-9第])"+year+"(?:(?:"+marker+"|年)?"+sep+year+")*"+marker, "g");
  let earlier=false;
  for (const token of text.matchAll(exp)) {
    const raw=token[0];
    const years=Array.from(raw.matchAll(new RegExp("(?<![0-9])"+year+"(?![0-9月])","g")), m=>resolveYear(m[0]));
    const prefix=text.slice(0,token.index).split(/[。；;，,\n!?【】()]/).pop().slice(-16);
    const tail=text.slice(token.index+raw.length);
    const suffix=tail.split(/[。；;，,\n!?【】()]/)[0].slice(0,20);
    const last=Math.max(...years);
    const strict=/(?:仅限|限定|只招|限招|仅招|仅面向|必须|限于|只接受|只要|仅接受|不晚于|早于)/.test(prefix);
    if (/(?:不招收?|不接受|不面向|不考虑|不支持|排除|谢绝|不含|不要|非|不收|不招募|不限于)$/.test(prefix) ||
        /^(?:的)?(?:应届生|同学|学生|毕业生)?(?:不招|勿投|请勿|不考虑|不能投|不接受|不符合|不满足)/.test(suffix)) continue;
    if (!strict && (/(?:优先|欢迎|最好|倾向|建议|不限|优选|更希望|为佳)/.test(prefix+suffix) ||
        /^\((?:优先|优选|为佳)/.test(tail))) {
      if(last>=target) return "keep";
      continue;
    }
    // A lower bound, vague direction or open end is not an upper bound.
    if (/^(?:(?:及|或|含|和)?(?:以后|之后|往后|以上|以下|更晚)|后(?!端|台|勤|期)|\+|起)/.test(suffix) ||
        /(?:不早于|晚于|从|自)$/.test(prefix)) return "keep";
    const exclusive = (/^(?:以前|之前|前(?!端|台|沿|置))/.test(suffix) && !/^(以前|之前|前)\(含/.test(tail)) ||
      (/(?:早于)$/.test(prefix) && !/不早于$/.test(prefix));
    if (last-(exclusive?1:0) >= target) return "keep";
    earlier=true;
  }
  return earlier ? "earlier" : "keep";
};

    const bossCodes = {};
    const BUILTIN_BOSS_CITIES = [
      { name: "全国", code: "100010000" },
      { name: "南京", code: "101190100" },
      { name: "上海", code: "101020100" },
      { name: "北京", code: "101010100" },
      { name: "杭州", code: "101210100" },
      { name: "苏州", code: "101190400" },
      { name: "深圳", code: "101280600" },
      { name: "广州", code: "101280100" },
      { name: "成都", code: "101270100" },
      { name: "武汉", code: "101200100" },
      { name: "西安", code: "101110100" },
      { name: "合肥", code: "101220100" },
      { name: "长沙", code: "101250100" },
      { name: "重庆", code: "101040100" },
      { name: "天津", code: "101030100" },
      { name: "无锡", code: "101190200" },
      { name: "宁波", code: "101210400" },
      { name: "厦门", code: "101230200" },
      { name: "济南", code: "101120100" },
      { name: "青岛", code: "101120200" },
      { name: "郑州", code: "101180100" }
    ];

    const BUILTIN_LIEPIN_CITIES = [
      { name: "全国", code: "410" },
      { name: "南京", code: "060020" },
      { name: "上海", code: "020" },
      { name: "北京", code: "010" },
      { name: "杭州", code: "070020" },
      { name: "苏州", code: "060080" },
      { name: "深圳", code: "050090" },
      { name: "广州", code: "050020" },
      { name: "成都", code: "280020" },
      { name: "武汉", code: "170020" },
      { name: "西安", code: "270020" },
      { name: "合肥", code: "080020" },
      { name: "长沙", code: "180020" },
      { name: "重庆", code: "040" },
      { name: "天津", code: "030" },
      { name: "无锡", code: "060100" },
      { name: "宁波", code: "070030" },
      { name: "厦门", code: "090040" },
      { name: "济南", code: "250020" },
      { name: "青岛", code: "250070" },
      { name: "郑州", code: "150020" }
    ];

    const BUILTIN_SXS_CITIES = [
      "全国", "南京", "上海", "北京", "杭州", "苏州", "深圳", "广州", "成都", "武汉",
      "西安", "合肥", "长沙", "重庆", "天津", "无锡", "宁波", "厦门", "济南", "青岛", "郑州"
    ].map(name => ({ name, code: name }));

    const BUILTIN_JOB51_CITIES = [
      { name: "全国", code: "000000" },
      { name: "南京", code: "070200" },
      { name: "上海", code: "020000" },
      { name: "北京", code: "010000" },
      { name: "杭州", code: "080200" },
      { name: "苏州", code: "070300" },
      { name: "深圳", code: "040000" },
      { name: "广州", code: "030200" },
      { name: "成都", code: "090200" },
      { name: "武汉", code: "180200" },
      { name: "西安", code: "200200" },
      { name: "合肥", code: "150200" },
      { name: "长沙", code: "190200" },
      { name: "重庆", code: "060000" },
      { name: "天津", code: "050000" },
      { name: "无锡", code: "070400" },
      { name: "宁波", code: "080300" },
      { name: "厦门", code: "110300" },
      { name: "济南", code: "120200" },
      { name: "青岛", code: "120300" },
      { name: "郑州", code: "170200" }
    ];

    const BUILTIN_ZHILIAN_CITIES = [
      { name: "全国", code: "489" },
      { name: "南京", code: "635" },
      { name: "上海", code: "538" },
      { name: "北京", code: "530" },
      { name: "杭州", code: "653" },
      { name: "苏州", code: "639" },
      { name: "深圳", code: "765" },
      { name: "广州", code: "763" },
      { name: "成都", code: "801" },
      { name: "武汉", code: "736" },
      { name: "西安", code: "854" },
      { name: "合肥", code: "664" },
      { name: "长沙", code: "749" },
      { name: "重庆", code: "551" },
      { name: "天津", code: "531" },
      { name: "无锡", code: "636" },
      { name: "宁波", code: "654" },
      { name: "厦门", code: "682" },
      { name: "济南", code: "702" },
      { name: "青岛", code: "703" },
      { name: "郑州", code: "719" }
    ];

    const BUILTIN_NOWCODER_CITIES = BUILTIN_SXS_CITIES;

    let currentPlatform = "boss";
    let bossSelectedCities = ["101190100"];
    let liepinSelectedCities = ["060020"];
    let sxsSelectedCities = ["南京"];
    let job51SelectedCities = ["070200"];
    let zhilianSelectedCities = ["635"];
    let nowcoderSelectedCities = ["南京"];
    let bossCustomCities = [];
    let liepinCustomCities = [];
    let sxsCustomCities = [];
    let job51CustomCities = [];
    let zhilianCustomCities = [];
    let nowcoderCustomCities = [];
    let cachedExtDir = "";
    let lastLogCount = 0;
    let lastLogTail = "";
    let isCurrentlyPaused = false;
    let clearConfirmTimer = null;
    let shutdownConfirmTimer = null;
    let pendingJobsCache = [];
    let remainingIds = new Set();

    function activeBuiltinCities() {
      if (currentPlatform === "liepin") return BUILTIN_LIEPIN_CITIES;
      if (currentPlatform === "shixiseng") return BUILTIN_SXS_CITIES;
      if (currentPlatform === "job51") return BUILTIN_JOB51_CITIES;
      if (currentPlatform === "zhilian") return BUILTIN_ZHILIAN_CITIES;
      if (currentPlatform === "nowcoder") return BUILTIN_NOWCODER_CITIES;
      const codes=new Set(BUILTIN_BOSS_CITIES.map(c=>c.code));
      return BUILTIN_BOSS_CITIES.concat(Object.entries(bossCodes).filter(([,code])=>!codes.has(code)).map(([name,code])=>({name,code})));
    }

    function activeCustomCities() {
      if (currentPlatform === "liepin") return liepinCustomCities;
      if (currentPlatform === "shixiseng") return sxsCustomCities;
      if (currentPlatform === "job51") return job51CustomCities;
      if (currentPlatform === "zhilian") return zhilianCustomCities;
      if (currentPlatform === "nowcoder") return nowcoderCustomCities;
      return bossCustomCities;
    }

    function syncSelectedCitiesFromDom() {
      const checked = uniqueList(
        Array.from(document.querySelectorAll('#cityGroup input[type="checkbox"]:checked')).map(el => el.value)
      );
      if (currentPlatform === "liepin") liepinSelectedCities = checked;
      else if (currentPlatform === "shixiseng") sxsSelectedCities = checked;
      else if (currentPlatform === "job51") job51SelectedCities = checked;
      else if (currentPlatform === "zhilian") zhilianSelectedCities = checked;
      else if (currentPlatform === "nowcoder") nowcoderSelectedCities = checked;
      else bossSelectedCities = checked;
    }

    function getSelectedExecPlatforms() {
      const checked = Array.from(
        document.querySelectorAll('#execPlatformGroup input[type="checkbox"]:checked')
      ).map(el => el.value);
      return checked.length ? uniqueList(checked) : [currentPlatform];
    }

    function setSelectedExecPlatforms(list) {
      list=["boss"];
      const set = new Set((list && list.length ? list : [currentPlatform]));
      document.querySelectorAll('#execPlatformGroup input[type="checkbox"]').forEach(cb => {
        cb.checked = set.has(cb.value);
      });
      updateExecPlatformBadge();
    }

    function updateExecPlatformBadge() {
      const checked = Array.from(
        document.querySelectorAll('#execPlatformGroup input[type="checkbox"]:checked')
      ).map(el => el.value);
      const badge = document.getElementById("execPlatBadge");
      if (!badge) return;
      if (checked.length > 1) {
        badge.textContent = `并发 ${checked.length} 平台`;
      } else if (checked.length === 1) {
        badge.textContent = "单平台";
      } else {
        badge.textContent = "默认当前";
      }
    }

    function selectAllExecPlatforms() {
      setSelectedExecPlatforms(["boss", "liepin", "shixiseng", "job51", "zhilian", "nowcoder"]);
    }

    function selectOnlyCurrentPlatform() {
      setSelectedExecPlatforms([currentPlatform]);
    }

    function switchPlatform(platform) {
      if (platform === currentPlatform) return;
      pane("bucket").value="pending";
      clearListFilters();
      pane("filterSearch").value="";
      const prevChecked = Array.from(
        document.querySelectorAll('#execPlatformGroup input[type="checkbox"]:checked')
      ).map(el => el.value);
      syncSelectedCitiesFromDom();
      currentPlatform = "boss";
      // 若用户未多选平台（仅选了之前的单个平台），切换编辑标签页时自动跟随当前平台
      if (prevChecked.length <= 1) {
        setSelectedExecPlatforms([currentPlatform]);
      }
      applyPlatformView();
      pollStatus();
      if (!document.getElementById("viewPending").classList.contains("view-hidden")) {
        loadPendingJobs();
      }
    }

    function applyPlatformView() {
      const isBoss = currentPlatform === "boss";
      const isLiepin = currentPlatform === "liepin";
      const isSxs = currentPlatform === "shixiseng";
      const isJob51 = currentPlatform === "job51";
      const isZhilian = currentPlatform === "zhilian";
      const isNowcoder = currentPlatform === "nowcoder";
      document.getElementById("platBoss").classList.toggle("active", isBoss);
      document.getElementById("platLiepin").classList.toggle("active", isLiepin);
      document.getElementById("platSxs").classList.toggle("active", isSxs);
      document.getElementById("platJob51").classList.toggle("active", isJob51);
      document.getElementById("platZhilian").classList.toggle("active", isZhilian);
      document.getElementById("platNowcoder").classList.toggle("active", isNowcoder);
      document.getElementById("bossFilters").classList.toggle("view-hidden", !isBoss);
      document.getElementById("liepinFilters").classList.toggle("view-hidden", !isLiepin);
      document.getElementById("sxsFilters").classList.toggle("view-hidden", !isSxs);
      document.getElementById("job51Filters").classList.toggle("view-hidden", !isJob51);
      document.getElementById("zhilianFilters").classList.toggle("view-hidden", !isZhilian);
      document.getElementById("nowcoderFilters").classList.toggle("view-hidden", !isNowcoder);
      document.getElementById("bossResumeFields").classList.toggle("view-hidden", !isBoss);
      document.getElementById("liepinResumeNote").classList.toggle("view-hidden", !isLiepin);
      document.getElementById("sxsResumeNote").classList.toggle("view-hidden", !isSxs);
      document.getElementById("job51ResumeNote").classList.toggle("view-hidden", !isJob51);
      document.getElementById("zhilianResumeNote").classList.toggle("view-hidden", !isZhilian);
      document.getElementById("nowcoderResumeNote").classList.toggle("view-hidden", !isNowcoder);

      pane("newCityCode").value = "";
      const suggestions = isBoss ? [...new Set([...BUILTIN_BOSS_CITIES.map(c=>c.name),...Object.keys(bossCodes)])] : [];
      pane("citySuggestions").replaceChildren(...suggestions.map(name=>new Option(name,name)));
      updateCityHint();

      const selected = isLiepin
        ? liepinSelectedCities
        : isSxs
          ? sxsSelectedCities
          : isJob51
            ? job51SelectedCities
            : isZhilian
              ? zhilianSelectedCities
              : isNowcoder
                ? nowcoderSelectedCities
                : bossSelectedCities;
      renderCityChips(selected);
    }

    function openDeliveryHistory() {
      switchView("delivered");
      window.scrollTo(0,0);
    }

    function setActiveTab(id) {
      for(const tab of document.querySelectorAll(".nav-tabs .nav-tab")){
        const active=tab.id===id;
        tab.classList.toggle("active",active);
        if(active)tab.setAttribute("aria-current","page");
        else tab.removeAttribute("aria-current");
      }
    }

    function switchView(view) {
      const showList = view !== "console";
      if(showList){
        clearListFilters();
        pane("filterSearch").value="";
        pane("bucket").value=view;
      }
      pane("viewConsole").classList.toggle("view-hidden",showList);
      pane("viewPending").classList.toggle("view-hidden",!showList);
      if(showList)return loadPendingJobs();
      setActiveTab("tabConsole");
    }

    new ResizeObserver(([entry])=>{
      document.documentElement.style.setProperty("--barTop", Math.ceil(entry.target.offsetHeight)+"px");
    }).observe(document.querySelector(".header"));
    let shown = [], queueRequest = 0, loadingList = true, isRunning = false;
    let words = null, loadingRules = false, savingRules = false;
    const pane = id => document.getElementById(id);
    const yearPicker=pane("yearPicker"), yearGrid=pane("yearGrid");
    const minYear=1900, maxYear=2199, pageSize=12, thisYear=new Date().getFullYear();
    let yearTrigger=null, pageStart=minYear, selectedYear=null;

    function positionPicker(trigger,picker,close) {
      if(!trigger)return;
      const rect=trigger.getBoundingClientRect();
      if(!rect.width || rect.bottom<=0 || rect.top>=innerHeight)return close();
      const gap=6, edge=8;
      const below=innerHeight-rect.bottom-gap-edge, above=rect.top-gap-edge;
      // Anchor all four panels on the same side. Long lists scroll inside
      // the available space so their trigger and action buttons stay visible.
      const openUp=below<215 && above>below;
      picker.style.maxHeight=Math.floor(Math.max(0,openUp?above:below))+"px";
      const x=Math.min(innerWidth-picker.offsetWidth-edge,rect.left);
      picker.style.left=Math.max(edge,x)+"px";
      picker.style.top=(openUp ? rect.top-gap-picker.offsetHeight : rect.bottom+gap)+"px";
    }
    function bindPicker(panel,getTrigger,close,position) {
      for(const event of ["pointerdown","focusin"])document.addEventListener(event,e=>{
        const trigger=getTrigger();
        if(trigger && !panel.contains(e.target) && !trigger.contains(e.target))close();
      });
      document.addEventListener("keydown",e=>{
        if(getTrigger() && e.key==="Escape"){e.preventDefault();close(true)}
      });
      window.addEventListener("resize",position);
      window.addEventListener("scroll",position,{passive:true});
      pane("viewPending").addEventListener("animationend",position);
    }
    function positionYearPicker() { positionPicker(yearTrigger,yearPicker,closeYearPicker); }
    function showYearPage(year,focus=false) {
      year=Math.max(minYear,Math.min(maxYear,year));
      pageStart=minYear+Math.floor((year-minYear)/pageSize)*pageSize;
      const end=Math.min(pageStart+pageSize-1,maxYear);
      pane("yearRange").textContent=pageStart+" – "+end+" 年";
      pane("prevYears").disabled=pageStart===minYear;
      pane("nextYears").disabled=end===maxYear;
      pane("clearYear").setAttribute("aria-pressed",selectedYear===null);
      yearGrid.replaceChildren(...Array.from({length:end-pageStart+1},(_,i)=>{
        const y=pageStart+i, btn=document.createElement("button");
        btn.type="button";
        btn.textContent=btn.value=String(y);
        btn.setAttribute("aria-label",y+" 届");
        btn.setAttribute("aria-pressed",y===selectedYear);
        if(y===thisYear)btn.setAttribute("aria-current","date");
        btn.tabIndex=y===year ? 0 : -1;
        return btn;
      }));
      positionYearPicker();
      if(focus)yearGrid.children[year-pageStart].focus({preventScroll:true});
    }
    function closeYearPicker(restoreFocus=false) {
      if(!yearTrigger)return;
      const trigger=yearTrigger;
      yearTrigger=null;
      yearPicker.hidden=true;
      trigger.setAttribute("aria-expanded","false");
      if(restoreFocus)trigger.focus({preventScroll:true});
    }
    for(const trigger of [pane("gradYear"),pane("filterYear")]) {
      trigger.addEventListener("click",e=>{
        if(yearTrigger===trigger)return closeYearPicker(true);
        closeYearPicker();
        yearTrigger=trigger;
        trigger.setAttribute("aria-expanded","true");
        yearPicker.hidden=false;
        showYearPage(Number(trigger.value)||thisYear,e.detail===0);
      });
    }
    pane("prevYears").onclick=()=>showYearPage(pageStart-pageSize);
    pane("nextYears").onclick=()=>showYearPage(pageStart+pageSize);
    pane("todayYears").onclick=()=>showYearPage(thisYear,true);
    function chooseYear(value) {
      closeYearPicker(true);
      if(pane("gradYear").value!==value)changeYear(value);
    }
    pane("clearYear").onclick=()=>chooseYear("");
    yearGrid.onclick=e=>{if(e.target.matches("button"))chooseYear(e.target.value)};
    yearPicker.addEventListener("keydown",e=>{
      const steps={ArrowLeft:-1,ArrowRight:1,ArrowUp:-4,ArrowDown:4,PageUp:-pageSize,PageDown:pageSize};
      if(!yearGrid.contains(e.target) || !Object.hasOwn(steps,e.key))return;
      e.preventDefault();
      showYearPage(Number(e.target.value)+steps[e.key],true);
    });
    bindPicker(yearPicker,()=>yearTrigger,closeYearPicker,positionYearPicker);

    function changeYear(value) {
      const year=Number(value);
      selectedYear=Number.isInteger(year) && year>=minYear && year<=maxYear ? year : null;
      for(const control of [pane("gradYear"),pane("filterYear")]) {
        control.value=selectedYear ? String(selectedYear) : "";
        control.textContent=selectedYear ? selectedYear+" 届" : "毕业届别不限";
        control.setAttribute("aria-label",selectedYear ? "毕业届别 "+selectedYear+" 届" : "毕业届别不限");
        control.classList.toggle("has-value",!!selectedYear);
      }
      pane("yearTip").textContent=selectedYear
        ? "只跳过明确限定在 "+selectedYear+" 届之前的岗位。未注明届别、仅写优先或欢迎的岗位都会保留。"
        : "不按毕业年份筛选。选择届别后，待投列表也会同步筛选。";
      if(!loadingList)renderPendingJobs();
    }
    function matchesYear(job) {
      return !selectedYear || classifyGraduation(job.title+"\n"+(job.cohort_hint||""),selectedYear)!=="earlier";
    }
    const buckets = { pending:"待投", deleted:"已删除", held:"手动暂缓", blocked:"公司暂缓", closed:"已结束", review:"待核实", contacted:"已沟通或已申请", cohort:"届别待核实" };
    const platformsCN = { boss:"BOSS直聘", liepin:"猎聘", shixiseng:"实习僧", job51:"前程无忧", zhilian:"智联招聘", nowcoder:"牛客网" };
    const selectedIds = () => Array.from(document.querySelectorAll(".pick:checked"), e=>Number(e.value));
    let foldStorageKey="jobdeliver.collapsedGroups.v1";
    function readCollapsedGroups() {
      try {
        const stored=JSON.parse(localStorage.getItem(foldStorageKey)||"[]");
        if(Array.isArray(stored))return new Set(stored);
      } catch {}
      return new Set();
    }
    let collapsedGroups=readCollapsedGroups();
    function toggleGroup(button) {
      const body=pane(button.getAttribute("aria-controls"));
      body.hidden=!body.hidden;
      button.setAttribute("aria-expanded",String(!body.hidden));
      const key=button.dataset.groupKey;
      try {
        const stored=readCollapsedGroups();
        if(body.hidden)stored.add(key);else stored.delete(key);
        localStorage.setItem(foldStorageKey,JSON.stringify([...stored]));
        collapsedGroups=stored;
      } catch {
        if(body.hidden)collapsedGroups.add(key);else collapsedGroups.delete(key);
        showToast("浏览器未允许保存，折叠状态只在本页保留");
      }
    }
    function pickGroup(box) {
      for(const row of box.closest(".city-card").querySelectorAll(".pick"))row.checked=box.checked;
      showSelection();
    }
    function showSelection() {
      for(const box of document.querySelectorAll(".group-pick")) {
        const group=box.closest(".city-card");
        const rows=group.querySelectorAll(".pick");
        const count=Array.from(rows).filter(row=>row.checked).length;
        const badge=group.querySelector(".count-tag");
        const message=count ? "已选 "+count+" / "+rows.length : rows.length+" 个岗位";
        if(badge.textContent!==message)badge.textContent=message;
        box.checked=count===rows.length;
        box.indeterminate=count>0 && count<rows.length;
        box.disabled=isRunning || loadingList;
      }
      const n=selectedIds().length, bucket=pane("bucket").value;
      const disabled=loadingList || isRunning;
      const selectable=pane("pendingContainer").querySelectorAll(".pick").length;
      const all=pane("selectAllResults");
      pane("selectResults").hidden=!selectable;
      all.checked=selectable>0 && n===selectable;
      all.indeterminate=n>0 && n<selectable;
      all.disabled=disabled;
      const delivered=bucket==="delivered";
      const readOnly=delivered || bucket==="blocked" || (bucket==="contacted" && !shown.length);
      pane("selection").textContent=delivered ? shown.length+" 条记录" :
        isRunning ? "任务进行中，结束后可调整岗位" : "筛选出 "+shown.length+" 个 · 已勾选 "+n+" 个";
      pane("exportHistoryButton").hidden=!delivered;
      const remaining=shown.filter(j=>remainingIds.has(j.id)).length;
      pane("pickRemaining").hidden=bucket!=="pending" || !remaining;
      pane("pickRemaining").disabled=disabled;
      pane("pickRemaining").textContent="勾选未完成项 ("+remaining+")";
      pane("backfillFacts").hidden=!["pending","held"].includes(bucket);
      pane("backfillFacts").disabled=disabled || !pendingJobsCache.length;
      pane("sendSome").hidden=bucket!=="pending";
      pane("sendSome").disabled=disabled||!n;
      pane("hold").hidden=readOnly;
      pane("hold").disabled=disabled||!n;
      pane("hold").textContent=bucket==="pending"?"暂缓勾选项":bucket==="held"?"移回待投":"恢复勾选项";
      pane("release").hidden=!["pending","held","deleted"].includes(bucket)||readOnly;
      pane("release").disabled=disabled||!n;
      pane("remove").disabled=disabled||!n;
      pane("remove").hidden=bucket==="deleted"||readOnly;
      const note={
        cohort:"详情明确限定更早的毕业届别，已跳过。可在核实后恢复。",
        pending:selectedYear ? "只排除明确要求 "+selectedYear+" 届之前的岗位，未注明届别的保留。更改筛选会清空勾选。" : "城市和关键词可多选。更改筛选会清空勾选。",
        blocked:"这些公司已暂停投递。可在控制台「岗位筛选」下编辑并保存公司名单。",
        deleted:"删除后不再采集。可选中记录恢复到待投列表。",
        held:"这里只保存你手动暂缓的岗位，不参与投递。移回后需另行确认投递。公司暂缓和届别筛选仍然生效。",
        closed:"页面曾提示招聘结束。请打开岗位核对，仍在招聘的可恢复到待投，恢复不会自动发送。",
        review:"页面无法确认、按钮不可用或投递结果不明。请先点击岗位核实，避免重复投递。",
        delivered:"「已投递」显示本地确认完成的岗位。「已沟通或已申请」显示平台已有沟通或申请、助手跳过后续发送的岗位。",
        contacted:"平台已有沟通或申请而跳过的岗位，核实后可恢复。"
      }[bucket]||"";
      const titleExcluded=bucket==="pending" && pane("matchTitleKeyword").checked ?
        pendingJobsCache.filter(job=>job.bucket==="pending" && job.title_keyword_match===false).length : 0;
      pane("actionNote").textContent=titleExcluded ?
        "已隐藏 "+titleExcluded+" 个标题与采集关键词不符的岗位。可在控制台关闭标题限制。 "+note : note;
    }
    pane("pickRemaining").addEventListener("click",()=>{
      for(const box of pane("pendingContainer").querySelectorAll(".pick"))
        box.checked=remainingIds.has(Number(box.value));
      showSelection();
      showToast("已勾选当前筛选范围内的未完成岗位，请核对后确认投递");
    });
    pane("backfillFacts").addEventListener("click",async()=>{
      if(isRunning || !confirm("将逐个读取本地岗位缺失的公司信息，范围包括历史岗位。不会发起沟通。继续吗？"))return;
      try {
        const result=await localApi("/api/backfill-facts",{method:"POST"}).then(r=>r.json());
        if(!result.ok)return alert(result.error);
        switchView("console");
        await pollStatus();
      } catch {alert("请先查看任务状态，确认补查是否已启动。")}
    });
    function pickResults(checked) {
      pane("pendingContainer").querySelectorAll(".pick").forEach(box=>box.checked=checked);
      showSelection();
    }
    function exportHistory(){
      const jobs=pendingJobsCache.filter(j=>inJobGroup(j,"delivered"));
      const rows=jobs.map(({title,company,bucket,city_name,delivered_at,meta})=>({title,company,bucket,city_name,delivered_at,meta}));
      const a=document.createElement("a");
      a.href=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}));
      a.download="BOSS-投递与沟通记录.json";
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }
    async function editQueue(action,ids=[]) {
      if(isRunning||loadingList)return;
      if(action==="release"&&!confirm("将 "+ids.length+" 个岗位移出当前列表？保留历史，下次搜索命中并符合条件时可重新采集。"))return;
      if(action==="remove"&&!confirm("移除勾选的 "+ids.length+" 个岗位？以后不再采集，可在已删除中恢复。"))return;
      const platform=currentPlatform;
      const returning=action==="restore" && pane("bucket").value==="held";
      try {
        const r=await localApi("/api/queue",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({platform,action,ids})}).then(r=>r.json());
        if(!r.ok)throw Error(r.error);
        showToast("已更新 "+r.count+" 个岗位");
        if(returning && currentPlatform===platform && pane("bucket").value==="held" && pane("tabHeld").classList.contains("active")){
          await switchView("pending");
          if(pane("bucket").value==="pending" && currentPlatform===platform && !loadingList){
            const restored=new Set(ids);
            for(const box of document.querySelectorAll(".pick"))box.checked=restored.has(Number(box.value));
            showSelection();
            const n=selectedIds().length;
            showToast("已勾选 "+n+" 个待投岗位，尚未投递"+(n<ids.length?"。其余请检查公司暂缓或届别筛选":""));
          }
        }else{
          await loadPendingJobs();
          if(action==="hold")showToast("已移入顶部的“暂缓岗位”");
        }
        pollStatus();
      }catch(e){alert(e.message)}
    }
    function parseRules() {
      return [...new Set(pane("companyWords").value.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean))];
    }
    function updateRulesControls() {
      pane("companyWords").disabled=words===null||savingRules;
      pane("saveRules").disabled=words===null||loadingRules||savingRules||isRunning;
    }
    function applyCompanyRules(nextWords) {
      const input=pane("companyWords");
      if(!input.dataset.dirty || JSON.stringify(nextWords)!==JSON.stringify(words)){
        input.value=nextWords.join("，");
        delete input.dataset.dirty;
      }
      words=nextWords;
      pane("wordCount").textContent=words.length+" 个关键词";
      updateRulesControls();
    }
    async function loadCompanyRules() {
      if(loadingRules)return;
      loadingRules=true;
      updateRulesControls();
      try {
        const r=await localApi("/api/queue").then(r=>r.json());
        if(!r.ok)throw Error(r.error);
        applyCompanyRules(r.words);
      }catch{
        words=null;
        pane("wordCount").textContent="读取失败，重新展开可重试";
      }finally{
        loadingRules=false;
        updateRulesControls();
      }
    }
    async function saveCompanyRules() {
      if(pane("saveRules").disabled || !confirm("保存后会对现有和新岗位生效。未命中的公司将解除公司暂缓。确定保存吗？"))return;
      const nextWords=parseRules();
      savingRules=true;
      updateRulesControls();
      try {
        const r=await localApi("/api/queue",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({platform:currentPlatform,action:"rules",ids:[],words:nextWords})}).then(r=>r.json());
        if(!r.ok)throw Error(r.error);
        delete pane("companyWords").dataset.dirty;
        await loadCompanyRules();
        showToast("公司名单已保存");
        if(!pane("viewPending").classList.contains("view-hidden"))await loadPendingJobs();
        pollStatus();
      }catch(e){alert(e.message)}
      finally{
        savingRules=false;
        updateRulesControls();
      }
    }
    function holdCompany(id) {
      if(savingRules)return showToast("正在保存公司名单，请稍后再试");
      const co=shown.find(x=>x.id===id)?.company;
      if(!co)return;
      switchView("console");
      pane("rulesPanel").open=true;
      pane("companyWords").value=[...new Set([...parseRules(),co])].join("，");
      pane("companyWords").dataset.dirty="1";
      pane("rulesPanel").scrollIntoView({block:"start"});
      pane("companyWords").focus({preventScroll:true});
      showToast("已添加到草稿，检查名单后点击保存");
    }
    async function loadPendingJobs() {
      const token=++queueRequest;
      loadingList=true;
      pendingJobsCache=[];
      renderPendingJobs();
      try {
        const res=await localApi("/api/pending-jobs?include_history=true&platform="+currentPlatform).then(r=>r.json());
        if(token!==queueRequest)return;
        if(!res.ok || res.platform!==currentPlatform) throw Error(res.error||"平台已切换，请刷新");
        pendingJobsCache=res.jobs;
        remainingIds=new Set(res.queued || []);
        if(!savingRules)applyCompanyRules(res.words);
        populatePendingFilters();
        loadingList=false;
        renderPendingJobs();
      } catch(e) { if(token===queueRequest)pane("pendingContainer").textContent="加载失败，请刷新列表。"+e.message; }
    }
    // City filters refer to the original search scope, including 全国.
    const listFilters=[
      {button:pane("filterCity"),name:"城市",key:j=>j.city_code||"",label:j=>j.city_name||"不限城市"},
      {button:pane("filterKeyword"),name:"关键词",key:j=>j.keyword||"",label:j=>j.keyword||"未分类"}
    ];
    const filterPicker=pane("filterPicker");
    let activeFilter=null;
    function updateFilterButton(filter) {
      const {button,name,selected,options}=filter;
      const labels=Array.from(selected,k=>options.get(k));
      button.querySelector("span").textContent=labels.length===0?"全部"+name:
        labels.length===1?labels[0]:"已选 "+labels.length+" 个"+name;
      button.title=labels.length?labels.join("、"):"全部"+name;
      button.setAttribute("aria-label",name+"筛选，"+button.title);
      button.classList.toggle("has-value",selected.size>0);
      if(activeFilter===filter)pane("filterSummary").textContent=labels.length?"已选 "+labels.length+" 项":"不限";
    }
    function closeFilter(restoreFocus=false) {
      if(!activeFilter)return;
      const {button}=activeFilter;
      activeFilter=null;
      filterPicker.hidden=true;
      button.setAttribute("aria-expanded","false");
      if(restoreFocus)button.focus({preventScroll:true});
    }
    function positionFilter(){positionPicker(activeFilter?.button,filterPicker,closeFilter)}
    function clearListFilters(){
      pane("jobDay").value="";
      closeFilter();
      for(const filter of listFilters){
        filter.selected.clear();
        updateFilterButton(filter);
      }
    }
    function populatePendingFilters() {
      closeFilter();
      const jobs=pane("bucket").value==="delivered" ?
        pendingJobsCache.filter(j=>inJobGroup(j,"delivered")) : pendingJobsCache;
      for(const filter of listFilters) {
        filter.options=new Map(jobs.map(j=>[filter.key(j),filter.label(j)]));
        for(const key of filter.selected)if(!filter.options.has(key))filter.selected.delete(key);
        updateFilterButton(filter);
      }
    }
    function searchFilterOptions() {
      const query=pane("filterLookup").value.trim().toLowerCase();
      let count=0;
      for(const item of pane("filterChoices").children) {
        item.hidden=!item.textContent.toLowerCase().includes(query);
        if(!item.hidden)count++;
      }
      pane("noOptions").hidden=count>0;
      positionFilter();
    }
    for(const filter of listFilters){
      filter.selected=new Set();
      filter.options=new Map();
      filter.button.onclick=()=>{
        if(activeFilter===filter)return closeFilter(true);
        closeFilter();
        activeFilter=filter;
        filter.button.setAttribute("aria-expanded","true");
        filterPicker.setAttribute("aria-label","多选"+filter.name);
        const lookup=pane("filterLookup");
        lookup.value="";
        lookup.placeholder="搜索"+filter.name;
        lookup.setAttribute("aria-label",lookup.placeholder);
        pane("filterChoices").replaceChildren(...Array.from(filter.options,([key,label])=>{
          const item=document.createElement("label"),box=document.createElement("input");
          box.type="checkbox";box.value=key;box.checked=filter.selected.has(key);
          item.append(box,label);
          return item;
        }));
        filterPicker.hidden=false;
        pane("filterChoices").scrollTop=0;
        updateFilterButton(filter);
        searchFilterOptions();
        lookup.focus({preventScroll:true});
      };
    }
    pane("filterLookup").oninput=searchFilterOptions;
    pane("filterChoices").onchange=e=>{
      const {value,checked}=e.target;
      if(checked)activeFilter.selected.add(value);
      else activeFilter.selected.delete(value);
      updateFilterButton(activeFilter);
      renderPendingJobs();
    };
    pane("resetFilter").onclick=()=>{
      if(activeFilter.selected.size) {
        activeFilter.selected.clear();
        updateFilterButton(activeFilter);
        renderPendingJobs();
      }
      closeFilter(true);
    };
    pane("doneFilter").onclick=()=>closeFilter(true);
    bindPicker(filterPicker,()=>activeFilter?.button,closeFilter,positionFilter);

    const bucketButton=pane("bucket"), bucketPicker=pane("bucketPicker");
    function openBucketTrigger(){return bucketPicker.hidden ? null : bucketButton}
    function positionBucket(){positionPicker(openBucketTrigger(),bucketPicker,closeBucket)}
    function closeBucket(restoreFocus=false) {
      bucketPicker.hidden=true;
      bucketButton.setAttribute("aria-expanded","false");
      if(restoreFocus)bucketButton.focus({preventScroll:true});
    }
    function focusBucketOption(option) {
      if(!option)return;
      option.focus({preventScroll:true});
      option.scrollIntoView({block:"nearest"});
    }
    function openBucket() {
      bucketPicker.hidden=false;
      bucketButton.setAttribute("aria-expanded","true");
      positionBucket();
      focusBucketOption(bucketPicker.querySelector('[aria-selected="true"]'));
    }
    bucketButton.onclick=()=>bucketPicker.hidden ? openBucket() : closeBucket(true);
    bucketButton.onkeydown=e=>{
      if(["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();openBucket()}
    };
    bucketPicker.onclick=e=>{
      const option=e.target.closest("button");
      if(!option)return;
      closeBucket(true);
      if(bucketButton.value!==option.value){
        bucketButton.value=option.value;
        renderPendingJobs();
      }
    };
    bucketPicker.onkeydown=e=>{
      const items=Array.from(bucketPicker.children), current=items.indexOf(e.target);
      const next={ArrowDown:current+1,ArrowUp:current-1,Home:0,End:items.length-1};
      if(!Object.hasOwn(next,e.key))return;
      e.preventDefault();
      focusBucketOption(items[(next[e.key]+items.length)%items.length]);
    };
    bindPicker(bucketPicker,openBucketTrigger,closeBucket,positionBucket);

    function inJobGroup(job,group) {
      if(group==="delivered")return job.bucket==="delivered"||job.bucket==="contacted";
      if(group==="pending" && pane("matchTitleKeyword").checked && job.title_keyword_match===false)return false;
      return job.bucket===group && (group==="contacted"||group==="held"||matchesYear(job));
    }
    function factLabel(meta, key) {
      const value=meta?.[key];
      if(value && !["未读取","未说明"].includes(value))return value;
      if (meta?.facts_unlisted) return "页面未展示";
      return meta?.facts_checked_at ? "未获取" : "未读取";
    }
    function renderPendingJobs() {
      const b=pane("bucket"), query=pane("filterSearch").value.trim().toLowerCase();
      const current=b.value||"pending";
      const held=current==="held";
      const delivered=current==="delivered";
      if(!pane("viewPending").classList.contains("view-hidden")){
        setActiveTab(delivered?"tabDelivered":held?"tabHeld":"tabPending");
      }
      if(!loadingList){
        pane("navHeldCount").textContent=pendingJobsCache.filter(j=>j.bucket==="held").length;
        pane("navHeldCount").hidden=false;
      }
      b.hidden=held||delivered;
      bucketPicker.replaceChildren(...Object.entries(buckets).map(([key,label])=>{
        const count=pendingJobsCache.filter(j=>inJobGroup(j,key)).length;
        const item=document.createElement("button"), badge=document.createElement("span");
        item.type="button";item.value=key;item.tabIndex=-1;
        item.setAttribute("role","option");
        item.setAttribute("aria-selected",key===current);
        badge.textContent=String(count);
        item.append(label,badge);
        if(key===current){
          const text=label+" ("+count+")";
          b.querySelector("span").textContent=text;
          b.setAttribute("aria-label","岗位状态，"+text);
          b.classList.toggle("has-value",key!=="pending");
        }
        return item;
      }));
      const history=delivered||current==="contacted";
      pane("filterYear").disabled=history||held;
      pane("filterYear").hidden=held||delivered;
      const dayBox=pane("jobDay");
      const candidates=pendingJobsCache.filter(j=>inJobGroup(j,current));
      const dayOf=j=>j.status_at?.slice(0,10)||"unknown";
      const dayLabel=day=>day==="unknown"?"日期未知":day.replaceAll("-",".");
      if(!loadingList){
        const selected=dayBox.value;
        const days=[...new Set(candidates.map(dayOf))].sort((a,b)=>a===b?0:a==="unknown"?1:b==="unknown"?-1:b.localeCompare(a));
        dayBox.replaceChildren(new Option("全部日期",""),...days.map(day=>new Option(dayLabel(day),day)));
        dayBox.value=days.includes(selected)?selected:"";
      }
      shown=candidates.filter(j=>(!dayBox.value||dayOf(j)===dayBox.value) &&
        listFilters.every(f=>!f.selected.size || f.selected.has(f.key(j))) &&
        [j.title,j.company,j.salary,j.area,j.meta?.size,j.meta?.funding].join(" ").toLowerCase().includes(query));
      const canPick=j=>!delivered && j.bucket!=="blocked";
      const grouped=new Map();
      shown.sort((a,b)=>(b.status_at||"").localeCompare(a.status_at||"")||a.id-b.id);
      for(const j of shown) {
        const key=JSON.stringify([currentPlatform,current,dayOf(j),j.bucket]);
        if(!grouped.has(key))grouped.set(key,[]);
        grouped.get(key).push(j);
      }
      pane("pendingContainer").innerHTML=Array.from(grouped,([key,items],index)=>{
        const first=items[0], collapsed=collapsedGroups.has(key);
        const kind=({pending:"待投",held:"暂缓",delivered:"已投递",contacted:"已沟通或已申请"})[first.bucket]||buckets[current]||"岗位";
        const label=dayLabel(dayOf(first))+"  ·  "+kind+(dayOf(first)==="unknown"?"（旧记录无时间）":"");
        return `<section class="city-card"><div class="city-card-head">
          ${items.some(canPick)?`<label class="group-select"><input type="checkbox" class="group-pick" aria-label="全选 ${esc(label)}" data-on-change="pickGroup(this)">全选</label>`:""}
          <button class="group-toggle" type="button" aria-expanded="${!collapsed}" aria-controls="jobGroup${index}" data-group-key="${esc(key)}" data-on-click="toggleGroup(this)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7l6 6 6-6"/></svg>
            <strong>${esc(label)}</strong>
          </button>
          <span class="count-tag">${items.length} 个岗位</span></div>
        <div class="job-list" id="jobGroup${index}" ${collapsed?"hidden":""}>${items.map(j=>`
           <div class="job-row${delivered?" delivered-row":""}">
             ${canPick(j)?`<input type="checkbox" class="pick" aria-label="选择 ${esc(j.title)}" data-on-change="showSelection()" value="${j.id}">`:delivered?"":"<span></span>"}
            <a class="job-title" href="${/^https?:\/\//i.test(j.url)?esc(j.url):'#'}" target="_blank" rel="noopener noreferrer">${esc(j.title)}</a>
            <div class="job-company">${esc(j.company||"未显示公司")}<div class="job-place">${esc([j.area,j.meta?.similar?"疑似重复":""].filter(Boolean).join(' · '))}</div>
              <div class="company-facts"><span>人数 · ${esc(factLabel(j.meta,"size"))}</span><span>融资 · ${esc(factLabel(j.meta,"funding"))}</span></div></div>
            <span class="job-salary">${esc(j.salary||"薪资面议")}</span>
            ${j.bucket==="delivered" ? `<span class="delivery-time">${esc((j.delivered_at||"投递时间未知")+(j.meta?.delivery_source==="manual"?" · 手动确认":""))}</span>` :
              delivered ? `<span class="delivery-time">已跳过后续发送</span>` :
              current==="pending" && j.company ? `<button class="link-btn" data-on-click="holdCompany" data-id="${j.id}">暂缓该公司</button>` : "<span></span>"}
          </div>`).join("")}</div></section>`;
      }).join("") || '<div class="empty-state">'+(loadingList?"正在读取本地岗位…":
        delivered && !pendingJobsCache.some(j=>inJobGroup(j,"delivered"))?"暂无投递或沟通记录":"暂无符合筛选条件的岗位")+'</div>';
      showSelection();
    }

    function esc(str) {
      return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g,"&quot;").replace(/\x27/g,"&#39;");
    }

    function showToast(text) {
      const wrap = document.getElementById("toastWrap");
      const el = document.createElement("div");
      el.className = "toast ok";
      el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${esc(text)}</span>`;
      wrap.appendChild(el);
      requestAnimationFrame(() => el.classList.add("show"));
      setTimeout(() => {
        el.classList.remove("show");
        setTimeout(() => el.remove(), 220);
      }, 3000);
    }

    function showError(msg) {
      document.getElementById("errorBannerText").textContent = msg;
      document.getElementById("errorBanner").classList.add("show");
    }

    function hideError() {
      document.getElementById("errorBanner").classList.remove("show");
    }

    function splitCodes(raw) {
      return (raw || "").split(/[,，、;\s；]+/).map(s => s.trim()).filter(Boolean);
    }

    function uniqueList(arr) {
      return Array.from(new Set(arr.filter(Boolean)));
    }

    function renderCityChips(selectedCodes) {
      const selectedSet = new Set(selectedCodes || []);
      const group = document.getElementById("cityGroup");
      const all = [
        ...activeBuiltinCities().map(c => ({ ...c, isCustom: false })),
        ...activeCustomCities().map(c => ({ ...c, isCustom: true }))
      ];
      group.innerHTML = all.map(c => `
        <label class="chip">
          <input type="checkbox" value="${esc(c.code)}" ${selectedSet.has(c.code) ? "checked" : ""} data-on-change="changeCity(this)" />
          <span>${esc(c.name)}</span>
          ${c.isCustom ? `<button type="button" class="chip-del" title="删除自定义城市" data-on-click="removeCustomCity(event, this.closest('label').querySelector('input').value)">×</button>` : ""}
        </label>
      `).join("");
      updateUrlPreview();
    }

    function cityMessage(text, error=false) {
      pane("cityHint").style.color = error ? "#b42318" : "#46627a";
      pane("cityHint").textContent = text;
    }

    function changeCity(input) {
      if(input.checked) {
        const all = activeBuiltinCities()[0].code;
        for(const box of document.querySelectorAll("#cityGroup input:checked")) {
          if(box !== input && (input.value === all || box.value === all)) box.checked = false;
        }
      }
      updateUrlPreview();
      updateCityHint();
    }

    function lookupCity() {
      const raw = pane("newCityName").value.trim();
      const name = raw.replace(/(.+)市$/, "$1");
      const known = [...activeBuiltinCities(),...activeCustomCities()].find(c=>c.name===raw||c.name===name);
      if (known) return known;
      if(currentPlatform==="boss" && Object.hasOwn(bossCodes,name)) return {name,code:bossCodes[name]};
      if(["shixiseng","nowcoder"].includes(currentPlatform)) return {name:raw,code:raw};
      return {name:raw,code:""};
    }

    function updateCityHint() {
      const city=lookupCity();
      const box=pane("newCityCode");
      const examples={liepin:"060020",job51:"070200",zhilian:"635"};
      box.placeholder=city.code ? "已匹配 "+city.code :
        currentPlatform==="boss" ? "列表外填 9 位代码" :
        examples[currentPlatform] ? "城市代码，如 "+examples[currentPlatform] : "可留空";
      if(city.name && city.code) cityMessage("已匹配"+city.name+"，按回车或点击“添加城市”即可选中。");
      else if(currentPlatform==="boss") cityMessage("");
      else if(examples[currentPlatform]) cityMessage("添加列表外的城市时，请同时填写该平台的城市代码。");
      else cityMessage("只需填写城市名。");
    }

    for(const field of [pane("newCityName"),pane("newCityCode")]){
      field.addEventListener("input",updateCityHint);
      field.addEventListener("keydown",e=>{
        if(e.key==="Enter"&&!e.isComposing){e.preventDefault();addCustomCity();}
      });
    }

    async function addCustomCity() {
      if(pane("addCity").disabled)return;
      const platform=currentPlatform;
      const {name,code:matched}=lookupCity();
      const manual=pane("newCityCode").value.trim();
      const code=manual||matched;
      if(!name) return cityMessage("请先输入城市名。",true);
      if(!code) return cityMessage(platform==="boss" ?
        "未找到该城市。请检查名称，或在右侧填写 BOSS 的 9 位城市代码。" :
        "请在右侧填写该平台的城市代码。",true);
      if(platform==="boss" && !/^\d{9}$/.test(code))return cityMessage("BOSS 城市代码应为 9 位数字。",true);
      if(manual && matched && manual!==matched && !["shixiseng","nowcoder"].includes(platform))
        return cityMessage(name+"匹配的代码是 "+matched+"，请清空或更正右侧代码。",true);
      const customs=activeCustomCities();
      const existing=[...activeBuiltinCities(),...customs].find(c=>c.code===code);
      if(existing && existing.name!==name)return cityMessage("该代码已用于"+existing.name+"，请核对城市名称。",true);
      if(!existing)customs.push({name,code});
      const all=activeBuiltinCities()[0].code;
      const checked=Array.from(document.querySelectorAll("#cityGroup input:checked"),el=>el.value);
      const selection=code===all?[all]:uniqueList([...checked.filter(c=>c!==all),code]);
      renderCityChips(selection);
      pane("addCity").disabled=true;
      const ok=await saveConfig(true);
      pane("addCity").disabled=false;
      if(platform!==currentPlatform)return;
      if(!ok)return cityMessage("城市已选中，但未保存。请检查程序连接后点击“保存配置”。",true);
      pane("newCityName").value="";
      pane("newCityCode").value="";
      updateCityHint();
      const summary="已选中并保存"+name+(code!==all && checked.includes(all)?"，已取消“全国”":"")+"。";
      cityMessage(summary);
      showToast(summary);
    }

    function removeCustomCity(event, code) {
      event.preventDefault();
      event.stopPropagation();
      if (currentPlatform === "liepin") {
        liepinCustomCities = liepinCustomCities.filter(c => c.code !== code);
        liepinSelectedCities = liepinSelectedCities.filter(v => v !== code);
        renderCityChips(liepinSelectedCities);
      } else if (currentPlatform === "shixiseng") {
        sxsCustomCities = sxsCustomCities.filter(c => c.code !== code);
        sxsSelectedCities = sxsSelectedCities.filter(v => v !== code);
        renderCityChips(sxsSelectedCities);
      } else if (currentPlatform === "job51") {
        job51CustomCities = job51CustomCities.filter(c => c.code !== code);
        job51SelectedCities = job51SelectedCities.filter(v => v !== code);
        renderCityChips(job51SelectedCities);
      } else if (currentPlatform === "zhilian") {
        zhilianCustomCities = zhilianCustomCities.filter(c => c.code !== code);
        zhilianSelectedCities = zhilianSelectedCities.filter(v => v !== code);
        renderCityChips(zhilianSelectedCities);
      } else if (currentPlatform === "nowcoder") {
        nowcoderCustomCities = nowcoderCustomCities.filter(c => c.code !== code);
        nowcoderSelectedCities = nowcoderSelectedCities.filter(v => v !== code);
        renderCityChips(nowcoderSelectedCities);
      } else {
        bossCustomCities = bossCustomCities.filter(c => c.code !== code);
        bossSelectedCities = bossSelectedCities.filter(v => v !== code);
        renderCityChips(bossSelectedCities);
      }
      updateCityHint();
      saveConfig(true);
    }

    function clearGroup(groupSelector, customInputId) {
      document.querySelectorAll(`${groupSelector} input[type="checkbox"]`).forEach(cb => {
        cb.checked = false;
      });
      if (groupSelector === "#cityGroup") updateCityHint();
      if (customInputId) document.getElementById(customInputId).value = "";
      updateUrlPreview();
    }

    const posGroupData = [["互联网/AI", [["Java", "100101"], ["C/C++", "100102"], ["PHP", "100103"], ["Python", "100109"], ["C#", "100106"], [".NET", "100107"], ["Golang", "100116"], ["Node.js", "100114"], ["语音/视频/图形开发", "100121"], ["高性能计算工程师", "101313"], ["GIS工程师", "100124"], ["区块链工程师", "100125"], ["全栈工程师", "100123"], ["软件项目经理", "100608"], ["其他后端开发", "100199"], ["前端开发工程师", "100901"], ["Android", "100202"], ["iOS", "100203"], ["U3D", "100209"], ["UE4", "100211"], ["Cocos", "100210"], ["技术美术", "100212"], ["鸿蒙开发工程师", "100213"], ["测试工程师", "100301"], ["软件测试", "100309"], ["自动化测试", "100302"], ["功能测试", "100303"], ["测试开发", "100305"], ["硬件测试", "100308"], ["游戏测试", "100307"], ["性能测试", "100304"], ["渗透测试", "100310"], ["测试经理", "100703"], ["运维工程师", "100401"], ["IT技术支持", "100405"], ["网络工程师", "100403"], ["网络安全", "100407"], ["系统工程师", "100404"], ["运维开发工程师", "100402"], ["系统管理员", "100406"], ["DBA", "100409"], ["电脑/打印机维修", "290166"], ["系统安全", "100408"], ["技术文档工程师", "100410"], ["图像算法", "101306"], ["自然语言处理算法", "100117"], ["大模型算法", "101310"], ["数据挖掘", "100104"], ["规控算法", "101311"], ["SLAM算法", "101312"], ["推荐算法", "100118"], ["搜索算法", "100115"], ["语音算法", "101305"], ["风控算法", "101309"], ["高性能计算工程师", "101313"], ["算法工程师", "100120"], ["算法研究员", "101307"], ["机器学习", "101301"], ["深度学习", "101302"], ["自动驾驶系统工程师", "101308"], ["数据标注/AI训练师", "130121"], ["售前技术支持", "101201"], ["售后技术支持", "101202"], ["销售技术支持", "101299"], ["客户成功", "160303"], ["数据分析师", "100511"], ["数据开发", "100508"], ["数据仓库", "100507"], ["ETL工程师", "100506"], ["数据挖掘", "100104"], ["数据架构师", "100512"], ["爬虫工程师", "100514"], ["数据采集", "100122"], ["数据治理", "100515"], ["项目经理/主管", "100601"], ["软件项目经理", "100608"], ["实施工程师", "100606"], ["实施顾问", "100605"], ["需求分析工程师", "100607"], ["项目专员/助理", "100603"], ["技术经理", "100701"], ["架构师", "100704"], ["技术总监", "100702"], ["CTO/CIO", "100705"], ["技术合伙人", "100707"], ["运维总监", "100706"], ["其他技术职位", "101101"]]], ["电子/电气/通信", [["电子工程师", "101401"], ["硬件工程师", "100801"], ["嵌入式软件工程师", "100802"], ["FPGA开发", "100808"], ["单片机", "100804"], ["驱动开发工程师", "100806"], ["PCB工程师", "100811"], ["电子维修技术员", "101408"], ["射频工程师", "100816"], ["电路设计", "100805"], ["系统集成", "100807"], ["光学工程师", "100818"], ["DSP开发", "100809"], ["电源工程师", "100819"], ["电池工程师", "300801"], ["电声工程师", "100820"], ["集成电路IC设计", "101405"], ["数字IC验证工程师", "101406"], ["模拟版图设计工程师", "101407"], ["芯片测试工程师", "101409"], ["DFT工程师", "101410"], ["现场应用工程师(FAE)", "101403"], ["数字前端设计师", "101411"], ["数字后端工程师", "101412"], ["模拟IC设计工程师", "101413"], ["电气工程师", "101402"], ["电气设计工程师", "101404"], ["自动化工程师", "100803"], ["机电工程师", "300310"], ["建筑机电工程师", "220223"], ["电力工程师", "101414"], ["项目经理/主管", "100601"], ["实施工程师", "100606"], ["实施顾问", "100605"], ["硬件项目经理", "100817"], ["项目专员/助理", "100603"], ["通信项目专员", "101011"], ["通信项目经理", "101012"], ["通信技术工程师", "101001"], ["通信研发工程师", "101002"], ["数据通信工程师", "101003"], ["通信标准化工程师", "101010"], ["网络工程师", "100403"], ["宽带装维", "101005"], ["无线/天线工程师", "101008"], ["售前技术支持", "101201"], ["售后技术支持", "101202"], ["销售技术支持", "101299"], ["运维工程师", "100401"], ["系统工程师", "100404"], ["技术文档工程师", "100410"]]], ["产品", [["产品经理", "110101"], ["产品专员/助理", "110108"], ["产品总监", "110302"], ["用户研究", "120302"], ["电商产品经理", "110106"], ["AI产品经理", "110110"], ["数据产品经理", "110105"], ["移动产品经理", "110103"], ["金融产品经理", "180501"], ["跨境电商产品开发", "130133"], ["化妆品产品经理", "110111"], ["硬件产品经理", "110109"], ["需求分析工程师", "100607"], ["游戏策划", "110107"], ["系统策划", "120305"], ["游戏数值策划", "120303"], ["游戏制作人", "110303"]]], ["客服/运营", [["客服专员", "130305"], ["客服主管", "130306"], ["客服经理", "130304"], ["网络客服", "130303"], ["电话客服", "130308"], ["售后客服", "130302"], ["售前客服", "130301"], ["新媒体运营", "130111"], ["直播运营", "130122"], ["视频运营", "170108"], ["内容运营", "130104"], ["微信运营", "130113"], ["国内电商运营", "130117"], ["跨境电商运营", "130124"], ["品类运营", "130107"], ["淘宝运营", "130126"], ["天猫运营", "130127"], ["京东运营", "130128"], ["拼多多运营", "130129"], ["亚马逊运营", "130130"], ["跨境电商产品开发", "130133"], ["阿里国际站运营", "130132"], ["运营助理/专员", "130118"], ["产品运营", "130102"], ["用户运营", "130101"], ["商家运营", "130106"], ["数据/策略运营", "130103"], ["社群运营", "130112"], ["游戏运营", "130108"], ["网站运营", "130110"], ["内容审核", "130120"], ["数据标注/AI训练师", "130121"], ["外卖运营", "130134"], ["线下拓展运营", "130116"], ["商场运营", "290314"], ["文案编辑", "130203"], ["主编/副主编", "130201"], ["网站编辑", "130204"], ["医学编辑", "210101"], ["运营经理/主管", "130405"], ["运营总监", "130402"], ["COO", "130403"], ["客服总监", "130404"], ["其他运营职位", "130501"]]], ["销售", [["销售专员", "140301"], ["电话销售", "140310"], ["网络销售", "140314"], ["渠道销售", "140307"], ["大客户代表", "140304"], ["客户经理", "140317"], ["BD经理", "140305"], ["销售工程师", "140316"], ["销售经理/主管", "140302"], ["销售总监", "140402"], ["销售VP", "160103"], ["城市经理", "160102"], ["区域总监", "160101"], ["销售助理", "140309"], ["销售运营", "130119"], ["商务专员", "160301"], ["商务经理", "140107"], ["商务总监", "140403"], ["招商", "160304"], ["客户成功", "160303"], ["业务跟单", "160305"], ["外贸业务员", "250203"], ["外贸经理", "250201"], ["货代/物流销售", "240111"], ["海外销售", "250205"], ["课程顾问", "190601"], ["留学顾问", "190603"], ["汽车销售", "230201"], ["汽车配件销售", "230202"], ["置业顾问", "160401"], ["地产中介", "160403"], ["地产招商", "220403"], ["导购", "290302"], ["服装导购", "160501"], ["珠宝销售", "290312"], ["美容顾问", "210414"], ["化妆品导购", "210406"], ["家装导购", "160502"], ["会籍顾问", "210610"], ["旅游顾问", "280103"], ["医药代表", "210502"], ["医疗器械销售", "210506"], ["药店店员", "210803"], ["药店店长", "210801"], ["医美咨询", "210505"], ["健康顾问", "210504"], ["口腔咨询师", "210507"], ["广告销售", "140313"], ["会展活动销售", "140504"], ["会议活动销售", "140501"], ["理财顾问", "180506"], ["保险顾问", "180701"], ["证券经纪人", "180801"], ["机构业务经理", "180901"], ["其他销售职位", "160201"]]], ["人力/行政/法务", [["人力资源专员/助理", "150104"], ["人力资源经理/主管", "150403"], ["人力资源总监", "150108"], ["招聘", "150102"], ["HRBP", "150103"], ["培训", "150105"], ["员工关系", "150109"], ["组织发展", "150110"], ["企业文化", "150111"], ["薪酬绩效", "150106"], ["猎头顾问", "260108"], ["行政专员/助理", "150201"], ["行政经理/主管", "150401"], ["行政总监", "150209"], ["前台", "150202"], ["后勤", "150207"], ["经理助理", "150205"], ["文员", "150210"], ["企业党建", "140802"], ["档案管理", "150211"], ["商务司机", "150208"], ["项目专员/助理", "100603"], ["法务专员/助理", "150203"], ["法务经理/主管", "150506"], ["法务总监", "150507"], ["法律顾问", "150504"], ["律师", "260201"], ["其他职能职位", "150601"]]], ["财务/审计/税务", [["会计", "150301"], ["总账会计", "150311"], ["成本会计", "150310"], ["结算会计", "150304"], ["外勤会计", "150313"], ["建筑/工程会计", "150312"], ["审计", "150306"], ["税务", "150305"], ["财务经理/主管", "150402"], ["财务总监/VP", "150308"], ["CFO", "150404"], ["资金管理", "150317"], ["出纳", "150302"], ["风控", "150307"], ["财务顾问", "150303"], ["财务分析/财务BP", "150316"]]], ["技工/普工", [["普工/操作工", "300601"], ["包装工", "300624"], ["学徒工", "300628"], ["搬运工/装卸工", "300630"], ["组装工", "300623"], ["焊工", "300604"], ["氩弧焊工", "300605"], ["车工", "300610"], ["钳工", "300613"], ["切割工", "300631"], ["钣金工", "300616"], ["注塑工", "300622"], ["折弯工", "300619"], ["磨工", "300611"], ["模具工", "300633"], ["铣工", "300612"], ["抛光工", "300617"], ["喷塑工", "300621"], ["钻工", "300614"], ["铆工", "300615"], ["电镀工", "300620"], ["电工", "300606"], ["弱电工", "300635"], ["机修工", "300618"], ["CNC数控操机/编程员", "300311"], ["木工", "300608"], ["油漆工", "300609"], ["锅炉工", "300627"], ["叉车工", "300602"], ["铲车/挖掘机司机", "300603"]]], ["生产制造", [["普工/操作工", "300601"], ["包装工", "300624"], ["学徒工", "300628"], ["搬运工/装卸工", "300630"], ["组装工", "300623"], ["焊工", "300604"], ["氩弧焊工", "300605"], ["车工", "300610"], ["钳工", "300613"], ["切割工", "300631"], ["钣金工", "300616"], ["注塑工", "300622"], ["折弯工", "300619"], ["磨工", "300611"], ["模具工", "300633"], ["铣工", "300612"], ["抛光工", "300617"], ["喷塑工", "300621"], ["钻工", "300614"], ["铆工", "300615"], ["电镀工", "300620"], ["电工", "300606"], ["弱电工", "300635"], ["机修工", "300618"], ["CNC数控操机/编程员", "300311"], ["木工", "300608"], ["油漆工", "300609"], ["锅炉工", "300627"], ["叉车工", "300602"], ["铲车/挖掘机司机", "300603"], ["质量管理/测试工程师", "300201"], ["质检员", "300208"], ["实验室技术员", "300402"], ["体系工程师", "300205"], ["体系审核员", "300206"], ["产品认证工程师", "300204"], ["失效分析工程师", "300203"], ["可靠度工程师", "300202"], ["供应商质量工程师", "250108"], ["医疗器械生产/质量管理", "210122"], ["汽车质量工程师", "230109"], ["计量工程师", "300209"], ["机械工程师", "300301"], ["机械结构工程师", "300306"], ["家电/3C结构工程师", "300321"], ["工艺工程师", "300308"], ["设备维修保养工程师", "300304"], ["机械设备工程师", "300303"], ["机电工程师", "300310"], ["机械制图员", "300305"], ["模具工程师", "300314"], ["夹具工程师", "300313"], ["材料工程师", "300309"], ["工业工程师(IE)", "300307"], ["仿真工程师", "300319"], ["热设计工程师", "100813"], ["注塑工程师", "300316"], ["焊接工程师", "300315"], ["铸造/锻造工程师", "300317"], ["液压工程师", "300318"], ["冲压工程师", "300312"], ["装配工程师", "300320"], ["电机工程师", "300802"], ["生产制造项目经理", "300322"], ["电气工程师", "101402"], ["电气设计工程师", "101404"], ["自动化工程师", "100803"], ["电力工程师", "101414"], ["车间主任", "300103"], ["生产组长/拉长", "300104"], ["生产总监", "300102"], ["厂长", "300101"], ["生产跟单/文员", "300108"], ["生产计划/物料管理(PMC)", "300107"], ["生产设备管理", "300106"], ["厂务", "300110"], ["生产安全员", "300207"], ["EHS工程师", "300903"], ["实验室技术员", "300402"], ["化工工程师", "300401"], ["食品/饮料研发", "300406"], ["化妆品研发", "300405"], ["涂料研发", "300404"], ["化工项目经理", "300407"], ["服装/纺织/皮革跟单", "300510"], ["打样/制版", "300509"], ["服装/纺织设计", "300501"], ["鞋类设计师", "120615"], ["面料辅料开发", "300507"], ["缝纫工", "300629"], ["样衣工", "300632"], ["裁剪工", "300637"], ["电池工程师", "300801"], ["电机工程师", "300802"], ["汽车项目管理", "230108"], ["汽车质量工程师", "230109"], ["汽车工艺工程师", "230113"], ["汽车设计", "230101"], ["线束设计", "300803"], ["车身工程师", "230112"], ["汽车造型设计", "230102"], ["汽车零部件设计", "230107"], ["汽车电子工程师", "230106"], ["自动驾驶系统工程师", "101308"], ["动力系统工程师", "230105"], ["内外饰设计工程师", "230110"], ["底盘工程师", "230103"], ["总布置工程师", "230111"], ["EHS工程师", "300903"], ["环境采样/检测员", "300905"], ["环评工程师", "300902"], ["环保工程师", "300901"], ["碳排放管理师", "300904"], ["其他生产制造职位", "300701"]]], ["零售/生活服务", [["店员/营业员", "290303"], ["收银", "290201"], ["导购", "290302"], ["服装导购", "160501"], ["珠宝销售", "290312"], ["化妆品导购", "210406"], ["家装导购", "160502"], ["理货/陈列员", "290307"], ["促销员", "290311"], ["防损员", "290308"], ["门店店长", "290304"], ["储备店长", "290226"], ["督导/巡店", "290305"], ["卖场经理", "290309"], ["商场运营", "290314"], ["美容师", "210405"], ["美容店长", "210410"], ["美体师", "210408"], ["美容顾问", "210414"], ["美容导师", "290802"], ["美甲美睫师", "210608"], ["纹绣师", "210407"], ["发型师", "210607"], ["美发助理/学徒", "210409"], ["养发师", "290801"], ["化妆/造型/服装搭配", "210609"], ["理疗师", "210403"], ["产后康复师", "290118"], ["针灸推拿", "210404"], ["按摩师", "210412"], ["足疗师", "210411"], ["采耳师", "210415"], ["营养师/健康管理师", "210401"], ["康复治疗师", "210305"], ["保洁", "290106"], ["保洁主管", "290122"], ["保姆", "290108"], ["月嫂", "290109"], ["育婴师", "290110"], ["护工", "290111"], ["收纳师", "290169"], ["保安", "290105"], ["保安主管/队长", "290117"], ["消防中控员", "290121"], ["押运员", "290120"], ["安检员", "290112"], ["消防维保员", "290123"], ["家电维修", "290114"], ["手机维修", "290113"], ["电脑/打印机维修", "290166"], ["电动车/摩托车维修", "290124"], ["汽车维修", "230204"], ["汽车美容", "230205"], ["洗车工", "230213"], ["汽车改装", "230209"], ["汽车服务顾问", "230203"], ["4S店店长/维修站长", "230208"], ["二手车评估师", "230207"], ["汽车查勘定损", "230206"], ["加油员", "230214"], ["宠物美容", "290601"], ["宠物医生", "290602"], ["健身教练", "190705"], ["舞蹈老师", "190701"], ["篮球教练", "190706"], ["瑜伽老师", "210601"], ["游泳教练", "210603"], ["跆拳道教练", "190707"], ["武术教练", "190708"], ["轮滑教练", "190709"], ["救生员", "210613"], ["乒乓球教练", "190719"], ["足球教练", "190766"], ["羽毛球教练", "190720"], ["拳击教练", "190769"], ["体育/体能老师", "190312"], ["网球教练", "190771"], ["网约车司机", "240305"], ["代驾司机", "240306"], ["驾校教练", "240307"], ["商务司机", "150208"], ["货运司机", "240301"], ["客运司机", "240308"], ["无人机飞手", "100311"], ["花艺师", "290701"], ["婚礼策划", "290702"], ["网吧网管", "290313"], ["会籍顾问", "210610"], ["旅游顾问", "280103"], ["验光师", "210109"], ["摄影/摄像师", "170602"], ["剧本杀主持人", "170626"], ["儿童引导师", "170628"], ["游戏陪玩", "290402"], ["台球教练/助教", "190770"], ["其他服务业职位", "290401"]]], ["餐饮", [["服务员", "290202"], ["收银", "290201"], ["礼仪/迎宾/接待", "290107"], ["传菜员", "290216"], ["餐饮学徒", "290212"], ["厨师", "290203"], ["中餐厨师", "290219"], ["烧烤师傅", "290222"], ["西餐厨师", "290220"], ["日料厨师", "290221"], ["凉菜厨师", "290218"], ["面点师", "290213"], ["后厨", "290208"], ["配菜打荷", "290209"], ["洗碗工", "290217"], ["水台/水产员", "290224"], ["餐饮店长", "290206"], ["餐饮前厅经理/领班", "290207"], ["储备店长", "290226"], ["厨师长", "290215"], ["行政总厨", "290214"], ["餐饮督导", "290228"], ["咖啡师", "290204"], ["茶艺师", "290210"], ["奶茶店店员", "290223"], ["调酒师", "290227"], ["面包/烘焙师", "290225"], ["蛋糕/裱花师", "290211"], ["送餐员", "290205"], ["外卖运营", "130134"]]], ["酒店/旅游", [["酒店前台", "290102"], ["礼仪/迎宾/接待", "290107"], ["客房服务员", "290103"], ["酒店经理", "290104"], ["酒店前厅经理", "290115"], ["客房经理", "290116"], ["民宿管家", "290158"], ["旅游顾问", "280103"], ["导游", "280104"], ["旅游产品经理", "280201"], ["讲解员", "280106"], ["计调", "280101"], ["票务员", "280105"], ["签证专员", "280102"], ["其他旅游职位", "280301"]]], ["教育培训", [["教师", "190301"], ["英语教师", "190309"], ["助教", "190302"], ["数学教师", "190317"], ["语文教师", "190316"], ["高中教师", "190303"], ["初中教师", "190304"], ["小学教师", "190305"], ["家教", "190321"], ["物理教师", "190318"], ["化学教师", "190319"], ["理科教师", "190307"], ["日语教师", "190314"], ["生物教师", "190320"], ["文科教师", "190308"], ["地理教师", "190245"], ["其他外语教师", "190315"], ["幼教", "190306"], ["托管老师", "190322"], ["早教老师", "190323"], ["保育员", "190326"], ["感统训练教师", "190324"], ["教务管理", "190202"], ["校长/副校长", "190201"], ["班主任/辅导员", "190204"], ["教学管理", "190203"], ["园长/副园长", "190205"], ["就业老师", "190313"], ["健身教练", "190705"], ["篮球教练", "190706"], ["跆拳道教练", "190707"], ["武术教练", "190708"], ["轮滑教练", "190709"], ["乒乓球教练", "190719"], ["足球教练", "190766"], ["羽毛球教练", "190720"], ["拳击教练", "190769"], ["台球教练/助教", "190770"], ["游泳教练", "210603"], ["瑜伽老师", "210601"], ["救生员", "210613"], ["普拉提老师", "210612"], ["体育/体能老师", "190312"], ["网球教练", "190771"], ["美术教师", "190311"], ["舞蹈老师", "190701"], ["书法教师", "190712"], ["音乐教师", "190310"], ["播音主持教师", "190716"], ["钢琴教师", "190713"], ["古筝教师", "190715"], ["吉他教师", "190714"], ["表演教师", "190710"], ["架子鼓老师", "190767"], ["围棋老师", "190768"], ["乐高搭建教师", "190717"], ["机器人教师", "190711"], ["少儿编程老师", "190718"], ["培训师", "190105"], ["拓展培训", "190504"], ["IT培训讲师", "190406"], ["财会培训讲师", "190501"], ["课程设计", "190101"], ["课程编辑", "190102"], ["培训策划", "190107"], ["课程顾问", "190601"], ["留学顾问", "190603"], ["其他教育培训职位", "190801"]]], ["设计", [["平面设计", "120106"], ["美工", "120117"], ["设计师助理", "120119"], ["UI设计师", "120105"], ["视觉设计师", "120101"], ["广告设计", "140603"], ["UX/交互设计师", "120201"], ["用户研究", "120302"], ["包装设计", "120118"], ["修图师", "120123"], ["室内设计", "220205"], ["软装设计师", "220217"], ["展览/展示设计", "120611"], ["陈列设计", "120608"], ["照明设计", "120612"], ["园林/景观设计", "220206"], ["舞美设计师", "120614"], ["CAD绘图员", "120116"], ["家具设计", "120604"], ["工业设计", "120602"], ["珠宝设计", "120606"], ["家具拆单员", "120613"], ["服装/纺织设计", "300501"], ["鞋类设计师", "120615"], ["3D设计师", "120107"], ["插画师", "120121"], ["动画设计", "120120"], ["原画师", "120110"], ["漫画师", "120122"], ["游戏场景", "120113"], ["游戏角色", "120114"], ["游戏UI设计", "120112"], ["游戏特效", "120111"], ["游戏动作", "120115"], ["游戏主美术", "120306"], ["设计总监/经理", "120401"], ["视觉设计总监/经理", "120404"]]], ["房地产/建筑", [["建筑施工项目经理", "220212"], ["工程造价", "220209"], ["工程监理", "220208"], ["工程咨询师(可研方向)", "260114"], ["施工员", "220218"], ["资料员", "220211"], ["材料员", "220220"], ["测绘/测量", "220219"], ["施工安全员", "220225"], ["工程检测员", "220226"], ["工程招投标", "220103"], ["成本工程师", "220227"], ["室内设计", "220205"], ["软装设计师", "220217"], ["装修项目经理", "220222"], ["装修造价", "220701"], ["物业经理", "220401"], ["物业管理员", "220406"], ["综合维修工", "220404"], ["物业工程主管", "220407"], ["弱电工", "300635"], ["绿化工", "220405"], ["保安", "290105"], ["保安主管/队长", "290117"], ["消防中控员", "290121"], ["消防维保员", "290123"], ["土木/土建/结构工程师", "220204"], ["园林/景观设计", "220206"], ["建筑设计师", "220203"], ["建筑工程师", "220202"], ["弱电工程师", "220213"], ["建筑机电工程师", "220223"], ["给排水工程师", "220214"], ["暖通工程师", "220215"], ["幕墙工程师", "220216"], ["BIM工程师", "220221"], ["消防工程师", "220224"], ["水利工程师", "301004"], ["城乡规划设计", "220207"], ["房地产项目管理", "220102"], ["房地产策划", "220101"], ["置业顾问", "160401"], ["地产中介", "160403"], ["地产招商", "220403"], ["电工", "300606"], ["焊工", "300604"], ["木工", "300608"], ["空调工", "300625"], ["油漆工", "300609"], ["电梯工", "300626"], ["泥瓦工", "300639"], ["水电工", "300638"]]], ["直播", [["带货主播", "170625"], ["语音主播", "170702"], ["娱乐主播", "170701"], ["游戏主播", "170629"], ["主播", "170610"], ["直播运营", "130122"], ["中控/场控/助播", "170621"], ["视频剪辑", "170603"], ["摄影/摄像师", "170602"], ["化妆/造型/服装搭配", "210609"]]], ["影视/传媒", [["带货主播", "170625"], ["语音主播", "170702"], ["娱乐主播", "170701"], ["游戏主播", "170629"], ["主播", "170610"], ["直播运营", "130122"], ["中控/场控/助播", "170621"], ["化妆/造型/服装搭配", "210609"], ["演员/配音员", "170611"], ["艺人助理", "170617"], ["主持人/DJ", "170620"], ["模特", "170630"], ["摄影/摄像师", "170602"], ["导演/编导", "170601"], ["经纪人/星探", "170605"], ["编剧", "170616"], ["制片人", "170615"], ["影视策划", "170609"], ["影视发行", "170608"], ["视频剪辑", "170603"], ["后期制作", "170606"], ["动画设计", "120120"], ["修图师", "120123"], ["灯光师", "170622"], ["录音/音效", "170614"], ["音频编辑", "170604"], ["影视特效", "170624"], ["剧本杀主持人", "170626"], ["儿童引导师", "170628"], ["剧本杀编剧", "170627"], ["舞美设计师", "120614"], ["美术指导", "140602"], ["策划经理", "140604"], ["广告文案", "140605"], ["广告客户执行", "140202"], ["广告创意策划", "140601"], ["创意总监", "140407"], ["广告设计", "140603"], ["美术指导", "140602"], ["广告制作", "140607"], ["广告审核", "140611"], ["广告/会展项目经理", "170212"], ["文案编辑", "130203"], ["作者/撰稿人", "170104"], ["编辑", "170102"], ["印刷排版", "170109"], ["记者/采编", "170101"], ["网站编辑", "130204"], ["主编/副主编", "130201"], ["出版发行", "170105"], ["剧本杀编剧", "170627"]]], ["市场/公关/广告", [["市场营销策划", "140101"], ["海外市场", "140111"], ["活动策划执行", "140109"], ["会务/会展执行", "140506"], ["会务/会展策划", "140505"], ["市场总监", "140401"], ["CMO", "140404"], ["市场推广/地推", "140104"], ["网络推广", "130109"], ["媒介投放", "140608"], ["媒介商务BD", "140609"], ["媒介专员", "140204"], ["媒介经理/总监", "140206"], ["信息流优化师", "140116"], ["SEO", "140105"], ["SEM", "140106"], ["政府关系", "140112"], ["项目申报专员", "140804"], ["政策研究", "140801"], ["社工", "140803"], ["品牌公关", "140203"], ["公关总监", "140405"], ["策划经理", "140604"], ["广告文案", "140605"], ["广告客户执行", "140202"], ["广告创意策划", "140601"], ["创意总监", "140407"], ["广告设计", "140603"], ["美术指导", "140602"], ["广告制作", "140607"], ["广告审核", "140611"], ["广告/会展项目经理", "170212"], ["市场调研", "260109"], ["选址开发", "140114"], ["商业数据分析", "140108"], ["广告销售", "140313"], ["会展活动销售", "140504"], ["会议活动销售", "140501"], ["其他市场职位", "140701"]]], ["物流/仓储/司机", [["物流专员", "240103"], ["物流经理", "240104"], ["物流总监", "240402"], ["物流运营", "240105"], ["物流跟单", "240106"], ["调度员", "240108"], ["运输经理/主管", "240110"], ["跟车员", "240119"], ["水/空/陆运操作", "240113"], ["货代/物流销售", "240111"], ["物流/仓储项目经理", "240109"], ["集装箱管理", "240302"], ["配/理/拣/发货", "240206"], ["配送员", "240303"], ["送餐员", "290205"], ["快递员", "240304"], ["搬运工/装卸工", "300630"], ["叉车工", "300602"], ["配送站长", "240118"], ["货运司机", "240301"], ["商务司机", "150208"], ["网约车司机", "240305"], ["代驾司机", "240306"], ["驾校教练", "240307"], ["客运司机", "240308"], ["无人机飞手", "100311"], ["仓库管理员", "240204"], ["仓库文员", "240205"], ["仓库主管/经理", "240201"], ["供应链专员", "240101"], ["供应链经理", "240102"], ["供应链总监", "240401"], ["生产计划/物料管理(PMC)", "300107"]]], ["采购/贸易", [["采购专员/助理", "250103"], ["采购经理/主管", "250102"], ["采购工程师", "250105"], ["买手", "250104"], ["供应商质量工程师", "250108"], ["商品专员/助理", "250111"], ["采购总监", "250101"], ["招标专员", "250109"], ["投标专员", "250110"], ["商品经理/主管", "140312"], ["外贸业务员", "250203"], ["外贸经理", "250201"], ["海外销售", "250205"], ["外贸跟单", "250204"], ["单证员", "240117"], ["关务/报关员", "240114"]]], ["汽车", [["电池工程师", "300801"], ["电机工程师", "300802"], ["汽车项目管理", "230108"], ["汽车质量工程师", "230109"], ["汽车工艺工程师", "230113"], ["汽车设计", "230101"], ["线束设计", "300803"], ["车身工程师", "230112"], ["汽车造型设计", "230102"], ["汽车零部件设计", "230107"], ["汽车电子工程师", "230106"], ["自动驾驶系统工程师", "101308"], ["动力系统工程师", "230105"], ["内外饰设计工程师", "230110"], ["底盘工程师", "230103"], ["总布置工程师", "230111"], ["汽车维修", "230204"], ["汽车美容", "230205"], ["洗车工", "230213"], ["汽车改装", "230209"], ["汽车服务顾问", "230203"], ["4S店店长/维修站长", "230208"], ["二手车评估师", "230207"], ["汽车查勘定损", "230206"], ["加油员", "230214"], ["汽车销售", "230201"], ["汽车配件销售", "230202"]]], ["医疗健康", [["护士", "210201"], ["导医", "210503"], ["护士长", "210202"], ["护工", "290111"], ["外科医生", "210309"], ["内科医生", "210306"], ["皮肤科医生", "210313"], ["妇产科医生", "210311"], ["儿科医生", "210310"], ["眼科医生", "210312"], ["精神心理科医生", "210303"], ["整形外科医生", "210402"], ["全科医生", "210307"], ["耳鼻喉科医生", "210314"], ["医学检验", "210111"], ["放射科医生", "210113"], ["超声科医生", "210114"], ["麻醉科医生", "210315"], ["病理科医生", "210316"], ["医生助理", "210112"], ["中医", "210302"], ["口腔科医生", "210304"], ["幼儿园保健医", "210308"], ["药剂师", "210104"], ["验光师", "210109"], ["医务管理", "210317"], ["其他医生职位", "210103"], ["医疗机构院长", "210318"], ["理疗师", "210403"], ["营养师/健康管理师", "210401"], ["针灸推拿", "210404"], ["康复治疗师", "210305"], ["产后康复师", "290118"], ["心理咨询师", "260112"], ["按摩师", "210412"], ["足疗师", "210411"], ["采耳师", "210415"], ["药店店员", "210803"], ["执业药师/驻店药师", "210802"], ["药店店长", "210801"], ["生物学研究人员", "210115"], ["医药研发", "210108"], ["生物信息工程师", "210128"], ["药品生产", "210117"], ["药品注册", "210116"], ["医药项目经理", "210123"], ["细胞培养员", "210124"], ["药理毒理研究员", "210130"], ["药物合成", "210126"], ["制剂研发", "210129"], ["药物分析", "210125"], ["医疗产品技术支持", "210127"], ["临床协调员", "210119"], ["临床监查员", "211002"], ["临床项目经理", "211001"], ["临床数据分析", "210120"], ["临床医学经理/专员", "210118"], ["临床医学总监", "210501"], ["医疗器械生产/质量管理", "210122"], ["医疗器械研发", "210105"], ["医疗器械注册", "210121"], ["试剂研发", "210901"], ["医药代表", "210502"], ["医疗器械销售", "210506"], ["医美咨询", "210505"], ["健康顾问", "210504"], ["口腔咨询师", "210507"], ["医学编辑", "210101"], ["其他医疗健康职位", "210701"]]], ["金融", [["银行客户经理", "180403"], ["银行大堂经理", "180404"], ["信贷专员", "180406"], ["证券交易员", "180106"], ["卖方分析师", "180802"], ["买方分析师", "180803"], ["投资银行业务", "180806"], ["基金经理", "180805"], ["量化研究员", "180807"], ["风控", "150307"], ["合规稽查", "180204"], ["资信评估", "180203"], ["清算", "180304"], ["资产评估", "180104"], ["金融产品经理", "180501"], ["催收员", "180503"], ["投资经理", "180101"], ["投资助理", "180118"], ["行业研究", "180103"], ["融资", "180115"], ["投后管理", "180117"], ["并购", "180116"], ["投资总监/VP", "180112"], ["投资者关系/证券事务代表", "180120"], ["保险理赔", "180703"], ["保险精算师", "180702"], ["理财顾问", "180506"], ["保险顾问", "180701"], ["证券经纪人", "180801"]]], ["项目管理", [["项目经理/主管", "100601"], ["项目专员/助理", "100603"], ["建筑施工项目经理", "220212"], ["装修项目经理", "220222"], ["软件项目经理", "100608"], ["房地产项目管理", "220102"], ["通信项目经理", "101012"], ["硬件项目经理", "100817"], ["咨询项目管理", "260106"], ["物流/仓储项目经理", "240109"], ["广告/会展项目经理", "170212"], ["汽车项目管理", "230108"], ["生产制造项目经理", "300322"], ["化工项目经理", "300407"], ["临床项目经理", "211001"], ["医药项目经理", "210123"]]], ["咨询/翻译/法律", [["知识产权/专利/商标代理人", "260111"], ["项目申报专员", "140804"], ["咨询项目管理", "260106"], ["企业管理咨询", "260101"], ["战略咨询", "260107"], ["财务顾问", "150303"], ["IT咨询顾问", "260104"], ["咨询经理", "260402"], ["人力资源咨询顾问", "260105"], ["猎头顾问", "260108"], ["咨询总监", "260401"], ["市场调研", "260109"], ["数据分析师", "100511"], ["心理咨询师", "260112"], ["婚恋咨询师", "260113"], ["工程咨询师(可研方向)", "260114"], ["英语翻译", "260301"], ["日语翻译", "260302"], ["韩语/朝鲜语翻译", "260303"], ["俄语翻译", "260306"], ["西班牙语翻译", "260307"], ["德语翻译", "260305"], ["法语翻译", "260304"], ["其他语种翻译", "260308"], ["律师助理", "260204"], ["知识产权律师", "260203"], ["律师", "260201"]]], ["能源/环保/农业", [["光伏系统工程师", "301002"], ["风电/光伏运维工程师", "301003"], ["水利工程师", "301004"], ["地质工程师", "301001"], ["电力工程师", "101414"], ["EHS工程师", "300903"], ["环境采样/检测员", "300905"], ["环评工程师", "300902"], ["环保工程师", "300901"], ["碳排放管理师", "300904"], ["农业/林业技术员", "400101"], ["饲养员", "400201"], ["养殖技术员", "400202"], ["畜牧兽医", "400203"]]], ["高级管理", [["总裁/总经理/CEO", "150407"], ["副总裁/副总经理/VP", "150408"], ["总助/CEO助理/董事长助理", "150411"], ["区域负责人(辖多个分公司)", "150410"], ["分公司/代表处负责人", "150409"], ["董事会秘书", "150414"], ["联合创始人", "150413"], ["高级管理职位", "150499"]]], ["其他", [["其他职位", "200101"]]]];
    const industryChoiceData = [["互联网/AI", [["互联网", "互联网"], ["电子商务", "电子商务"], ["计算机软件", "计算机软件"], ["生活服务(O2O)", "生活服务(O2O)"], ["企业服务", "企业服务"], ["医疗健康", "医疗健康"], ["游戏", "游戏"], ["社交网络与媒体", "社交网络与媒体"], ["人工智能", "人工智能"], ["云计算", "云计算"], ["在线教育", "在线教育"], ["计算机服务", "计算机服务"], ["大数据", "大数据"], ["广告营销", "广告营销"], ["物联网", "物联网"], ["新零售", "新零售"], ["信息安全", "信息安全"]]], ["电子/通信/半导体", [["半导体/芯片", "半导体/芯片"], ["电子/硬件开发", "电子/硬件开发"], ["通信/网络设备", "通信/网络设备"], ["智能硬件/消费电子", "智能硬件/消费电子"], ["运营商/增值服务", "运营商/增值服务"], ["计算机硬件", "计算机硬件"], ["电子/半导体/集成电路", "电子/半导体/集成电路"]]], ["服务业", [["餐饮", "餐饮"], ["美容", "美容"], ["美发", "美发"], ["酒店/民宿", "酒店/民宿"], ["休闲/娱乐", "休闲/娱乐"], ["运动/健身", "运动/健身"], ["保健/养生", "保健/养生"], ["家政服务", "家政服务"], ["旅游/景区", "旅游/景区"], ["婚庆/摄影", "婚庆/摄影"], ["宠物服务", "宠物服务"], ["回收/维修", "回收/维修"], ["美容/美发", "美容/美发"], ["其他生活服务", "其他生活服务"]]], ["消费品/批发/零售", [["批发/零售", "批发/零售"], ["进出口贸易", "进出口贸易"], ["食品/饮料/烟酒", "食品/饮料/烟酒"], ["服装/纺织", "服装/纺织"], ["家具/家居", "家具/家居"], ["家用电器", "家用电器"], ["日化", "日化"], ["珠宝/首饰", "珠宝/首饰"], ["家具/家电/家居", "家具/家电/家居"], ["其他消费品", "其他消费品"]]], ["房地产/建筑", [["装修装饰", "装修装饰"], ["房屋建筑工程", "房屋建筑工程"], ["土木工程", "土木工程"], ["机电工程", "机电工程"], ["物业管理", "物业管理"], ["房地产中介/租赁", "房地产中介/租赁"], ["建筑材料", "建筑材料"], ["房地产开发经营", "房地产开发经营"], ["建筑设计", "建筑设计"], ["建筑工程咨询服务", "建筑工程咨询服务"], ["土地与公共设施管理", "土地与公共设施管理"], ["工程施工", "工程施工"]]], ["教育培训", [["培训/辅导机构", "培训/辅导机构"], ["职业培训", "职业培训"], ["学前教育", "学前教育"], ["学校/学历教育", "学校/学历教育"], ["学术/科研", "学术/科研"]]], ["广告/传媒/文化/体育", [["文化艺术/娱乐", "文化艺术/娱乐"], ["体育", "体育"], ["广告/公关/会展", "广告/公关/会展"], ["广播/影视", "广播/影视"], ["新闻/出版", "新闻/出版"]]], ["制造业", [["通用设备", "通用设备"], ["专用设备", "专用设备"], ["电气机械/器材", "电气机械/器材"], ["金属制品", "金属制品"], ["非金属矿物制品", "非金属矿物制品"], ["橡胶/塑料制品", "橡胶/塑料制品"], ["化学原料/化学制品", "化学原料/化学制品"], ["仪器仪表", "仪器仪表"], ["自动化设备", "自动化设备"], ["印刷/包装/造纸", "印刷/包装/造纸"], ["铁路/船舶/航空/航天制造", "铁路/船舶/航空/航天制造"], ["计算机/通信/其他电子设备", "计算机/通信/其他电子设备"], ["新材料", "新材料"], ["机械设备/机电/重工", "机械设备/机电/重工"], ["仪器仪表/工业自动化", "仪器仪表/工业自动化"], ["原材料及加工/模具", "原材料及加工/模具"], ["其他制造业", "其他制造业"]]], ["专业服务", [["咨询", "咨询"], ["财务/审计/税务", "财务/审计/税务"], ["人力资源服务", "人力资源服务"], ["法律", "法律"], ["检测/认证/知识产权", "检测/认证/知识产权"], ["翻译", "翻译"], ["其他专业服务", "其他专业服务"]]], ["制药/医疗", [["医疗服务", "医疗服务"], ["医美服务", "医美服务"], ["医疗器械", "医疗器械"], ["IVD", "IVD"], ["生物/制药", "生物/制药"], ["医药批发零售", "医药批发零售"], ["医疗研发外包", "医疗研发外包"]]], ["汽车", [["新能源汽车", "新能源汽车"], ["汽车智能网联", "汽车智能网联"], ["汽车经销商", "汽车经销商"], ["汽车后市场", "汽车后市场"], ["汽车研发/制造", "汽车研发/制造"], ["汽车零部件", "汽车零部件"], ["摩托车/自行车制造", "摩托车/自行车制造"], ["4S店/后市场", "4S店/后市场"]]], ["交通运输/物流", [["即时配送", "即时配送"], ["快递", "快递"], ["公路物流", "公路物流"], ["同城货运", "同城货运"], ["跨境物流", "跨境物流"], ["装卸搬运和仓储业", "装卸搬运和仓储业"], ["客运服务", "客运服务"], ["港口/铁路/公路/机场", "港口/铁路/公路/机场"], ["交通/运输", "交通/运输"], ["物流/仓储", "物流/仓储"]]], ["能源/化工/环保", [["光伏", "光伏"], ["储能", "储能"], ["动力电池", "动力电池"], ["风电", "风电"], ["其他新能源", "其他新能源"], ["环保", "环保"], ["化工", "化工"], ["电力/热力/燃气/水利", "电力/热力/燃气/水利"], ["石油/石化", "石油/石化"], ["矿产/地质", "矿产/地质"], ["采掘/冶炼", "采掘/冶炼"], ["新能源", "新能源"]]], ["金融", [["互联网金融", "互联网金融"], ["银行", "银行"], ["投资/融资", "投资/融资"], ["证券/期货", "证券/期货"], ["基金", "基金"], ["保险", "保险"], ["租赁/拍卖/典当/担保", "租赁/拍卖/典当/担保"], ["信托", "信托"], ["财富管理", "财富管理"], ["其他金融业", "其他金融业"]]], ["政府/非营利组织/其他", [["农/林/牧/渔", "农/林/牧/渔"], ["非营利组织", "非营利组织"], ["政府/公共事业", "政府/公共事业"], ["其他行业", "其他行业"]]]];
    function renderCatalog(id, groups){
      const root=document.getElementById(id);
      for(const [name,items] of groups){
        const section=document.createElement("details"), title=document.createElement("summary");
        title.textContent=name;
        const list=document.createElement("div");
        list.className="chip-group";
        for(const [label,value] of items){
          const chip=document.createElement("label"), box=document.createElement("input");
          chip.className="chip";
          box.type="checkbox"; box.value=value; box.name=id;
          chip.append(box," "+label);
          list.append(chip);
        }
        section.append(title,list);
        root.append(section);
      }
      root.addEventListener("change",event=>{
        for(const box of root.querySelectorAll("input"))
          if(box.value===event.target.value)box.checked=event.target.checked;
        updateUrlPreview();
      });
    }
    renderCatalog("posGroup",posGroupData);
    renderCatalog("industryChoice",industryChoiceData);
    const filterGroups={sizes:"bossSizes",salary:"payChoice",experience:"experienceChoice",industry:"industryChoice",funding:"fundingChoice"};
    const bossTabs=[...document.querySelectorAll(".bf-tab")];
    function showBossPanel(tab){
      for(const t of bossTabs){
        const open=t===tab;
        t.setAttribute("aria-expanded",String(open));
        document.getElementById(t.getAttribute("aria-controls")).hidden=!open;
      }
    }
    for(const tab of bossTabs)tab.onclick=()=>showBossPanel(tab.getAttribute("aria-expanded")==="true"?null:tab);
    function resetBoss(id){
      for(const tab of bossTabs){
        const key=tab.dataset.group;
        if(id && id!==key)continue;
        for(const el of document.getElementById(key).querySelectorAll("input"))el.checked=!el.value;
        if(key==="posGroup")pane("positionCustom").value="";
      }
      if(!id || id==="cityGroup"){
        const nation=pane("cityGroup").querySelector("input");
        if(nation)nation.checked=true;
      }
      if(!id){pane("obsoleteFilters").textContent="";pane("resumeSearch").checked=true;}
      updateUrlPreview();
    }
    function bossFiltersValue(){
      const f={continue_search:pane("resumeSearch").checked,exact:pane("matchTitleKeyword").checked};
      for(const [key,id] of Object.entries(filterGroups))
        f[key]=Array.from(document.querySelectorAll("#"+id+" input:checked"),el=>el.value);
      return f;
    }
    function applyBossFilters(f){
      const unsupported=[];
      for(const [key,id] of Object.entries(filterGroups)){
        const available=Array.from(pane(id).querySelectorAll("input"),el=>el.value);
        for(const value of f[key]||[])if(!available.includes(value))unsupported.push(value);
      }
      pane("obsoleteFilters").textContent=unsupported.length?"旧条件无法识别，请重置后重新选择："+unsupported.join("、"):"";
      pane("resumeSearch").checked=f.continue_search!==false;
      pane("matchTitleKeyword").checked=f.exact!==false;
      for(const [key,id] of Object.entries(filterGroups))
        document.querySelectorAll("#"+id+" input").forEach(el=>el.checked=!!f[key]?.includes(el.value));
    }
    function refreshBossTabs(){
      const summary=[];
      for(const tab of bossTabs){
        const key=tab.dataset.group;
        const labels=Array.from(new Map(Array.from(document.querySelectorAll("#"+key+" input:checked"),el=>[el.value,el])).values(),el=>el.value?el.parentElement.textContent.replace("×","").trim():"").filter(Boolean);
        tab.classList.toggle("selected",labels.length>0);
        tab.querySelector("b").textContent=labels.length?"("+labels.length+")":"";
        if(labels.length)summary.push(labels.join("、"));
      }
      pane("bfSummary").textContent=summary.join(" · ")||"不限条件";
    }
    pane("bossFilters").addEventListener("change",updateUrlPreview);
    document.addEventListener("click",e=>{if(!e.target.closest("#bossFilters"))showBossPanel(null)});
    document.addEventListener("keydown",e=>{if(e.key==="Escape")showBossPanel(null)});
    function readDailyLimit() {
      const input=pane("dailyLimit"), value=input.valueAsNumber;
      return Number.isFinite(value) ? Math.max(Number(input.min),Math.min(Number(input.max),Math.trunc(value))) :
        Number(input.defaultValue);
    }

    function collectFormConfig() {
      syncSelectedCitiesFromDom();
      const positions = [...new Set(Array.from(document.querySelectorAll('#posGroup input:checked'), el=>el.value))];
      const positionCustom = document.getElementById("positionCustom").value.trim();
      const jobTypeEl = document.querySelector('input[name="jobType"]:checked');
      const degrees = Array.from(document.querySelectorAll('#degreeGroup input[type="checkbox"]:checked')).map(el => el.value);
      const lpPubTimeEl = document.querySelector('input[name="lpPubTime"]:checked');
      const lpWorkYearEl = document.querySelector('input[name="lpWorkYear"]:checked');
      const lpEduLevelEl = document.querySelector('input[name="lpEduLevel"]:checked');
      const sxsTypeEl = document.querySelector('input[name="sxsType"]:checked');
      const sxsDegreeEl = document.querySelector('input[name="sxsDegree"]:checked');
      const sxsDaysEl = document.querySelector('input[name="sxsDays"]:checked');
      const sxsMonthsEl = document.querySelector('input[name="sxsMonths"]:checked');
      const sxsOfficialEl = document.querySelector('input[name="sxsOfficial"]:checked');
      const j51DegreeEl = document.querySelector('input[name="j51Degree"]:checked');
      const j51WorkyearEl = document.querySelector('input[name="j51Workyear"]:checked');
      const zlEtEl = document.querySelector('input[name="zlEt"]:checked');
      const zlEduEl = document.querySelector('input[name="zlEdu"]:checked');
      const zlWorkexpEl = document.querySelector('input[name="zlWorkexp"]:checked');
      const ncRtEl = document.querySelector('input[name="ncRecruitType"]:checked');

      return {
        platform: currentPlatform,
        selected_platforms: getSelectedExecPlatforms(),
        graduation_year: selectedYear,
        keywords: document.getElementById("keywords").value.trim(),
        boss_filters:{...bossFiltersValue(),presets:bossPresets},
        per_keyword_count: parseInt(document.getElementById("perKeywordCount").value, 10) || 30,
        cities: uniqueList(bossSelectedCities),
        custom_cities: bossCustomCities,
        positions,
        position_custom: positionCustom,
        job_type: jobTypeEl ? jobTypeEl.value : "",
        degree: degrees,
        greeting: "",
        image_path: "",
        liepin_cities: uniqueList(liepinSelectedCities),
        liepin_custom_cities: liepinCustomCities,
        liepin_pub_time: lpPubTimeEl ? lpPubTimeEl.value : "",
        liepin_work_year: lpWorkYearEl ? lpWorkYearEl.value : "",
        liepin_edu_level: lpEduLevelEl ? lpEduLevelEl.value : "",
        sxs_cities: uniqueList(sxsSelectedCities),
        sxs_custom_cities: sxsCustomCities,
        sxs_type: sxsTypeEl ? sxsTypeEl.value : "intern",
        sxs_degree: sxsDegreeEl ? sxsDegreeEl.value : "",
        sxs_days: sxsDaysEl ? sxsDaysEl.value : "",
        sxs_months: sxsMonthsEl ? sxsMonthsEl.value : "",
        sxs_official: sxsOfficialEl ? sxsOfficialEl.value : "",
        job51_cities: uniqueList(job51SelectedCities),
        job51_custom_cities: job51CustomCities,
        job51_degree: j51DegreeEl ? j51DegreeEl.value : "",
        job51_workyear: j51WorkyearEl ? j51WorkyearEl.value : "",
        zhilian_cities: uniqueList(zhilianSelectedCities),
        zhilian_custom_cities: zhilianCustomCities,
        zhilian_et: zlEtEl ? zlEtEl.value : "",
        zhilian_edu: zlEduEl ? zlEduEl.value : "",
        zhilian_workexp: zlWorkexpEl ? zlWorkexpEl.value : "",
        nowcoder_cities: uniqueList(nowcoderSelectedCities),
        nowcoder_custom_cities: nowcoderCustomCities,
        nowcoder_recruit_type: ncRtEl ? ncRtEl.value : "2",
        interval_secs: parseInt(document.getElementById("intervalSecs").value, 10) || 2,
        daily_limit: readDailyLimit(),
        background_tab: document.getElementById("backgroundTab").checked,
        skip_on_error: document.getElementById("skipOnError").checked
      };
    }

    let bossPresets={};
    function applyConfigToForm(cfg) {
      bossPresets=cfg.boss_filters?.presets||{};

      applyBossFilters(cfg.boss_filters||{});
      changeYear(cfg.graduation_year);
      currentPlatform = "boss";
      bossCustomCities = Array.isArray(cfg.custom_cities) ? cfg.custom_cities : [];
      liepinCustomCities = Array.isArray(cfg.liepin_custom_cities) ? cfg.liepin_custom_cities : [];
      sxsCustomCities = Array.isArray(cfg.sxs_custom_cities) ? cfg.sxs_custom_cities : [];
      job51CustomCities = Array.isArray(cfg.job51_custom_cities) ? cfg.job51_custom_cities : [];
      zhilianCustomCities = Array.isArray(cfg.zhilian_custom_cities) ? cfg.zhilian_custom_cities : [];
      nowcoderCustomCities = Array.isArray(cfg.nowcoder_custom_cities) ? cfg.nowcoder_custom_cities : [];
      bossSelectedCities = uniqueList(cfg.cities || []);
      liepinSelectedCities = uniqueList(cfg.liepin_cities || ["060020"]);
      sxsSelectedCities = uniqueList(cfg.sxs_cities || ["南京"]);
      job51SelectedCities = uniqueList(cfg.job51_cities || ["070200"]);
      zhilianSelectedCities = uniqueList(cfg.zhilian_cities || ["635"]);
      nowcoderSelectedCities = uniqueList(cfg.nowcoder_cities || ["南京"]);

      document.getElementById("keywords").value = cfg.keywords || "";
      document.getElementById("perKeywordCount").value = cfg.per_keyword_count || 30;
      document.getElementById("intervalSecs").value = cfg.interval_secs || 2;
      const dailyLimit=pane("dailyLimit");
      dailyLimit.value=cfg.daily_limit===0 ? dailyLimit.max : (cfg.daily_limit ?? dailyLimit.defaultValue);
      dailyLimit.value=readDailyLimit();
      document.getElementById("backgroundTab").checked = cfg.background_tab !== false;
      document.getElementById("skipOnError").checked = cfg.skip_on_error !== false;

      const jt = cfg.job_type || "";
      const jtInput = document.querySelector(`input[name="jobType"][value="${jt}"]`);
      if (jtInput) jtInput.checked = true;
      else pane("obsoleteFilters").textContent="当前网页未提供已保存的求职类型，请重置后重新选择。";

      const degSet = new Set(cfg.degree || []);
      document.querySelectorAll('#degreeGroup input[type="checkbox"]').forEach(cb => {
        cb.checked = degSet.has(cb.value);
      });

      const presetPos = new Set(Array.from(document.querySelectorAll('#posGroup input')).map(el => el.value));
      const cfgPos = uniqueList([...(cfg.positions || []), ...splitCodes(cfg.position_custom || "")]);
      document.querySelectorAll('#posGroup input[type="checkbox"]').forEach(cb => {
        cb.checked = cfgPos.includes(cb.value);
      });
      for(const code of cfgPos.filter(p=>!presetPos.has(p))){
        const label=document.createElement("label"), box=document.createElement("input");
        label.className="chip";box.type="checkbox";box.value=code;box.checked=true;
        label.append(box," 已保存职位 "+code);pane("posGroup").append(label);
      }

      const lpPub = document.querySelector(`input[name="lpPubTime"][value="${cfg.liepin_pub_time ?? "3"}"]`);
      if (lpPub) lpPub.checked = true;
      const lpWork = document.querySelector(`input[name="lpWorkYear"][value="${cfg.liepin_work_year ?? "2"}"]`);
      if (lpWork) lpWork.checked = true;
      const lpEdu = document.querySelector(`input[name="lpEduLevel"][value="${cfg.liepin_edu_level ?? "040"}"]`);
      if (lpEdu) lpEdu.checked = true;

      const sxsT = document.querySelector(`input[name="sxsType"][value="${cfg.sxs_type ?? "intern"}"]`);
      if (sxsT) sxsT.checked = true;
      const sxsD = document.querySelector(`input[name="sxsDegree"][value="${cfg.sxs_degree ?? "本科"}"]`);
      if (sxsD) sxsD.checked = true;
      const sxsDy = document.querySelector(`input[name="sxsDays"][value="${cfg.sxs_days ?? ""}"]`);
      if (sxsDy) sxsDy.checked = true;
      const sxsM = document.querySelector(`input[name="sxsMonths"][value="${cfg.sxs_months ?? ""}"]`);
      if (sxsM) sxsM.checked = true;
      const sxsOff = document.querySelector(`input[name="sxsOfficial"][value="${cfg.sxs_official ?? ""}"]`);
      if (sxsOff) sxsOff.checked = true;
      const j51D = document.querySelector(`input[name="j51Degree"][value="${cfg.job51_degree ?? ""}"]`);
      if (j51D) j51D.checked = true;
      const j51W = document.querySelector(`input[name="j51Workyear"][value="${cfg.job51_workyear ?? ""}"]`);
      if (j51W) j51W.checked = true;
      const zlEt = document.querySelector(`input[name="zlEt"][value="${cfg.zhilian_et ?? ""}"]`);
      if (zlEt) zlEt.checked = true;
      const zlE = document.querySelector(`input[name="zlEdu"][value="${cfg.zhilian_edu ?? ""}"]`);
      if (zlE) zlE.checked = true;
      const zlW = document.querySelector(`input[name="zlWorkexp"][value="${cfg.zhilian_workexp ?? ""}"]`);
      if (zlW) zlW.checked = true;
      const ncRt = document.querySelector(`input[name="ncRecruitType"][value="${cfg.nowcoder_recruit_type ?? "2"}"]`);
      if (ncRt) ncRt.checked = true;

      setSelectedExecPlatforms(
        Array.isArray(cfg.selected_platforms) && cfg.selected_platforms.length
          ? cfg.selected_platforms
          : [currentPlatform]
      );
      applyPlatformView();
    }

    function updateUrlPreview() {
      refreshBossTabs();
      const cfg = collectFormConfig();
      const groups=new Set(cfg.keywords.split(/[,，、;；\n]/).map(k=>k.trim()).filter(Boolean)).size*cfg.cities.length;
      document.getElementById("goalPreview").textContent=groups+" 组 · 每组 "+cfg.per_keyword_count+" 个 · 最多新增 "+groups*cfg.per_keyword_count+" 个";
      const kws = splitCodes(cfg.keywords.replace(/\n/g, ","));
      const firstKw = kws[0] || "";
      const activeCities = currentPlatform === "liepin"
        ? cfg.liepin_cities
        : currentPlatform === "shixiseng"
          ? cfg.sxs_cities
          : currentPlatform === "job51"
            ? cfg.job51_cities
            : currentPlatform === "zhilian"
              ? cfg.zhilian_cities
              : currentPlatform === "nowcoder"
                ? cfg.nowcoder_cities
                : cfg.cities;
      document.getElementById("cityCountTag").textContent = activeCities.length ? `已选 ${activeCities.length} 城` : "不限";

      let url;
      if (currentPlatform === "liepin") {
        const firstCity = activeCities[0] || "";
        const params = [];
        if (firstKw) params.push("key=" + encodeURIComponent(firstKw));
        if (firstCity) {
          params.push("dq=" + encodeURIComponent(firstCity));
          params.push("city=" + encodeURIComponent(firstCity));
        }
        if (cfg.liepin_pub_time) params.push("pubTime=" + encodeURIComponent(cfg.liepin_pub_time));
        if (cfg.liepin_work_year) params.push("workYearCode=" + cfg.liepin_work_year);
        if (cfg.liepin_edu_level) params.push("eduLevel=" + encodeURIComponent(cfg.liepin_edu_level));
        params.push("scene=condition");
        url = "https://www.liepin.com/zhaopin/?" + params.join("&");
      } else if (currentPlatform === "shixiseng") {
        const firstCity = activeCities[0] && activeCities[0] !== "全国" ? activeCities[0] : "";
        const sxsType = cfg.sxs_type || "intern";
        url = `https://www.shixiseng.com/interns?page=1&type=${encodeURIComponent(sxsType)}&keyword=${encodeURIComponent(firstKw)}&area=&months=${encodeURIComponent(cfg.sxs_months || "")}&days=${encodeURIComponent(cfg.sxs_days || "")}&degree=${encodeURIComponent(cfg.sxs_degree || "")}&official=${encodeURIComponent(cfg.sxs_official || "")}&enterprise=&salary=-0&publishTime=&sortType=&city=${encodeURIComponent(firstCity)}&internExtend=`;
      } else if (currentPlatform === "job51") {
        const firstCity = activeCities[0] || "";
        const params = [];
        if (firstCity) params.push("jobArea=" + encodeURIComponent(firstCity));
        if (firstKw) params.push("keyword=" + encodeURIComponent(firstKw));
        if (cfg.job51_degree) params.push("degreefrom=" + encodeURIComponent(cfg.job51_degree));
        if (cfg.job51_workyear) params.push("workyear=" + encodeURIComponent(cfg.job51_workyear));
        params.push("searchType=2");
        url = "https://we.51job.com/pc/search?" + params.join("&");
      } else if (currentPlatform === "zhilian") {
        const jl = activeCities[0] || "489";
        const params = ["jl=" + encodeURIComponent(jl)];
        if (firstKw) params.push("kw=" + encodeURIComponent(firstKw));
        if (cfg.zhilian_et && cfg.zhilian_et !== "-1") params.push("et=" + encodeURIComponent(cfg.zhilian_et));
        if (cfg.zhilian_edu && cfg.zhilian_edu !== "-1") params.push("el=" + encodeURIComponent(cfg.zhilian_edu));
        if (cfg.zhilian_workexp && cfg.zhilian_workexp !== "-99") params.push("we=" + encodeURIComponent(cfg.zhilian_workexp));
        url = "https://www.zhaopin.com/jobs/?" + params.join("&");
      } else if (currentPlatform === "nowcoder") {
        const rt = cfg.nowcoder_recruit_type || "2";
        const base = rt === "1"
          ? "https://www.nowcoder.com/jobs/school/jobs"
          : rt === "3"
            ? "https://www.nowcoder.com/jobs/fulltime/center"
            : "https://www.nowcoder.com/jobs/intern/center";
        const firstCity = activeCities[0] || "";
        const params = ["recruitType=" + rt];
        if (firstCity && firstCity !== "全国") params.push("city=" + encodeURIComponent(firstCity));
        if (firstKw) params.push("query=" + encodeURIComponent(firstKw));
        url = base + "?" + params.join("&");
      } else {
        const allPos = uniqueList([...cfg.positions, ...splitCodes(cfg.position_custom)]);
        document.getElementById("degreeCountTag").textContent = cfg.degree.length ? `已选 ${cfg.degree.length} 项` : "不限";
        document.getElementById("posCountTag").textContent = allPos.length ? `已选 ${allPos.length} 项` : "不限";

        const firstCity = activeCities[0] || "";
        const params = [];
        if (firstCity) params.push("city=" + encodeURIComponent(firstCity));
        if (allPos.length) params.push("position=" + allPos.join(","));
        if (cfg.job_type) params.push("jobType=" + encodeURIComponent(cfg.job_type));
        if (cfg.degree.length) params.push("degree=" + cfg.degree.join(","));
        if (firstKw) params.push("query=" + encodeURIComponent(firstKw));
        url = params.length
          ? "https://www.zhipin.com/web/geek/jobs?" + params.join("&")
          : "https://www.zhipin.com/web/geek/jobs";
      }

      const totalCombos = Math.max(activeCities.length, 1) * Math.max(kws.length, 1);
      document.getElementById("urlPreview").textContent =
        totalCombos > 1 ? `${url}   （共 ${totalCombos} 组搜索任务）` : url;
    }

    async function saveConfig(silent = false) {
      hideError();
      const btn = document.getElementById("btnSave");
      const btnText = document.getElementById("btnSaveText");
      const meta = document.getElementById("saveMeta");
      if (!silent) {
        btn.disabled = true;
        btnText.textContent = "保存中…";
      }
      try {
        const res = await localApi("/api/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(collectFormConfig())
        }).then(r => r.json());

        if (res.ok) {
          const now = new Date().toTimeString().slice(0, 8);
          meta.textContent = `已保存至浏览器本地存储（${now}）`;
          if (!silent) {
            btn.classList.remove("btn-primary");
            btn.classList.add("btn-saved");
            btnText.textContent = "已保存";
            showToast("配置已保存");
            setTimeout(() => {
              btn.classList.remove("btn-saved");
              btn.classList.add("btn-primary");
              btnText.textContent = "保存配置";
            }, 1800);
          }
          return true;
        } else {
          showError("保存配置失败：" + (res.error || "未知错误"));
          if (!silent) btnText.textContent = "保存配置";
        }
      } catch {
        showError("保存配置失败，请检查程序是否仍在运行。");
        if (!silent) btnText.textContent = "保存配置";
      } finally {
        if (!silent) btn.disabled = false;
      }
    }

    async function launchBrowser(browser) {
      hideError();
      const res = await localApi("/api/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browser, platform: currentPlatform })
      }).then(r => r.json());
      if (res.ok) showToast(res.message || "已打开 BOSS 直聘");
      else showError("打开 BOSS 直聘失败：" + res.error);
    }

    async function copyExtDir() {
      if (!cachedExtDir) return;
      try {
        await navigator.clipboard.writeText(cachedExtDir);
        showToast("已复制扩展目录路径");
      } catch {
        showError("复制失败，扩展路径为：" + cachedExtDir);
      }
    }

    async function openExtFolder() {
      await localApi("/api/open-ext-folder", { method: "POST" });
      showToast("已打开扩展目录");
    }

    async function shutdownApp() {
      const btn = document.getElementById("btnShutdown");
      if (btn.dataset.confirming !== "1") {
        btn.dataset.confirming = "1";
        btn.classList.add("btn-danger");
        btn.textContent = "确认退出？";
        shutdownConfirmTimer = setTimeout(() => {
          btn.dataset.confirming = "0";
          btn.classList.remove("btn-danger");
          btn.textContent = "退出程序";
        }, 4000);
        return;
      }
      clearTimeout(shutdownConfirmTimer);
      await localApi("/api/shutdown", { method: "POST" });
      document.body.innerHTML = '<div style="padding:48px;text-align:center;color:#475569;font-size:15px;">程序已安全退出，可直接关闭本标签页。</div>';
    }

    async function startTask(mode,ids=[]) {
      if(isRunning)return;
      const platforms=getSelectedExecPlatforms();
      const cfg=collectFormConfig();
      cfg.selected_platforms=platforms;
      const sending=mode==="deliver";
      if(!sending && pane("obsoleteFilters").textContent)return alert(pane("obsoleteFilters").textContent);
      if(!sending && !confirm("请先核对所选平台的使用协议。BOSS 直聘限制未经许可使用插件或第三方工具获取平台数据。\n\n仅在平台允许的范围内使用。采集后会自动补查新增岗位的人数和融资，可随时停止。确认已有相应许可并开始采集？"))return;
      if(sending) {
        if(!ids.length||loadingList||pane("bucket").value!=="pending")return;
        if(pane("companyWords").dataset.dirty)return alert("请先保存公司名单，再选择要投递的岗位。");
        const included=new Set(ids);
        const names=[...new Set(shown.filter(j=>included.has(j.id)).map(j=>j.company||"未知公司"))];
        const folded=Array.from(document.querySelectorAll("#pendingContainer .job-list[hidden] .pick"))
          .filter(box=>included.has(Number(box.value))).length;
        const what=currentPlatform==="boss"?
          "发起沟通（仅使用 BOSS 账号内设置的预设招呼语，对方回复前不发送第二条消息或图片）":
          "使用平台上的简历申请岗位";
        if(!confirm(["本地用户 "+pane("profileSelect").selectedOptions[0].textContent+"，请核对 BOSS 登录账号",platformsCN[currentPlatform]+" · 已勾选 "+ids.length+" 个岗位"+(folded?"（含折叠组内 "+folded+" 个）":""),
          "涉及 "+names.length+" 家公司："+names.slice(0,8).join("、")+(names.length>8?" 等":""),
          what, cfg.graduation_year?"跳过明确限定在 "+cfg.graduation_year+" 届之前的岗位":"毕业届别不限", "每天最多 "+cfg.daily_limit+" 个。",
          currentPlatform==="boss" ? "BOSS 首次沟通在对方回复前只能发送一条消息。点击“立即沟通”后平台会自动发出你在 BOSS 账号内设置的预设招呼语，插件核对到己方消息后记为投递成功且不再发送第二条消息；若平台未发出预设招呼，该岗位会记为待核实并提示你先在 BOSS 内设置打招呼语。" : "已结束、已联系和无法确认的岗位将跳过。",
          "仅在平台允许的范围内使用。确认后将实际联系招聘方，继续吗？"].join("\n\n")))return;
      }
      try {
        const res=await localApi("/api/start",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({mode,config:cfg,platforms,ids,confirmed:sending})}).then(r=>r.json());
        if(!res.ok)return alert(res.error);
        if(sending)switchView("console");
        showToast(sending?"已开始检查并投递":"已开始采集，不会发送消息");
        pollStatus();
      }catch(e){ alert("无法确认是否启动，请先查看任务状态。"); }
    }

    async function togglePause() {
      if (isCurrentlyPaused) {
        await localApi("/api/resume", { method: "POST" });
        showToast("已继续任务");
      } else {
        await localApi("/api/pause", { method: "POST" });
        showToast("当前步骤结束后会暂停");
      }
    }

    async function stopTask() {
      await localApi("/api/stop", { method: "POST" });
      showToast("已发送停止指令");
    }

    async function markVerificationResolved() {
      if(!confirm("仅在你已手动投递当前岗位时确认。只完成登录或验证时，请等待程序继续。"))return;
      await localApi("/api/resolve-verification", { method: "POST" });
      document.getElementById("verifyBanner").classList.remove("show");
      showToast("已确认解决，当前岗位记为已完成并继续下一个");
    }

    async function clearDelivered() {
      const btn = document.getElementById("btnClearDelivered");
      if (btn.dataset.confirming !== "1") {
        btn.dataset.confirming = "1";
        btn.textContent = "保留去重，确认隐藏？";
        btn.style.color = "#DC2626";
        clearConfirmTimer = setTimeout(() => {
          btn.dataset.confirming = "0";
          btn.textContent = "隐藏已投记录";
          btn.style.color = "";
        }, 4000);
        return;
      }
      clearTimeout(clearConfirmTimer);
      btn.dataset.confirming = "0";
      btn.textContent = "隐藏已投记录";
      btn.style.color = "";
      const result=await localApi("/api/clear-delivered", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: currentPlatform })
      }).then(r=>r.json());
      if(!result.ok)return alert(result.error||"清空失败");
      if(!pane("viewPending").classList.contains("view-hidden"))await loadPendingJobs();
      pollStatus();
      showToast("已隐藏已投记录，仍保留去重");
    }

    function renderPlatformTasks(tasks) {
      const box = document.getElementById("platformTasksBox");
      if (!box) return;
      if (!tasks || tasks.length <= 1) {
        box.classList.remove("show");
        box.innerHTML = "";
        return;
      }
      const phaseLabels = {
        pending: ["等待中", ""],
        collecting: ["采集中", ""],
        delivering: ["投递中", ""],
        done: ["已完成", "is-done"],
        stopped: ["已停止", ""],
        error: ["出错", "is-err"]
      };
      box.classList.add("show");
      box.innerHTML = tasks.map(t => {
        const [pTxt, cls] = phaseLabels[t.phase] || [t.phase, ""];
        return `<div class="pt-row">
          <div class="pt-top">
            <span class="pt-name">${esc(t.label)}</span>
            <span class="pt-meta">新增 ${t.collected_new} · 已投 ${t.delivered_ok} · 待投 ${t.pending_count} <span class="pt-badge ${cls}">${esc(pTxt)}</span></span>
          </div>
          <div class="pt-detail">${esc(t.detail || "")}</div>
        </div>`;
      }).join("");
    }

    function renderCityProgress(list) {
      const box = document.getElementById("cityProgressBox");
      if (!list || list.length === 0) {
        box.classList.remove("show");
        box.innerHTML = "";
        return;
      }
      box.classList.add("show");
      box.innerHTML = list.map(cp => {
        const kwLines = (cp.keywords || []).map(k =>
          `<div class="cp-kw">- 关键词「${esc(k.keyword)}」，搜索到${k.new_count}个新岗位</div>`
        ).join("");
        const foot = cp.done
          ? `<div class="cp-foot">${esc(cp.city_name)}的岗位搜索完毕，目前累计${cp.total_after_city}个。</div>`
          : "";
        return `<div class="cp-block"><div class="cp-head">开始采集「${esc(cp.city_name)}」的岗位</div>${kwLines}${foot}</div>`;
      }).join("");
      box.scrollTop = box.scrollHeight;
    }

    async function pollStatus() {
      try {
        const data = await localApi(`/api/status?platform=${encodeURIComponent(currentPlatform)}`).then(r => r.json());
        cachedExtDir = data.env?.extension_dir || "";

        const connPill = document.getElementById("connPill");
        const connText = document.getElementById("connText");
        if (data.connected) {
          connPill.className = "status-pill is-ok";
          connText.textContent = "扩展已连接";
        } else {
          connPill.className = "status-pill";
          connText.textContent = "扩展未连接";
        }

        const st = data.status;
        isCurrentlyPaused = !!st.paused;

        const phaseMap = {
          idle: ["空闲", "status-pill"],
          collecting: ["采集中", "status-pill is-ok"],
          delivering: ["投递中", "status-pill is-ok"],
          paused: ["已暂停", "status-pill is-warn"],
          waiting_verification: ["等待验证", "status-pill is-warn"]
        };
        const [pLabel, pClass] = phaseMap[st.phase] || [st.phase, "status-pill"];
        document.getElementById("phaseText").textContent = pLabel;
        document.getElementById("phasePill").className = pClass;

        const verifyBanner = document.getElementById("verifyBanner");
        if (st.waiting_verification) {
          document.getElementById("verifyBannerText").textContent = st.verification_msg;
          verifyBanner.classList.add("show");
        } else {
          verifyBanner.classList.remove("show");
        }

        document.getElementById("statQueue").textContent = st.queue_total;
        document.getElementById("navPendingCount").textContent = st.queue_total;
        document.getElementById("statToday").textContent = `${st.delivered_today}/${st.daily_limit}`;
        document.getElementById("statTotal").textContent = st.delivered_total;
        pane("navDeliveredCount").textContent=data.delivery_history_total;
        document.getElementById("currentTask").textContent = st.current_task
          ? "当前任务：" + st.current_task
          : "当前状态：等待启动";

        const finished=isRunning&&!st.running;
        isRunning=st.running;
        for(const id of ["profileAdd","profileRename","profileSelect"])pane(id).disabled=Boolean(isRunning);
        updateRulesControls();
        if(!pane("viewPending").classList.contains("view-hidden")){
          if(finished) loadPendingJobs();
          else showSelection();
        }
        document.getElementById("btnCollect").disabled = st.running;
        document.getElementById("btnDeliver").disabled = st.running;
        document.getElementById("btnStop").disabled = !st.running;

        const btnPause = document.getElementById("btnPause");
        btnPause.disabled = !st.running;
        btnPause.textContent = st.paused ? "继续任务" : "暂停任务";

        renderPlatformTasks(st.platform_tasks);
        renderCityProgress(st.city_progress);

        const logs = data.logs || [];
        const tail=JSON.stringify(logs.at(-1));
        if (logs.length !== lastLogCount || tail!==lastLogTail) {
          lastLogTail=tail;
          lastLogCount = logs.length;
          const box = document.getElementById("logBox");
          box.innerHTML = logs.map(l =>
            `<div class="log-line log-${l.level}">[${esc(l.time)}] ${esc(l.text)}</div>`
          ).join("");
          box.scrollTop = box.scrollHeight;
        }
      } catch {}
    }

    pane("jobDay").addEventListener("change",renderPendingJobs);
    let journal=[];
    function renderActivity(){
      const selected=pane("activityDay").value;
      const rows=journal.filter(e=>e.at.slice(0,10)===selected);
      pane("activityList").innerHTML=rows.length ? Object.entries({pending:"进入待投",held:"移入暂缓",delivered:"已投递"}).map(([bucket,label])=>{
        const jobs=new Map();
        for(const e of rows) if(e.status===bucket && !jobs.has(e.id))jobs.set(e.id,e);
        return '<details '+(jobs.size?"open":"")+'><summary>'+label+' · '+jobs.size+' 个岗位</summary>'+
          [...jobs.values()].map(e=>'<a target="_blank" rel="noopener noreferrer" href="'+
            esc(/^https:\/\//.test(e.url)?e.url:"#")+'"><time>'+esc(e.at.slice(11,16))+'</time><strong>'+esc(e.title)+'</strong><span>'+
            esc(e.company||"未知公司")+'</span></a>').join("")+'</details>';
      }).join("") : '<p>还没有带日期的岗位记录。</p>';
    }
    async function openActivity(){
      try {
        const result=await localApi("/api/activity").then(r=>r.json());
        if(!result.ok)throw Error(result.error);
        journal=result.events;
        const days=[...new Set(journal.map(e=>e.at.slice(0,10)))];
        pane("activityTitle").textContent=pane("profileSelect").selectedOptions[0]?.textContent+" · 每日记录";
        pane("activityDay").replaceChildren(...days.map(d=>new Option(d.replaceAll("-","."),d)));
        if(days.includes(pane("jobDay").value))pane("activityDay").value=pane("jobDay").value;
        renderActivity();
        pane("activityDialog").showModal();
      }catch(e){alert(e.message);}
    }
    pane("showActivity").addEventListener("click",openActivity);
    pane("closeActivity").addEventListener("click",()=>pane("activityDialog").close());
    pane("activityDay").addEventListener("change",renderActivity);
    async function editProfile(action){
      const catalog=await catalogReady;
      const selector=pane("profileSelect");
      const id=selector.value;
      selector.value=catalog.active;
      if(isRunning)return;
      const name=action==="switch"?null:prompt(action==="create"?"新建本地用户，岗位和设置将独立保存":"修改当前本地用户名",action==="rename"?selector.selectedOptions[0].textContent:"");
      if(action!=="switch" && name===null)return;
      if(action!=="rename" && !confirm("将重新加载控制台，未保存的筛选和勾选会清空。请另行核对 BOSS 登录账号。继续吗？"))return;
      try{
        const result=await localApi("/api/profiles",{method:"POST",body:JSON.stringify({action,id,name})}).then(r=>r.json());
        if(!result.ok)throw Error(result.error);
        location.reload();
      }catch(e){alert(e.message);}
    }
    pane("profileSelect").addEventListener("change",()=>editProfile("switch"));
    pane("profileAdd").addEventListener("click",()=>editProfile("create"));
    pane("profileRename").addEventListener("click",()=>editProfile("rename"));
    (async () => {
      const catalog=await catalogReady;
      if (!catalog?.items) {showToast("本地用户加载失败，请刷新控制台");return;}
      foldStorageKey+="."+catalog.active;
      collapsedGroups=readCollapsedGroups();
      pane("profileSelect").replaceChildren(...catalog.items.map(p=>new Option(p.name,p.id)));
      pane("profileSelect").value=catalog.active;
      loadCompanyRules();
      try {
        const cfg = await localApi("/api/config").then(r => r.json());
        applyConfigToForm(cfg);
      } catch {
        renderCityChips(["101190100"]);
      }
      await pollStatus();
      setInterval(pollStatus, 1000);
    })();

const INLINE_HANDLERS = {
  "switchView('console')": (el, event) => { switchView('console'); },
  "switchView('pending')": (el, event) => { switchView('pending'); },
  "switchView('held')": (el, event) => { switchView('held'); },
  "openDeliveryHistory()": (el, event) => { openDeliveryHistory(); },
  "launchBrowser('edge')": (el, event) => { launchBrowser('edge'); },
  "markVerificationResolved()": (el, event) => { markVerificationResolved(); },
  "hideError()": (el, event) => { hideError(); },
  "switchPlatform('boss')": (el, event) => { switchPlatform('boss'); },
  "switchPlatform('liepin')": (el, event) => { switchPlatform('liepin'); },
  "switchPlatform('shixiseng')": (el, event) => { switchPlatform('shixiseng'); },
  "switchPlatform('job51')": (el, event) => { switchPlatform('job51'); },
  "switchPlatform('zhilian')": (el, event) => { switchPlatform('zhilian'); },
  "switchPlatform('nowcoder')": (el, event) => { switchPlatform('nowcoder'); },
  "clearDelivered()": (el, event) => { clearDelivered(); },
  "updateUrlPreview()": (el, event) => { updateUrlPreview(); },
  "this.value=readDailyLimit()": (el, event) => { el.value=readDailyLimit(); },
  "resetBoss()": (el, event) => { resetBoss(); },
  "resetBoss('cityGroup')": (el, event) => { resetBoss('cityGroup'); },
  "resetBoss('posGroup')": (el, event) => { resetBoss('posGroup'); },
  "resetBoss('workChoice')": (el, event) => { resetBoss('workChoice'); },
  "resetBoss('payChoice')": (el, event) => { resetBoss('payChoice'); },
  "resetBoss('experienceChoice')": (el, event) => { resetBoss('experienceChoice'); },
  "resetBoss('degreeGroup')": (el, event) => { resetBoss('degreeGroup'); },
  "resetBoss('industryChoice')": (el, event) => { resetBoss('industryChoice'); },
  "resetBoss('bossSizes')": (el, event) => { resetBoss('bossSizes'); },
  "resetBoss('fundingChoice')": (el, event) => { resetBoss('fundingChoice'); },
  "this.dataset.dirty='1'": (el, event) => { el.dataset.dirty='1'; },
  "saveCompanyRules()": (el, event) => { saveCompanyRules(); },
  "saveConfig()": (el, event) => { saveConfig(); },
  "selectAllExecPlatforms()": (el, event) => { selectAllExecPlatforms(); },
  "selectOnlyCurrentPlatform()": (el, event) => { selectOnlyCurrentPlatform(); },
  "updateExecPlatformBadge()": (el, event) => { updateExecPlatformBadge(); },
  "startTask('collect')": (el, event) => { startTask('collect'); },
  "togglePause()": (el, event) => { togglePause(); },
  "stopTask()": (el, event) => { stopTask(); },
  "renderPendingJobs()": (el, event) => { renderPendingJobs(); },
  "loadPendingJobs()": (el, event) => { loadPendingJobs(); },
  "pickResults(this.checked)": (el, event) => { pickResults(el.checked); },
  "editQueue(pane('bucket').value==='pending'?'hold':'restore',selectedIds())": (el, event) => { editQueue(pane('bucket').value==='pending'?'hold':'restore',selectedIds()); },
  "exportHistory()": (el, event) => { exportHistory(); },
  "editQueue('release',selectedIds())": (el, event) => { editQueue('release',selectedIds()); },
  "editQueue('remove',selectedIds())": (el, event) => { editQueue('remove',selectedIds()); },
  "startTask('deliver',selectedIds())": (el, event) => { startTask('deliver',selectedIds()); },
  "pickGroup(this)": (el, event) => { pickGroup(el); },
  "toggleGroup(this)": (el, event) => { toggleGroup(el); },
  "showSelection()": (el, event) => { showSelection(); },
  "holdCompany": (el, event) => { holdCompany(Number(el.dataset.id)); },
  "changeCity(this)": (el, event) => { changeCity(el); },
  "removeCustomCity(event, this.closest('label').querySelector('input').value)": (el, event) => { removeCustomCity(event, el.closest('label').querySelector('input').value); },
};

function dispatchInlineEvent(kind, event) {
  const attr = "data-on-" + kind;
  const target = event.target;
  const el = target && target.closest ? target.closest("[" + attr + "]") : null;
  if (!el) return;
  const expr = el.getAttribute(attr);
  const fn = INLINE_HANDLERS[expr];
  if (fn) {
    try { fn(el, event); } catch (err) { console.error(err); }
  }
}
for (const kind of ["click", "change", "input", "keydown", "submit"]) {
  document.addEventListener(kind, event => dispatchInlineEvent(kind, event));
}

