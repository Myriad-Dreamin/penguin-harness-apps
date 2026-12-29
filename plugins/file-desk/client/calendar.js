import ICAL from "ical.js";
import { records, text } from "./records.js";
import { zh } from "./tools.js";

export function calendarEntries(bytes, contacts) {
  const data = ICAL.parse(text(bytes));
  const roots = (Array.isArray(data[0]) ? data : [data]).map(d=>new ICAL.Component(d));
  const components = contacts ? roots.filter(c=>c.name === "vcard") :
    roots.filter(c=>c.name === "vcalendar").flatMap(c=>c.getAllSubcomponents("vevent"));
  return components.map((c,i)=>{
    const values = key => c.getAllProperties(key).map(p=>String(p.getFirstValue())).filter(Boolean);
    const first = key => values(key)[0];
    if (contacts) return {
      title:first("fn") || first("org") || zh("联系人 ","Contact ")+(i+1),
      body:[...values("org"),...values("tel"),...values("email")].join("\n"),
      anchor:"#contact="+(i+1)
    };
    const when = key => {
      const property = c.getFirstProperty(key);
      return property ? [property.getFirstValue(),property.getParameter("tzid")].filter(Boolean).join(" ") : "";
    };
    return {title:first("summary") || zh("日程 ","Event ")+(i+1),
      body:[[when("dtstart"),when("dtend")].filter(Boolean).join(" → "),first("location"),first("description")].filter(Boolean).join("\n"),
      anchor:"#event="+(i+1)};
  });
}
export function viewCalendar(view,bytes) {
  records(view,calendarEntries(bytes,false),zh("重复日程只显示首项","Recurrences not expanded"));
}
export function viewContacts(view,bytes) {
  records(view,calendarEntries(bytes,true));
}
