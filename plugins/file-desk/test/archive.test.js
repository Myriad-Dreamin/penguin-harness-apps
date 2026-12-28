import test from "node:test";
import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { checkArchive } from "../client/archive.js";
globalThis.document={documentElement:{lang:"zh-CN"}};
test("reject a corrupt ZIP or an excessive inflation budget before parsing",()=>{
  checkArchive(zipSync({"word/document.xml":new Uint8Array(42)}));
  assert.throws(()=>checkArchive(new Uint8Array()));
  const oversized=zipSync({"word/document.xml":new Uint8Array(49*1024*1024)},{level:1});
  assert.throws(()=>checkArchive(oversized),/解压/);
});
