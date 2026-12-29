import { el, zh } from "./tools.js";

export async function viewFont(view, bytes) {
  const face = await new FontFace("Specimen",bytes).load();
  view.signal.throwIfAborted();
  document.fonts.add(face);
  const input = el("input","",{type:"text",maxLength:256,ariaLabel:zh("试排文字","Sample text"),
    value:zh("南山微雨  Penguin 0123","Bright days  Penguin 0123")});
  input.style.flex = "1";
  const size = el("select","",{ariaLabel:zh("字号","Size")});
  for (const px of [16,24,32,48,64,96]) size.add(new Option(px+" px",px));
  size.value = "48";
  const sample = el("p"), alphabet = el("p","ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !? & @ #");
  for (const line of [sample,alphabet]) {
    Object.assign(line.style,{fontFamily:"Specimen, sans-serif",overflowWrap:"anywhere",whiteSpace:"pre-wrap",lineHeight:"1.4"});
  }
  alphabet.style.fontSize = "21px";
  function render() {
    sample.textContent = input.value;
    sample.style.fontSize = size.value+"px";
    view.publish(()=>({anchor:"#size="+size.value,excerpt:input.value}));
  }
  input.oninput = size.onchange = render;
  view.tools.append(input,size);
  view.show(sample,alphabet);
  view.status("");
  view.detail(zh("缺字用系统字体显示","Missing glyphs use fallback fonts"));
  render();
}
