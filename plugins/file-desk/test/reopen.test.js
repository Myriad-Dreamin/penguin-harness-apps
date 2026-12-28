// A comparison can revisit the first selected file, never one from a different Session.
import test from "node:test";
import assert from "node:assert/strict";
import { workspace } from "../client/source.js";

test("the old file is scoped to the current session and only the current file can be cited",()=>{
  globalThis.location=new URL("https://example.invalid/ui/");
  globalThis.document={documentElement:{lang:"en"}};
  const calls=[];
  const sdk={apiBase:"/api",addChatReference:r=>calls.push(r)};
  const current={path:"new.png",name:"new.png",mode:"inline",fileUrl:"/api/sessions/a/files/content?path=new.png",readOnly:true};
  const before={path:"old #1.png",fileUrl:"/api/sessions/a/files/content?path=old%20%231.png"};
  const view=workspace(current,sdk);
  const older=view.reopen(before);
  assert.equal(older.path,before.path);
  assert.equal(older.save,null);
  assert.ok(!older.cite && !view.expand);
  assert.throws(()=>view.reopen({...before,fileUrl:"/api/sessions/b/files/content?path=old%20%231.png"}));
  assert.throws(()=>view.reopen({...before,fileUrl:before.fileUrl+"&path=another.png"}));
  assert.throws(()=>view.reopen({...before,path:"not-selected.png"}));
  assert.ok(!workspace(current,{apiBase:"/api"}).cite);
  view.cite({path:before.path,anchor:"#xywh=pixel:2,3,4,5"});
  assert.deepEqual(calls,[{path:current.path,anchor:"#xywh=pixel:2,3,4,5"}]);
});
