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
