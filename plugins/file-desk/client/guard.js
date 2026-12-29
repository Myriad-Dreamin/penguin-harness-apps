import { action, el, zh } from "./tools.js";

// Failure memory contains a validator, never the document or the parser's message.
export function parseFile(source, file, signal, retry=false, draft=false) {
  const key="blocked:"+source.key;
  const tag=source.revision;
  if (!draft && !retry && tag) {
    try {
      if (sessionStorage.getItem(key)===tag)
        return Promise.reject(Error(zh("此版本上次解析失败，已暂停。","Parsing paused after a failure on this version.")));
    } catch {}
  }
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker("reader.worker.js");
    const abort=()=>finish(signal.reason);
    const timer=setTimeout(()=>finish(Error(zh("解析超过 4 秒，已停止。","Parsing stopped after 4 seconds."))),4000);
    function finish(error, result) {
      clearTimeout(timer);
      signal.removeEventListener("abort",abort);
      worker.terminate();
      if (!draft && tag && !signal.aborted) try {
        if (error) sessionStorage.setItem(key,tag);
        else sessionStorage.removeItem(key);
      } catch {}
      if (error) reject(error); else resolve(result);
    }
    signal.addEventListener("abort",abort,{once:true});
    worker.onmessage=({data})=>finish(data.error && Error(data.error), data.result);
    worker.onerror=event=>{
      event.preventDefault();
      finish(Error(zh("解析器未能运行。","The reader could not run.")));
    };
    worker.onmessageerror=()=>finish(Error(zh("无法接收解析结果。","Could not receive the preview.")));
    worker.postMessage({file,ext:source.ext,lang:document.documentElement.lang});
  });
}

export async function plain(view, file, error, binary=false) {
  const {source}=view;
  const reason=String(error?.message || error).slice(0,240);
  const box=el("section","",{className:"partial"});
  const info=el("details");
  info.append(el("summary",zh("只读片段 · 查看原因","Read-only excerpt · Details")),el("p",reason));
  box.append(info);
  let label=source.ext.toUpperCase()+" · "+file.size+" B";
  const bytes=new Uint8Array(await file.slice(0,binary?256:32768).arrayBuffer());
  view.signal.throwIfAborted();
  let text;
  if (binary) {
    label+=" · "+zh("开头字节（十六进制）","Leading bytes (hex)");
    text=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join(" ");
  } else {
    const decoded=new TextDecoder().decode(bytes).replaceAll("\0","\ufffd");
    const lines=decoded.split("\n",201);
    label+=" · "+zh("原文开头","Beginning of source");
    if (bytes.length<file.size || lines.length>200) label+=zh("（已截断）"," (truncated)");
    if (decoded.includes("\ufffd")) label+=zh(" · 可能有替代字符"," · Possible replacement characters");
    text=lines.slice(0,200).join("\n");
  }
  box.append(el("small",label),el("pre",text || zh("空文件","Empty file")));
  view.show(box);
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
