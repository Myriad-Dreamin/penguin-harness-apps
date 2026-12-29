import { createTarDecoder } from "modern-tar";
import { records, text } from "./records.js";
import { maxSize, tooLarge } from "./source.js";
import { zh } from "./tools.js";

export async function viewTar(view, bytes) {
  const { source, signal } = view;
  const plain = source.ext === "gz" && !source.name.toLowerCase().endsWith(".tar.gz");
  let stream = new Blob([bytes]).stream();
  if (source.ext !== "tar") {
    let size = 0;
    stream = stream.pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TransformStream({
      transform(chunk, controller) {
        signal.throwIfAborted();
        size += chunk.byteLength;
        if (size > maxSize) throw tooLarge();
        controller.enqueue(chunk);
      }
    }));
  }
  if (plain) {
    const body = text(await new Response(stream).arrayBuffer());
    if (body.includes("\0")) throw Error(zh("只预览 UTF-8 文本。","Only UTF-8 text is supported."));
    records(view,[{title:source.name,body,anchor:"#text"}]);
    return;
  }
  const items = [];
  for await (const { header, body } of stream.pipeThrough(createTarDecoder(),{signal})) {
    await body.cancel();
    if (items.length >= 10000) throw Error(zh("目录超过 1 万项。","More than 10,000 entries."));
    items.push({
      title:header.name,
      body:header.linkname ? "→ "+header.linkname : header.type === "directory" ?
        zh("文件夹","Folder") : header.size.toLocaleString()+" B",
      anchor:"#entry="+(items.length+1)
    });
  }
  records(view,items,zh("仅目录","Contents only"));
}
