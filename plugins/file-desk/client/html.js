import { action, el, library, zh } from "./tools.js";
import { readText } from "./values.js";
import { review } from "./review.js";

// An ordinal distinguishes repeated controls in one snapshot. Only an ID that
// stays unique and on the same kind of element can follow an edit.
function unique(elements,id) {
  const matches=elements.filter(e=>e.id===id);
  if (matches.length===1) return matches[0];
}
export function address(elements,node) {
  const tag=node.localName;
  if (node.id && node.id.length<=128 && encodeURIComponent(node.id).length<256 && unique(elements,node.id))
    return {tag,id:node.id};
  return {tag,index:elements.filter(e=>e.localName===tag).indexOf(node)+1};
}
export function locate(elements,spot,revision) {
  if (spot.id) {
    const node=unique(elements,spot.id);
    if (node?.localName===spot.tag) return node;
  } else if (revision && revision===spot.revision) {
    return elements.filter(e=>e.localName===spot.tag)[spot.index-1];
  }
}

async function decode(source,file,signal) {
  const [{raw}]=await Promise.all([readText(file),library("purify")]);
  signal.throwIfAborted();
  // Keep the sanitized tree as nodes. Never serialize it back through an HTML sink.
  const root=DOMPurify.sanitize(raw,{
    WHOLE_DOCUMENT:true,RETURN_DOM:true,USE_PROFILES:{html:true},
    FORBID_TAGS:["base","meta","link","template","noscript","form","video","audio","source","track","map","area"],
    FORBID_ATTR:["name","href","srcset","ping","target","action","formaction","autofocus","contenteditable","accesskey","data-desk-pick"]
  });
  if (root.querySelectorAll("*").length>10000)
    throw Error(zh("页面超过 1 万个元素。","More than 10,000 page elements."));
  for (const image of root.querySelectorAll("[src]")) {
    if (image.localName!=="img" || URL.parse(image.getAttribute("src"))?.protocol!=="data:") image.removeAttribute("src");
  }
  for (const input of root.querySelectorAll("input,textarea,select")) {
    input.tabIndex=-1;
    input.readOnly=true;
    input.autocomplete="off";
  }
  const body=root.querySelector("body");
  if (!body || !body.textContent.trim() && !body.childElementCount)
    throw Error(zh("页面没有静态内容，请查看原件。","No static content. Check Original."));
  return {root};
}

const clip=(text,n)=>text.length>n?text.slice(0,n)+"…":text;
function compare(before,after) {
  const report=el("div","",{className:"delta"});
  const a=before.focus, b=after.focus;
  if (!a || !b) {
    report.textContent=a?zh("无法确认原元素，请重新点选。","Element not identified. Select again."):
      zh("页面已更新，请核对新版。","Page updated. Review the new version.");
  } else {
    report.append(el("b",b.label));
    if (a.text!==b.text) {
      const left=clip(a.text,100), right=clip(b.text,100);
      report.append(el("div",left===right?zh("后文已修改。","Later text changed."):left+" → "+right));
    }
    if (a.size!==b.size) report.append(el("div",a.size+" → "+b.size+" px"));
    if (a.text===b.text && a.size===b.size)
      report.append(el("div",zh("所选元素的文字和尺寸未变。","Selected text and size are unchanged.")));
  }
  return report;
}

// The original page and its scripts belong to Files. Here the child gets only
// static nodes under its own stricter policy. Same origin permits inspection,
// never allow-scripts. Even inline CSS cannot load external resources.
const shell='<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; base-uri \'none\'; form-action \'none\'"><body>';

export function viewHTML(view,file) {
  let fit;
  const observer=new ResizeObserver(()=>fit?.());
  observer.observe(view.stage);
  view.signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
  return review(view,file,{decode,compare,async render(view,page) {
    const {stage,source,spot}=view;
    const width=el("select","",{id:"web-width",ariaLabel:zh("预览宽度","Viewport width")});
    for (const [w,title] of [[0,zh("适应宽度","Fit width")],[390,zh("手机","Phone")],
      [768,zh("平板","Tablet")],[1280,zh("桌面","Desktop")]]) {
      width.append(el("option",title+(w?" "+w+" px":""),{value:String(w),selected:w===spot.width}));
    }
    const up=action(zh("选父元素","Parent element"),()=>pick(selected.parentElement));
    up.hidden=true;
    view.tools.append(width,up,el("output",zh("静态预览，不运行脚本或加载外链","Static only. No scripts or external resources.")));
    const panel=el("div","",{className:"web-panel"});
    const frame=el("iframe","",{title:zh("网页元素","Page elements")});
    frame.setAttribute("sandbox","allow-same-origin");
    const ready=new Promise(resolve=>{frame.onload=resolve;});
    frame.srcdoc=shell;
    panel.append(frame);
    view.show(panel);
    await ready;
    view.signal.throwIfAborted();
    const doc=frame.contentDocument;
    for (const attr of page.root.attributes) doc.documentElement.setAttribute(attr.name,attr.value);
    for (const style of page.root.querySelectorAll("head style")) doc.head.append(doc.importNode(style,true));
    doc.body.replaceWith(doc.importNode(page.root.querySelector("body"),true));
    const ink=el("style",'*{cursor:crosshair!important;animation:none!important;transition:none!important}'+
      '[data-desk-pick]{outline:3px solid Highlight!important;outline-offset:-3px!important}');
    doc.head.append(ink);
    const elements=Array.from(doc.querySelectorAll("*"));
    let selected;
    fit=()=>{
      if (!frame.isConnected || !stage.clientWidth) return;
      const pixels=Number(width.value) || stage.clientWidth;
      const scale=Math.min(1,stage.clientWidth/pixels);
      const changed=frame.width!==String(pixels);
      frame.width=pixels;
      frame.height=Math.ceil(stage.clientHeight/scale);
      frame.style.left=Math.max(0,(stage.clientWidth-pixels)/2)+"px";
      frame.style.transform="scale("+scale+")";
      if (changed && selected) pick(selected);
    };
    function pick(node) {
      selected?.removeAttribute("data-desk-pick");
      selected=node?.getClientRects().length ? node : null;
      up.hidden=!selected || selected===doc.body;
      const place={width:Number(width.value),revision:source.revision};
      view.status("");
      if (!selected) {
        page.focus=null;
        view.remember(place);
        view.publish(null);
        return view.detail(zh("点选页面元素，即可引用。","Select a page element to cite it."));
      }
      const key=address(elements,selected);
      const anchor=key.id?"#"+encodeURIComponent(key.id):"#element="+key.tag+":"+key.index;
      const label=key.id?key.tag+"#"+CSS.escape(key.id):"(//"+key.tag+")["+key.index+"]";
      const text=(selected.innerText || selected.alt || selected.ariaLabel || "").trim();
      const box=selected.getBoundingClientRect();
      const size=Math.round(box.width)+"×"+Math.round(box.height);
      const viewport=" · "+frame.width+" px";
      page.focus={label,text,size};
      selected.setAttribute("data-desk-pick","");
      view.remember({...place,...key});
      view.detail(clip(label,30)+viewport+(text?"  "+clip(text,36):""));
      view.publish(()=>({anchor,context:label+viewport,excerpt:clip(text,1500)}));
    }
    width.onchange=()=>{
      fit();
      view.remember({...view.spot,width:Number(width.value)});
    };
    doc.addEventListener("pointerdown",event=>event.preventDefault(),true);
    doc.addEventListener("click",event=>{
      event.preventDefault();
      if (doc.body.contains(event.target)) pick(event.target);
    },true);
    fit();
    pick(locate(elements,spot,source.revision));
    selected?.scrollIntoView({block:"nearest"});
  }});
}
