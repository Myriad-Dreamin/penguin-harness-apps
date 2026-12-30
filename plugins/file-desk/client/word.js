import { diffArrays } from "diff";
import { action, el, zh } from "./tools.js";

// Numbers refer to the reading view, not XML offsets or page numbers.
export function wordPage(html) {
  const article=el("article","",{className:"word"});
  article.append(DOMPurify.sanitize(html,{
    RETURN_DOM_FRAGMENT:true, ALLOW_DATA_ATTR:false,
    ALLOWED_TAGS:["p","br","h1","h2","h3","h4","h5","h6","ul","ol","li","b","i","em","strong","s","u","sup","sub","table","tr","td","th","thead","tbody","img","blockquote","pre","code","hr"],
    ALLOWED_ATTR:["src","alt","rowspan","colspan"]
  }));
  const rows=[...article.querySelectorAll("p,li,h1,h2,h3,h4,h5,h6,blockquote,pre")];
  rows.forEach((row,i)=>{row.dataset.p=i+1;});
  return {article,rows,text:rows.map(row=>row.textContent.trim())};
}

function place(row) {
  const p=row.dataset.p;
  const name=zh("正文第 "+p+" 段","Body paragraph "+p);
  const cell=row.closest("td,th");
  if (!cell) return name;
  const tr=cell.parentElement;
  const r=tr.rowIndex+1,c=cell.cellIndex+1;
  return name+zh(" · 表格第 "+r+" 行第 "+c+" 格"," · Table row "+r+", cell "+c)+
    (c>1?" · "+tr.cells[0].textContent.trim().slice(0,48):"");
}

export function annotate(view,page) {
  const {article,rows}=page;
  const line=el("div","",{className:"line word-note",hidden:true});
  const label=el("b");
  const hint=zh("批注或修改意见，随引用加入对话","Comment or revision to include in the reference");
  const note=el("textarea","",{rows:1,maxLength:800,placeholder:hint,ariaLabel:hint});
  line.append(label,note);
  view.tools.append(line);
  const revision=view.source.revision;
  const drafts=new Map();
  let active,quote="";
  function remember() {
    const p=Number(active.dataset.p);
    if (note.value) drafts.set(p,note.value); else drafts.delete(p);
    view.remember({revision,p,note:note.value});
  }
  note.oninput=remember;
  function select(row,excerpt="") {
    if (!row) return;
    quote=excerpt;
    if (row===active) return;
    active?.removeAttribute("aria-current");
    active=row;
    const p=Number(row.dataset.p);
    active.setAttribute("aria-current","true");
    line.hidden=false;
    label.textContent=zh("第 "+p+" 段","¶ "+p);
    note.value=drafts.get(p) || "";
    view.detail(place(row));
    remember();
  }
  page.clear=()=>{
    active?.removeAttribute("aria-current");
    active=null;
    line.hidden=true;
    view.detail(zh("点段落写批注","Select a paragraph to comment"));
    view.remember({revision});
  };
  page.jump=index=>{
    select(rows[index]);
    rows[index]?.scrollIntoView({block:"nearest"});
  };
  function highlight(event) {
    const selection=window.getSelection();
    const text=selection?.toString().trim();
    if (text && article.contains(selection.anchorNode) && article.contains(selection.focusNode)) {
      const first=selection.getRangeAt(0).startContainer;
      select((first.nodeType===1?first:first.parentElement).closest("[data-p]"),text);
    } else select(event?.target.closest("[data-p]"));
  }
  article.tabIndex=0;
  article.onclick=article.onkeyup=highlight;
  article.onkeydown=event=>{
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key==="ArrowDown" || event.key==="ArrowUp") {
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
      const index=active?Number(active.dataset.p)-1:0;
      page.jump(active?index+(event.key==="ArrowDown"?1:-1):index);
    }
  };
  const {spot}=view;
  if (revision && spot.revision===revision && Number.isInteger(spot.p) && rows[spot.p-1]) {
    if (typeof spot.note==="string") drafts.set(spot.p,spot.note.slice(0,800));
    page.jump(spot.p-1);
  }
  return {
    highlight,
    reference() {
      if (!active) return view.status(zh("先点选正文段落","Choose a paragraph first"));
      const text=quote || active.innerText.trim();
      const context=[place(active),note.value.trim() && zh("批注：","Comment: ")+note.value.trim()].filter(Boolean).join("\n");
      const limit=2999-context.length;
      const excerpt=text.length<=limit?text:text.slice(0,limit-1)+"…";
      return {anchor:"#p="+active.dataset.p,excerpt:context+"\n"+excerpt};
    }
  };
}

// Match unchanged paragraphs first so an insertion at the top does not turn
// every following paragraph into an apparent replacement.
export function paragraphChanges(before,after) {
  const parts=diffArrays(before,after,{maxEditLength:800,timeout:150});
  if (!parts) return;
  const changes=[];
  let old=0,current=0,group;
  for (const part of parts) {
    if (!part.added && !part.removed) group=null;
    else if (!group) {
      group={old,current,removed:[],added:[]};
      changes.push(group);
    }
    if (part.added) group.added=part.value;
    if (part.removed) group.removed=part.value;
    if (!part.added) old+=part.count;
    if (!part.removed) current+=part.count;
  }
  return changes;
}

export function compareWord(before,after) {
  const changes=paragraphChanges(before.text,after.text);
  const box=el("section","",{className:"delta"});
  if (!changes?.length) {
    box.append(el("b",changes?zh("段落文字未变，未比较版式和图片","Unchanged paragraph text. Layout and images not compared."):
      zh("正文改动过多，未完成逐段对比","Too many edits to compare paragraph by paragraph")));
    return box;
  }
  let index=0;
  const next=action(zh("下处修改","Next change"),()=>show((index+1)%changes.length));
  function show(n) {
    index=n;
    const {old,current,removed,added}=changes[n];
    box.replaceChildren(el("b",zh("正文修订 ","Text changes ")+(n+1)+" / "+changes.length));
    if (changes.length>1) box.append(next);
    if (removed.length) box.append(el("div",zh("原 ","Was ")+"¶"+(old+1)+"  "+removed.join(" · ")));
    if (added.length) {
      box.append(el("div",zh("现 ","Now ")+"¶"+(current+1)+"  "+added.join(" · ")));
      after.jump(current);
    } else {
      after.clear();
      box.append(el("div",zh("已删除","Deleted")));
    }
    box.scrollTop=0;
  }
  show(0);
  return box;
}
