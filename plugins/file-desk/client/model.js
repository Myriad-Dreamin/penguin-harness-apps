import { action, el, zh } from "./tools.js";
import { review } from "./review.js";
import { project } from "./projection.js";

const mm=n=>Number(n.toPrecision(6));
const dimensions=box=>box.max.map((n,i)=>mm(n-box.min[i])).join(" × ")+" mm";
const label=part=>part.name || part.anchor;
function match(part,from,to) {
  if (!part?.name) return;
  const same=p=>p.name===part.name;
  const found=to.parts.filter(same);
  if (found.length===1 && from.parts.filter(same).length===1) return found[0];
}

function compare(before,after) {
  const report=el("div","",{className:"delta"});
  const lines=[];
  let paired=0;
  for (const p of after.parts) {
    const old=match(p,after,before);
    if (!old) continue;
    paired++;
    if (p.vertices.length===old.vertices.length && p.vertices.every((n,i)=>n===old.vertices[i])) continue;
    const change=dimensions(old)===dimensions(p) ? zh("顶点或面序变更，外形尺寸相同","Vertices or face order changed; same bounds size") :
      dimensions(old)+" → "+dimensions(p);
    lines.push(label(p)+": "+change);
  }
  if (paired!==before.parts.length || paired!==after.parts.length) {
    lines.unshift(zh("有部件未匹配。整体：","Unmatched parts. Overall: ")+dimensions(before)+" → "+dimensions(after));
  }
  report.textContent=lines.join("\n") || zh("三角面未变","Triangles unchanged");
  return report;
}

const angles=[[.45,.53],[0,0],[0,Math.PI/2],[Math.PI/2,0]];
function inspect(view,model,previous) {
  const {spot,source}=view;
  const multi=source.ext==="glb";
  const unit=multi ? zh("GLB 转为毫米，Z 朝上","GLB in mm, Z up") : zh("STL 无单位，按毫米计","STL has no units; assuming mm");
  const find=p=>p.anchor===spot.part;
  const carried=previous && match(previous.parts.find(find),previous,model);
  let selected=previous ? model.parts.indexOf(carried) : spot.revision===source.revision ? model.parts.findIndex(find) : -1;
  let angle=(Number.isInteger(spot.orientation) && angles[spot.orientation]) || angles[0], solo=false, pick, frame;
  const parts=el("select","",{id:"model-part",ariaLabel:zh("部件","Part"),hidden:!multi});
  parts.append(el("option",zh("整体","Assembly"),{value:""}));
  for (const part of model.parts) {
    const repeated=part.name && model.parts.some(p=>p!==part && p.name===part.name);
    parts.append(el("option",label(part)+(repeated?" ("+part.anchor+")":""),{value:part.anchor}));
  }
  const orientation=el("select","",{id:"model-view",ariaLabel:zh("视角","Orientation")});
  [zh("轴测","Axonometric"),zh("正视","Front"),zh("俯视","Top"),zh("右视","Right"),zh("自由旋转","Orbit")]
    .forEach((name,i)=>orientation.append(el("option",name,{hidden:i===4})));
  orientation.selectedIndex=angles.indexOf(angle);
  const isolate=action("",()=>{solo=!solo; update();});
  view.tools.append(parts,orientation,isolate);
  const measure=el("output","",{id:"model-size"});
  const canvas=el("canvas","",{ariaLabel:zh("拖动旋转，点击部件","Drag to orbit, click a part")});
  const stage=el("div","",{className:"model"});
  const missing=el("span",zh("此视角无法显示，请换个角度或单独查看。","Change view or isolate a part to see this model."),{hidden:true});
  stage.append(canvas,missing);
  view.show(measure,stage);

  function draw() {
    if (!canvas.isConnected || !canvas.clientWidth || !canvas.clientHeight) return;
    pick=project(canvas,model,selected,solo,angle);
    missing.hidden=!!pick;
  }
  function update() {
    const current=model.parts[selected];
    parts.selectedIndex=selected+1;
    isolate.hidden=!current || model.parts.length===1;
    isolate.textContent=solo?zh("显示全部","Show all"):zh("单独查看","Isolate");
    const size=dimensions(current || model);
    const faces=current?current.vertices.length/9:model.faces;
    measure.textContent=zh("外形尺寸","Bounds")+" (X × Y × Z)  "+size;
    view.detail(unit+"   "+faces+zh(" 个三角面"," triangles"));
    view.status(zh("仅显示几何，拖动旋转","Geometry only. Drag to rotate."));
    view.remember({part:current?.anchor,revision:source.revision,orientation:angles.indexOf(angle)});
    view.publish(()=>({
      anchor:current?.anchor || "#model",
      context:(current?.name?JSON.stringify(current.name)+"  ":"")+unit+(multi?"  XYZ = GLB (+X, −Z, +Y)":""),
      excerpt:measure.textContent+"  "+faces+zh(" 个三角面"," triangles")
    }));
    draw();
  }
  parts.onchange=()=>{
    selected=parts.selectedIndex-1;
    if (selected<0) solo=false;
    update();
  };
  orientation.onchange=()=>{angle=angles[orientation.selectedIndex];update();};
  let drag;
  canvas.onpointerdown=e=>{
    if (!e.isPrimary || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,angle};
  };
  canvas.onpointermove=e=>{
    if (!drag || !e.isPrimary) return;
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if (Math.hypot(dx,dy)<4 && drag.angle===angle) return;
    angle=[drag.angle[0]-dx/110,Math.min(Math.PI/2,Math.max(-Math.PI/2,drag.angle[1]+dy/110))];
    orientation.selectedIndex=4;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(draw);
  };
  canvas.onpointerup=e=>{
    if (!drag || !e.isPrimary) return;
    if (multi && drag.angle===angle && pick) {
      selected=pick(e.offsetX,e.offsetY)??-1;
      if (selected<0) solo=false;
      update();
    }
    drag=null;
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  const resize=new ResizeObserver(()=>canvas.isConnected?draw():resize.disconnect());
  resize.observe(canvas);
  update();
}

export function viewModel(view,file) {
  return review(view,file,{binary:true,render:inspect,compare});
}
