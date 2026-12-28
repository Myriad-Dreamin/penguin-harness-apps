import { createStore, get, set, del } from "idb-keyval";
import { el, action, zh } from "./tools.js";
import { maxSize, tooLarge } from "./source.js";
import { png } from "./media.js";
import { move, selection, reference } from "./region.js";

export const pictureTypes = new Set(["png","jpg","jpeg","webp"]);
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
  const button=action(start,()=>{
    try {
      if (armed) sessionStorage.removeItem(armKey);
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
    const input=el("input","",{type:"file",accept:"image/png,image/jpeg,image/webp",hidden:true});
    input.onchange=()=>{if (!signal.aborted && input.files.length) openLocal([source.file,input.files[0]]);};
    tools.append(input,action(zh("选新版对照","Compare with…"),()=>input.click()));
    view.detail(size(current));
  }
  current.image.className="single-shot";
  view.show(current.image);
}

// Files hands over one selected file. Only an explicit pin or a click on Resume
// can trigger a second read. The saved rectangle alone is not permission to fetch.
export async function viewPicture(view,blob,previous,openLocal) {
  const {source,signal,tools}=view;
  const current=await picture(source,blob,signal);
  const saved=await recalled(source.key || localKey);
  const record=view.spot.before ? view.spot : saved;
  signal.throwIfAborted();
  const show=(older,error="")=>{
    if (signal.aborted) return;
    tools.replaceChildren();
    view.status(error);
    if (older) compare(view,older,current,record,saved,openLocal);
    else single(view,current,false,openLocal);
  };
  if (previous) return show(await picture(previous,previous.file,signal));
  if (!source.key) return show();

  const key=pinKey(source);
  let pinned;
  try { pinned=JSON.parse(sessionStorage.getItem(key)); } catch {}
  async function restore(target) {
    let older;
    try {
      sessionStorage.removeItem(key);
      const other=source.reopen(target);
      if (!pictureTypes.has(other.ext)) throw Error();
      older=await picture(other,await other.read(signal),signal);
    } catch {
      return show(null,zh("无法重读旧版，请在文件树重新选择。","Cannot reopen the older image. Select it again in Files."));
    }
    if (older.hash!==target.hash) return show(null,zh("旧版已变化，请重新选择。","The older file changed. Select it again."));
    current.image.className="";
    show(older);
  }
  if (pinned && pinned.path!==source.path) return restore(pinned);
  view.status("");
  single(view,current,!!pinned,openLocal);
  if (!record || pinned) return;
  if (record.after!==current.hash) return view.status(zh("新版已变化，未套用旧标记。","Image changed. The old mark was not applied."));
  const resume=action(zh("继续上次对照","Resume comparison"),()=>{
    tools.replaceChildren();
    view.status(zh("正在重读旧版…","Reopening the older image…"));
    return restore(record.before);
  });
  resume.title=record.before.path;
  tools.prepend(resume);
  if (record.box) view.status(zh("上次 ","Last: ")+bounds(record.box));
}

function compare(view,older,current,record,saved,openLocal) {
  const {source,tools}=view;
  const key=source.key || localKey;
  const matches=r=>r?.after===current.hash && r.path===current.path && r.before?.hash===older.hash && r.before.path===older.path;
  const prior=matches(record) ? record : null;
  const width=Math.min(older.width,current.width), height=Math.min(older.height,current.height);
  const same=older.width===current.width && older.height===current.height;
  const panel=el("section","",{className:"pair"});
  const viewport=el("div","",{className:"viewport"});
  const board=el("div","",{className:"board",tabIndex:0,role:"group",
    ariaLabel:zh("拖框选区，回车标记中心，方向键移动","Drag to select, Enter to mark the center, arrows to move")});
  board.style.setProperty("--ratio",width/height);
  board.style.setProperty("--native",width+"px");
  const mark=el("div","",{className:"mark",hidden:true});
  const labels=[zh("旧","Before"),zh("新","After"),zh("差异","Diff")];
  const modes=el("div","",{className:"modes"});
  const buttons=labels.map((label,i)=>{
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
  mode(1);
  tools.append(modes);
  modes.append(source.key ? pin(view,current,{paired:true}) : action(zh("互换","Swap"),()=>openLocal([current.file,older.file])));
  if (!same) tools.append(el("small",zh("尺寸不同，仅比较左上重叠区 ","Different sizes. Top-left overlap only: ")+width+" × "+height));
  board.append(mark);
  viewport.append(board);
  const crops=el("canvas","",{className:"crops",hidden:true});
  const editor=el("div","",{className:"line review",hidden:true});
  const title=zh("这处变化有什么问题？","What changed here?");
  const note=el("input","",{maxLength:400,placeholder:title,ariaLabel:title,value:prior?.note || ""});
  const save=action(zh("存到本机","Save locally"),()=>store(false));
  const saveLabel=save.textContent;
  if (saved && !matches(saved)) save.textContent=zh("替换记录","Replace saved");
  save.title=source.key ? zh("只记住路径、版本、框选和意见","Keep paths, versions, region and note only")
    : zh("在此浏览器保留最近一组截图和意见","Keep the latest pair and note in this browser");
  const remove=action(zh("删除记录","Forget"),()=>store(true));
  remove.hidden=!matches(saved);
  editor.append(note,save,remove);
  panel.append(viewport,crops,editor);
  let box=prior?.box;
  function recordNow() {
    return {path:current.path,after:current.hash,before:bookmark(older),box,note:note.value};
  }
  function edited() {
    view.dirty=true;
    save.disabled=false;
    if (source.key) view.remember(recordNow());
    view.status(zh("未保存","Unsaved"));
  }
  note.oninput=edited;
  async function store(forget) {
    view.saving=panel.inert=modes.inert=true;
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
    finally { view.saving=panel.inert=modes.inert=false; }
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
    drawCrops(crops,older,current,box);
    view.detail(bounds(box));
    view.publish(()=>reference(older,current,box,note.value),zh("导出局部","Save crop"),()=>png(crops,"comparison-"+box.x+"-"+box.y));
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
    edited();
  };
  view.show(panel);
  if (box) {
    show(box);
    if (prior===saved) { save.disabled=true;view.status(zh("已恢复标记","Mark restored")); }
    else edited();
  } else {
    if (source.key) view.remember(recordNow());
    view.detail(zh("拖框或点击，标出一处变化","Drag or tap to mark a change"));
    if (older.hash===current.hash) view.status(zh("两份文件相同","Files are identical"));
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
