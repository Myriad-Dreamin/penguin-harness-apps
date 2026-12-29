import { parseText } from "media-captions";
import { readText } from "./values.js";
import { zh } from "./tools.js";

export async function parseFile(file,ext) {
  const source=await readText(file);
  const {raw}=source;
  const {cues,errors}=await parseText(raw,{type:ext,strict:true});
  if (errors.length || !cues.length || cues.length>10000)
    throw Error(zh("字幕无有效时间段、格式有误或超过 1 万段。","Invalid captions, no cues or more than 10,000 cues."));
  // The library can silently skip a malformed block. Only map replacements
  // when every paragraph and every payload has an exact source counterpart.
  const newline=raw.includes("\r\n")?"\r\n":"\n";
  const parts=raw.trimEnd().split(newline+newline);
  const missing=()=>Error(zh("无法逐段核对字幕原文。","Could not match every cue to its source."));
  if (parts.length!==cues.length+(ext==="vtt"?1:0)) throw missing();
  let pos=ext==="vtt"?parts[0].length+2*newline.length:0;
  const counts=new Map();
  const entries=cues.map(({startTime,endTime,text},i)=>{
    const block=parts[parts.length-cues.length+i];
    const body=text.replaceAll("\n",newline);
    if (!(Number.isFinite(startTime) && Number.isFinite(endTime) && startTime>=0 &&
        endTime>startTime && body && block.endsWith(newline+body))) throw missing();
    const end=pos+block.length, start=end-body.length;
    pos=end+2*newline.length;
    const a=startTime.toFixed(3), b=endTime.toFixed(3), time=a+","+b;
    counts.set(time,(counts.get(time)||0)+1);
    return {start,end,body,time,startTime,endTime,key:time,anchor:"#t="+time,editable:body.length<=65536,
      title:(i+1)+"   "+a+" → "+b+" s"};
  });
  for (const [i,item] of entries.entries()) {
    item.stable=counts.get(item.time)===1;
    if (!item.stable) {
      item.key+=":"+i;
      item.anchor+="&cue="+(i+1);
    }
  }
  return {...source,entries,newline};
}
