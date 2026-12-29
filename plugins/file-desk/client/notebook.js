import { records, text } from "./records.js";
import { zh } from "./tools.js";

function plain(value) {
  return Array.isArray(value) ? value.join("") : typeof value === "string" ? value : "";
}

export function viewNotebook(view, bytes) {
  const notebook = JSON.parse(text(bytes));
  if (!Array.isArray(notebook?.cells)) throw Error(zh("没有找到笔记本单元。","No notebook cells found."));
  records(view,notebook.cells.map((cell,i)=>{
    const output = (cell.outputs || []).map(o=>plain(o.text ?? o.data?.["text/plain"] ?? o.evalue));
    return {
      title:(i+1)+"   "+cell.cell_type+(cell.execution_count != null ? " ["+cell.execution_count+"]" : ""),
      body:[plain(cell.source),...output].filter(Boolean).join("\n\n"),
      anchor:"#cell="+(i+1)
    };
  }),zh("仅读取文本，不运行代码","Text only. Code is not run."));
}
