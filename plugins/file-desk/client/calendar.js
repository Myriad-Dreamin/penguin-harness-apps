import ICAL from "ical.js";
import { records, text } from "./records.js";
import { action, download, el, stem, zh } from "./tools.js";

function parse(source) {
  const data = ICAL.parse(source);
  return Array.isArray(data[0]) ? data : [data];
}

const values = (c,key) => c.getAllProperties(key).map(p=>String(p.getFirstValue())).filter(Boolean);

function cards(components) {
  const first = new Map(), entries = [];
  for (const c of components) {
    const email = values(c,"email");
    const n = entries.length+1;
    const item = {
      title:values(c,"fn")[0] || values(c,"org")[0] || zh("联系人 ","Contact ")+n,
      body:[...values(c,"org"),...values(c,"tel"),...email].join("\n"),
      anchor:"#contact="+n,card:c.toJSON()
    };
    entries.push(item);
    // A shared mailbox is a reason to check, not permission to merge two people.
    for (const address of email) {
      const key = address.trim().toLowerCase();
      if (!key) continue;
      const other = first.get(key);
      if (!other) first.set(key,n);
      else if (other!==n) {
        item.peer ??= other;
        entries[other-1].peer ??= n;
      }
    }
  }
  return entries;
}

function time(property) {
  if (!property) return;
  const date = property.getFirstValue(), zone = property.getParameter("tzid");
  return {
    label:[date,zone].filter(Boolean).join(" "),
    zone:date.isDate ? "date" : zone || date.zone.tzid,
    at:date.toUnixTime()
  };
}

function events(components) {
  const spans = [];
  const entries = components.map((c,i)=>{
    const first = key => values(c,key)[0];
    const start = time(c.getFirstProperty("dtstart")), end = time(c.getFirstProperty("dtend"));
    const status = first("status");
    const details = [[start?.label,end?.label].filter(Boolean).join(" → "),
      first("duration"),first("location"),first("description"),status];
    if (!start) details.push(zh("缺少开始时间","Missing start time"));
    else if (end && start.zone===end.zone) {
      if (end.at<=start.at) details.push(zh("结束时间必须晚于开始时间","End must be after start"));
      else if (status?.toUpperCase()!=="CANCELLED" && first("transp")?.toUpperCase()!=="TRANSPARENT")
        spans.push({index:i,zone:start.zone,from:start.at,to:end.at});
    }
    return {title:first("summary") || zh("日程 ","Event ")+(i+1),
      body:details.filter(Boolean).join("\n"),anchor:"#event="+(i+1)};
  });

  // Compare only explicit intervals with like clocks. Keep one witness per event.
  const latest = new Map();
  for (const span of spans.sort((a,b)=>a.from-b.from)) {
    const previous = latest.get(span.zone);
    if (previous && span.from<previous.to) {
      entries[span.index].peer = previous.index+1;
      entries[previous.index].peer ??= span.index+1;
    }
    if (!previous || previous.to<span.to) latest.set(span.zone,span);
  }
  return entries;
}

export function calendarEntries(bytes, contacts) {
  if (bytes.byteLength>4*1024*1024) throw Error(zh("日程和名片文件请控制在 4 MiB 以内。","Use a calendar or contacts file up to 4 MiB."));
  const roots = parse(text(bytes)).map(d=>new ICAL.Component(d));
  if (contacts && roots.some(c=>c.name!=="vcard"))
    throw Error(zh("文件中含有非名片内容，请核对原件。","Not all records are vCards. Check the original."));
  const entries = contacts ? cards(roots) :
    events(roots.filter(c=>c.name==="vcalendar").flatMap(c=>c.getAllSubcomponents("vevent")));
  entries.forEach((item,i)=>{
    if (!item.peer) return;
    item.title = "#"+(i+1)+"  "+item.title;
    item.body += "\n"+(contacts ? zh("共用邮箱：#","Shared mailbox: #") : zh("时间重叠：#","Overlaps #"))+item.peer;
  });
  return entries;
}

export function viewCalendar(view,bytes) {
  const note = zh("只核对同一时区的明确起止时间，不展开重复日程",
    "Only explicit intervals in the same zone are compared. Recurrences not expanded.");
  view.onRecord = item=>{ if (item) view.status(note); };
  records(view,calendarEntries(bytes,false),note);
}

// Preserve even fields not shown in the preview. Refuse a lossy conversion.
export function contactCopy(entries,omitted) {
  const keep = entries.filter((_,i)=>!omitted.has(i)).map(item=>item.card);
  const copy = ICAL.stringify(keep);
  if (JSON.stringify(parse(copy))!==JSON.stringify(keep))
    throw Error("Lossy vCard conversion");
  return copy;
}

export function viewContacts(view,bytes) {
  const entries = calendarEntries(bytes,true);
  const {spot,source} = view;
  const omitted = new Set(source.revision && spot.revision===source.revision && Array.isArray(spot.omitted) ?
    spot.omitted.filter(i=>Number.isInteger(i) && entries[i]) : []);
  const toggle = action("",null);
  function copy() {
    try {
      download(stem(source.name)+"-edit.vcf",contactCopy(entries,omitted),"text/vcard;charset=utf-8");
      view.warn("");
    } catch {
      view.warn(zh("名片字段无法完整保留，请使用原件。","Cannot retain all contact fields. Use the original."));
    }
  }
  function title(item,i) {
    return omitted.has(i) ? zh("已移出：","Excluded: ")+item.title : item.title;
  }
  view.onRecord = (item,row,entry)=>{
    toggle.hidden = !item;
    if (!item) return;
    view.status("");
    if (entries.length<2) return;
    function update() {
      const count = entries.length-omitted.size;
      toggle.textContent = omitted.has(entry) ? zh("放回副本","Include in copy") : zh("移出副本","Exclude from copy");
      toggle.disabled = count===1 && !omitted.has(entry);
      row.querySelector("b").textContent = title(item,entry);
      view.publish(()=>({anchor:item.anchor,excerpt:item.title+"\n"+item.body}),
        zh("导出 "+count+" 张名片","Export "+count+" cards"),omitted.size ? copy : null);
      view.remember({entry,omitted:[...omitted],revision:source.revision});
    }
    toggle.onclick = ()=>{
      if (omitted.has(entry)) omitted.delete(entry); else omitted.add(entry);
      update();
    };
    update();
    return true;
  };
  records(view,entries,"",(item,row)=>{
    row.querySelector("b").textContent = title(item,entries.indexOf(item));
    return el("span",item.body);
  });
  if (entries.length>1) view.tools.append(toggle);
}
