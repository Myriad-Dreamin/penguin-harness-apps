import { createStore, get, set, del } from "idb-keyval";
import { el, action, zh } from "./tools.js";
import { maxSize, tooLarge, pictureTypes } from "./source.js";
import { parseFile, parseSnapshot } from "./guard.js";
import { review } from "./review.js";
import { png } from "./media.js";
import { followUp, move, selection, reference } from "./region.js";

const reviews = createStore("file-desk","comparisons");
const localKey = "local:"+location.pathname;

async function recalled(key) {
  try { return await get(key,reviews); } catch { return null; }
}

export async function resumePicture(button,openLocal) {
  const saved=await recalled(localKey);
  if (!saved?.files || !button.isConnected) return;
  button.hidden=false;
  button.onclick=()=>openLocal(saved.files);
}

async function picture(source,blob,signal) {
  signal.throwIfAborted();
  if (blob.size>maxSize) throw tooLarge();
  const src=URL.createObjectURL(blob);
  signal.addEventListener("abort",()=>URL.revokeObjectURL(src),{once:true});
  const image=el("img","",{src,alt:source.path,draggable:false});
  try { await image.decode(); }
  catch { throw Error(zh("图片损坏或格式不受支持。","Cannot decode this image.")); }
  const width=image.naturalWidth,height=image.naturalHeight;
  if (width*height>32_000_000) throw Error(zh("请使用不超过 3200 万像素的截图。","Use screenshots up to 32 megapixels."));
  if (!crypto.subtle) throw Error(zh("请在本机或 HTTPS 下打开图片。","Open images locally or over HTTPS."));
  const digest=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
  return {path:source.path,fileUrl:source.url,file:source.file,image,width,height,hash};
}

const size=p=>p.width+" × "+p.height;
const bookmark=({path,fileUrl,hash})=>({path,fileUrl,hash});
const bounds=b=>"x "+b.x+"  y "+b.y+" · "+b.w+" × "+b.h+" px";
const pinKey=source=>"file-desk:before:"+source.scope;

// One choice per Files scope. A reviewed "after" can become the next "before".
function pin(view,current,{paired=false,armed=false}) {
  const armKey=pinKey(view.source);
  const start=paired ? zh("用新版再比","Compare next") : zh("设为旧版","Use as before");
  const button=action(start,async()=>{
    try {
      if (view.source.pin) await view.source.pin(armed?null:current.hash);
      else if (armed) sessionStorage.removeItem(armKey);
      else sessionStorage.setItem(armKey,JSON.stringify(bookmark(current)));
      armed=!armed;
      update();
    } catch { view.status(zh("浏览器不允许记住旧图。","Browser storage is unavailable.")); }
  });
  function update() {
    button.textContent=armed ? zh("取消旧版","Unpin") : start;
    const next=zh("在文件树中打开新版截图","Open the new screenshot in Files");
    if (!paired) view.detail(armed ? next : size(current));
    else view.status(armed ? next : view.dirty ? zh("未保存","Unsaved") : "");
  }
  update();
  return button;
}
function single(view,current,armed,openLocal) {
  const {source,tools,signal}=view;
  if (source.key) tools.append(pin(view,current,{armed}));
  else {
    const input=el("input","",{type:"file",accept:"image/png,image/jpeg,image/webp,image/bmp,image/avif,image/x-icon",hidden:true});
    input.onchange=()=>{if (!signal.aborted && input.files.length) openLocal([source.file,input.files[0]]);};
    tools.append(input,action(zh("选新版对照","Compare with…"),()=>input.click()));
    view.detail(size(current));
  }
  current.image.className="single-shot";
  view.show(current.image);
}

export async function viewPicture(view,blob,previous,openLocal) {
  const current=await picture(view.source,blob,view.signal);
  if (!previous) return single(view,current,false,openLocal);
  const saved=await recalled(localKey);
  const older=await picture(previous,previous.file,view.signal);
  view.signal.throwIfAborted();
  compare(view,older,current,saved,saved,openLocal);
}

async function decode(source,file,signal) {
  const {bitmap,width,height,hash}=await parseFile(source,file,signal);
  const image=el("canvas","",{width,height,ariaLabel:source.path});
  const target=image.getContext("bitmaprenderer");
  if (target) target.transferFromImageBitmap(bitmap);
  else { image.getContext("2d").drawImage(bitmap,0,0);bitmap.close(); }
  return {path:source.path,fileUrl:source.url,image,width,height,hash};
}

export function viewShots(view,file) {
  return review(view,file,{binary:true,decode,render:shots,compare:(a,b)=>
    el("b",a.hash===b.hash ? zh("文件相同","Identical files") :
      size(a)===size(b) ? zh("同尺寸 · ","Same size · ")+size(b) : size(a)+" → "+size(b))});
}

// A single image is selectable before an agent has created a second one.
// Only a pin or an explicit resume can read another workspace path.
async function shots(view,current,previous) {
  const {source,signal,tools}=view;
  const saved=await recalled(source.key);
  const record=view.spot.after ? view.spot : saved;
  signal.throwIfAborted();
  const key=pinKey(source);
  let pinned=source.pinned;
  if (!source.pin) try { pinned=JSON.parse(sessionStorage.getItem(key)); } catch {}
  function show(older,mark=record) {
    if (signal.aborted) return;
    tools.replaceChildren(...tools.querySelectorAll("#check"));
    view.publish(null);
    view.status("");
    compare(view,older,current,mark,saved,undefined,!!pinned);
  }
  if (previous) return show(previous,followUp(record,previous,current));
  async function restore(target) {
    let older;
    try {
      if (!source.pin) sessionStorage.removeItem(key);
      pinned=null;
      const other=source.reopen(target);
      if (!pictureTypes.has(other.ext)) throw Error();
      older=await parseSnapshot(other,await other.read(signal),signal,{decode});
      if (older.hash!==target.hash) throw Error();
    } catch {
      if (signal.aborted) return;
      show(null);
      view.status(zh("旧版已变化或无法读取，请重新选择。","Older image changed or unavailable. Select it again."));
      return;
    }
    show(older);
  }
  if (pinned && pinned.path!==source.path) return restore(pinned);
  show(null);
  if (!record || pinned) return;
  if (record.after!==current.hash)
    return view.status(zh("图片已变化，未套用旧标记。","Image changed. The old mark was not applied."));
  if (!record.before || record.before.path===current.path) return;
  const resume=action(zh("继续上次对照","Resume comparison"),()=>{
    resume.disabled=true;
    view.status(zh("正在重读旧版…","Reopening the older image…"));
    return restore(record.before);
  });
  resume.title=record.before.path;
  tools.prepend(resume);
  if (record.box) view.status(zh("上次 ","Last: ")+bounds(record.box));
}

function compare(view,older,current,record,saved,openLocal,armed=false) {
  const {source,tools}=view;
  const key=source.key || localKey;
  const matches=r=>r?.after===current.hash && r.path===current.path &&
    (older ? r.before?.hash===older.hash && r.before.path===older.path : !r.before || r.before.path===current.path);
  const base=older || current;
  const prior=matches(record) ? record : null;
  const width=Math.min(base.width,current.width), height=Math.min(base.height,current.height);
  const same=base.width===current.width && base.height===current.height;
  const panel=el("section","",{className:"pair"});
  const viewport=el("div","",{className:"viewport"});
  const board=el("div","",{className:"board",tabIndex:0,role:"group",
    ariaLabel:zh("拖框选区，回车标记中心，方向键移动","Drag to select, Enter to mark the center, arrows to move")});
  board.style.setProperty("--ratio",width/height);
  board.style.setProperty("--native",width+"px");
  const mark=el("div","",{className:"mark",hidden:true});
  const labels=[zh("旧","Before"),zh("新","After"),zh("差异","Diff")];
  const modes=el("div","",{className:"modes"});
  const buttons=(older?labels:[]).map((label,i)=>{
    const b=action(label,()=>mode(i));
    if (i<2) {
      const p=i===0 ? older : current;
      const path=older.path===current.path ? p.hash.slice(0,6)+" · "+p.path : p.path;
      b.append(el("span",path));
      b.title=path+" · "+size(p);
      p.image.style.width=(p.width/width*100)+"%";
      board.append(p.image);
    }
    modes.append(b);
    return b;
  });
  function mode(index) {
    board.dataset.mode=["before","after","diff"][index];
    buttons.forEach((b,i)=>b.setAttribute("aria-pressed",i===index));
  }
  if (older) {
    mode(1);
    tools.append(modes);
    modes.append(source.key ? pin(view,current,{paired:true}) : action(zh("互换","Swap"),()=>openLocal([current.file,older.file])));
  } else {
    current.image.style.width="100%";
    board.append(current.image);
    tools.append(pin(view,current,{armed}));
  }
  if (!same) tools.append(el("small",zh("尺寸不同，仅比较左上重叠区 ","Different sizes. Top-left overlap only: ")+width+" × "+height));
  board.append(mark);
  viewport.append(board);
  const crops=el("canvas","",{className:"crops",hidden:true});
  const editor=el("div","",{className:"line review",hidden:true});
  const title=zh("这处变化有什么问题？","What changed here?");
  const note=el("input","",{maxLength:400,placeholder:title,ariaLabel:title,value:prior?.note || ""});
  const decision=el("select","",{ariaLabel:zh("选区验收","Region review")});
  for (const [value,text] of [
    ["pending",zh("待复核","Pending")],
    ["revise",zh("需修改","Revise")],
    ["accepted",zh("已通过","Accepted")]
  ]) decision.append(el("option",text,{value,selected:value===prior?.decision}));
  const save=action(zh("存到本机","Save locally"),()=>store(false));
  const saveLabel=save.textContent;
  if (saved && !matches(saved)) save.textContent=zh("替换记录","Replace saved");
  save.title=source.key ? zh("只记住路径、版本、框选、意见和验收结果","Keep paths, versions, region, note and verdict only")
    : zh("在此浏览器保留最近一组截图和意见","Keep the latest pair and note in this browser");
  const remove=action(zh("删除记录","Forget"),()=>store(true));
  remove.hidden=!matches(saved);
  editor.append(note,decision,save,remove);
  panel.append(viewport,crops,editor);
  let box=prior?.box,measure;
  function recordNow() {
    return {path:current.path,after:current.hash,
      before:older && (!source.key || older.path!==current.path) ? bookmark(older):undefined,box,note:note.value,decision:decision.value};
  }
  function edited() {
    view.dirty=true;
    save.disabled=false;
    if (source.key) view.remember(recordNow());
    view.status(zh("未保存","Unsaved"));
  }
  // An approval covers only the exact pixels and note that were reviewed.
  note.oninput=()=>{ decision.value="pending";edited(); };
  decision.onchange=edited;
  async function store(forget) {
    if (view.saving) return;
    panel.inert=modes.inert=true;
    try {
      const data=recordNow();
      if (!source.key) data.files=[older.file,current.file];
      if (forget) await del(key,reviews);
      else await set(key,data,reviews);
      view.remember({});
      view.dirty=false;
      remove.hidden=forget;
      save.textContent=saveLabel;
      save.disabled=!forget;
      view.status(forget ? zh("记录已删除","Forgotten") : zh("已存到本机","Saved locally"));
    } catch { view.status(zh("未保存，浏览器存储不可用","Not saved. Browser storage unavailable.")); }
    finally { panel.inert=modes.inert=false; }
  }
  function outline(area) {
    mark.hidden=!area;
    if (area) Object.assign(mark.style,{left:area.x/width*100+"%",top:area.y/height*100+"%",
      width:area.w/width*100+"%",height:area.h/height*100+"%"});
  }
  function show(area) {
    box=area;
    outline(box);
    crops.hidden=editor.hidden=false;
    view.saveButton=save;
    if (older) drawCrops(crops,older,current,box);
    else {
      crops.hidden=true;
      const scale=Math.min(1,1600/box.w,1200/box.h);
      crops.width=Math.max(1,Math.round(box.w*scale));
      crops.height=Math.max(1,Math.round(box.h*scale));
      crops.getContext("2d").drawImage(current.image,box.x,box.y,box.w,box.h,0,0,crops.width,crops.height);
    }
    let changes;
    if (older && same) {
      measure??=measureChanges(older,current);
      changes=measure(box);
    }
    view.detail([bounds(box),changes].filter(Boolean).join("  "));
    view.publish(()=>reference(older,current,box,note.value,decision.selectedOptions[0].text,changes),
      zh("导出局部","Save crop"),()=>png(crops,"comparison-"+box.x+"-"+box.y));
  }
  function point(e) {
    const r=board.getBoundingClientRect();
    const at=(v,n)=>Math.round(Math.max(0,Math.min(1,v))*n);
    return {x:at((e.clientX-r.left)/r.width,width),y:at((e.clientY-r.top)/r.height,height)};
  }
  let start;
  board.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return;
    board.setPointerCapture(e.pointerId);
    start=point(e);
  };
  board.onpointermove=e=>{
    if (start && board.hasPointerCapture(e.pointerId)) outline(selection(start,point(e),width,height));
  };
  board.onpointerup=e=>{
    if (!start || !board.hasPointerCapture(e.pointerId)) return;
    decision.value="pending";
    show(selection(start,point(e),width,height));
    start=null;
    edited();
  };
  board.onpointercancel=()=>{start=null;outline(box);};
  board.onkeydown=e=>{
    const step=e.shiftKey?10:1;
    const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
    if (e.key==="Enter" && !box) {
      const center={x:Math.round(width/2),y:Math.round(height/2)};
      show(selection(center,center,width,height));
    } else if (delta && box) show(move({...box,x:box.x+delta[0],y:box.y+delta[1]},width,height));
    else return;
    e.preventDefault();
    decision.value="pending";
    edited();
  };
  view.show(panel);
  if (box) {
    show(box);
    if (prior===saved) { save.disabled=true;view.status(zh("已恢复标记","Mark restored")); }
    else edited();
  } else {
    if (source.key && older) view.remember(recordNow());
    view.detail(armed && !older ? zh("在文件树中打开新版截图","Open the new screenshot in Files") :
      zh("拖框选区，加入对话","Drag to select an area for chat"));
    if (older?.hash===current.hash) view.status(zh("两份文件相同","Files are identical"));
  }
}

// The export contains the marked pixels only. No surrounding screenshot is copied.
function drawCrops(canvas,oldImage,newImage,{x,y,w,h}) {
  const scale=Math.min(2,1000/w,720/h);
  const cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));
  const col=Math.max(148,cw), fs=Math.max(16,Math.round(col/13));
  canvas.width=col*2+6;
  canvas.height=ch+fs*2;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#f6f7f7";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#173632";
  ctx.font="bold "+fs+"px system-ui";
  ctx.textAlign="center";
  ctx.imageSmoothingEnabled=false;
  for (const [i,p] of [oldImage,newImage].entries()) {
    const left=i*(col+6);
    ctx.fillText(i?zh("新版","After"):zh("旧版","Before"),left+col/2,fs*1.35);
    ctx.drawImage(p.image,x,y,w,h,left+Math.floor((col-cw)/2),fs*2,cw,ch);
  }
}

// Compare decoded RGBA at native resolution, not the scaled CSS difference blend.
// Keep a one-byte mask so moving the selection never rereads either canvas.
function measureChanges(before,after) {
  const {width,height}=after;
  const unavailable=()=>zh("仅目视对照，未统计像素","Visual comparison only; pixels not counted");
  // Cover 4K captures without a full 32 MP readback on the UI thread.
  if (width*height>9_000_000 || width>16384) return unavailable;
  let count=0;
  const mask=new Uint8Array(width*height);
  try {
    const rows=Math.min(height,Math.floor(262144/width));
    const ctx=el("canvas","",{width,height:rows}).getContext("2d",{willReadFrequently:true});
    const read=(image,y,h)=>{
      ctx.clearRect(0,0,width,h);
      ctx.drawImage(image,0,y,width,h,0,0,width,h);
      return new Uint32Array(ctx.getImageData(0,0,width,h).data.buffer);
    };
    for (let y=0;y<height;y+=rows) {
      const h=Math.min(rows,height-y);
      const left=read(before.image,y,h),right=read(after.image,y,h);
      for (let i=0;i<left.length;i++) {
        if (left[i]===right[i]) continue;
        mask[y*width+i]=1;
        count++;
      }
    }
  } catch { return unavailable; }
  return ({x,y,w,h})=>{
    let inside=0;
    for (let row=y;row<y+h;row++) {
      const start=row*width+x;
      for (let i=start;i<start+w;i++) inside+=mask[i];
    }
    return zh("变化像素：框内 "+inside+"，框外 "+(count-inside),
      "Changed pixels: "+inside+" inside, "+(count-inside)+" outside");
  };
}
