import { checkArchive } from "./archive.js";
import { maxSize, tooLarge } from "./source.js";
import { zh } from "./tools.js";

export async function readWord(bytes) {
  if (bytes.byteLength>maxSize) throw tooLarge();
  checkArchive(bytes);
  const types=new Set(["image/png","image/jpeg","image/webp","image/gif"]);
  let count=0;
  const doc=await mammoth.convertToHtml({arrayBuffer:bytes.buffer},{
    externalFileAccess:false, includeEmbeddedStyleMap:false,
    transformDocument:mammoth.transforms.paragraph(paragraph=>{
      if (++count>10000) throw Error(zh("正文超过 1 万段，无法逐段复核。","More than 10,000 paragraphs to review."));
      return paragraph;
    }),
    convertImage:image=>types.has(image.contentType) ? mammoth.images.dataUri(image) : Promise.resolve([])
  });
  if (doc.value.length>16*1024*1024) throw Error(zh("转换后的正文和图片过大。","Converted text and images are too large."));
  return doc.value;
}

export async function parseFile(file) {
  importScripts("vendor/mammoth.js");
  return readWord(new Uint8Array(await file.arrayBuffer()));
}
