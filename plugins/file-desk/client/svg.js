import { action, download, el, stem, zh } from "./tools.js";
import { localEdits, review } from "./review.js";

const mime="image/svg+xml";
const shapes=new Set(["circle","ellipse","line","path","polygon","polyline","rect","text"]);
const attributes=new Set([
  "xmlns","id","version","role","aria-label","viewBox","preserveAspectRatio","transform",
  "x","y","dx","dy","width","height","rx","ry","cx","cy","r","d","points","x1","x2","y1","y2",
  "fill","fill-rule","fill-opacity","color","stroke","stroke-width","stroke-linecap","stroke-linejoin",
  "stroke-opacity","stroke-dasharray","stroke-dashoffset","stroke-miterlimit","opacity","vector-effect",
  "font-family","font-weight","font-style","font-size","text-anchor","dominant-baseline","letter-spacing"
]);

// The browser parses colours, not paint servers, CSS declarations or links.
// Invalid canvas paints leave the old colour in place.
function solid(ctx,value) {
  ctx.fillStyle="black";
  ctx.fillStyle=value;
  const color=ctx.fillStyle;
  ctx.fillStyle="white";
  ctx.fillStyle=value;
  return color===ctx.fillStyle ? color : null;
}

export function pngSizes(width,height) {
  return [0.5,1,2,3].map(scale=>[Math.round(width*scale),Math.round(height*scale)])
    .filter(([w,h])=>w>0 && h>0 && Math.max(w,h)<=8192 && w*h<=16777216);
}

async function decode(source,file,signal) {
  if (file.size>524288) throw Error(zh("SVG 请控制在 512 KiB 以内。","Use an SVG up to 512 KiB."));
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
  signal.throwIfAborted();
  const unsupported=Error(zh("仅支持静态 SVG 图形、纯色和文字。请移除样式表、链接和嵌入资源。",
    "Use static SVG shapes, solid paints and text. Remove stylesheets, links and embedded resources."));
  if (raw.includes("<!DOCTYPE") || raw.includes("<?xml-stylesheet")) throw unsupported;
  const doc=new DOMParser().parseFromString(raw,mime);
  if (doc.createTreeWalker(doc,NodeFilter.SHOW_PROCESSING_INSTRUCTION).nextNode()) throw unsupported;
  const root=doc.documentElement;
  if (root.tagName!=="svg" || doc.querySelector("parsererror")) throw Error(zh("请检查 SVG 格式。","Check the SVG syntax."));
  const nodes=[...doc.querySelectorAll("*")];
  const limit=Error(zh("图形过于复杂或画布尺寸无效。","Artwork too complex or invalid canvas size."));
  if (nodes.length>2048) throw limit;
  const ctx=el("canvas").getContext("2d");
  const layers=[];
  const ids=new Set();
  // Check the entire detached document before cloning anything into the preview.
  for (const [i,node] of nodes.entries()) {
    const tag=node.tagName;
    if (node.namespaceURI!=="http://www.w3.org/2000/svg" ||
        (node!==root && !shapes.has(tag) && !["g","title","desc"].includes(tag)) ||
        (node.children.length && !["svg","g"].includes(tag))) throw unsupported;
    let depth=0;
    for (let p=node.parentElement;p;p=p.parentElement) if (++depth>32) throw limit;
    for (const {name,value} of node.attributes) {
      if (!attributes.has(name)) throw unsupported;
      if (["fill","stroke","color"].includes(name) && value!=="none" && !solid(ctx,value)) throw unsupported;
    }
    if (node.id && ids.has(node.id)) throw Error(zh("请先修正重复的元素 ID。","Fix duplicate element IDs first."));
    if (node.id) ids.add(node.id);
    if (node.id.length>128 || (tag==="text" && node.textContent.length>4096)) throw limit;
    if (shapes.has(tag)) layers.push({id:node.id,tag,index:i});
  }
  if (!layers.length) throw unsupported;
  const box=root.viewBox.baseVal;
  if (root.hasAttribute("viewBox") && !(box.width>0 && box.height>0)) throw limit;
  const dimension=key=>{
    if (!root.hasAttribute(key)) return;
    const length=root[key].baseVal;
    if (![SVGLength.SVG_LENGTHTYPE_NUMBER,SVGLength.SVG_LENGTHTYPE_PX].includes(length.unitType)) throw limit;
    return length.value;
  };
  const w=dimension("width"), h=dimension("height");
  const width=w ?? (h==null ? box.width : h*box.width/box.height);
  const height=h ?? (w==null ? box.height : w*box.height/box.width);
  if (!pngSizes(width,height).length || width>8192 || height>8192) throw limit;
  return {root,layers,nodes,width,height};
}

// A changed revision may reorder the artwork. An ordinal alone is never a cross-version key.
export function findLayer(layers,spot,revision) {
  return layers.findIndex(l=>l.tag===spot.tag &&
    (spot.revision===revision ? l.index===spot.index : !!spot.id && l.id===spot.id));
}

function changes(a,b) {
  const report=el("section","",{className:"delta"});
  const old=new Map(a.nodes.filter(n=>n.id).map(n=>[n.id,n]));
  for (const node of b.nodes) {
    const before=old.get(node.id);
    if (!before || before.tagName!==node.tagName) continue;
    function show(key,x,y) {
      if (x===y || report.children.length>=4) return;
      const line=el("div");
      line.append(el("b","#"+node.id+" "+key+" "), (x??"–").slice(0,70)+" → "+(y??"–").slice(0,70));
      report.append(line);
    }
    if (node.tagName==="text") show("",before.textContent,node.textContent);
    for (const key of new Set([...before.getAttributeNames(),...node.getAttributeNames()]))
      show(key,before.getAttribute(key),node.getAttribute(key));
  }
  if (!report.children.length) report.textContent=a.width+" × "+a.height+" → "+b.width+" × "+b.height;
  return report;
}

function frame(doc,label) {
  const card=el("div","",{className:"svg-card"});
  const viewport=el("div","",{className:"svg-viewport"});
  const paper=el("div","",{className:"svg-paper"});
  paper.style.setProperty("--ratio",doc.width/doc.height);
  const shadow=paper.attachShadow({mode:"open"});
  const root=document.importNode(doc.root,true);
  if (!root.hasAttribute("viewBox")) root.setAttribute("viewBox","0 0 "+doc.width+" "+doc.height);
  shadow.append(el("style",`
    :host { font:16px serif; color:black; color-scheme:light }
    svg { display:block; width:100%; height:100%; overflow:hidden }
    [data-picked] { outline:2px dashed var(--teal); outline-offset:2px }
  `),root);
  viewport.append(paper);
  card.append(el("b",label),viewport);
  return {card,root,nodes:[root,...root.querySelectorAll("*")]};
}

async function raster(root,width,height,name) {
  const image=new Image();
  const copy=root.cloneNode(true);
  copy.setAttribute("width",width);
  copy.setAttribute("height",height);
  const file=new Blob([new XMLSerializer().serializeToString(copy)],{type:mime});
  image.src=URL.createObjectURL(file);
  try {
    await image.decode();
    const canvas=el("canvas","",{width,height});
    canvas.getContext("2d").drawImage(image,0,0);
    const png=await new Promise(resolve=>canvas.toBlob(resolve));
    if (!png) throw Error();
    download(name+"-"+width+"x"+height+".png",png);
  } finally { URL.revokeObjectURL(image.src); }
}

function render(view,doc,previous) {
  const {source,tools}=view;
  const name=stem(source.name);
  const board=el("div","",{className:"svg-boards"});
  const current=frame(doc,zh("新版","After"));
  if (previous) board.append(frame(previous,zh("旧版","Before")).card);
  board.append(current.card);
  view.show(board);
  const list=el("select","",{id:"layer",ariaLabel:zh("图形或文字","Shape or text")});
  list.add(new Option(zh("选择图形或文字","Select artwork"),"-1"));
  const sizes=pngSizes(doc.width,doc.height);
  const size=el("select","",{id:"png-size",ariaLabel:zh("PNG 尺寸","PNG size")});
  sizes.forEach(([w,h],i)=>size.add(new Option(w+" × "+h,i,false,w===Math.round(doc.width) && h===Math.round(doc.height))));
  const png=action(zh("导出 PNG","Export PNG"),async()=>{
    png.disabled=true;
    try { await raster(current.root,...sizes[size.selectedIndex],name); }
    catch { view.warn(zh("PNG 导出失败，请试用较小的尺寸。","PNG export failed. Try a smaller size.")); }
    finally { png.disabled=false; }
  });
  const line=el("div","",{className:"line svg-edit",hidden:true});
  const field=el("textarea","",{rows:1,maxLength:4096,ariaLabel:zh("文字","Text")});
  const paint=el("select","",{ariaLabel:zh("颜色用途","Paint")});
  paint.add(new Option(zh("填充","Fill"),"fill"));
  paint.add(new Option(zh("描边","Stroke"),"stroke"));
  const picker=el("input","",{type:"color",ariaLabel:zh("颜色","Colour")});
  const code=el("output");
  line.append(field,paint,picker,code);
  tools.append(list,size,png,line);
  const edits=new Map();
  function apply(node,patch) {
    if (patch.text!=null) node.textContent=patch.text;
    for (const key of ["fill","stroke"]) if (patch[key]) node.setAttribute(key,patch[key]);
  }
  function serialize() {
    const root=doc.root.cloneNode(true);
    const nodes=[root,...root.querySelectorAll("*")];
    for (const [index,patch] of edits) apply(nodes[index],patch);
    return new XMLSerializer().serializeToString(root);
  }
  const copy=()=>download(name+"-edit.svg",serialize(),mime);
  const draft=localEdits(view,copy);
  const ctx=el("canvas").getContext("2d");
  let selected, locked;
  if (source.save) for (const pair of draft.edits) {
    if (!Array.isArray(pair)) continue;
    const [index,patch]=pair;
    const layer=doc.layers.find(l=>l.index===index);
    if (!layer || !patch || (patch.text!=null && (layer.tag!=="text" || typeof patch.text!=="string" || patch.text.length>4096))) continue;
    if (["fill","stroke"].some(key=>patch[key]!=null && (typeof patch[key]!=="string" || !solid(ctx,patch[key])))) continue;
    apply(current.nodes[index],patch);
    edits.set(index,patch);
  }
  view.editor({serialize,discard:draft.discard,lock(value){
    locked=value;
    picker.disabled=field.disabled=locked || !source.save;
    if (!value && board.children.length>1) board.firstChild.remove();
  }});
  const nodeAt=i=>current.nodes[doc.layers[i].index];
  function title(i) {
    const node=nodeAt(i);
    list.options[i+1].textContent=(node.id?"#"+node.id:node.tagName+" "+(doc.layers[i].index+1))+
      (node.tagName==="text"?"  "+node.textContent.slice(0,38):"");
  }
  doc.layers.forEach((layer,i)=>{list.add(new Option("",i));title(i);});
  function swatch() {
    const value=getComputedStyle(selected)[paint.value];
    const color=solid(ctx,value);
    code.value=color || value;
    picker.value=color?.startsWith("#")?color:"#000000";
  }
  function select(i) {
    selected?.removeAttribute("data-picked");
    list.value=String(i);
    const layer=doc.layers[i];
    line.hidden=!layer;
    selected=layer && nodeAt(i);
    if (!selected) {
      view.detail(Math.round(doc.width)+" × "+Math.round(doc.height)+" px");
      view.remember({revision:source.revision});
      view.publish(null,zh("导出 SVG","Export SVG"),copy);
      return;
    }
    selected.setAttribute("data-picked","");
    const style=getComputedStyle(selected);
    field.hidden=layer.tag!=="text";
    field.value=selected.textContent;
    paint.value=style.fill==="none" || layer.tag==="line" ? "stroke":"fill";
    swatch();
    const info=field.hidden ? layer.tag : style.fontFamily+" "+style.fontSize+" / "+style.fontWeight;
    view.detail(info);
    view.remember({...layer,revision:source.revision});
    const id=encodeURIComponent(layer.id);
    const anchor=id && id.length<255?"#"+id:"#element="+(layer.index+1);
    view.publish(()=>({anchor,context:info,excerpt:new XMLSerializer().serializeToString(doc.nodes[layer.index])}),
      zh("导出 SVG","Export SVG"),copy);
  }
  function edit(key,value) {
    if (!selected || !source.save || locked) return;
    const i=Number(list.value);
    const {index}=doc.layers[i];
    const before=doc.nodes[index];
    const patch=edits.get(index) || {};
    apply(selected,{[key]:value});
    if (value===(key==="text"?before.textContent:before.getAttribute(key))) delete patch[key];
    else patch[key]=value;
    if (Object.keys(patch).length) edits.set(index,patch);
    else edits.delete(index);
    title(i);
    draft.changed(edits);
    view.status(edits.size ? zh("未保存","Unsaved") : "");
  }
  field.oninput=()=>edit("text",field.value);
  paint.onchange=swatch;
  picker.oninput=()=>{edit(paint.value,picker.value);swatch();};
  current.root.onclick=event=>select(doc.layers.findIndex(l=>current.nodes[l.index]===event.target));
  list.onchange=()=>select(Number(list.value));
  view.status("");
  select(findLayer(doc.layers,view.spot,source.revision));
  draft.ready(edits.size);
}

export function viewSVG(view,file) {
  return review(view,file,{decode,render,compare:changes});
}
