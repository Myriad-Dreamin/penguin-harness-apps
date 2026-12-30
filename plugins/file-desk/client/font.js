import { el, zh } from "./tools.js";

export async function viewFont(view, bytes) {
  const face = await new FontFace("Specimen",bytes).load();
  view.signal.throwIfAborted();
  document.fonts.add(face);
  view.signal.addEventListener("abort",()=>document.fonts.delete(face),{once:true});
  const {spot,source}=view;
  const input = el("input","",{type:"text",maxLength:256,ariaLabel:zh("试排文字","Sample text"),
    value:typeof spot.text==="string"?spot.text.slice(0,256):zh("南山微雨  Penguin 0123","Bright days  Penguin 0123")});
  input.style.flex = "1";
  const size = el("select","",{ariaLabel:zh("字号","Size")});
  for (const px of [16,24,32,48,64,96]) size.add(new Option(px+" px",px));
  size.value = spot.size || "48";
  if (!size.value) size.value="48";
  const canvas=el("canvas").getContext("2d");
  const rows=[["Specimen, sans-serif",source.name],["sans-serif",zh("系统无衬线体","System sans-serif")]]
    .map(([family,label])=>{
      const sample=el("p"), width=el("output");
      Object.assign(sample.style,{fontFamily:family,whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:"1.4",margin:".25rem 0 1rem"});
      return {family,label,sample,width};
    });
  const alphabet=el("p","ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !? & @ #");
  Object.assign(alphabet.style,{font:"21px/1.4 Specimen, sans-serif",whiteSpace:"pre-wrap",overflowWrap:"anywhere"});
  function render() {
    for (const {family,label,sample,width} of rows) {
      sample.textContent=input.value;
      sample.style.fontSize=size.value+"px";
      canvas.font=size.value+"px "+family;
      width.value=label+"  "+Math.round(canvas.measureText(input.value).width)+" px";
    }
    view.remember({size:size.value,text:input.value});
    view.publish(()=>({anchor:"#size="+size.value,excerpt:input.value,context:rows.map(r=>r.width.value).join(" / ")}));
  }
  input.oninput = size.onchange = render;
  view.tools.append(input,size);
  view.show(...rows.flatMap(r=>[r.width,r.sample]),alphabet);
  view.status("");
  view.detail(zh("单行宽度，缺字用系统字体显示","Single-line widths. Missing glyphs use fallback fonts."));
  render();
}
