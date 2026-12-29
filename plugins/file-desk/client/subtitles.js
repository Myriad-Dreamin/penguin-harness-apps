import { parse } from "@plussub/srt-vtt-parser";
import { records, text } from "./records.js";

export function viewSubtitles(view, bytes) {
  const { entries } = parse(text(bytes));
  records(view,entries.map(({from,to,text},i)=>{
    const start = (from/1000).toFixed(3), end = (to/1000).toFixed(3);
    return {title:(i+1)+"   "+start+" → "+end+" s",body:text,anchor:"#t="+start+","+end};
  }));
}
