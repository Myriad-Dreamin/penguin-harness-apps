import { action, download, el, stem, zh } from "./tools.js";
import { maxSize } from "./source.js";

const ms = t => Math.round(t*1000)/1000;
const fixed = t => t.toFixed(3);
const clock = t => String(Math.floor(t/60)).padStart(2,"0")+":"+fixed(t%60).padStart(6,"0");

// Use the same millisecond boundaries for the player, chapter sheet and #t= link.
export function audioRange(start,end,duration) {
  if (!(Number.isFinite(start) && start>=0 && start<=duration)) return;
  const a=ms(start);
  if (end===undefined) return {start:a,anchor:"#t="+fixed(a)};
  if (!(Number.isFinite(end) && end<=duration && ms(end)>a)) return;
  return {start:a,end:ms(end),anchor:"#t="+fixed(a)+","+fixed(ms(end))};
}

export function chapters(spot,revision,duration) {
  const notes=new Map();
  if (spot.revision===revision && Array.isArray(spot.notes)) {
    for (const item of spot.notes.slice(0,100)) {
      const range=audioRange(item?.start,item?.end,duration);
      if (range?.end && typeof item.text==="string" && item.text.length<=500)
        notes.set(range.anchor,{...range,text:item.text});
    }
  }
  return notes;
}

const span = note => clock(note.start)+" – "+clock(note.end);
const ordered = notes => [...notes.values()].sort((a,b)=>a.start-b.start || a.end-b.end);
export const chapterSheet = notes => ordered(notes).map(note=>span(note)+"  "+note.text).join("\n")+"\n";

// Peak envelope across channels, not a downmix: speech on either channel must show up.
function peaks(buffer) {
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const width=1000;
  const bins=new Float32Array(width);
  for (const data of channels) {
    for (let x=0;x<width;x++) {
      const to=Math.floor((x+1)*data.length/width);
      for (let i=Math.floor(x*data.length/width);i<to;i++)
        bins[x]=Math.max(bins[x],Math.abs(data[i]));
    }
  }
  const scale=45/Math.max(.001,...bins);
  return Array.from(bins,(peak,x)=>{
    const h=Math.round(peak*scale);
    return "M"+x+" "+(50-h)+"v"+(h*2);
  }).join("");
}

async function waveform(box,file,duration,signal,select) {
  // A streamed URL stays streamed. Decoding is optional, only on a short, already local file.
  if (!file || file.size>maxSize || duration>300) {
    box.textContent=zh("可用播放器标记选段。波形仅适用于 5 分钟、24 MiB 以内的本地音频。",
      "Use the player to mark a range. Waveforms require local audio up to 5 min and 24 MiB.");
    return;
  }
  const context=new OfflineAudioContext(1,1,12000);
  const data=await file.arrayBuffer();
  signal.throwIfAborted();
  const buffer=await context.decodeAudioData(data);
  signal.throwIfAborted();
  if (Math.abs(buffer.duration-duration)>.1) throw Error();
  function svg(tag,attrs) {
    const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    return node;
  }
  const title=zh("点按定位，拖动选段","Click to seek, drag to select");
  const wave=svg("svg",{viewBox:"0 0 1000 100",preserveAspectRatio:"none",role:"img","aria-label":title});
  wave.style.cssText="display:block;width:100%;height:clamp(4rem,20vh,8rem);background:var(--paper);cursor:crosshair;touch-action:none";
  const tint=svg("rect",{fill:"var(--teal)",opacity:.2,height:100});
  const head=svg("rect",{fill:"var(--fg)",width:3,height:100});
  wave.append(tint,svg("path",{d:"M0 50H1000"+peaks(buffer),stroke:"var(--teal)","stroke-width":1.3}),head);
  const axis=el("div","",{className:"line"});
  axis.style.cssText="justify-content:space-between;font-variant-numeric:tabular-nums";
  axis.append(el("span",clock(0)),el("span",title),el("span",clock(duration)));
  box.replaceChildren(wave,axis);
  const position=e=>{
    const {left,width}=wave.getBoundingClientRect();
    return ms(duration*Math.max(0,Math.min(1,(e.clientX-left)/width)));
  };
  let from;
  wave.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return;
    wave.setPointerCapture(e.pointerId);
    from=position(e);
    select(from);
  };
  wave.onpointermove=wave.onpointerup=e=>{
    if (!wave.hasPointerCapture(e.pointerId)) return;
    const to=position(e);
    if (from===to) select(from);
    else select(Math.min(from,to),Math.max(from,to));
  };
  return (time,range)=>{
    head.setAttribute("x",Math.min(997,1000*time/duration));
    tint.setAttribute("x",1000*(range?.start||0)/duration);
    tint.setAttribute("width",range?.end ? 1000*(range.end-range.start)/duration : 0);
  };
}

export function viewAudio(view) {
  const {source,signal,tools,spot}=view;
  const player=el("audio","",{controls:true,preload:"metadata",ariaLabel:source.name});
  player.style.cssText="width:100%;height:2.75rem";
  const url=source.file ? URL.createObjectURL(source.file) : source.url;
  const box=el("section");
  box.style.cssText="display:grid;gap:.625rem;padding:.5rem;min-width:0;grid-template-columns:minmax(0,1fr)";
  const wave=el("small");
  const list=el("div");
  const position=el("output");
  let duration,range,notes,paint,until,frame;
  const now=()=>Math.min(duration,ms(player.currentTime));
  const remember=()=>view.remember({revision:source.revision,seconds:now(),start:range?.start,end:range?.end,notes:[...notes.values()]});
  const save=()=>download(stem(source.name)+"-chapters.txt",chapterSheet(notes),"text/plain;charset=utf-8");
  const input=name=>{
    const field=el("input","",{type:"number",min:0,step:.001,inputMode:"decimal",placeholder:name,ariaLabel:name});
    field.oninput=()=>{
      const a=start.valueAsNumber;
      const b=end.value || end.validity.badInput ? end.valueAsNumber : undefined;
      set(a,b,false);
    };
    return field;
  };
  const start=input(zh("起点（秒）","In (s)"));
  const end=input(zh("终点（秒）","Out (s)"));
  start.title=start.ariaLabel;
  end.title=end.ariaLabel;
  const replay=action(zh("试听选段","Play range"),()=>{
    until=range.end;
    player.currentTime=range.start;
    player.play().catch(()=>{ if (!signal.aborted) view.status(zh("请用播放器播放","Use the player controls")); });
  });
  const clear=action(zh("清除","Clear"),()=>set());
  const add=action(zh("记一段","Add chapter"),()=>{
    if (notes.size>=100) return view.status(zh("最多记录 100 段。","Up to 100 chapters."));
    notes.set(range.anchor,{...range,text:""});
    render();
    set(range.start,range.end);
    list.querySelector('[aria-pressed="true"]').nextElementSibling.focus();
  });
  const line=el("div","",{className:"line"});
  line.style.flexWrap="wrap";
  start.style.flex=end.style.flex="1 1 6rem";
  line.append(start,end,replay,add,clear);
  const controls=el("div","",{className:"modes",hidden:true});
  controls.style.width="auto";
  const seek=by=>{ player.currentTime=Math.max(0,Math.min(duration,now()+by)); };
  const stop=action(zh("标记终点","Set out"),()=>{
    if (now()<=range.start) return view.status(zh("先移到起点之后","Move past the in point first"));
    set(range.start,now());
  });
  controls.append(position,action("−1 s",()=>seek(-1)),action("+1 s",()=>seek(1)),
    action(zh("标记起点","Set in"),()=>set(now())),stop);
  tools.append(controls);
  box.append(wave,player,line,list);
  line.hidden=true;

  function render() {
    list.replaceChildren();
    for (const note of ordered(notes)) {
      const row=el("div","",{className:"line modes"});
      row.style.marginBottom=".375rem";
      const jump=action(span(note),()=>set(note.start,note.end));
      jump.style.fontVariantNumeric="tabular-nums";
      jump.dataset.anchor=note.anchor;
      const label=zh("填写章节名或逐字稿","Type a chapter title or transcript");
      const text=el("input","",{placeholder:label,ariaLabel:label+" "+span(note),maxLength:500,value:note.text});
      text.onfocus=()=>{ if (range?.anchor!==note.anchor) jump.click(); };
      text.oninput=()=>{ note.text=text.value; remember(); };
      const remove=action(zh("删除","Remove"),()=>{
        notes.delete(note.anchor);
        render();
        update();
      });
      row.append(jump,text,remove);
      list.append(row);
    }
  }
  function progress() {
    if (until!==undefined && now()>=until) {
      player.pause();
      player.currentTime=until;
      until=undefined;
    }
    position.value=clock(now())+" / "+clock(duration);
    paint?.(now(),range);
  }
  function update() {
    const bad=!range && (!!start.value || !!end.value || start.validity.badInput || end.validity.badInput);
    stop.disabled=!range;
    clear.disabled=!bad && !range;
    replay.disabled=!range?.end;
    add.disabled=!range?.end || notes.has(range.anchor);
    for (const button of list.querySelectorAll("button[data-anchor]"))
      button.ariaPressed=String(button.dataset.anchor===range?.anchor);
    view.detail(range?.end ? span(range)+"  ("+fixed(range.end-range.start)+" s)" : "");
    view.status(bad ? zh("请填写有效的起止秒数。","Enter a valid range in seconds.") : "");
    view.publish(bad ? null : ()=>{
      const {anchor}=range || audioRange(now(),undefined,duration);
      const text=notes.get(anchor)?.text;
      return {anchor,excerpt:text ? zh("选段笔记：","Clip note: ")+text : ""};
    },zh("导出章节","Export chapters"),notes.size ? save : null);
    progress();
    remember();
  }
  function set(a,b,fill=true) {
    player.pause();
    until=undefined;
    range=audioRange(a,b,duration);
    if (fill) {
      start.value=range ? fixed(range.start) : "";
      end.value=range?.end ? fixed(range.end) : "";
    }
    if (range) player.currentTime=range.start;
    update();
  }
  player.onloadedmetadata=()=>{
    if (signal.aborted) return;
    duration=ms(player.duration);
    if (!(duration>0 && Number.isFinite(duration))) return view.status(zh("无法确定时长，仅供播放。","Unknown duration. Playback only."));
    notes=chapters(spot,source.revision,duration);
    start.max=end.max=duration;
    controls.hidden=line.hidden=false;
    render();
    const old=spot.revision===source.revision ? spot : {};
    const saved=audioRange(old.start,old.end,duration);
    set(saved?.start,saved?.end);
    if (audioRange(old.seconds,undefined,duration)) player.currentTime=old.seconds;
    if (old!==spot && spot.notes?.length) {
      const previous=chapters(spot,spot.revision,Infinity);
      if (previous.size) view.warn(zh("原件已更新，未套用旧章节。","Audio changed. Previous chapters not applied."),
        ()=>download(stem(source.name)+"-previous.txt",chapterSheet(previous),"text/plain;charset=utf-8"));
    }
    player.onpause=()=>{ until=undefined; cancelAnimationFrame(frame); remember(); };
    player.onseeked=()=>{ progress(); remember(); };
    player.ontimeupdate=progress;
    player.onplay=function tick() {
      progress();
      if (!player.paused) frame=requestAnimationFrame(tick);
    };
    waveform(wave,source.file,duration,signal,set).then(draw=>{
      if (!signal.aborted) { paint=draw; progress(); }
    }).catch(()=>{
      if (!signal.aborted) wave.textContent=zh("波形不可用，请用播放器标记。","Waveform unavailable. Mark times with the player.");
    });
  };
  player.onerror=()=>{
    if (signal.aborted) return;
    view.publish(null);
    controls.hidden=box.hidden=true;
    view.status("");
    view.warn(zh("无法播放。请检查音频编码或原件。","Cannot play. Check the audio format or original file."),notes?.size ? save : null);
  };
  signal.addEventListener("abort",()=>{
    if (notes) remember();
    cancelAnimationFrame(frame);
    player.onloadedmetadata=player.onpause=player.onseeked=player.ontimeupdate=player.onplay=player.onerror=null;
    player.pause();
    player.removeAttribute("src");
    player.load();
    if (source.file) URL.revokeObjectURL(url);
  },{once:true});
  view.show(box);
  player.src=url;
}
