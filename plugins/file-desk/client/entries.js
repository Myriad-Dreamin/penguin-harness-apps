import { action, download, el, stem, zh } from "./tools.js";
import { records } from "./records.js";
import { localEdits, review } from "./review.js";
import { typeName } from "./values.js";

export function viewEntries(view,file,inspect) {
  return review(view,file,{render:(view,doc)=>render(view,doc,inspect),compare});
}

export function viewXML(view,file) {
  return review(view,file,{render:(view,doc)=>records(view,doc.entries),compare});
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
    if (changes.has(i) && changes.get(i).length>65536)
      throw Error(zh("该值超过 65536 个字符。","This value exceeds 65,536 characters."));
    return item.key!==next.key || (changes.get(i) ?? item.body)!==next.body;
  })) throw Error(zh("只可修改选中项的值，请检查引号和换行。","Only change selected values. Check quoting and line breaks."));
}

export function differences(a,b) {
  const old=new Map(a.entries.map(e=>[e.key,e]));
  let changed=0, added=0;
  const examples=[];
  const clip=s=>s.slice(0,100)+(s.length>100?"…":"");
  for (const entry of b.entries) {
    const before=old.get(entry.key);
    old.delete(entry.key);
    if (!before) { added++;examples.push("+ "+entry.title+" "+clip(entry.body)); }
    else if (before.body!==entry.body) {
      changed++;
      const label=before.kind!==entry.kind ? " ("+typeName(before.kind)+" → "+typeName(entry.kind)+")" : "";
      examples.push(entry.title+" "+clip(before.body)+" → "+clip(entry.body)+label);
    }
  }
  for (const item of old.values()) examples.push("− "+item.title+" "+clip(item.body));
  return {changed,added,removed:old.size,examples};
}

function compare(a,b) {
  const {changed,added,removed,examples}=differences(a,b);
  const box=el("section","",{className:"delta"});
  box.append(el("b",changed || added || removed?
    [changed && changed+zh(" 项修改"," changed"),added && "+"+added,removed && "−"+removed].filter(Boolean).join(" · "):
    zh("值相同，请核对原文格式或顺序","Same values. Check formatting and order.")));
  if (examples.length) box.append(el("div",examples.join("\n")));
  return box;
}

function render(view,doc,inspect) {
  const {source,tools}=view;
  const {entries,newline}=doc;
  const changes=new Map();
  const copy=()=>download(stem(source.name)+"-edit."+source.ext,serialize(doc,changes),"text/plain;charset=utf-8");
  const field=el("textarea","",{spellcheck:false,
    ariaLabel:newline?zh("字幕正文","Cue text"):zh("原文值（含引号）","Source value including quotes")});
  const bar=el("div","",{className:"line edit",hidden:true});
  const label=el("b",newline?zh("字幕","Cue"):zh("原文值","Literal"));
  bar.append(label,field,action(zh("另存副本","Save copy"),copy));
  let index=-1, locked=false, row;
  const draft=localEdits(view,copy);
  view.editor({discard:draft.discard,serialize:()=>serialize(doc,changes),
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
    draft.changed(changes);
    inspectDraft?.(changes.size);
  };
  let first=-1;
  view.onRecord=(item,button,i,extend)=>{
    if (first<0 && view.spot.revision===source.revision && entries[view.spot.from] && view.spot.entry===i)
      first=view.spot.from;
    else if (!extend || first<0) first=i;
    const range=newline && item && first!==i;
    if (newline && button) {
      const low=Math.min(first,i), high=Math.max(first,i);
      for (const child of button.parentElement.children) {
        const pos=Number(child.dataset.cue);
        child.classList.toggle("range",!!range && pos>=low && pos<=high);
      }
      if (range) {
        const cues=entries.slice(low,high+1), span=(low+1)+"–"+(high+1);
        const from=Math.min(...cues.map(c=>c.startTime)).toFixed(3);
        const to=Math.max(...cues.map(c=>c.endTime)).toFixed(3);
        const anchor="#t="+from+","+to+"&cues="+(low+1)+"-"+(high+1);
        view.publish(()=>({anchor,excerpt:cues.map(c=>c.title+"\n"+c.body).join("\n").slice(0,3000)}));
        view.remember({entry:i,from:first,revision:source.revision});
        view.status(zh("已选字幕 ","Selected cues ")+span);
        index=-1;
        label.hidden=field.hidden=true;
        bar.hidden=!changes.size;
        return true;
      }
    }
    index=i;
    row=button;
    label.hidden=field.hidden=!item?.editable || !source.save;
    bar.hidden=field.hidden && !changes.size;
    if (item && !item.editable) view.status(zh("此项只读，可引用给智能体","Read-only item. You can cite it in chat."));
    else if (item && !changes.size) view.status(newline ? zh("Shift 点选多段","Shift-click to select cues"):"");
    if (!field.hidden) field.value=changes.get(i) ?? item.body;
  };
  if (source.save) {
    for (const pair of draft.edits) {
      if (!Array.isArray(pair)) continue;
      const [i,v]=pair;
      if (Number.isInteger(i) && entries[i]?.editable && typeof v==="string") changes.set(i,v);
    }
  }
  records(view,entries,"",(item,row)=>{
    const i=entries.indexOf(item);
    if (newline) row.dataset.cue=i;
    row.classList.toggle("edited",changes.has(i));
    const text=changes.get(i) ?? item.body;
    return el("span",text.length>4096 ? text.slice(0,4096)+"…" : text);
  });
  tools.append(bar);
  const inspectDraft=inspect?.(doc,bar);
  inspectDraft?.(changes.size);
  draft.ready(changes.size);
}
