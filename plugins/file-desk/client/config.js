import { viewEntries } from "./entries.js";
import { parseFile } from "./guard.js";
import { action, el, zh } from "./tools.js";
import { typeName } from "./values.js";

// A sample supplies exact leaf paths (including array indices) and types, not values or a schema.
export function mismatches(sample,entries) {
  const expected=new Map(sample);
  const issues=[];
  for (const {key,kind} of entries) {
    const required=expected.get(key);
    expected.delete(key);
    if (!required) issues.push(key+zh("  样例中没有","  Not in sample"));
    else if (required!==kind) issues.push(key+"  "+typeName(kind)+zh("，应为 ","; expected ")+typeName(required));
  }
  for (const [key,kind] of expected) issues.push(key+zh("  缺少 ","  Missing ")+typeName(kind));
  return issues;
}

export function viewConfig(view,file) {
  if (!["json","yaml","yml","toml"].includes(view.source.ext)) return viewEntries(view,file);
  let sample;
  // Only keep names and types in this open preview. Recheck after a refresh, save or restore.
  return viewEntries(view,file,(doc,bar)=>{
    const input=el("input","",{type:"file",accept:".json",hidden:true});
    const choose=action(zh("核对 JSON 样例","Check JSON sample"),()=>input.click());
    const line=el("div","",{className:"line",hidden:true});
    const report=el("div","",{className:"delta",role:"status"});
    const clear=action(zh("关闭","Close"),()=>{sample=null;line.hidden=true;});
    line.append(report,clear);
    bar.before(input,choose);
    bar.after(line);
    let dirty=false,loading=false;
    function show() {
      choose.disabled=loading || dirty;
      clear.disabled=loading;
      if (!sample) return;
      line.hidden=false;
      if (dirty) {
        report.textContent=zh("保存后重新核对路径和类型","Paths and types will be checked after saving");
        return;
      }
      const issues=mismatches(sample.fields,doc.entries);
      const result=issues.length ? issues.length+zh(" 处路径或类型不符"," path or type mismatches") :
        doc.entries.length+zh(" 项路径和类型相符"," matching paths and types");
      report.replaceChildren(el("b",result),"  "+sample.name,el("div",issues.join("\n")));
      report.scrollTop=0;
    }
    input.onchange=async()=>{
      const file=input.files[0];
      if (!file) return;
      input.value="";
      sample=null;
      line.hidden=false;
      loading=true;
      report.textContent=zh("正在读取样例…","Reading sample…");
      show();
      try {
        const {entries}=await parseFile({ext:"json"},file,view.signal);
        if (bar.isConnected) sample={name:file.name,fields:entries.map(e=>[e.key,e.kind])};
      } catch(error) {
        report.textContent=zh("无法读取样例：","Cannot read sample: ")+error.message;
      } finally { loading=false;show(); }
    };
    return count=>{dirty=count!==0;show();};
  });
}
