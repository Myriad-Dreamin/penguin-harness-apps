import { action, byId, el, zh } from "./tools.js";
import { delimited } from "./sheet.js";
import { maxSize, tooLarge } from "./source.js";
import { compareTables } from "./table-keys.js";
import { viewTable } from "./tables.js";

function comparison(delta) {
  const {changed,moved,added,removed,keyed,examples}=delta;
  const summary=[
    !keyed && zh("按位置对比","By position"),
    changed && changed+zh(" 格修改"," cells edited"),
    moved && moved+zh(" 行移动"," rows moved"),
    added && "+"+added+zh(" 行"," rows"),
    removed && "−"+removed+zh(" 行"," rows"),
    !changed && !added && !removed && !moved && zh("单元格值相同","Same cell values")
  ].filter(Boolean).join(" · ");
  const box=el("section","",{className:"delta"});
  box.append(el("b",summary));
  for (const parts of examples) box.append(el("div",parts.join(" ")));
  return box;
}

// One editable document, one explicit comparison. No timer, implicit re-read,
// or backup on disk. A restore has the same version precondition as an edit.
export function viewCsv(view,bytes) {
  view.trackVersion=true;
  if (!view.source.save) return viewTable(view,bytes);
  const {stage,tools,signal}=view;
  const check=action("",()=>run(review));
  check.id="check";
  const save=view.saveButton=action(zh("保存","Save"),()=>run(commit));
  save.id="save";
  const discard=action(zh("放弃草稿","Discard draft"),()=>{
    editor.discard();
    editor.table.changes.clear();
    show(editor.table);
  });
  const keep=action(zh("保留新版","Keep new"),()=>{
    previous=null;
    delta.replaceChildren();
    view.status(zh("已保留新版","Kept new version"));
    controls();
  });
  const restore=action(zh("撤回整份变更","Restore previous file"),()=>run(undo));
  restore.id="restore";
  const delta=el("div","",{id:"comparison"});
  stage.before(delta);
  let editor,dirty=false,stale=false,previous=null;
  view.editor=edit=>{editor=edit;};
  view.changed=count=>{dirty=count!==0;controls();};
  function controls() {
    check.textContent=stale?zh("有更新 · 对比","Changed · Review"):zh("检查更新","Check for changes");
    check.classList.toggle("action",stale);
    check.hidden=!!previous && !stale;
    check.disabled=dirty || !!view.saving;
    save.hidden=discard.hidden=!dirty;
    save.disabled=restore.disabled=!!view.saving || stale;
    discard.disabled=keep.disabled=!!view.saving;
    for (const id of ["quote","cite"]) byId(id).disabled=stale || dirty || !!view.saving;
    editor?.lock(!!view.saving || !!previous || (stale && !dirty));
    if (stale && dirty) view.status(zh("原件已变。先另存副本，再放弃草稿对比。","File changed. Save a copy before discarding this draft."));
  }
  function show(parsed) {
    tools.replaceChildren();
    dirty=false;
    viewTable(view,null,null,parsed);
    tools.querySelector(".line").before(check,discard,save);
    controls();
  }
  async function run(operation) {
    if (view.saving) return;
    view.saving=true;
    controls();
    try { await operation(); }
    catch(error) {
      if (signal.aborted) return;
      if(error.status===409) {
        stale=true;
        view.status(zh("原件又变了，未覆盖。请重新对比。","Changed again. Nothing overwritten. Review again."));
      } else view.status(String(error.message||error).slice(0,160));
    } finally { view.saving=false;controls(); }
  }
  async function commit() {
    if (!dirty || stale) return;
    await view.source.save(editor.serialize());
    signal.throwIfAborted();
    editor.accepted();
    dirty=false;
    previous=null;
    delta.replaceChildren();
    view.status(zh("已保存","Saved"));
  }
  async function review() {
    const next=view.source.next();
    const blob=await next.read(signal);
    if (blob.size>maxSize) throw tooLarge();
    if (!next.revision) throw Error(zh("未取得文件版本","Missing file version"));
    if (next.revision===view.source.revision) {
      stale=false;
      view.status(zh("已是最新版本","Up to date"));
      return;
    }
    const after=delimited(new Uint8Array(await blob.arrayBuffer()),next.ext);
    signal.throwIfAborted();
    const report=comparison(compareTables(editor.table,after));
    previous={text:editor.serialize(),spot:view.spot};
    view.source=next;
    stale=false;
    show(after);
    const buttons=el("div","",{className:"actions"});
    buttons.append(keep,restore);
    delta.replaceChildren(report,buttons);
  }
  async function undo() {
    if (!previous || stale || dirty) return;
    await view.source.save(previous.text);
    signal.throwIfAborted();
    view.spot={...previous.spot,revision:view.source.revision};
    show(delimited(new TextEncoder().encode(previous.text),view.source.ext));
    previous=null;
    delta.replaceChildren();
    view.status(zh("已恢复上一版","Previous version restored"));
  }
  view.source.changes?.addEventListener("change",()=>{
    stale=view.source.latest()!==view.source.revision;
    controls();
  },{signal});
  show(delimited(bytes,view.source.ext));
}
