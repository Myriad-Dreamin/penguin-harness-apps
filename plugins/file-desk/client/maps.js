import { geoBounds, geoDistance, geoMercator, geoPath } from "d3-geo";
import { localEdits, review } from "./review.js";
import { differences, serialize, verifyEdit } from "./entries.js";
import { action, download, el, stem, zh } from "./tools.js";

function metric(layer,value=layer.value) {
  if (layer.kind==="point") return layer.count===1 ? layer.first.map(n=>n.toFixed(5)+"°").join(", ") :
    layer.count+zh(" 个点"," points");
  if (layer.kind==="area") return value<10000 ? Math.round(value)+" m²" : (value/10000).toFixed(2)+" ha";
  return value<1000 ? Math.round(value)+" m" : (value/1000).toFixed(2)+" km";
}

function change(layer,base) {
  if (!base || layer.kind==="point" || layer.kind!==base.kind) return "";
  const d=layer.value-base.value;
  return " ("+(d<0?"−":d>0?"+":"")+metric(layer,Math.abs(d))+")";
}

function compare(a,b) {
  const before=new Map(a.layers.filter(l=>l.key).map(l=>[l.key,l]));
  const box=el("section","",{className:"delta"});
  let paired=0, changed=0;
  for (const layer of b.layers) {
    const prev=before.get(layer.key);
    if (!prev) continue;
    paired++;
    if (JSON.stringify(prev.geometry)===JSON.stringify(layer.geometry)) continue;
    if (++changed<=4) box.append(el("div",layer.name+" · "+metric(prev)+" → "+metric(layer)+change(layer,prev)));
  }
  box.prepend(el("b",changed+zh(" 个图层几何变化"," changed geometries")));
  if (paired<a.layers.length || paired<b.layers.length)
    box.append(el("div",zh("未配对（旧 / 新）","Unmatched (old / new) ")+(a.layers.length-paired)+" / "+(b.layers.length-paired)));
  if (!changed && a.entries && b.entries) {
    for (const line of differences(a,b).examples) box.append(el("div",line));
  }
  return box;
}

const ns="http://www.w3.org/2000/svg";
function node(tag,attrs,text) {
  const shape=document.createElementNS(ns,tag);
  for (const [key,value] of Object.entries(attrs)) shape.setAttribute(key,value);
  if (text) shape.textContent=text;
  return shape;
}

// The drawing is the export. No KML styles, URLs, markup or event attributes
// from the file are copied into it. All layers share the same fitted projection.
function draw(svg,layers,selected,against,previous) {
  const w=Math.max(230,svg.clientWidth), h=Math.max(215,svg.clientHeight);
  const top=against?60:42;
  svg.setAttribute("viewBox",[0,0,w,h].join(" "));
  svg.setAttribute("width",w);
  svg.setAttribute("height",h);
  const shapes=against && previous?[...layers,against]:layers;
  const group={type:"GeometryCollection",geometries:shapes.map(l=>l.geometry)};
  const [[west,south],[east,north]]=geoBounds(group);
  const lon=(west+east)/2+(west>east?180:0),lat=(south+north)/2;
  const mid=[w/2,(h+top-32)/2];
  const projection=geoMercator().rotate([-lon,0]).center([0,lat]).translate(mid).scale(100000);
  if (west!==east || south!==north) projection.fitExtent([[34,top+12],[w-34,h-39]],group);
  const path=geoPath(projection).pointRadius(5);
  const ink="#173e48", teal="#007265", amber="#bd5119", paper="#f6f8f4";
  const add=(tag,attrs,text)=>svg.append(node(tag,attrs,text));
  const label=(x,y,text,attrs={})=>add("text",{x,y,fill:ink,"font-size":12,...attrs},text);
  svg.replaceChildren();
  add("rect",{width:w,height:h,fill:paper});

  // Grid and scale are local to the map centre, not screen fractions.
  const metres=geoDistance(projection.invert(mid),projection.invert([mid[0]+1,mid[1]]))*6371008.8;
  const unit=10**Math.floor(Math.log10(metres*90));
  const step=[5,2,1].find(v=>unit*v<=metres*90)*unit;
  const spacing=step/metres;
  if (spacing>10 && Number.isFinite(spacing)) {
    for (let x=mid[0]%spacing;x<w;x+=spacing) add("line",{x1:x,x2:x,y1:top,y2:h-28,stroke:"#e3ebe5"});
    for (let y=top+(mid[1]-top)%spacing;y<h-28;y+=spacing) add("line",{x1:0,x2:w,y1:y,y2:y,stroke:"#e3ebe5"});
    add("line",{x1:14,y1:h-19,x2:14+spacing,y2:h-19,stroke:ink,"stroke-width":2});
    label(14,h-5,step>=1000?step/1000+" km":step+" m");
  }
  if (w>300) label(w-13,h-10,projection.invert(mid).map(n=>n.toFixed(4)+"°").join("  "),{"text-anchor":"end"});
  label(w-12,24,"↑ N",{"text-anchor":"end","font-weight":700});
  function title(layer,other,y) {
    const color=other?amber:teal;
    add("line",{x1:14,x2:33,y1:y-4,y2:y-4,stroke:color,"stroke-width":4,"stroke-dasharray":other?"6 3":"none"});
    const prefix=other && previous?zh("上一版","Previous"):layer.name;
    const length=Math.max(4,Math.floor((w-230)/15));
    label(42,y,(prefix.length>length?prefix.slice(0,length)+"…":prefix)+" · "+metric(layer)+
      (other?"":change(layer,against)),{fill:color,"font-size":other?13:15,"font-weight":650});
  }
  if (selected) title(selected,false,24);
  if (against) title(against,true,45);

  const rank=layer=>({area:0,line:3,point:6})[layer.kind]+(layer===selected?2:layer===against?1:0);
  const marked=[];
  for (const layer of shapes.toSorted((a,b)=>rank(a)-rank(b))) {
    const active=layer===selected, other=layer===against, area=layer.kind==="area", point=layer.kind==="point";
    const color=active?teal:other?amber:area?"#7fa69e":"#60768c";
    const d=path(layer.geometry);
    if (!d) continue;
    if ((active || other) && !area) add("path",{d,stroke:"white","stroke-width":7,fill:"none","stroke-linejoin":"round"});
    const shape=node("path",{d,stroke:color,"stroke-width":active?4:other?3:area?1.5:2.5,
      "stroke-linejoin":"round","stroke-linecap":"round","stroke-dasharray":other?"7 6":"none",
      fill:area?color:point?"white":"none","fill-opacity":area ? .24 : 1,"fill-rule":"evenodd"});
    shape.append(node("title",{},layer.name+" · "+metric(layer)));
    if (!(other && previous)) shape.setAttribute("data-layer",layer.number);
    svg.append(shape);
    if (active && layer.kind==="line") {
      for (const [i,pos] of [layer.first,layer.last].entries()) {
        const [cx,cy]=projection(pos);
        add("circle",{cx,cy,r:5,stroke:teal,"stroke-width":2.5,fill:i?teal:"white","pointer-events":"none"});
      }
    }
    if ((point || area) && layer.count && !other && marked.length<12 && !layer.name.startsWith("#")) {
      const [cx,cy]=point?projection(layer.first):path.centroid(layer.geometry);
      const name=layer.name.slice(0,10),x=Math.max(9,Math.min(w-name.length*13-6,cx+7)),y=cy-9;
      if (y<top+5 || marked.some(p=>Math.abs(p.x-x)<120 && Math.abs(p.y-y)<18)) continue;
      marked.push({x,y});
      label(x,y,name,{stroke:paper,"stroke-width":3,"paint-order":"stroke","pointer-events":"none"});
    }
  }
}

export function viewMaps(view,file) {
  let redraw;
  const size=new ResizeObserver(()=>redraw?.());
  size.observe(view.stage);
  view.signal.addEventListener("abort",()=>size.disconnect(),{once:true});
  return review(view,file,{compare,render(view,data,previous){redraw=render(view,data,previous);}});
}

function render(view,doc,previous) {
  const {layers,raw,missing,entries}=doc;
  const {source,spot}=view;
  const svg=node("svg",{"font-family":"system-ui,sans-serif","aria-label":zh("地图","Map"),class:"geo-map"});
  const same=source.revision && source.revision===spot.revision;
  const text=el("pre",raw,{hidden:!same || !spot.inspect,className:"geo-source"});
  const pick=el("select","",{id:"geo-pick",className:"geo-layer",ariaLabel:zh("选择图层","Select layer")});
  const pair=el("select","",{id:"geo-compare",className:"geo-layer",ariaLabel:zh("对照图层","Compare with")});
  const option=(label,value)=>el("option",label,{value});
  const add=layer=>option(layer.number+" · "+layer.name,layer.number);
  pick.append(option(zh("选择图层","Select layer"),""),...layers.map(add));
  let focus=!!spot.focus;
  const zoom=action("",()=>{focus=!focus;update();});
  const read=action("",()=>{text.hidden=!text.hidden;update();});
  read.id="geo-source";
  let layer=same?layers.find(l=>l.number===spot.number):
    spot.number?layers.find(l=>l.key && l.key===spot.key):layers[0];
  const props=el("select","",{id:"geo-properties",className:"geo-layer",ariaLabel:zh("属性","Properties")});
  const bar=el("div","",{className:"line edit",hidden:true});
  const field=el("textarea","",{spellcheck:false,ariaLabel:zh("原文值（含引号）","Source value including quotes")});
  const changes=new Map();
  let old,other,locked=false,draft,selected=spot.property;
  if (entries) {
    const copy=()=>download(stem(source.name)+"-edit.geojson",serialize(doc,changes),"application/geo+json");
    bar.append(el("b",zh("原文值","Literal")),field,action(zh("另存副本","Save copy"),copy));
    draft=localEdits(view,copy);
    for (const edit of draft.edits) {
      if (!source.save || !Array.isArray(edit)) continue;
      const [i,value]=edit;
      const item=entries[i];
      if (!Number.isInteger(i) || !item?.editable || typeof value!=="string") continue;
      const owner=layers.find(l=>item.key.startsWith(l.properties));
      if (!owner) continue;
      layer=owner;
      selected=item.key;
      text.hidden=false;
      changes.set(i,value);
      break;
    }
    view.editor({
      discard:draft.discard,
      serialize:()=>serialize(doc,changes),
      validate(after) {
        if (!after.entries) throw Error(after.fieldError);
        verifyEdit(doc,changes,after);
      },
      lock(value) {
        locked=value;
        field.readOnly=value || !source.save || !entries[props.value]?.editable;
        pick.disabled=props.disabled=read.disabled=!!changes.size;
      }
    });
    field.oninput=()=>{
      const i=Number(props.value);
      if (field.readOnly || props.hidden || !entries[i]?.editable) return;
      if (field.value===entries[i].body) changes.delete(i);
      else changes.set(i,field.value);
      draft.changed(changes);
    };
  }
  function select(next,restore=false) {
    layer=next;
    pick.value=layer?.number || "";
    props.replaceChildren();
    if (layer && entries) entries.forEach((item,i)=>{
      if (!item.key.startsWith(layer.properties)) return;
      props.append(option(item.title.slice(layer.properties.length) || "properties",i));
      if (restore && item.key===selected) props.value=i;
    });
    old=layer?.key && previous?.layers.find(l=>l.key===layer.key && l.kind===layer.kind);
    const peers=layers.filter(l=>l!==layer && l.kind===layer?.kind);
    pair.replaceChildren(option(zh("不对照","No overlay"),""));
    if (old) pair.append(option(zh("对照上版","Previous"),"old"));
    for (const l of peers) pair.append(add(l));
    pair.value=old?"old":restore && same && peers.some(l=>l.number===spot.other)?spot.other:"";
    update();
  }
  function redraw() {
    if (!svg.isConnected || svg.hasAttribute("hidden")) return;
    draw(svg,focus && layer?[layer,...(other && other!==old?[other]:[])]:layers,layer,other,!!other && other===old);
  }
  function update() {
    other=pair.value==="old"?old:layers.find(l=>l.number===pair.value);
    const original=!text.hidden;
    svg.toggleAttribute("hidden",original);
    pick.hidden=original && !entries;
    props.hidden=!original || !props.length;
    pair.hidden=original || pair.length<=1;
    zoom.hidden=original || !layer || layers.length<2;
    zoom.textContent=focus?zh("全图","All layers"):zh("聚焦","Focus");
    read.textContent=original?zh("地图","Map"):props.length?zh("属性与原文","Properties"):zh("原文","Source");
    view.status(!layer?zh("请重新选择图层","Please select a layer again"):original && doc.fieldError || "");
    view.detail(layers.length+zh(" 个图层"," layers")+(missing?" · "+missing+zh(" 项无坐标"," without geometry"):"")+
      (original?" · "+source.ext.toUpperCase():zh(" · 球面估算"," · Spherical estimate")));
    const item=original && entries?.[props.value];
    bar.hidden=!item;
    if (layer) view.remember({revision:source.revision,key:layer.key,number:layer.number,focus,
      other:other===old?null:other?.number,inspect:original,property:item?.key});
    if (item) {
      field.readOnly=locked || !source.save || !item.editable;
      field.value=changes.get(Number(props.value)) ?? item.body;
      const mark=el("mark",item.body);
      text.replaceChildren(raw.slice(0,item.start),mark,raw.slice(item.end));
      mark.scrollIntoView({block:"center",inline:"nearest"});
      view.publish(()=>({anchor:item.anchor,excerpt:item.title+"\n"+item.body}));
    } else if (original || !layer) {
      text.textContent=raw;
      view.publish(null);
    } else view.publish(()=>({
      anchor:"#feature="+layer.number,
      context:layer.context+" · "+layer.name+" · "+layer.geometry.type+" · "+metric(layer)+change(layer,other),
      excerpt:layer.count+zh(" 个顶点"," vertices")+" · "+JSON.stringify(layer.first)+
        (layer.kind==="line"?" → "+JSON.stringify(layer.last):"")+
        (other?"\n"+(other===old?zh("上一版","Previous"):other.context+" · "+other.name)+" · "+metric(other):"")
    }),zh("导出 SVG","Export SVG"),()=>download(stem(source.name)+"-map.svg",
      new XMLSerializer().serializeToString(svg),"image/svg+xml;charset=utf-8"));
    redraw();
  }
  pick.onchange=()=>select(layers.find(l=>l.number===pick.value));
  pair.onchange=props.onchange=update;
  svg.onclick=event=>{
    const number=event.target.getAttribute("data-layer");
    if (number) select(layers.find(l=>l.number===number));
  };
  view.tools.append(pick,pair,props,zoom,read,bar);
  view.show(svg,text);
  select(layer,true);
  draft?.ready(changes.size);
  return redraw;
}
