import { unzipSync } from "fflate";
import { zh } from "./tools.js";

// Inspect the ZIP directory before the document engines inflate its entries.
export function checkArchive(bytes) {
  let total = 0, files = 0;
  unzipSync(bytes, {filter(info) {
    total += info.originalSize;
    if (++files>4096 || total>96*1024*1024 || info.originalSize>48*1024*1024) {
      throw Error(zh("文档解压后过大，未打开。","This document would expand beyond the preview limit."));
    }
    return false;
  }});
}
