import { action, byId, download, el, stem, zh } from "./tools.js";
import { maxSize, tooLarge } from "./source.js";
import { parseFile, parseSnapshot, plain, stopControl } from "./guard.js";

// Only unsaved edits belong in session storage. The original always comes from Files.
export function localEdits(view,copy) {
  const {source}=view;
  const {key}=source;
  let cached;
  if (key) try { cached=JSON.parse(sessionStorage.getItem(key)); } catch {}
  const match=cached && cached.etag===source.revision;
  function discard() {
    if (key) try { sessionStorage.removeItem(key); } catch {}
  }
  return {
    discard,
    edits:match && Array.isArray(cached.edits)?cached.edits:[],
    ready(count) {
      if (count) {
        view.changed(count);
        view.status(zh("已恢复未保存草稿","Draft restored"));
      } else if (cached && !match) {
        view.warn(zh("原件已更新，未套用旧草稿。","File changed. Old draft not applied."),
          ()=>download(stem(source.name)+"-edits.json",JSON.stringify(cached,null,2),"application/json"));
      } else if (key && !cached) try {
        if (sessionStorage.getItem("saved:"+key)===source.revision) view.status(zh("已保存","Saved"));
      } catch {}
    },
    changed(changes) {
      view.changed(changes.size);
      if (!key || !changes.size) return discard();
      try {
        const data=JSON.stringify({etag:source.revision,edits:[...changes]});
        if (data.length>160000) throw Error();
        sessionStorage.setItem(key,data);
      } catch {
        discard();
        view.warn(zh("切换前请先另存草稿。","Save the draft before switching."),copy);
      }
    }
  };
}

// The Files version event is a hint, not permission to read or discard a draft.
// Each comparison owns just the version visible when the user asked to compare.
export async function review(view, initial, {render, compare, binary=false, decode=parseFile}) {
  const {tools,stage,signal}=view;
  const panel=el("div","",{id:"comparison"});
  stage.before(panel);
  let current, previous, editor, dirty=false, stale=false;
  const check=action("",()=>run(refresh));
  check.id="check";
  const save=action(zh("保存","Save"),()=>run(commit));
  save.id="save";
  if (!binary) view.saveButton=save;
  const discard=action(zh("放弃草稿","Discard draft"),()=>run(async()=>{
    editor.discard();
    await show(current);
  }));
  const keep=action(zh("保留新版","Keep new"),()=>run(async()=>{
    previous=null;
    panel.replaceChildren();
    await show(current);
    view.status(zh("已保留新版","Kept new version"));
  }));
  const restore=action("",()=>run(undo));
  restore.id="restore";
  view.trackVersion=true;
  view.editor=edit=>{editor=edit;};
  view.changed=count=>{dirty=count!==0;controls();};
  function controls() {
    check.textContent=stale ? zh("有更新 · 对比","Changed · Review") : current?.error ?
      zh("重新解析","Retry parsing") : zh("检查更新","Check for changes");
    check.classList.toggle("action",stale);
    check.disabled=dirty || !!view.saving;
    check.hidden=!!previous && !stale && !current.error;
    save.hidden=discard.hidden=!dirty;
    save.disabled=!!view.saving || stale;
    restore.disabled=!!view.saving || (stale && !binary && !current?.error && !!view.source.save);
    discard.disabled=keep.disabled=!!view.saving;
    for (const id of ["quote","cite"]) byId(id).disabled=stale || dirty || !!view.saving;
    editor?.lock(!!view.saving || !!previous || (stale && !dirty));
    if (stale && dirty) view.status(zh("原件已变。先另存副本，再放弃草稿对比。","File changed. Save a copy before discarding this draft."));
  }
  async function parse(source,file,retry) {
    const controller=new AbortController();
    const done=stopControl(tools,controller);
    try {
      const data=await parseSnapshot(source,file,AbortSignal.any([signal,controller.signal]),{decode,retry});
      return {source,file,data};
    } catch(error) {
      signal.throwIfAborted();
      return {source,file,error};
    } finally { done(); }
  }
  async function show(page) {
    current=page;
    view.source=page.source;
    dirty=false;
    editor=null;
    if (binary) view.saveButton=null;
    tools.replaceChildren();
    view.publish(null);
    if (page.error) await plain(view,page.file,page.error,binary);
    else await render(view,page.data,previous?.data);
    const line=tools.querySelector(".line");
    if (line) line.before(check,discard,save);
    else tools.append(check,discard,save);
    controls();
  }
  async function run(operation) {
    if (view.saving) return;
    view.saving=true;controls();
    try { await operation(); }
    catch(error) {
      if (signal.aborted) return;
      if (error.status===409 || error.status===412) {
        stale=true;
        view.status(zh("原件又变了，未覆盖。请重新对比。","Changed again. Nothing overwritten. Review again."));
      } else view.status(String(error.message||error).slice(0,160));
    } finally { view.saving=false;controls(); }
  }
  async function commit() {
    if (!dirty || stale || previous || !editor) return;
    const text=editor.serialize();
    const file=new Blob([text]);
    if (file.size>maxSize) throw tooLarge();
    const data=await decode(view.source,file,signal);
    editor.validate?.(data);
    signal.throwIfAborted();
    if (stale) return;
    await current.source.save(text);
    signal.throwIfAborted();
    editor.discard();
    view.spot={...view.spot,revision:view.source.revision};
    await show({source:view.source,file,data});
    stale=false;
    view.status(zh("已保存","Saved"));
  }
  async function refresh() {
    if (dirty) return;
    const source=current.source.next();
    const requested=source.latest();
    const file=await source.read(signal);
    if (!source.revision) throw Error(zh("未取得文件版本","Missing file version"));
    if (source.revision===current.source.revision && !current.error) {
      stale=source.latest()!==requested && source.latest()!==source.revision;
      view.status(stale?"":zh("已是最新版本","Up to date"));
      return;
    }
    const next=await parse(source,file,true);
    signal.throwIfAborted();
    if (!current.error) previous={...current,spot:view.spot};
    stale=source.latest()!==requested && source.latest()!==source.revision;
    panel.replaceChildren();
    await show(next);
    if (!previous) return;
    const report=next.error ? el("b",zh("新版无法解析","Cannot parse new version")) : compare(previous.data,next.data);
    const buttons=el("div","",{className:"actions"});
    keep.hidden=!!next.error;
    restore.textContent=binary || next.error || !source.save ?
      zh("下载上一版","Download previous") : zh("撤回整份变更","Restore previous file");
    buttons.append(keep,restore);
    panel.replaceChildren(report,buttons);
  }
  async function undo() {
    if (!previous) return;
    const {file,spot}=previous;
    const {source}=current;
    if (binary || current.error || !source.save)
      return download(stem(source.name)+"-previous."+source.ext,file);
    if (stale || dirty) return;
    const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
    await source.save(text);
    signal.throwIfAborted();
    view.spot={...spot,revision:source.revision};
    const data=previous.data;
    previous=null;
    panel.replaceChildren();
    await show({source,file,data});
    stale=false;
    view.status(zh("已恢复上一版","Previous version restored"));
  }
  view.source.changes?.addEventListener("change",()=>{
    stale=view.source.latest()!==view.source.revision;
    controls();
  },{signal});
  const first=await parse(view.source,initial,false);
  signal.throwIfAborted();
  await show(first);
}
