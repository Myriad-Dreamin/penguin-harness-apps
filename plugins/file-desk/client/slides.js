import { action, download, el, pager, stem, zh } from "./tools.js";
import { review } from "./review.js";
import { parseFile } from "./guard.js";

const number=n=>zh("第 "+n+" 页","Slide "+n);
const notesLabel=()=>zh("讲者备注","Speaker notes");
const label=s=>"#"+s.id+" "+s.name.slice(0,80);
const words=slide=>slide.shapes.map(s=>s.text).filter(Boolean).join("\n");
const short=text=>text.length>60 ? text.slice(0,60)+"…" : text;

// The package's editable model has no paragraphs for tables, groups or
// charts. Read their rendered labels from an inert template; never mount its
// nodes in the Workbench or put image data into a reference.
async function decode(...args) {
  const deck=await parseFile(...args);
  for (const slide of deck.slides) {
    const complex=new Map(slide.shapes.filter(s=>!s.paragraphs).map(s=>[s.id,s]));
    if (!complex.size) continue;
    const template=el("template");
    template.innerHTML=slide.html;
    for (const node of template.content.querySelectorAll(".pptx-shape[data-shape-id]")) {
      const shape=complex.get(node.dataset.shapeId);
      if (!shape) continue;
      shape.text=Array.from(node.querySelectorAll(".slide-prgrph,svg text"),part=>part.textContent.trim()).filter(Boolean).join("\n");
      shape.visuals=Array.from(node.querySelectorAll("img,svg.pptx-chart"),part=>part.getAttribute("src") ?? part.outerHTML);
    }
  }
  return deck;
}

export function slideReference(slide,pick) {
  const anchor="#slide="+slide.number;
  if (pick==="notes") return {anchor:anchor+"&notes",excerpt:slide.notes};
  if (pick) return {anchor:anchor+"&shape="+pick.id,context:pick.name.slice(0,120),excerpt:pick.text};
  return {anchor,excerpt:words(slide)};
}

function script(slides) {
  return slides.map(slide=>[
    number(slide.number)+(slide.hidden?zh("（隐藏）"," (hidden)"):""),
    slide.shapes.find(s=>s.placeholder?.type==="title" || s.name==="Title")?.text || slide.shapes.find(s=>s.text)?.text || "",
    slide.notes || zh("无备注","No notes")
  ].join("\n")).join("\n\n");
}

// Compare in presentation order. PPTX shape IDs are local to ONE slide.
// Rendered HTML is not a stable identity: its SVG class names are randomized.
export function slideChanges(before,after) {
  const rows=[];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for (let i=0;i<Math.max(before.slides.length,after.slides.length);i++) {
    const a=before.slides[i],b=after.slides[i];
    const lines=[];
    if (!a || !b) lines.push(a?zh("删除","Removed"):zh("新增","Added"));
    else {
      if (before.width!==after.width || before.height!==after.height) lines.push(zh("页面尺寸","Slide size"));
      if (a.hidden!==b.hidden) lines.push(b.hidden?zh("已隐藏","Hidden"):zh("已显示","Shown"));
      const old=new Map(a.shapes.map(s=>[s.id,s]));
      for (const s of b.shapes) {
        const from=old.get(s.id);
        old.delete(s.id);
        if (!from) { lines.push("+ "+label(s));continue; }
        const changes=[];
        if (from.text!==s.text) changes.push(short(from.text)+" → "+short(s.text));
        if (!same(from.bounds,s.bounds) || from.rotation!==s.rotation) changes.push(zh("位置或尺寸","Position or size"));
        if (from.name!==s.name || from.kind!==s.kind) changes.push(zh("元素替换或改名","Replaced or renamed"));
        if (from.visuals?.length!==s.visuals?.length || s.visuals?.some((v,j)=>from.visuals[j]!==v))
          changes.push(zh("图片或图表","Picture or chart"));
        if (from.fill!==s.fill || from.geometry!==s.geometry || (s.text===from.text && !same(from.paragraphs,s.paragraphs)))
          changes.push(zh("样式","Style"));
        if (changes.length) lines.push(label(s)+"  "+changes.join("  "));
      }
      for (const s of old.values()) lines.push("− "+label(s));
      if (!lines.length && a.shapes.some((s,j)=>s.id!==b.shapes[j].id)) lines.push(zh("图层顺序","Stacking order"));
      if (a.notes!==b.notes) lines.push(notesLabel()+"  "+short(a.notes)+" → "+short(b.notes));
    }
    if (lines.length) rows.push({page:i+1,text:lines.join("\n")});
  }
  return rows;
}

function report(before,after,go) {
  const rows=slideChanges(before,after);
  const box=el("section","",{className:"delta slide-delta"});
  const count=rows.length+" / "+Math.max(before.slides.length,after.slides.length);
  box.append(el("b",zh("按页码核对元素与备注，"+count+" 页有变动","Objects and notes by page: "+count+" changed")));
  for (const {page,text} of rows) {
    const line=el("div");
    line.append(action(number(page),()=>go(page)),el("span",text));
    box.append(line);
  }
  return box;
}

function render(view,deck,previous,observer) {
  const {tools,source,stage,spot}=view;
  const pages=pager(Math.max(deck.slides.length,previous?.slides.length || 0),draw);
  const zoom=action(zh("放大","Zoom in"),()=>{
    full=!full;
    pair.classList.toggle("original-size",full);
    zoom.textContent=full?zh("适应宽度","Fit width"):zh("放大","Zoom in");
  });
  const search=zh("查找元素或备注","Find objects or notes");
  const input=el("input","",{type:"search",placeholder:search,ariaLabel:search});
  let full=false,pair,last="",index=0,hits=[];
  const find=action(zh("下一处","Find next"),()=>{
    const term=input.value.trim().toLowerCase();
    if (!term) return input.focus();
    if (term!==last) {
      last=term;index=0;hits=[];
      for (const slide of deck.slides) {
        for (const s of slide.shapes) if ((s.name+"\n"+s.text).toLowerCase().includes(term)) hits.push([slide.number,s.id]);
        if (slide.notes.toLowerCase().includes(term)) hits.push([slide.number,"notes"]);
      }
    }
    if (!hits.length) return view.status(zh("未找到","No matches"));
    pages.show(...hits[index%hits.length]);
    view.status((index++%hits.length+1)+" / "+hits.length);
  });
  input.onkeydown=e=>{if(e.key==="Enter" && !e.isComposing) find.click();};
  tools.append(...pages.nodes,zoom,input,find);

  function draw(n,selected) {
    observer.disconnect();
    const slide=deck.slides[n-1],old=previous?.slides[n-1];
    pair=el("div","",{className:"slide-pair"});
    pair.classList.toggle("original-size",full);
    if (old) pair.append(sheet(previous,old,zh("上一版","Previous")));
    if (slide) pair.append(sheet(deck,slide,previous?zh("新版","New"):"",choose));
    stage.scrollTo(0,0);
    if (!slide) {
      view.show(pair);
      view.publish(null);
      view.detail(number(n));
      view.status(zh("新版已删除本页","Slide removed in new version"));
      return;
    }
    const bar=el("div","",{className:"slide-picks"});
    const picker=el("select","",{ariaLabel:zh("引用范围","Reference")});
    picker.append(el("option",zh("整页","Whole slide"),{value:""}));
    for (const s of slide.shapes) picker.append(el("option",label(s)+(s.text?"   "+short(s.text):""),{value:s.id}));
    if (slide.notes) picker.append(el("option",notesLabel(),{value:"notes"}));
    picker.onchange=()=>choose(picker.value);
    bar.append(picker);
    const text=el("p"),title=el("summary"),transcript=el("details","",{className:"transcript"});
    const save=action(zh("导出本页文字","Export slide text"),()=>download(stem(source.name)+"-"+n+".txt",words(slide),"text/plain;charset=utf-8"));
    transcript.append(title,text,save);
    const notes=action(notesLabel(),()=>choose(picker.value==="notes"?"":"notes"));
    if (slide.notes) bar.append(notes);
    function choose(key) {
      const pick=key==="notes" && slide.notes ? "notes" : slide.shapes.find(s=>s.id===key);
      picker.value=pick==="notes"?"notes":pick?.id || "";
      const ref=slideReference(slide,pick);
      for (const hit of pair.querySelectorAll("[data-shape]")) hit.setAttribute("aria-pressed",String(hit.dataset.shape===pick?.id));
      notes.setAttribute("aria-pressed",String(pick==="notes"));
      title.textContent=pick==="notes"?notesLabel():pick?zh("元素文字","Object text"):zh("本页文字","Slide text");
      text.textContent=ref.excerpt;
      save.hidden=!!pick;
      transcript.hidden=!ref.excerpt;
      transcript.open=pick==="notes";
      if (transcript.open) transcript.scrollIntoView({block:"nearest"});
      view.remember({page:n,pick:picker.value,revision:source.revision});
      view.detail(number(n)+"  "+(pick==="notes"?notesLabel():pick?label(pick):zh("点选元素引用","Select an object to cite")));
      view.status(slide.partial?zh("部分内容无法显示","Some content could not be rendered"):slide.hidden?zh("隐藏页","Hidden slide"):"");
      view.publish(()=>{
        const s=window.getSelection();
        const selected=s && !s.isCollapsed && text.contains(s?.anchorNode) && text.contains(s?.focusNode) && s.toString().trim();
        return {...ref,excerpt:selected || ref.excerpt};
      },hasNotes?zh("导出备注","Export notes"):zh("导出提纲","Export outline"),()=>{
        const content=hasNotes?script(deck.slides):deck.slides.map(s=>number(s.number)+"\n"+words(s)).join("\n\n");
        download(stem(source.name)+(hasNotes?"-notes":"-outline")+".txt",content,"text/plain;charset=utf-8");
      });
    }
    view.show(pair,bar,transcript);
    choose(selected);
  }

  function sheet(data,slide,caption,select) {
    const {width,height}=data;
    const box=el("div","",{className:"slide-version"});
    const paper=el("div","",{className:"sheet deck"});
    const frame=el("iframe","",{className:"slide",title:caption+" "+number(slide.number),width,height,tabIndex:-1,inert:true});
    frame.setAttribute("sandbox","");
    const csp="default-src 'none';base-uri 'none';form-action 'none';style-src 'unsafe-inline';img-src data:;font-src data:";
    frame.srcdoc='<!doctype html><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><style>'+
      data.css+' html,body{margin:0;padding:0;overflow:hidden;background:white} .pptxjs .slide{margin:0;border:0}</style><body class="pptxjs">'+slide.html;
    paper.style.width=width+"px";
    paper.style.aspectRatio=width+"/"+height;
    paper.append(frame);
    // Only the current package can be cited. Both drawings stay scriptless.
    for (const s of slide.shapes) {
      if (!s.bounds || !Object.values(s.bounds).every(Number.isFinite)) continue;
      const b=s.bounds;
      const hit=select?action("",()=>select(s.id)):el("span");
      hit.dataset.shape=s.id;
      hit.ariaLabel=hit.title=label(s)+(s.text?"  "+short(s.text):"");
      Object.assign(hit.style,{left:b.x/width*100+"%",top:b.y/height*100+"%",width:b.width/width*100+"%",height:b.height/height*100+"%",transform:"rotate("+s.rotation+"deg)"});
      paper.append(hit);
    }
    if (caption) box.append(el("small",caption));
    box.append(paper);
    observer.observe(paper);
    return box;
  }

  const hasNotes=deck.slides.some(s=>s.notes);
  const n=Number.isInteger(spot.page)?spot.page:1;
  const a=previous?.slides[n-1],b=deck.slides[n-1];
  const match=a?.shapes.find(s=>s.id===spot.pick);
  const follow=a && a.file===b?.file && (spot.pick==="notes" || match && b.shapes.some(s=>s.id===match.id && s.name===match.name && s.kind===match.kind));
  pages.show(n,spot.revision===source.revision || follow ? spot.pick : "");
  return pages.show;
}

export function viewSlides(view,file) {
  const observer=new ResizeObserver(entries=>{
    for (const {target,contentRect} of entries) {
      const frame=target.firstElementChild;
      frame.style.transform="scale("+(contentRect.width/frame.width)+")";
    }
  });
  view.signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
  let go;
  return review(view,file,{
    binary:true,decode,
    render(view,deck,previous) { go=render(view,deck,previous,observer); },
    compare(before,after) { return report(before,after,go); }
  });
}
