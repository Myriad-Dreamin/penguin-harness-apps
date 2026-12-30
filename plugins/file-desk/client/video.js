import { action, el, extension, stem, zh } from "./tools.js";
import { review } from "./review.js";
import { parseFile } from "./subtitles.js";

const seconds = t => t.toFixed(3);
const duration = t => seconds(t)+" s";

export function clipReference(at,start,end,caption) {
  const from=start ?? at;
  const anchor="#t="+seconds(from)+(end==null?"":","+seconds(end));
  if (!caption) return {anchor};
  const text=caption.body.length>2700?caption.body.slice(0,2700)+"…":caption.body;
  return {anchor,excerpt:caption.title+"\n"+text};
}

function loadTrack(track,entries) {
  track.mode="hidden";
  while (track.cues.length) track.removeCue(track.cues[0]);
  for (const cue of entries) track.addCue(new VTTCue(cue.startTime,cue.endTime,cue.body));
  track.mode="showing";
}

function attach(player,file,signal) {
  const url=URL.createObjectURL(file);
  signal.addEventListener("abort",()=>{
    player.pause();
    player.removeAttribute("src");
    player.load();
    URL.revokeObjectURL(url);
  },{once:true});
  player.src=url;
}

// Review keeps the actual bytes of each revision. A decoded frame belongs to a
// single presentation and is released on parse failure, acceptance or navigation.
export function viewVideo(view,snapshot) {
  let session;
  view.signal.addEventListener("abort",()=>session?.abort(),{once:true});
  return review(view,view.source.file,{
    binary:true,
    async decode(source,file,signal) {
      const probe=el("video","",{preload:"auto",muted:true});
      const temp=new AbortController();
      const deadline=AbortSignal.any([signal,AbortSignal.timeout(8000)]);
      try {
        await new Promise((resolve,reject)=>{
          probe.onloadeddata=resolve;
          probe.onerror=()=>reject(Error(zh("视频损坏或编码不受支持。","Video is damaged or its codec is unsupported.")));
          deadline.addEventListener("abort",()=>reject(deadline.reason),{once:true,signal:temp.signal});
          attach(probe,file,temp.signal);
        });
        if (!Number.isFinite(probe.duration) || probe.duration<=0 || !probe.videoWidth)
          throw Error(zh("缺少视频画面或时长。","No video frames or duration."));
        return {file,revision:source.revision,duration:probe.duration};
      } finally {
        temp.abort();
        session?.abort();
      }
    },
    compare:(a,b)=>el("b",duration(a.duration)+" → "+duration(b.duration)),
    render(view,clip,before) {
      session?.abort();
      session=new AbortController();
      display(view,clip,before,session.signal,snapshot);
    }
  });
}

function display(view,clip,before,signal,snapshot) {
  const {tools,spot}=view;
  const pane=el("section","",{className:"cut-room"});
  const screens=el("div","",{className:"cut-screens"});
  const cues=el("div","",{className:"cut-cues",hidden:true});
  pane.append(screens,cues);
  const carried=before && before.revision===spot.revision;
  const saved=carried || clip.revision===spot.revision ? spot : {};
  const valid=t=>Number.isFinite(t) && t>=0 && t<=Number(seconds(clip.duration));
  const cutOff=saved.end!=null && !valid(saved.end);
  const start=!cutOff && valid(saved.start)?saved.start:undefined;
  const end=valid(saved.end) && saved.end>start?saved.end:undefined;
  const where=carried && start!=null?start:valid(saved.seconds)?saved.seconds:0;
  function screen(item,label) {
    const box=el("div","",{className:"media"});
    const video=el("video","",{controls:true,playsInline:true,muted:item===before});
    if (before) box.append(el("b",label));
    box.append(video);
    screens.append(box);
    video.addEventListener("loadedmetadata",()=>{if (!video.currentTime) video.currentTime=Math.min(where,item.duration);},{signal});
    video.addEventListener("error",()=>view.status(zh("播放失败，请重试。","Playback failed. Try again.")),{signal});
    attach(video,item.file,signal);
    return video;
  }
  const old=before && screen(before,zh("上一版","Previous"));
  const player=screen(clip,zh("新版","Current"));
  if (before?.captions) loadTrack(old.addTextTrack("captions"),before.captions);
  const pair=old?[old,player]:[player];
  function seek(time) {
    player.currentTime=time;
    if (old) old.currentTime=Math.min(before.duration,time);
  }
  const input=(label,n)=>el("input","",{type:"number",className:"cut-time",ariaLabel:label,min:0,max:seconds(clip.duration),
    step:"0.001",placeholder:"s",value:n==null?"":seconds(n)});
  const a=input(zh("起点秒数","In seconds"),start);
  const b=input(zh("终点秒数","Out seconds"),end);
  const play=action(zh("回放选段","Play range"),async()=>{
    stop();
    if (!range()) return;
    try {
      seek(a.valueAsNumber);
      // Calling play() at the end rewinds the shorter cut to its first frame.
      const pastEnd=old && before.duration<=a.valueAsNumber;
      if (pastEnd) view.status(zh("上一版已到片尾。","Previous cut has ended."));
      await Promise.all((pastEnd?[player]:pair).map(video=>video.play()));
      if (!signal.aborted) tick();
    } catch {
      if (!signal.aborted) {stop();view.status(zh("请用播放器播放","Use the player controls"));}
    }
  });
  let timer,selected,track;
  function stop() {
    cancelAnimationFrame(timer);
    timer=undefined;
    for (const video of pair) video.pause();
  }
  function tick() {
    if (player.paused || player.currentTime>=b.valueAsNumber) {
      if (!player.paused) seek(b.valueAsNumber);
      stop();
    } else timer=requestAnimationFrame(tick);
  }
  signal.addEventListener("abort",stop,{once:true});
  const range=()=>a.validity.valid && b.validity.valid && b.valueAsNumber>a.valueAsNumber;
  const ready=()=>range() || (!b.value && !b.validity.badInput && a.validity.valid);
  function remember() {
    if (ready()) view.remember({revision:clip.revision,seconds:player.currentTime,
      start:a.value?a.valueAsNumber:undefined,end:b.value?b.valueAsNumber:undefined});
  }
  function detail() {
    view.detail(duration(player.currentTime)+" / "+duration(clip.duration)+(range()?
      zh(" · 选段 "," · Range ")+duration(b.valueAsNumber-a.valueAsNumber):""));
  }
  function update() {
    play.disabled=!range();
    view.status(ready()?"":zh("请在片长内设置起点和更晚的终点。","Set the out point after the in point within this clip."));
    detail();
    remember();
  }
  function mark(from,to) {
    stop();
    a.value=from==null?"":seconds(from);
    b.value=to==null?"":seconds(to);
    update();
  }
  function choose(button) {
    selected?.setAttribute("aria-pressed","false");
    selected=button;
    button?.setAttribute("aria-pressed","true");
  }
  for (const field of [a,b]) {
    field.oninput=()=>{stop(); update();};
    field.onchange=()=>{
      if (field.value && field.validity.valid) seek(field.valueAsNumber);
    };
  }
  const picker=el("input","",{type:"file",accept:".vtt,.srt",hidden:true});
  const load=action(zh("配字幕","Captions"),()=>picker.click());
  tools.append(action(zh("入点","Set in"),()=>mark(player.currentTime)),a,
    action(zh("出点","Set out"),()=>mark(a.valueAsNumber||0,player.currentTime)),b,
    play,action(zh("清除","Clear"),()=>{choose();mark();}),load,picker);
  function subtitles() {
    choose();
    cues.replaceChildren();
    track ??=player.addTextTrack("captions");
    loadTrack(track,clip.captions);
    for (const [i,cue] of clip.captions.entries()) {
      const button=action("",()=>{
        choose(button);
        mark(cue.startTime,cue.endTime);
        seek(cue.startTime);
      });
      button.dataset.cue=i;
      button.title=cue.title+"\n"+cue.body;
      button.append(el("b",cue.time.replace(","," → ")),el("span",cue.body));
      cues.append(button);
    }
    cues.hidden=false;
    load.title=clip.filename;
    load.textContent=zh("换字幕","Replace captions");
  }
  picker.onchange=async()=>{
    const file=picker.files[0];
    if (!file) return;
    picker.value="";
    load.disabled=true;
    try {
      const ext=extension(file.name);
      if (!["vtt","srt"].includes(ext) || file.size>256*1024)
        throw Error(zh("请选择 256 KiB 以内的 VTT 或 SRT 字幕。","Choose a VTT or SRT up to 256 KiB."));
      const {entries}=await parseFile(file,ext);
      if (signal.aborted) return;
      if (entries.length>1000 || entries.some(c=>c.endTime>clip.duration+0.0005))
        throw Error(zh("字幕超过片长或 1000 段。","Captions exceed the clip or 1,000 cues."));
      clip.captions=entries;
      clip.filename=file.name;
      subtitles();
      view.status(file.name);
    } catch (e) { if (!signal.aborted) view.status(String(e.message).slice(0,140)); }
    finally { load.disabled=false; }
  };
  if (clip.captions) subtitles();
  player.ontimeupdate=detail;
  player.onpause=player.onseeked=remember;
  signal.addEventListener("abort",()=>{player.ontimeupdate=player.onpause=player.onseeked=null;},{once:true});
  view.show(pane);
  view.publish(()=>{
    if (!ready()) {update();return null;}
    return clipReference(player.currentTime,a.value?a.valueAsNumber:null,b.value?b.valueAsNumber:null,
      selected && clip.captions[selected.dataset.cue]);
  },zh("截帧","Snapshot"),()=>{
    if (player.readyState<2 || player.seeking) return view.status(zh("请等当前帧加载。","Wait for this frame to load."));
    if (player.videoWidth*player.videoHeight>32_000_000) return view.status(zh("画面过大，无法截帧。","Frame too large to capture."));
    const canvas=el("canvas","",{width:player.videoWidth,height:player.videoHeight});
    canvas.getContext("2d").drawImage(player,0,0);
    snapshot(canvas,stem(view.source.name)+"-"+seconds(player.currentTime)+"s");
  });
  update();
  if (cutOff) view.status(zh("原选段超出片长，请重新标记。","The original range no longer fits. Select it again."));
  else if (carried && before.captions) view.status(zh("按原时码对照，请重配新版字幕。","Matching original times. Load the new captions."));
}
