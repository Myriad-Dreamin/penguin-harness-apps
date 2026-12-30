import { download, stem, zh } from "./tools.js";
import { records } from "./records.js";

// Save the full report, not just the search hits. A saved output is never HTML.
export function report(view, { entries, note, context }, renderBody) {
  const save = () => {
    const head = [view.source.name, note, context].filter(Boolean).join("\n");
    download(stem(view.source.name)+"-report.txt",
      [head,...entries.map(item=>item.title+"\n"+item.body)].join("\n\n"),"text/plain;charset=utf-8");
  };
  const publish = ref => view.publish(ref && (()=>({context,...ref()})),zh("导出报告","Export report"),save);
  records({...view,publish},entries,note,renderBody);
}
