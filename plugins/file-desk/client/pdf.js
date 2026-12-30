import { el, zh, stem, download } from "./tools.js";
import { png } from "./media.js";

// PDF.js splits text at font and positioning changes. Only its explicit spaces
// and line breaks belong in a quotation. Offsets match DOM Range (UTF-16).
export function pageText(content) {
  const starts=[];
  let words="";
  for (const item of content.items) {
    if (item.str===undefined) continue;
    starts.push(words.length);
    words+=item.str+(item.hasEOL?"\n":"");
    if (words.length>300000 || starts.length>20000) return {words:"",limited:true};
  }
  return {content,starts,words};
}

// Each PDF.js span (like the plain transcript) owns one text node. A Range
// can end on either side of that child: element offsets count children.
export function pageRange(range,spans,starts) {
  function offset(node,at) {
    const text=node.nodeType===3;
    const span=text ? node.parentElement : node;
    const i=spans.indexOf(span);
    if (i<0) return;
    return starts[i]+(text || at===0 ? at : span.textContent.length);
  }
  return [offset(range.startContainer,range.startOffset),offset(range.endContainer,range.endOffset)];
}

export function passage(page,words,start,end) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start<0 || end<=start || end>words.length) return;
  const excerpt=words.slice(start,end);
  if (!excerpt.trim()) return;
  const first=Array.from(words.slice(0,start)).length+1;
  const range=first+"–"+(first+Array.from(excerpt).length-1);
  return {anchor:"#page="+page,context:zh("页内字符 ","Page characters ")+range,excerpt};
}

export async function preparePage(n,canvas,{content,starts,words,limited},viewport) {
  const layer=el("div","",{className:"pdf-text"});
  let spans=[];
  if (words.trim()) {
    try {
      const text=new pdfjsLib.TextLayer({textContentSource:content,container:layer,viewport});
      await text.render();
      spans=text.textDivs;
    } catch { /* Keep the accessible transcript even if the overlay cannot be laid out. */ }
  }
  return (view,transcript,term)=>{
    const {source,spot}=view;
    const name=stem(source.name)+"-"+n;
    const surface=el("div","",{className:"pdf-ink"});
    const resize=()=>{
      Object.assign(surface.style,{left:canvas.offsetLeft+"px",top:canvas.offsetTop+"px",
        width:canvas.clientWidth+"px",height:canvas.clientHeight+"px"});
      layer.style.setProperty("--total-scale-factor",canvas.clientWidth*viewport.scale*viewport.userUnit/viewport.width);
    };
    const observer=new ResizeObserver(resize);
    if (spans.length) {
      surface.append(layer);
      canvas.after(surface);
      observer.observe(canvas);
      observer.observe(view.stage);
      resize();
    }
    const hint=spans.length ? zh("直接选取原文摘录","Select text on the page") :
      limited ? zh("本页文字过多，仅可按页引用","Too much text. Cite the page instead.") :
      words.trim() ? zh("展开本页文字选取原文","Select a passage in Page text") : zh("本页无文字层，按页引用","No text layer. Cite this page.");
    function show(start,end,selected=false) {
      const ref=passage(n,words,start,end);
      if (!ref) {
        view.remember({page:n});
        if (selected) {
          view.detail(zh("请在同一处正文内重新选取","Select within the page or its transcript"));
          view.publish(null);
          return;
        }
        view.detail(hint);
        view.publish(()=>({anchor:"#page="+n,excerpt:words.slice(0,1000)}),
          zh("导出本页","Save page"),()=>png(canvas,name));
        return;
      }
      if (source.revision) view.remember({page:n,revision:source.revision,start,end});
      const body=ref.context+"\n"+ref.excerpt;
      const fits=body.length<=3000;
      view.detail(fits ? ref.context : zh("选文过长，请缩短或导出摘录","Select less text or export the passage"));
      view.publish(fits ? ()=>ref : null,zh("导出摘录","Export passage"),
        ()=>download(name+".txt","@"+source.path+ref.anchor+"\n"+body,"text/plain;charset=utf-8"));
    }
    function selected() {
      const sel=window.getSelection();
      if (!sel?.rangeCount) return;
      const range=sel.getRangeAt(0);
      if (!view.stage.contains(range.startContainer) && !view.stage.contains(range.endContainer)) return;
      if (range.collapsed) return show();
      const [start,end]=transcript.contains(range.startContainer)
        ? pageRange(range,[transcript],[0]) : pageRange(range,spans,starts);
      show(start,end,true);
    }
    function select(start,end) {
      if (!passage(n,words,start,end)) return;
      const range=new Range();
      const a=spans.findIndex((span,i)=>starts[i]+span.textContent.length>start);
      const b=spans.findLastIndex((span,i)=>starts[i]<end && span.firstChild);
      if (a>=0 && b>=a && starts[a]<=start && end<=starts[b]+spans[b].textContent.length) {
        range.setStart(spans[a].firstChild,start-starts[a]);
        range.setEnd(spans[b].firstChild,end-starts[b]);
      } else {
        transcript.parentElement.open=true;
        range.setStart(transcript.firstChild,start);
        range.setEnd(transcript.firstChild,end);
      }
      const selection=window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      range.startContainer.parentElement.scrollIntoView({block:"center"});
      show(start,end);
      return true;
    }
    let next=0;
    canvas.findNext=term=>{
      const start=words.toLowerCase().indexOf(term,next);
      if (start<0) return false;
      next=start+term.length;
      return select(start,next);
    };
    document.addEventListener("selectionchange",selected);
    canvas.dispose=()=>{
      observer.disconnect();
      document.removeEventListener("selectionchange",selected);
      canvas.findNext=null;
    };
    view.status("PDF "+n);
    if (term && canvas.findNext(term)) return;
    if (!term && source.revision && spot.page===n && spot.revision===source.revision && select(spot.start,spot.end)) return;
    show();
  };
}
