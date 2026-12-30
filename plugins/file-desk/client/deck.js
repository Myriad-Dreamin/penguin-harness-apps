import { BASE_CSS, PptxPackage, PresentationDocument, renderPresentation } from "@meshesha/pptxjs";
import { checkArchive } from "./archive.js";
import { zh } from "./tools.js";

// Keep the heavy renderer in the cancellable reader. Shape IDs and their bounds
// come from the same package as the drawing, never inferred from visible labels.
export async function parseFile(file) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  checkArchive(bytes);
  const pkg=PptxPackage.fromBytes(bytes);
  const doc=new PresentationDocument(pkg);
  const order=doc.slides();
  if (!order.length || order.length>150)
    throw Error(zh("请使用含 1 至 150 页的演示文稿。","Use a presentation with 1 to 150 slides."));
  const warnings=new Set();
  const {width,height,slides,css}=renderPresentation(pkg,{
    mediaProcess:false,onWarning:warning=>warnings.add(warning.slide)
  });
  if (slides.length!==order.length || ![width,height].every(n=>n>0 && n<=12000))
    throw Error(zh("无法确认幻灯片顺序或尺寸。","Invalid slide order or dimensions."));
  let chars=css.length,count=0;
  for (const [i,slide] of slides.entries()) {
    if (slide.file!==order[i].file || slide.error)
      throw Error(zh("无法显示第 "+(i+1)+" 页。","Cannot render slide "+(i+1)+"."));
    const shapes=doc.getShapes(i);
    count+=shapes.length;
    chars+=slide.html.length+slide.notes.length;
    if (shapes.length>500 || count>10000 || chars>48*1024*1024)
      throw Error(zh("幻灯片内容超过预览上限。","Too much slide content to preview."));
    const ids=new Set(shapes.map(s=>s.id));
    if (ids.size!==shapes.length || shapes.some(s=>!Number.isSafeInteger(+s.id) || +s.id<0 || String(+s.id)!==s.id))
      throw Error(zh("第 "+(i+1)+" 页的元素编号重复或无效。","Invalid or duplicate object ID on slide "+(i+1)+"."));
    slide.shapes=shapes;
    slide.partial=warnings.has(slide.number);
  }
  return {width,height,slides,css:BASE_CSS+css};
}
