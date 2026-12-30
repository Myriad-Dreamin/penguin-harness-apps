import { action,el,zh,download,stem,library,pager } from "./tools.js";
import { checkArchive } from "./archive.js";
import { png } from "./media.js";
import { pageText, preparePage } from "./pdf.js";

function selection(node) {
  const s = window.getSelection();
  return !s?.isCollapsed && node.contains(s?.anchorNode) && node.contains(s?.focusNode) ? s.toString().trim() : "";
}
function findText(node,term,current) {
  if (!term) return;
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
  const matches=[];
  for (let t=walker.nextNode();t;t=walker.nextNode()) {
    const text=t.textContent.toLowerCase();
    for (let i=text.indexOf(term);i>=0 && matches.length<2000;i=text.indexOf(term,i+term.length)) matches.push([t,i]);
  }
  if (!matches.length) return;
  const pos=current%matches.length;
  const [text,i]=matches[pos];
  const range=new Range();
  range.setStart(text,i);
  range.setEnd(text,i+term.length);
  const s=window.getSelection();
  s.removeAllRanges();
  s.addRange(range);
  text.parentElement.scrollIntoView({block:"center"});
  return {pos,count:matches.length};
}
function searchBox(tools,run) {
  const input=el("input","",{type:"search",placeholder:zh("查找正文","Find text"),ariaLabel:zh("查找正文","Find text")});
  let prev="",current=0;
  async function find() {
    const term=input.value.trim().toLowerCase();
    if (!term) return input.focus();
    if (prev!==term) { prev=term;current=0; }
    button.disabled=true;
    try { await run(term,current++); } finally { button.disabled=false; }
  }
  const button=action(zh("下一处","Find next"),find);
  input.onkeydown=e=>{if(e.key==="Enter") button.click();};
  tools.append(input,button);
}
import { readWord } from "./word-reader.js";
import { wordPage, annotate, compareWord } from "./word.js";
import { review } from "./review.js";
import { parseFile } from "./guard.js";

export async function viewWord(view,file) {
  await library("purify");
  view.signal.throwIfAborted();
  if (file instanceof Blob) {
    return review(view,file,{binary:true,render,compare:compareWord,
      decode:async (...args)=>wordPage(await parseFile(...args))});
  }
  // Standalone Desk has no worker or versioned Files source.
  await library("mammoth");
  const html=await readWord(file);
  view.signal.throwIfAborted();
  render(view,wordPage(html));

  function render(view,page) {
    const {article,rows}=page;
    searchBox(view.tools,(term,current)=>{
      const result=findText(article,term,current);
      if (result) annotation.highlight();
      view.status(result ? (result.pos+1)+" / "+result.count : zh("未找到","No matches"));
    });
    view.show(article);
    view.detail(zh("正文视图 · 点段落写批注","Reading view · Select a paragraph to comment"));
    view.status(rows.length+zh(" 段"," paragraphs"));
    const annotation=annotate(view,page);
    view.publish(annotation.reference,zh("导出正文","Export text"),
      ()=>download(stem(view.source.name)+".txt",article.innerText,"text/plain;charset=utf-8"));
  }
}

async function pdf(bytes,signal) {
  await library("pdf.worker");
  await library("pdf");
  signal.throwIfAborted();
  const task=pdfjsLib.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:true,useWorkerFetch:false,disableAutoFetch:true});
  signal.addEventListener("abort",()=>task.destroy().catch(()=>{}),{once:true});
  const pdf=await task.promise;
  let rendering, cached;
  // The page drawing and the search transcript share a single extraction.
  function read(n) {
    if (cached?.n!==n) {
      const data=pdf.getPage(n).then(page=>page.getTextContent()).then(pageText);
      cached={n,data};
    }
    return cached.data;
  }
  return {
    pages:pdf.numPages,
    async text(n) { return (await read(n)).words; },
    async draw(n) {
      rendering?.cancel();
      const [page,content]=await Promise.all([pdf.getPage(n),read(n)]);
      signal.throwIfAborted();
      const {width,height}=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(2.4,1900/width,2600/height)});
      const canvas=el("canvas","",{className:"sheet",width:Math.ceil(viewport.width),height:Math.ceil(viewport.height)});
      rendering=page.render({canvas,viewport});
      await rendering.promise;
      if (document.body.classList.contains("preview")) {
        canvas.activate=await preparePage(n,canvas,content,viewport);
      }
      return canvas;
    }
  };
}

async function slides(bytes,signal) {
  checkArchive(bytes);
  await library("pptx");
  signal.throwIfAborted();
  const {slides,css,width,height}=await PPTX.renderToHtml(bytes.buffer);
  if (!slides?.length) throw Error(zh("未找到幻灯片。","No slides found."));
  return {
    pages:slides.length,
    text(n) {
      const t=el("template");
      t.innerHTML=slides[n-1].html;
      for(const e of t.content.querySelectorAll("style,script")) e.remove();
      for(const e of t.content.querySelectorAll("p,div,li,tr")) e.append("\n");
      return t.content.textContent.split("\n").map(t=>t.replace(/\s+/g," ").trim()).filter(Boolean).join("\n");
    },
    draw(n) {
      // Render generated layout, never document code. Deny scripts, navigation and remote resources.
      const wrap=el("div","",{className:"sheet deck"});
      const frame=el("iframe","",{className:"slide",title:zh("幻灯片 ","Slide ")+n,tabIndex:-1});
      frame.setAttribute("sandbox","");
      frame.width=width; frame.height=height;
      wrap.style.width=width+"px";
      wrap.style.aspectRatio=width+"/"+height;
      const csp="default-src 'none';base-uri 'none';form-action 'none';style-src 'unsafe-inline';img-src data: blob:;font-src data: blob:";
      frame.srcdoc='<!doctype html><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><style>'+
        PPTX.BASE_CSS+css+' html,body{margin:0;padding:0;overflow:hidden;background:white} .pptxjs .slide{margin:0;border:0}</style><body class="pptxjs">'+slides[n-1].html;
      wrap.append(frame);
      const observer=new ResizeObserver(()=>{frame.style.transform="scale("+(wrap.clientWidth/width)+")";});
      observer.observe(wrap);
      wrap.dispose=()=>observer.disconnect();
      return wrap;
    }
  };
}
export function viewDocument(view,bytes) {
  if (view.source.ext==="docx") return viewWord(view,bytes);
  return view.source.ext==="pdf" ? viewPDF(view,bytes) : viewSlides(view,bytes);
}

export async function viewPDF(view,bytes) {
  return paged(view,await pdf(bytes,view.signal),true);
}
export async function viewSlides(view,bytes) {
  return paged(view,await slides(bytes,view.signal),false);
}
function paged(view,doc,isPDF) {
  const {source,signal,tools}=view;
  signal.throwIfAborted();
  const text=el("p"), transcript=el("details","",{className:"transcript"});
  transcript.append(el("summary",zh("本页文字","Page text")),text);
  let node,nonce=0,full=false;
  const mode=isPDF?"fit-page":"zoom";
  const alternate=isPDF?zh("整页","Fit page"):zh("放大","Zoom in");
  const zoom=action(alternate,()=>{
    full=!full;
    node?.classList.toggle(mode,full);
    zoom.textContent=full?zh("适应宽度","Fit width"):alternate;
  });
  const pages=pager(doc.pages,draw);
  tools.append(...pages.nodes,zoom);
  signal.addEventListener("abort",()=>node?.dispose?.(),{once:true});
  async function draw(n,term) {
    const token=++nonce;
    view.status(zh("加载中…","Loading…"));
    view.publish(null);
    if (isPDF) node?.dispose?.();
    try {
      const [page,words]=await Promise.all([doc.draw(n),doc.text(n)]);
      if (token!==nonce || signal.aborted) {page.dispose?.();return;}
      node?.dispose?.();
      node=page;
      node.classList.toggle(mode,full);
      text.textContent=words;
      transcript.hidden=!words;
      view.show(node,transcript);
      view.stage.scrollTo(0,0);
      if (isPDF && node.activate) return node.activate(view,text,term);
      view.remember({page:n});
      view.publish(()=>({anchor:(isPDF?"#page=":"#slide=")+n,excerpt:selection(text) || words.slice(0,1000)}),
        isPDF ? zh("导出本页","Save page") : zh("导出本页文字","Export text"),()=>{
          const name=stem(source.name)+"-"+n;
          if (isPDF) png(node,name);
          else download(name+".txt",words,"text/plain;charset=utf-8");
        });
      view.detail(words ? zh("可展开本页文字选段引用","Expand page text to quote a passage") : zh("按页码引用","Cite this page"));
      view.status((isPDF?"PDF":"PPTX")+" · "+n+" / "+doc.pages);
      if (term) {
        transcript.open=true;
        findText(text,term,0);
      }
    } catch (err) {
      if (token!==nonce || signal.aborted) return;
      view.status("");
      view.warn(err.message || zh("本页无法显示","Cannot display this page"));
    }
  }
  searchBox(tools,async(term,index)=>{
    if (isPDF && index && node?.findNext?.(term)) return;
    let n=pages.page;
    const token=nonce;
    try{
      for (let i=0;i<doc.pages;i++) {
        if (i!==0 || index!==0) n=n%doc.pages+1;
        const words=await doc.text(n);
        if (signal.aborted || token!==nonce) return;
        if (words.toLowerCase().includes(term)) { pages.show(n,term);return; }
        view.status(zh("正在查找… ","Searching… ")+(i+1)+" / "+doc.pages);
      }
      view.status(zh("未找到","No matches"));
    } catch { if (!signal.aborted) view.status(zh("查找中断","Search stopped")); }
  });
  pages.show(Number.isInteger(view.spot.page) ? view.spot.page : 1);
}
