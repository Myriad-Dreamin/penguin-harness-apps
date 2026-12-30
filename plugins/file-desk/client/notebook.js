import { text } from "./records.js";
import { el, zh } from "./tools.js";
import { review } from "./review.js";
import { report } from "./data-report.js";

function plain(value) {
  if (typeof value==="string") return value;
  if (Array.isArray(value) && value.every(line=>typeof line==="string")) return value.join("");
  throw Error(zh("无效的单元文本。","Invalid cell text."));
}

function output(item) {
  if (item.output_type==="error") return [item.ename,plain(item.evalue)].join(": ");
  const value=item.text ?? item.data?.["text/plain"];
  return value==null ? zh("已略过非文本输出","Non-text output omitted") : plain(value);
}

export function notebook(bytes) {
  const {cells}=JSON.parse(text(bytes)) ?? {};
  if (!Array.isArray(cells) || !cells.length || cells.length>10000)
    throw Error(zh("请选择含 1–10000 个单元的笔记本。","Choose a notebook with 1–10,000 cells."));
  const seen=new Set(), repeated=new Set();
  for (const cell of cells) {
    if (seen.has(cell.id)) repeated.add(cell.id);
    seen.add(cell.id);
  }
  return cells.map((cell,i)=>{
    const key=cell.id, type=cell.cell_type, count=cell.execution_count;
    const stable=typeof key==="string" && key.length>0 && key.length<=64 && !repeated.has(key);
    const source=plain(cell.source), saved=(cell.outputs ?? []).map(output).join("\n");
    const run=type==="code" && Number.isInteger(count) ? " ["+count+"]" : "";
    const title=(i+1)+" · "+type+run+(stable?" · "+key:"");
    const body=saved ? source+"\n\n"+zh("已存输出","Saved output")+"\n"+saved : source;
    return {title,body,anchor:"#cell="+(i+1),source,saved,key,stable,type,count};
  });
}

export function notebookChanges(before,after) {
  const keyed=before.every(c=>c.stable) && after.every(c=>c.stable);
  const old=new Map(before.map((cell,i)=>[keyed?cell.key:i,cell]));
  const lines=[];
  after.forEach((cell,i)=>{
    const key=keyed?cell.key:i, previous=old.get(key);
    old.delete(key);
    if (!previous) { lines.push("+ "+cell.title); return; }
    const changes=[];
    if (previous.type!==cell.type || previous.source!==cell.source) {
      changes.push(zh("内容已改","Source changed"));
      if (cell.saved && previous.saved===cell.saved)
        changes.push(zh("已存输出未变，请复跑","Same saved output. Rerun to check."));
    }
    if (previous.saved!==cell.saved)
      changes.push(zh("输出：","Output: ")+(previous.saved.slice(0,110)||"—")+" → "+(cell.saved.slice(0,110)||"—"));
    if (previous.count!==cell.count) changes.push(zh("执行序号已变","Run number changed"));
    if (previous.anchor!==cell.anchor) changes.push(zh("位置已变","Moved"));
    if (changes.length) lines.push(cell.title+" · "+changes.join(" · "));
  });
  for (const cell of old.values()) lines.push("− "+cell.title);
  return {keyed,lines};
}

function compare(before,after) {
  const {keyed,lines}=notebookChanges(before,after);
  const box=el("section","",{className:"delta"});
  const mode=keyed?zh("按单元 ID","By cell ID"):zh("按位置","By position");
  box.append(el("b",mode+" · "+(lines.length ? zh(lines.length+" 处变化",lines.length+" changes") :
    zh("单元文本相同","Same cell text"))));
  for (const line of lines.slice(0,5)) box.append(el("div",line));
  return box;
}

export function viewNotebook(view, bytes) {
  return review(view,new Blob([bytes]),{
    binary:true,
    decode:async(_,file)=>notebook(new Uint8Array(await file.arrayBuffer())),
    compare,
    render(view,entries) {
      report(view,{entries,note:zh("只读已存文本，不运行代码","Saved text only. Code is not run.")},cell=>{
        const body=el("span");
        body.append(el(cell.type==="code"?"code":"span",cell.source));
        if (cell.saved) body.append(el("span",zh("已存输出","Saved output")),el("code",cell.saved));
        return body;
      });
    }
  });
}
