import { unzipSync } from "fflate";
import { records } from "./records.js";
import { zh } from "./tools.js";

// Inspect the directory only. No entry is expanded, written out, or used as a URL.
export function contents(bytes) {
  const items = [];
  unzipSync(bytes, {filter({name,originalSize,size}) {
    if (items.length >= 10000) throw Error(zh("目录超过 1 万项。","More than 10,000 entries."));
    const body = name.endsWith("/") ? zh("文件夹","Folder") :
      originalSize.toLocaleString()+" B"+zh("，压缩后 ",", stored ")+size.toLocaleString()+" B";
    items.push({title:name,body,anchor:"#entry="+(items.length+1)});
    return false;
  }});
  return items;
}
export function viewZip(view, bytes) {
  records(view,contents(bytes),zh("仅目录","Contents only"));
}
