// Editors round to a millisecond, reject unusable cuts, and only recover notes for the same take.
import test from "node:test";
import assert from "node:assert/strict";
import { audioRange, chapters, chapterSheet } from "../client/audio.js";

test("a precise cut and a point citation keep distinct media anchors",()=>{
  assert.deepEqual(audioRange(2.9999,6.0001,9),{start:3,end:6,anchor:"#t=3.000,6.000"});
  assert.equal(audioRange(0,undefined,9).anchor,"#t=0.000");
  for (const [a,b] of [[-1,2],[1,1.0001],[5,3],[0,10],[NaN,1],[1,Infinity]])
    assert.equal(audioRange(a,b,9),undefined);
});

test("a chapter sheet follows the audio clock, not entry order or the previous revision",()=>{
  const spot={revision:"take 1",notes:[
    {start:60,end:61.5,text:"answer"},{start:0,end:2,text:"intro"},
    {start:1,end:3},{start:62,end:73,text:"outside"}
  ]};
  assert.equal(chapters(spot,"take 2",63).size,0);
  const notes=chapters(spot,"take 1",63);
  assert.equal(chapterSheet(notes),"00:00.000 – 00:02.000  intro\n01:00.000 – 01:01.500  answer\n");
});
