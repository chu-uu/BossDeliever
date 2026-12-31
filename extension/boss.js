// One search session per document. No contact or delivery controls are used here.
globalThis.bossCollector = (() => {
  const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
  const find = selector => [...document.querySelectorAll(selector)].find(visible);
  const links = () => {
    const root=find(".job-list-box,.search-job-result,.job-list-container,.job-list-wrap,.job-list")||document;
    return [...root.querySelectorAll('a[href*="/job_detail/"]')].filter(a=>visible(a)&&
      !a.closest(".recommend-list,.job-recommend,.job-detail,.job-ad,[data-ad],aside,footer") &&
      a.closest("li,.job-card-box,.job-card-wrapper,.job-card-wrap,.job-card"));
  };
  const words = s => (s||"").toLowerCase().split(/[,，、;\n；]/).map(v=>v.trim()).filter(Boolean);
  let session;
  const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
  // Left result list only. The right pane is a detail view and must never be scrolled.
  const LIST_SELECTORS=".job-list-box,.search-job-result,.job-list-container,.job-list-wrap,.job-list";
  const scrollable = el => !!el && el.scrollHeight>el.clientHeight+2 &&
    /auto|scroll|overlay/.test(getComputedStyle(el).overflowY);
  const describe = el => !el ? "无" :
    (el===document.scrollingElement||el===document.documentElement) ? "窗口" :
    String(el.className||el.tagName).split(/\s+/)[0].slice(0,32);
  // A hidden tab skips the rendering steps, so real scroll events may never fire.
  // Dispatching them keeps list loaders that listen for scroll or wheel alive.
  function nudge(root){
    try{ root.dispatchEvent(new Event("scroll",{bubbles:true})); }catch{}
    try{ root.dispatchEvent(new WheelEvent("wheel",{deltaY:Math.max(400,root.clientHeight||600),bubbles:true,cancelable:true})); }catch{}
    try{ window.dispatchEvent(new Event("scroll")); }catch{}
  }
  function scrollTargets(first){
    const out=[];
    const push=el=>{ if(el && !out.includes(el)) out.push(el); };
    const root=find(LIST_SELECTORS);
    if(scrollable(root)) push(root);
    for(let node=first?.parentElement;node&&node!==document.documentElement;node=node.parentElement)
      if(scrollable(node)) push(node);
    push(document.scrollingElement||document.documentElement);
    return out;
  }
  const nextControl = () =>
    find(".options-pages .next,.options-pages .ui-icon-arrow-right,.pagination .next,.page-next,.load-more,.loadmore,[aria-label='下一页'],[title='下一页']")||
    [...document.querySelectorAll(".job-list-container button,.job-list-box button,.pagination a,.options-pages a")]
      .find(el=>visible(el)&&/^(下一页|加载更多|查看更多职位)$/.test(el.innerText.trim()));
  const loading=()=>!!find(".job-list-loading,.job-list-box .loading,[aria-busy=true]");
  function atResultFooter(first,last){
    const footer=find("footer,#footer,.footer,[role=contentinfo]");
    if(!footer)return false;
    const foot=footer.getBoundingClientRect();
    const card=last.closest(".job-card-box,.job-card-wrapper,.job-card-wrap,.job-card,li")||last;
    return foot.bottom>0 && foot.top<innerHeight && card.getBoundingClientRect().bottom<=foot.top+4 &&
      scrollTargets(first).every(root=>root.scrollTop+root.clientHeight>=root.scrollHeight-4);
  }
  async function wake(){
    try{
      const reply=await globalThis.chrome?.runtime?.sendMessage?.({internal:"search_wake"});
      return !!reply?.ok;
    }catch{ return false; }
  }
  const compact=s=>s.replace(/\s/g,"").replace(/[~至–]/g,"-").toLowerCase();
  const nativeLabels={salary:"薪资待遇",experience:"工作经验",industry:"公司行业",sizes:"公司规模",funding:"融资阶段"};
  const normalize=value=>compact(value).replace(/人$/,"").replace(/人以上$/,"以上");
  const equalSet=(a,b)=>a.length===b.length && a.every(v=>b.includes(v));
  const selected=el=>el.matches(".selected,.active,.cur,.checked,.is-selected,.is-active,[aria-selected=true],[aria-checked=true]")||!!el.querySelector("input:checked,.selected,.checked");
  const groups=()=>[...document.querySelectorAll(".condition-filter-select,.condition-industry-select,.condition-position-select,.filter-item,.filter-select-box")];
  const header=g=>g.querySelector(".current-select,.select-title,.filter-title,[role=combobox]");
  const labelOf=g=>compact(g.querySelector(".placeholder-text")?.textContent||header(g)?.innerText||"").replace(/[（(]\d+[）)]$/,"");
  const groupFor=name=>groups().find(g=>visible(g)&&labelOf(g)===name);
  const optionList=g=>[...g.querySelectorAll(".filter-select-dropdown li,.select-list a,.select-list li,.select-list .item,.select-list label,.select-list .industry-item,[role=option],.filter-option,.select-option,.dropdown-item")].filter(el=>!el.querySelector("li,.select-list a"));
  const optionName=el=>normalize(el.textContent||"");
  const checked=g=>[...new Set(optionList(g).filter(selected).map(optionName).filter(v=>v&&v!=="不限"&&v!=="全部"))];
  function cityLabel(){
    const el=find(".cur-city-label") || find(".cur-city-label,.city-select .city-name,.city-sel .city-label,.city-select .city-label,.search-city .city-name,.city-select .city-text,.city-sel .city-name,.city-select .city-label-text,.city-sel,.city-select");
    const name=(el?.innerText||"").replace(/[\ue000-\uf8ff\s]/g,"");
    return /^[\u4e00-\u9fff]{2,10}$/.test(name) && !["城市","选择城市","切换城市","工作城市"].includes(name) ? name : "";
  }
  function verifyBase(req){
    const current=new URL(location.href).searchParams;
    const label=cityLabel();
    if(current.get("query")!==req.keyword || (current.get("city") && current.get("city")!==req.city))
      throw Error("筛选后搜索条件发生变化");
    if(label && req.city_name && !/^\d+$/.test(req.city_name) && label.replace(/市$/,"")!==req.city_name.replace(/市$/,""))
      throw Error("城市核对失败，目标 "+req.city_name+"，页面 "+label);
    for(const [key,title] of Object.entries({position:"职位类型",jobType:"求职类型",degree:"学历要求"})){
      const expected=(req.expected?.[key]||"").split(",").filter(Boolean).sort();
      const actual=(current.get(key)||"").split(",").filter(Boolean).sort();
      if(!equalSet(expected,actual))throw Error(title+"筛选参数不一致");
      const g=groupFor(title);
      if(key==="jobType" && expected.length && !g)throw Error("未找到求职类型，请确认 BOSS 登录状态");
      if(!g)continue;
      const count=header(g).innerText.match(/[（(](\d+)[）)]/);
      if(count && Number(count[1])!==expected.length)throw Error(title+"回显数量不一致");
      const opts=optionList(g).filter(selected).filter(el=>!["不限","全部"].includes(optionName(el)));
      if(!expected.length && opts.length)throw Error(title+"残留旧筛选");
      const codes=opts.map(el=>el.getAttribute("ka")?.match(/-(\d+)$/)?.[1]);
      if(key==="jobType" && expected.length && !equalSet(codes,expected))
        throw Error("求职类型未选中，请检查 BOSS 网页选项及登录状态");
      if(codes.length && codes.every(Boolean) && !equalSet(codes,expected))throw Error(title+"回显编码不一致");
    }
  }
  const signature=()=>links().map(a=>new URL(a.href).pathname).join("|");
  const empty=()=>find(".job-empty,.empty-result,.search-job-result-empty,.no-job,.empty-box")?.innerText.match(/暂无|没有|未找到/);
  async function openGroup(name){
    const g=groupFor(name);
    if(!g)throw Error("找不到原生筛选："+name+"，可见栏目 "+groups().filter(visible).length);
    if(!optionList(g).length){
      for(const el of [g,header(g)])for(const type of ["mouseenter","mouseover"])el.dispatchEvent(new MouseEvent(type,{view:window}));
      await wait(180);
      if(!optionList(g).some(visible))header(g).click();
      await wait(200);
    }
    return groupFor(name);
  }
  function verifyNative(applied){
    for(const [label,values] of Object.entries(applied)){
      const g=groupFor(label);
      if(!g || !equalSet(checked(g),values.map(normalize)))throw Error(label+"回显不一致，需要 "+values.join("、")+"，实际 "+(g?checked(g).join("、"):"无"));
    }
  }
  function verifyNoExtraFilters(applied) {
    for(const label of Object.values(nativeLabels)){
      if(Object.hasOwn(applied,label))continue;
      const group=groupFor(label);
      if(group && (checked(group).length || /[（(]\d+[）)]/.test(header(group).innerText)))
        throw Error(label+"残留旧筛选");
    }
  }
  async function applyNative(filters){
    const applied={};
    let prior=signature(), first=links()[0];
    let changed=false, refreshed=false;
    const observer=new MutationObserver(records=>{
      if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(el=>el.nodeType===1 &&
        (el.matches(".job-card-box,.job-card-wrapper,.job-list-loading,.job-empty")||el.querySelector('a[href*="/job_detail/"]')))))refreshed=true;
    });
    observer.observe(document.body,{subtree:true,childList:true});
    try{
      for(const [key,label] of Object.entries(nativeLabels)){
        const wanted=filters[key]||[];
        const group=groupFor(label);
        if(!wanted.length && (!group||(!checked(group).length && !/[（(]\d+[）)]/.test(header(group).innerText))))continue;
        const values=wanted.map(normalize);
        let g=await openGroup(label);
        for(const v of [...checked(g).filter(x=>!values.includes(x)),...values]){
          g=await openGroup(label);
          if(checked(g).includes(v)===values.includes(v))continue;
          const option=optionList(g).find(el=>optionName(el)===v && !el.matches("[disabled],[aria-disabled=true],.disabled"));
          if(!option)throw Error(label+"缺少可用选项 "+v+"，共 "+optionList(g).length+" 项，可见 "+optionList(g).filter(visible).length+" 项");
          prior=signature();first=links()[0];observer.takeRecords();refreshed=false;
          option.click();
          changed=true;
          await wait(250);
        }
        g=groupFor(label);
        const confirm=[...g.querySelectorAll("button,.confirm,.btn-confirm")].find(el=>visible(el)&&/^(确定|确认|完成)$/.test(el.innerText.trim()));
        if(confirm)confirm.click();
        await wait(300);
        g=await openGroup(label);
        applied[label]=wanted;
        verifyNative({[label]:wanted});
        g.dispatchEvent(new MouseEvent("mouseleave",{view:window}));
      }
      if(changed){
        let stable=0,last=null;
        for(let i=0;i<40;i++){
          await wait(180);
          const sig=signature();
          const ready=(sig||empty()) && !find(".job-list-loading,.job-list-box .loading") &&
            (refreshed||sig!==prior||first&&!first.isConnected);
          stable=ready && last===sig?stable+1:0;
          if(stable>=3)break;
          last=sig;
        }
        if(stable<3)throw Error("原生筛选后未确认列表刷新，已停止读取旧结果");
      }
      verifyNative(applied);
      return applied;
    }finally{observer.disconnect();}
  }
  function extraReason(job,text,f){
    const content=compact(text);
    for(const [key,label] of [["experience","工作经验"],["industry","公司行业"],["funding","融资阶段"]]){
      if(f[key]?.length && !f[key].some(v=>content.includes(compact(v))))return label;
    }
    if(f.salary?.length){
      const range=f.salary[0].match(/\d+/g).map(Number);
      const match=job.salary.replace(/\s/g,"").match(/^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?K/i);
      if(!match)return "薪资未知";
      const low=f.salary[0].includes("以下")?0:range[0], high=f.salary[0].includes("以上")?Infinity:range.at(-1);
      if(Number(match[1])>=high || Number(match[2]||match[1])<low)return "薪资待遇";
    }
    return "";
  }
  function readMeta(text,activityText=text) {
    const activity=activityText.replace(/在线教育|在线客服|在线产品|在线运营/g,"").match(/当前在线|刚刚活跃|今日活跃|今天活跃|昨日活跃|昨天活跃|(?:\d+|一|两|三)(?:分钟|小时|日|天|周|月)(?:内|前)?活跃|月内活跃|(?<![不未非])在线(?![\p{Script=Han}])/u)?.[0]||"";
    const days=/在线/.test(activity)?0:/今日|今天|刚刚|分钟/.test(activity)?1:/昨日|昨天/.test(activity)?2:
      /小时/.test(activity)?Math.ceil(parseInt(activity)/24)||null:/月/.test(activity)?31:
      (parseInt(activity)||({一:1,两:2,三:3})[activity[0]]||0)*(/周/.test(activity)?7:1)||null;
    const size=text.match(/(?:^|[^\d])(\d+\s*[-~至–]\s*\d+\s*人|\d+\s*人以上|少于20人)/)?.[1]?.replace(/\s/g,"").replace(/[~至–]/,"-").replace("少于20人","0-20人")||"";
    const funding=text.match(/(?:^|[\s·|,，])((?:Pre[- ]?)?[A-H]\+?轮(?:及以上|后)?|天使轮|种子轮|战略融资|已上市|未融资|不需要融资|不需融资|融资未披露)(?=$|[\s·|,，\d])/i)?.[1]||"";
    return {activity,days,size,funding,source:"card",checked_at:new Date().toISOString()};
  }
  function reason(job,text,f,kw) {
    const {size}=job.meta;
    if (/继续沟通|已沟通|已投递|职位已关闭/.test(text)) return "已沟通或关闭";
    if (f.sizes?.length && (size?!f.sizes.includes(size):!f.allowUnknown)) return size?"规模":"规模未知";
    const mismatch=extraReason(job,text,f);
    if(mismatch)return mismatch;
    const title=job.title.toLowerCase(), all=text.toLowerCase();
    for(const [key,val] of Object.entries(f)) {
      if(key.startsWith("tag_") && words(val).length && !words(val).some(w=>all.includes(w))) return "卡片标签";
    }
    if (f.exact && !title.includes(kw.toLowerCase())) return "标题";
    if (words(f.include).some(w=>!all.includes(w)) || words(f.exclude).some(w=>all.includes(w))) return "关键词";
    if (words(f.companyExclude).some(w=>job.company.toLowerCase().includes(w))) return "公司";
    if (Number(f.minSalary)>0) {
      const match=job.salary.match(/(\d+(?:\.\d+)?)(?:-\d+(?:\.\d+)?)?K/i);
      if (!match || Number(match[1])<Number(f.minSalary)) return "薪资";
    }
    return "";
  }
  async function scan(req,h) {
    const jobs=[], rejected={}, samples=[];
    const f={...req.filters};
    for(const key of Object.keys(nativeLabels)) delete f[key];
    for(const a of links()) {
      const url=new URL(a.href);
      if(url.origin!==location.origin || !/^\/job_detail\/[^/]+\.html$/.test(url.pathname) || session.seen.has(url.pathname)) continue;
      const card=a.closest(".job-card-box,.job-card-wrapper,.job-card-wrap,.job-card,li")||a.parentElement;
      const get=sel=>card.querySelector(sel)?.innerText?.trim()||"";
      const text=card.innerText;
      const salaryRaw=get(".job-salary,.salary"), salary=h.decodeBossSalary(salaryRaw);
      // .job-name 与 .job-title 同时存在时 querySelector 会先命中外层 .job-title，
      // 其 innerText 会带上薪资（数字还是私有区字体），所以必须先取内层岗位名再兜底。
      const nameEl=card.querySelector(".job-name")||card.querySelector(".job-title,.job-card-title");
      let title=(nameEl?.innerText||"").trim()||a.innerText.trim();
      // 岗位名里若仍混进薪资或私有区占位字符，一并剔除并解码。
      for(const part of [salaryRaw,salary]) if(part) title=title.split(part).join("");
      title=h.decodeBossSalary(title).replace(/\s+/g," ").trim();
      if(!title) continue;
      session.seen.add(url.pathname);
      const companyTags=Array.from(card.querySelectorAll(".company-info li,.company-tag-list li,.company-tags span,.company-size,.company-stage,.company-scale,.finance-stage"),el=>el.textContent.trim()).join(" ");
      const job={title,url:a.href,company:get(".company-name,.company-info .name,.boss-name"),
        salary,area:get(".job-area,.company-location"),
        cohort_hint:text.split("\n").filter(line=>/届|毕业/.test(line)).join("\n").slice(0,480),
        meta:{...readMeta(companyTags+"\n"+text,Array.from(card.querySelectorAll(".boss-info,.info-public,.boss-active,.boss-online-tag,.boss-active-time,.recruiter-info,.boss-name,.boss-online"),el=>el.innerText).join("\n")),recruiter:get(".info-public,.recruiter-name,.boss-info .name")}};
      const why=req.graduation_year && h.classifyGraduation(title+"\n"+job.cohort_hint,req.graduation_year)==="earlier"?"届别":reason(job,text,f,req.keyword);
      if(why){
        rejected[why]=(rejected[why]||0)+1;
        // 只保留少量标题样例，方便上层日志说明“为什么不符”，不做持久化。
        if(samples.length<20)samples.push({title:title.slice(0,60),reason:why});
      }
      else jobs.push(job);

    }
    return {jobs,rejected,rejectedSamples:samples};
  }
  async function run(req,h) {
    const key=req.group, batch=req.batch;
    const challenge=h.handleCheckRiskChallenge();
    if(challenge.is_challenge) throw Error(challenge.kind==="login"?"登录失效":"需要手动验证");
    const restoring=Array.isArray(req.restore);
    const previous=req.resume_group ? session : null;
    if(req.resume_group && (previous?.key!==req.resume_group || !previous.applied))
      return {ok:false,code:"STALE",recover:true,error:"原搜索页已关闭或重新加载"};
    if(!batch && !restoring && session?.key===key && session.next>0)throw Error("首批已处理");
    if(!batch || restoring) {
      session={key,seen:new Set(req.restore||[]),reference:previous?.reference||new Set(),next:batch,applied:previous?.applied};
    }
    if(session?.key!==key || session.next!==batch || !session.applied && batch && !restoring)
      return {ok:false,code:"STALE",recover:true,error:session?"采集批次不一致":"搜索页已重新加载"};
    const state=session;
    const initialSeen=state.seen.size;
    let params;
    const expectedCity=req.city==="100010000"?"全国":req.city_name;
    for(let attempt=0;attempt<9;attempt++){
      params=new URL(location.href).searchParams;
      const code=params.get("city");
      const label=cityLabel();
      const mismatch=label && expectedCity && !/^\d+$/.test(expectedCity) && label.replace(/市$/,"")!==expectedCity.replace(/市$/,"");
      if(!req.city || (!mismatch && (code===req.city || (!code && label && label===expectedCity))))break;
      if(attempt===8){
        const actual=code?.match(/^\d+$/)?code:"未提供城市代码";
        throw Error("城市核对失败：目标 "+(expectedCity||req.city)+"，网页 "+(label||"未显示城市")+"（"+actual+"）。请在 BOSS 搜索栏选择目标城市后重试。");
      }
      await wait(250);
    }
    const input=find('.job-search-form input,.search-input-box input,input.ipt-search,input[name="query"],.search-input input,input[placeholder*="搜索职位"]');
    if(params.get("query")!==req.keyword || (input && input.value.trim()!==req.keyword)) throw Error("关键词回显不一致");
    for(const [name,value] of Object.entries(req.expected||{})) {
      if(params.get(name)!==value) throw Error("筛选条件未生效 "+name);
    }
    if((!batch || restoring) && !previous){
      const requested=Object.keys(nativeLabels).filter(key=>req.filters?.[key]?.length);
      const awaitingFilters=()=>requested.some(key=>!groupFor(nativeLabels[key])) ||
        (req.expected?.jobType && !optionListForJob().some(selected));
      function optionListForJob(){
        const g=groupFor("求职类型");
        return g ? optionList(g) : [];
      }
      for(let n=0;n<30 && awaitingFilters();n++){
        if(h.handleCheckRiskChallenge().is_challenge)throw Error("页面要求登录或验证，请手动处理");
        await wait(250);
      }
      state.applied=await applyNative(req.filters||{});
    }
    verifyNative(state.applied);
    verifyNoExtraFilters(state.applied);
    verifyBase(req);
    const result=(data,end="")=>({ok:true,group:key,batch,processed:Array.from(state.seen).slice(initialSeen),native:state.applied,visibleIds:state.reference.size,matchedIds:[...state.reference].filter(id=>state.seen.has(id)).length,filtered_year:req.graduation_year,end,...data});
    // A hidden tab is throttled to roughly one timer per second, so the same
    // wall clock budget buys far fewer attempts. Give it more time, not less.
    const started=performance.now();
    const retryingHere=req.resume_group===key;
    const budget=()=>retryingHere?12000:document.visibilityState==="visible"?16000:45000;
    let nextClickAt=0, moves=0, clicks=0, stalled=0, throttled=0, wakes=0, container="";
    let footerSince=null, footerChecks=0;
    let lastReference=state.reference.size, lastProgress=started;
    const visibility=new Set();
    while(performance.now()-lastProgress<budget() && performance.now()-started<60000) {
      visibility.add(document.visibilityState);
      if(state!==session) throw Error("旧搜索已取消");
      const risk=h.handleCheckRiskChallenge();
      if(risk.is_challenge) throw Error(risk.kind==="login"?"登录失效":"需要手动验证");
      // Independent count of rendered detail paths, without storing them in logs.
      for(const anchor of document.querySelectorAll('a[href*="/job_detail/"]')){
        if(anchor.offsetWidth && anchor.offsetHeight && !anchor.closest("aside,footer,.recommend-list,.job-recommend,.job-ad,.job-detail"))
          state.reference.add(new URL(anchor.href).pathname);
      }
      const before=state.seen.size, data=await scan(req,h);
      // Replaying an old page is useful progress, but never a new batch.
      const replayed = state.reference.size>lastReference && restoring && initialSeen>0 && !previous;
      if(state.reference.size>lastReference){
        lastReference=state.reference.size;
        lastProgress=performance.now();
        footerSince=null;
        footerChecks=0;
        clicks=0;
      }
      if(state.seen.size>before || replayed) {
        if(session!==state || state.next!==batch)throw Error("采集批次过期");
        verifyBase(req);
        verifyNative(state.applied);
        verifyNoExtraFilters(state.applied);
        state.next++;
        return result({...data,visibility:[...visibility].join("/"),moves,clicks,throttled,wakes,container});
      }
      const cards=links();
      const first=cards.find(a=>a.closest(".job-card-box,.job-card-wrapper,.job-card-wrap,.job-list-box"))||cards[0];
      if(!first && find(".job-empty,.empty-result,.search-job-result-empty,.no-job")?.innerText.match(/暂无|没有|未找到/)) return result(data,"暂无岗位");
      if(first && find(".loadmore,.load-more,.job-list-more,.no-more,.job-list-bottom")?.innerText.match(/没有更多|已到底|全部加载/)) return result(data,"已到底");
      const next=nextControl();
      const atFooter=first && !next && !loading() && atResultFooter(first,cards.at(-1));
      if(atFooter){
        if(footerSince===null){
          footerSince=performance.now();
          nudge(document.scrollingElement||document.documentElement);
        }
        footerChecks++;
        const quietMs=document.visibilityState==="visible"?6000:10000;
        if(footerChecks>=3 && performance.now()-footerSince>=quietMs){
          verifyBase(req);
          verifyNative(state.applied);
          verifyNoExtraFilters(state.applied);
          // 底部安静不等于“平台已到底”。交给上层重新打开搜索页再试，而不是收工。
          return {ok:false,code:"STALLED",recover:true,retry_here:false,group:key,batch,
            native:state.applied,visibleIds:state.reference.size,
            matchedIds:[...state.reference].filter(id=>state.seen.has(id)).length,
            error:"列表停在当前位置未继续加载（已到页面底部，滚动 "+moves+" 次）"};
        }
      }else{
        footerSince=null;
        footerChecks=0;
      }
      if(first && !atFooter && performance.now()>=nextClickAt){
        // Scroll the left result list only, and verify the scroll really moved.
        const last=cards.at(-1);
        let moved=false;
        for(const root of scrollTargets(first)){
          const prev=root.scrollTop;
          const bottom=prev+root.clientHeight>=root.scrollHeight-4;
          if(bottom){
            if(stalled%3===1){ root.scrollTop=Math.max(0,prev-180); nudge(root); }
            continue;
          }
          // Only fast-forward through a fully rendered, previously processed list.
          const replay=initialSeen && cards.length>30 &&
            cards.every(a=>state.seen.has(new URL(a.href).pathname));
          root.scrollTop=replay ? root.scrollHeight : Math.min(root.scrollHeight,prev+Math.max(240,root.clientHeight*.95));
          nudge(root);
          if(root.scrollTop!==prev){ moved=true; container=describe(root); break; }
        }
        if(moved){ moves++; stalled=0; }
        else{
          stalled++;
          if(last && stalled%2===0){
            last.scrollIntoView({block:"end",behavior:"instant"});
            nudge(document.scrollingElement||document.documentElement);
          }
          if(next?.matches(".disabled,[disabled],[aria-disabled=true]") && !loading()) return result(data,"末页");
          if(next && clicks<4 && !loading() &&
             (/下一页|加载更多|查看更多/.test(next.innerText)||next.matches(".ui-icon-arrow-right,[title=下一页],.next,.page-next,[aria-label='下一页']"))){
            // A click that produced nothing is retried on the next pass.
            next.click();
            clicks++;
            nextClickAt=performance.now()+3000;
          }else if(stalled>=4 && wakes<3 && (document.visibilityState!=="visible" || throttled>=6)){
            // Rendering is suspended while the tab is hidden. Ask the extension
            // to bring this tab forward once instead of waiting for a timeout.
            if(await wake()){ wakes++; stalled=0; }
          }
        }
      }
      const waited=performance.now();
      await new Promise(resolve=>{
        const done=()=>{observer.disconnect();clearTimeout(timer);resolve()};
        const observer=new MutationObserver(()=>{if(links().some(a=>!state.seen.has(new URL(a.href).pathname))) done()});
        const timer=setTimeout(done,350);
        observer.observe(document.body,{childList:true,subtree:true});
      });
      if(performance.now()-waited>900)throttled++;
    }
    return {ok:false,code:"STALLED",recover:true,retry_here:true,error:"加载超时，未确认末页，当前链接 "+links().length+
      " 个，滚动 "+moves+" 次，翻页点击 "+clicks+" 次，页面 "+[...visibility].join("/")+
      "，限速 "+throttled+" 次，唤醒 "+wakes+" 次，滚动容器 "+(container||"无")};
  }
  function owns(key,url){
    const u=new URL(url);
    return u.origin===location.origin && session?.key===key && session.seen.has(u.pathname);
  }
  const FUNDING_TEXT=/^(?:(?:Pre[- ]?)?[A-H]\+?轮(?:及以上|后)?|天使轮|种子轮|战略融资|已上市|未融资|不需要融资|不需融资|融资未披露)$/i;
  const SIZE_TEXT=/(?:^|[^\d])(\d+\s*[-~至–]\s*\d+\s*人|\d+\s*人以上|少于20人)/;
  const textOf=el=>(el?.textContent||"").replace(/\s+/g," ").trim();
  function sidebar(root){
    const box=[...root.querySelectorAll(".sider-company")].find(el=>
      textOf(el.querySelector(".title,h2,h3")).replace(/\s/g,"")==="公司基本信息");
    // 匿名公司岗位整页没有右栏，属于页面确实未提供，而不是解析失败。
    if(!box)return {size:"",funding:"未说明",funding_known:false,size_known:false,absent:true,error:"未找到公司基本信息右栏"};
    // 右栏每行形如 <p><i class="icon-stage|icon-scale|icon-industry"></i>文本</p>，
    // 按图标取行最准，取不到再退回整段文本匹配。
    const rowOf=name=>textOf(box.querySelector(`[class*="${name}"]`)?.closest("p,li,div"));
    const rows=Array.from(box.querySelectorAll("p,li"),textOf);
    // 行业行也可能带图标，只有确实读作融资阶段时才采用。
    const stage=rowOf("icon-stage");
    const funding=FUNDING_TEXT.test(stage)?stage:(readMeta(rows.join("\n")).funding||"");
    const scale=rowOf("icon-scale");
    const size=((scale.match(SIZE_TEXT)||rows.map(v=>v.match(SIZE_TEXT)).find(Boolean)||[])[1]||"")
      .replace(/\s/g,"").replace(/[~至–]/g,"-");
    // 融资阶段与人数都可能整页缺失，缺失时如实标注为未说明，不再当作解析失败。
    return {size,funding:funding||"未说明",funding_known:!!funding,size_known:!!size,
      absent:false,error:size?"":"公司规模未识别"};
  }
  return {run,readMeta,reason,owns,sidebar};
})();
