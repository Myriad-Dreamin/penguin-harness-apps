import { viewAudio } from "./audio.js";
import { el, action, download, stem, zh } from "./tools.js";
import { viewVideo } from "./video.js";

const format = seconds => {
  const mins = Math.floor(seconds/60);
  return Math.floor(mins/60).toString().padStart(2,"0")+":"+
    (mins%60).toString().padStart(2,"0")+":"+(Math.floor(seconds)%60).toString().padStart(2,"0")+"."+
    Math.floor((seconds%1)*1000).toString().padStart(3,"0");
};
export function png(canvas,name) {
  canvas.toBlob(blob=>{ if (blob) download(name+".png",blob); });
}

export function viewMedia(view) {
  const { source, signal, tools } = view;
  const audio = ["mp3","ogg","wav","m4a","flac","oga","opus"].includes(source.ext);
  if (audio && source.next && source.file) return viewAudio(view);
  if (!audio && source.next && source.file) return viewVideo(view,png);
  const player = el(audio?"audio":"video","",{controls:true,preload:"metadata",playsInline:true});
  const box=el("div","",{className:"media"});
  const clock=el("time");
  if (audio) box.append(clock);
  box.append(player);
  const url=source.file?URL.createObjectURL(source.file):source.url;
  signal.addEventListener("abort",()=>{
    if (player.readyState>=1) remember();
    player.onloadedmetadata=player.ontimeupdate=player.onerror=player.onpause=player.onseeked=null;
    player.pause();
    player.removeAttribute("src");
    player.load();
    if (source.file) URL.revokeObjectURL(url);
  },{once:true});
  let start, end;
  const remember=()=>view.remember({seconds:player.currentTime,start,end});
  const position=el("output");
  const seek = dt => { player.currentTime = Math.max(0,Math.min(player.duration,player.currentTime+dt)); };
  const mark = action(zh("标记起点","Set in"),()=>{
    start=player.currentTime;
    end=undefined;
    update();
  });
  const stop = action(zh("标记终点","Set out"),()=>{
    if (player.currentTime<=start) return view.status(zh("先移到起点之后","Move past the in point first"));
    end=player.currentTime;
    player.pause();
    update();
  });
  const replay = action(zh("回放选段","Play range"),()=>{
    player.currentTime=start;
    player.play().catch(()=>view.status(zh("请用播放器播放","Use the player controls")));
  });
  const clear = action(zh("清除","Clear"),()=>{start=end=undefined; update();});
  function update() {
    const time=format(player.currentTime);
    clock.textContent=position.value=time;
    view.detail(start===undefined ? zh("总长 ","Duration ")+format(player.duration) :
      format(start)+" – "+(end===undefined ? zh("待定","…") : format(end)));
    stop.disabled=clear.hidden=start===undefined;
    replay.hidden=end===undefined;
    remember();
    view.status("");
  }
  player.ontimeupdate=()=>{
    if (!player.paused && end!==undefined && player.currentTime>=end) {
      player.pause();
      player.currentTime=end;
    }
    clock.textContent=position.value=format(player.currentTime);
  };
  player.onpause=player.onseeked=remember;
  player.onloadedmetadata=()=>{
    if (signal.aborted) return;
    const saved=view.spot;
    const valid=t=>Number.isFinite(t) && t>=0 && t<=player.duration;
    if (valid(saved.start)) {
      start=saved.start;
      if (valid(saved.end) && saved.end>start) end=saved.end;
    }
    if (valid(saved.seconds)) player.currentTime=saved.seconds;
    tools.replaceChildren(position,action("−1 s",()=>seek(-1)),action("+1 s",()=>seek(1)),mark,stop,replay,clear);
    tools.hidden=false;
    view.publish(()=>{
      const at=(start??player.currentTime).toFixed(3);
      return { anchor:"#t="+at+(end!==undefined ? ","+end.toFixed(3) : "") };
    },audio ? null : zh("截帧","Snapshot"),audio?null:()=>{
      if (player.readyState < 2 || player.seeking) return view.status(zh("请等当前帧加载","Wait for the current frame"));
      const canvas=el("canvas","",{width:player.videoWidth,height:player.videoHeight});
      canvas.getContext("2d").drawImage(player,0,0);
      png(canvas,stem(source.name)+"-"+player.currentTime.toFixed(3)+"s");
    });
    update();
  };
  player.onerror=()=>{
    if (signal.aborted) return;
    remember();
    view.status("");
    view.warn(zh("无法读取媒体或浏览器不支持它的编码。","Cannot load this media or its codec is unsupported."),()=>{
      if (source.file) download(source.name,source.file);
      else el("a","",{href:source.url,download:source.name}).click();
    });
  };
  view.show(box);
  player.src=url;
}
