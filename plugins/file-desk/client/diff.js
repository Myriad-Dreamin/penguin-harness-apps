import { parsePatch } from "diff";
import { records, text } from "./records.js";
import { el, zh } from "./tools.js";

export function changes(bytes) {
  if (bytes.length>2*1024*1024) throw Error(zh("仅预览 2 MiB 以内的补丁。","Choose a patch of at most 2 MiB."));
  const files=parsePatch(text(bytes));
  const entries=[];
  files.forEach((file,i)=>{
    const name=file.newFileName==="/dev/null"?file.oldFileName:file.newFileName;
    file.hunks.forEach((h,j)=>{
      const title=(name||file.index||"—")+"  @@ -"+h.oldStart+","+h.oldLines+" +"+h.newStart+","+h.newLines+" @@";
      const body=h.lines.slice(0,120).join("\n")+(h.lines.length>120?"\n…":"");
      entries.push({anchor:"#file="+(i+1)+"&hunk="+(j+1),title,body});
    });
  });
  if (!entries.length) throw Error(zh("没有可显示的统一差异文本。","No unified diff hunks found."));
  return entries;
}

export function viewDiff(view,bytes) {
  records(view,changes(bytes),zh("仅审阅，不应用补丁","Review only"),item=>{
    const block=el("code","",{className:"patch"});
    for (const line of item.body.split("\n")) {
      const tone=line.startsWith("+")?"insert":line.startsWith("-")?"remove":"";
      block.append(el("span",line,{className:tone}));
    }
    return block;
  });
}
