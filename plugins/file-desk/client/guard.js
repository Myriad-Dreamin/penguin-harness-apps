import { action, el, zh } from "./tools.js";

// Failure memory contains a validator, never the document or the parser's message.
// Scope this to a snapshot, not to every use of a parser. Drafts and a
// user-selected local example cannot trip the fuse for the working file.
export async function parseSnapshot(source,file,signal,{decode=parseFile,retry=false}={}) {
  const key="blocked:"+source.key;
  const tag=source.revision;
  if (!retry && tag) {
    try {
      if (sessionStorage.getItem(key)===tag)
        return Promise.reject(Error(zh("此版本上次解析失败，已暂停。","Parsing paused after a failure on this version.")));
    } catch {}
  }
  signal.throwIfAborted();
  let failed=true;
  try {
    const data=await decode(source,file,signal);
    signal.throwIfAborted();
    failed=false;
    return data;
  } finally {
    if (tag && (!signal.aborted || signal.reason?.name!=="AbortError")) try {
      if (failed) sessionStorage.setItem(key,tag);
      else sessionStorage.removeItem(key);
    } catch {}
  }
}

export function parseFile(source,file,signal) {
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker("reader.worker.js");
    const abort=()=>finish(signal.reason);
    const timer=setTimeout(()=>finish(Error(zh("解析超过 4 秒，已停止。","Parsing stopped after 4 seconds."))),4000);
    function finish(error, result) {
      clearTimeout(timer);
      signal.removeEventListener("abort",abort);
      worker.terminate();
      if (error) reject(error); else resolve(result);
    }
    signal.addEventListener("abort",abort,{once:true});
    worker.onmessage=({data})=>finish(data.error==null?null:Error(data.error), data.result);
    worker.onerror=event=>{
      event.preventDefault();
      finish(Error(zh("解析器未能运行。","The reader could not run.")));
    };
    worker.onmessageerror=()=>finish(Error(zh("无法接收解析结果。","Could not receive the preview.")));
    worker.postMessage({file,ext:source.ext,lang:document.documentElement.lang});
  });
}

// Read at most one small page, including after Timeout/Stop. Never retry a
// parser, unpack a container or offer a write from a fragment.
async function textPages(view,box,file) {
  const label=el("small");
  const pre=el("pre");
  const offsets=[0];
  const prev=action(zh("上一段","Previous"),()=>{offsets.pop();page();});
  const next=action(zh("下一段","Next"),()=>{offsets.push(end);page();});
  const nav=el("div","",{className:"actions"});
  nav.append(prev,next);
  box.append(label,nav,pre);
  let end;
  async function page() {
    prev.disabled=next.disabled=true;
    const from=offsets.at(-1);
    const bytes=new Uint8Array(await file.slice(from,from+32768).arrayBuffer());
    if (view.signal.aborted) return;
    let length=bytes.length, lines=0;
    for (let i=0;i<bytes.length;i++) if (bytes[i]===10 && ++lines===200) {
      length=i+1;
      break;
    }
    end=from+length;
    const cut=!!from || end<file.size;
    const range=cut?" · "+(from+1)+"–"+end+" B · "+zh("已截断","Truncated"):"";
    const text=new TextDecoder().decode(bytes.subarray(0,length)).replaceAll("\0","\ufffd");
    label.textContent=zh("原文","Source")+range+
      (text.includes("\ufffd")?zh(" · 可能有替代字符"," · Possible replacement characters"):"");
    pre.textContent=file.size ? (text.endsWith("\n")?text.slice(0,-1):text) : zh("空文件","Empty file");
    prev.disabled=from===0;
    next.disabled=end===file.size;
    nav.hidden=!cut;
    view.stage.scrollTop=0;
  }
  await page();
}

export async function plain(view, file, error, binary=false) {
  const {source}=view;
  const reason=String(error?.message || error).slice(0,240);
  const box=el("section","",{className:"partial"});
  const info=el("details","",{open:true});
  const label=source.ext.toUpperCase()+" · "+file.size+" B";
  info.append(el("summary",zh("只读片段 · 停止原因","Read-only excerpt · Reason")),el("p",reason));
  box.append(info,el("small",label+" · "));
  if (binary) {
    const bytes=new Uint8Array(await file.slice(0,256).arrayBuffer());
    let text;
    try { text=new TextDecoder("utf-8",{fatal:true}).decode(bytes,{stream:bytes.length<file.size}); } catch {}
    const isText=text && !text.includes("\0");
    box.append(el("small",isText ? zh("疑似文本，仅显示开头","Possible text, prefix only") :
      zh("开头字节（十六进制）","Leading bytes (hex)")));
    const prefix=isText ? text : Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join(" ");
    box.append(el("pre",prefix || zh("空文件","Empty file")));
  } else await textPages(view,box,file);
  view.signal.throwIfAborted();
  view.show(box);
  view.stage.scrollTop=0;
  view.detail(zh("未解析 · 引用只含诊断","Unparsed · Diagnostic only"));
  view.status(zh("可请智能体修复后重新检查","Ask the agent to repair, then check again"));
  view.publish(()=>({anchor:"#preview",excerpt:zh("未成功解析，请核对原件。","Unparsed. Check the original.")+"\n"+label}));
}

export function stopControl(tools,controller) {
  const stop=action(zh("停止解析","Stop parsing"),()=>{
    controller.abort(Error(zh("已停止解析。","Parsing stopped.")));
  });
  const timer=setTimeout(()=>tools.append(stop),350);
  return ()=>{clearTimeout(timer);stop.remove();};
}
