// A comparison can revisit the first selected file, never one from a different Session.
import test from "node:test";
import assert from "node:assert/strict";
import { workspace, selection } from "../client/source.js";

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

test("the selected image receives a pinned fingerprint without sharing browser storage",async()=>{
  const choices=[];
  const file=new Blob(["sample"]);
  const source=selection({name:"new.png",path:"new.png",scope:"demo",readOnly:true,
    read:async()=>({file,revision:"v1",pinned:{path:"old.png",tag:"previous digest"}}),
    pin:async tag=>choices.push(tag)});
  await source.read();
  assert.deepEqual(source.pinned,{path:"old.png",hash:"previous digest"});
  await source.pin("next digest");
  await source.pin(null);
  assert.deepEqual(choices,["next digest",null]);
});

test("an isolated editor can only quote and conditionally save the file version it has read",async()=>{
  const calls=[];
  const file=new Blob(["id,cost\nB02,1650\n"]);
  const ctx={name:"budget.csv",path:"budget.csv",scope:"demo",readOnly:false,
    read:async()=>({file,revision:"v1"}),
    addReference:async(...args)=>calls.push(["cite",...args]),
    saveText:async(...args)=>{calls.push(["save",...args]);return "v2";},
    readPinned:async path=>{calls.push(["pinned",path]);return {file,revision:"before"};},
  };
  const view=selection(ctx);
  assert.equal(view.url,undefined);
  assert.equal(view.save,null);
  assert.equal(await view.read(),file);
  const pinned=view.reopen({path:"before.png"});
  await pinned.read(new AbortController().signal);
  assert.ok(!pinned.save && !pinned.cite);
  await view.cite({anchor:"#B2",excerpt:"1650"});
  await view.save("id,cost\nB02,1750\n");
  await view.cite({anchor:"#B2",excerpt:"1750"});
  assert.deepEqual(calls,[["pinned","before.png"],["cite","#B2","1650","v1"],
    ["save","id,cost\nB02,1750\n","v1"],["cite","#B2","1750","v2"]]);
  const reader=selection({...ctx,readOnly:true});
  await reader.read();
  assert.equal(reader.save,null);
});
