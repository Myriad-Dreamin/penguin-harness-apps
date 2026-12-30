// Given two native screenshots, a click or a drag identifies the exact same pixels in both.
// A citation distinguishes identically named files and carries the reviewer's note.
// Replacing an approved capture reopens the issue only if the old coordinates are still valid.
import test from "node:test";
import assert from "node:assert/strict";
import { followUp, selection, move, reference } from "../client/region.js";

test("reverse drags preserve the pixel rectangle, including its last column",()=>{
  const top={x:840,y:100},end={x:1080,y:325};
  assert.deepEqual(selection(end,top,1080,600),{x:840,y:100,w:240,h:225});
  assert.deepEqual(selection(end,top,1080,600),selection(top,end,1080,600));
});
test("a corner tap and keyboard moves keep the crop inside even a narrow screenshot",()=>{
  const corner={x:120,y:310};
  const area=selection(corner,corner,120,310);
  assert.deepEqual(area,{x:0,y:118,w:120,h:192});
  assert.deepEqual(move({...area,x:5,y:-1},120,310),{x:0,y:0,w:120,h:192});
});
test("a same-name pair has one region and two explicit versions",()=>{
  globalThis.document={documentElement:{lang:"en"}};
  const file={path:"工位 #2.png",width:1024,height:600};
  const r=reference({...file,hash:"a".repeat(64)},{...file,hash:"b".repeat(64)},{x:53,y:29,w:170,h:90},"  Button moved. ");
  assert.equal(r.anchor,"#xywh=pixel:53,29,170,90");
  assert.deepEqual(r.excerpt.split("\n"),[
    'Before: "工位 #2.png" · 1024×600 · SHA-256 aaaaaaaaaaaaaaaa…',
    'After: "工位 #2.png" · 1024×600 · SHA-256 bbbbbbbbbbbbbbbb…',
    'Both images, from top left in px: x=53, y=29, width 170, height 90',
    'Button moved.'
  ]);
});

test("a new capture needs a fresh verdict and never inherits coordinates from another size or file",()=>{
  const old={path:"mobile.png",width:390,height:480,hash:"a"};
  const next={...old,hash:"b"};
  const record={path:old.path,after:old.hash,box:{x:5,y:7,w:100,h:80},note:"Clipped",decision:"accepted"};
  const review=followUp(record,old,next);
  assert.deepEqual(review.box,record.box);
  assert.equal(review.note,"Clipped");
  assert.equal(review.decision,"pending");
  assert.equal(record.decision,"accepted");
  assert.equal(followUp(record,old,{...next,height:481}),null);
  assert.equal(followUp(record,old,{...next,path:"desktop.png"}),null);
  assert.equal(followUp(record,{...old,hash:"c"},next),null);
});
