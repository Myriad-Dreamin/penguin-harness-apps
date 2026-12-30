import { zh } from "./tools.js";

const clamp = (n, max) => Math.max(0,Math.min(max,n));

// All boundaries are in original pixels, not CSS pixels or device pixels.
export function selection(start,end,width,height) {
  const x = Math.min(start.x,end.x), y = Math.min(start.y,end.y);
  const w = Math.abs(start.x-end.x), h = Math.abs(start.y-end.y);
  if (w && h) return {x,y,w,h};
  return move({x:end.x-96,y:end.y-96,w:Math.min(192,width),h:Math.min(192,height)},width,height);
}

export function move({x,y,w,h},width,height) {
  return {x:clamp(x,width-w),y:clamp(y,height-h),w,h};
}

// A new capture can inherit the question, never the reviewer's answer.
export function followUp(record,previous,current) {
  if (record?.after!==previous.hash || record.path!==previous.path || previous.path!==current.path ||
      previous.width!==current.width || previous.height!==current.height) return null;
  return {...record,after:current.hash,decision:"pending",
    before:{path:previous.path,fileUrl:previous.fileUrl,hash:previous.hash}};
}

export function reference(oldImage,newImage,{x,y,w,h},note,decision,changes) {
  const identify = p => JSON.stringify(p.path)+" · "+p.width+"×"+p.height+" · SHA-256 "+p.hash.slice(0,16)+"…";
  return {
    anchor:"#xywh=pixel:"+[x,y,w,h].join(","),
    excerpt:[
      ...(oldImage?[zh("旧版：","Before: ")+identify(oldImage),zh("新版：","After: ")+identify(newImage)]:[identify(newImage)]),
      (oldImage?zh("两图均从左上角起算，单位 px：","Both images, from top left in px: "):
        zh("从左上角起算，单位 px：","From top left in px: "))+
        "x="+x+", y="+y+", "+zh("宽 ","width ")+w+", "+zh("高 ","height ")+h,
      changes,
      decision && zh("验收：","Review: ")+decision,
      note.trim()
    ].filter(Boolean).join("\n")
  };
}
