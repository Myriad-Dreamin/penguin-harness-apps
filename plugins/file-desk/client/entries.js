import { action, download, el, stem, zh } from "./tools.js";
import { records } from "./records.js";
import { review } from "./review.js";

export function viewEntries(view,file) {
  return review(view,file,{render,compare});
}

// Patches refer to ranges from the parser, not matches for a value in a file.
// Re-parse before writing: editing a value may not add keys or shift a timecode.
export function serialize({raw,bom,entries},changes) {
  const parts=bom?["\ufeff"]:[];
  let from=0;
  for (const [i,item] of entries.entries()) {
    if (!changes.has(i)) continue;
    parts.push(raw.slice(from,item.start),changes.get(i));
    from=item.end;
  }
  return parts.join("")+raw.slice(from);
}

export function verifyEdit(doc,changes,after) {
  if (doc.entries.length!==after.entries.length || doc.entries.some((item,i)=>{
    const next=after.entries[i];
    return item.key!==next.key || (changes.get(i) ?? item.body)!==next.body;
  })) throw Error(zh("只可修改选中项的值，请检查引号和换行。","Only change selected values. Check quoting and line breaks."));
}

export function differences(a,b) {
  const old=new Map(a.entries.map(e=>[e.key,e]));
  let changed=0, added=0;
  const examples=[];
  const clip=s=>s.slice(0,100)+(s.length>100?"…":"");
  function show(...parts) { if (examples.length<6) examples.push(parts.map(clip).join(" ")); }
  for (const entry of b.entries) {
    const before=old.get(entry.key);
    old.delete(entry.key);
    if (!before) { added++;show("+",entry.title,entry.body); }
    else if (before.body!==entry.body) {
      changed++;
      show(entry.title,before.body,"→",entry.body);
    }
  }
  for (const item of old.values()) show("−",item.title,item.body);
  return {changed,added,removed:old.size,examples};
}

function compare(a,b) {
  const {changed,added,removed,examples}=differences(a,b);
  const box=el("section","",{className:"delta"});
  box.append(el("b",changed || added || removed?
    [changed && changed+zh(" 项修改"," changed"),added && "+"+added,removed && "−"+removed].filter(Boolean).join(" · "):
    zh("值相同，请核对原文格式或顺序","Same values. Check formatting and order.")));
  for (const sample of examples) box.append(el("div",sample));
  return box;
}

function render(view,doc) {
  const {source,tools}=view;
  const {entries,newline}=doc;
  const changes=new Map();
  const copy=()=>download(stem(source.name)+"-edit."+source.ext,serialize(doc,changes),"text/plain;charset=utf-8");
  const field=el("textarea","",{spellcheck:false,maxLength:65536,
    ariaLabel:newline?zh("字幕正文","Cue text"):zh("原文值（含引号）","Source value including quotes")});
  const bar=el("div","",{className:"line edit",hidden:true});
  const label=el("b",newline?zh("字幕","Cue"):zh("原文值","Literal"));
  bar.append(label,field,action(zh("另存副本","Save copy"),copy));
  let index=-1, locked=false, row;
  function discard() {
    try { sessionStorage.removeItem(source.key); } catch {}
  }
  function draft() {
    view.changed(changes.size);
    if (!changes.size) return discard();
    try {
      const data=JSON.stringify({etag:source.revision,edits:[...changes]});
      if (data.length>160000) throw Error();
      sessionStorage.setItem(source.key,data);
    } catch {
      discard();
      view.warn(zh("切换前请先另存草稿。","Save the draft before switching."),copy);
    }
  }
  view.editor({discard,serialize:()=>serialize(doc,changes),
    validate:after=>verifyEdit(doc,changes,after),
    lock(value){locked=value;field.readOnly=value;}
  });
  field.oninput=()=>{
    if (locked || index<0 || !source.save || !entries[index].editable) return;
    const value=field.value.replaceAll("\n",newline || "\n");
    if (value===entries[index].body) changes.delete(index);
    else changes.set(index,value);
    row.classList.toggle("edited",changes.has(index));
    row.querySelector("span").textContent=value.slice(0,4096);
    draft();
  };
  view.onRecord=(item,button,i)=>{
    index=i;
    row=button;
    bar.hidden=!item?.editable || !source.save;
    if (item && !item.editable) view.status(zh("此项只读，可引用给智能体","Read-only item. You can cite it in chat."));
    else if (item && !changes.size) view.status("");
    if (!bar.hidden) field.value=changes.get(i) ?? item.body;
  };
  let cached;
  try { cached=JSON.parse(sessionStorage.getItem(source.key)); } catch {}
  if (source.save && cached?.etag===source.revision && Array.isArray(cached?.edits)) {
    for (const pair of cached.edits) {
      if (!Array.isArray(pair)) continue;
      const [i,v]=pair;
      if (Number.isInteger(i) && entries[i]?.editable && typeof v==="string") changes.set(i,v);
    }
  }
  records(view,entries,"",(item,row)=>{
    const i=entries.indexOf(item);
    row.classList.toggle("edited",changes.has(i));
    const text=changes.get(i) ?? item.body;
    return el("span",text.length>4096 ? text.slice(0,4096)+"…" : text);
  });
  tools.append(bar);
  if (changes.size) {
    view.changed(changes.size);
    view.status(zh("已恢复未保存草稿","Draft restored"));
  } else if (cached && cached.etag!==source.revision) {
    view.warn(zh("原件已更新，未套用旧草稿。","File changed. Old draft not applied."),
      ()=>download(stem(source.name)+"-edits.json",JSON.stringify(cached,null,2),"application/json"));
  }
}
