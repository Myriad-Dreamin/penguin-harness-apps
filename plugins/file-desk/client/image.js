import { imageSize } from "image-size";
import { zh } from "./tools.js";

function check({width,height}) {
  if (!width || !height || width*height>32_000_000 || width>16384 || height>16384)
    throw Error(width+" × "+height+" · "+zh("图片超过尺寸上限。","Image dimensions exceed the limit."));
}
export async function parseFile(file,ext) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  const header=imageSize(bytes);
  const type=ext==="jpeg"?"jpg":ext;
  if (header.type!==type && !(type==="avif" && header.type==="heif"))
    throw Error(zh("图片内容与后缀不匹配。","Image type does not match the extension."));
  check(header);
  for (const item of header.images || []) check(item);
  let bitmap;
  try { bitmap=await createImageBitmap(file); }
  catch { throw Error(header.width+" × "+header.height+" · "+zh("无法解码图片。","Image could not be decoded.")); }
  check(bitmap);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
  return {bitmap,width:bitmap.width,height:bitmap.height,hash};
}
