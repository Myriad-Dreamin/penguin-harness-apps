// A selected video range must survive playback. When the user adjusts a subtitle's
// boundaries the reference still identifies the exact original cue, including ties.
import test from "node:test";
import assert from "node:assert/strict";
import { clipReference } from "../client/video.js";
import { parseFile } from "../client/subtitles.js";

test("use the current frame unless the viewer explicitly marked a point or a range",()=>{
  assert.deepEqual(clipReference(2.125),{anchor:"#t=2.125"});
  assert.deepEqual(clipReference(2.125,0),{anchor:"#t=0.000"});
  assert.deepEqual(clipReference(2.125,0,3.025),{anchor:"#t=0.000,3.025"});
});

test("a new range cites only the chosen cue at a duplicated subtitle time",async()=>{
  const time="00:00:01,500 --> 00:00:03,000";
  const {entries}=await parseFile(new Blob(["1\n"+time+"\nA\n\n2\n"+time+"\nB\n"]),"srt");
  const ref=clipReference(2,1.25,2.75,entries[1]);
  assert.equal(ref.anchor,"#t=1.250,2.750");
  assert.match(ref.excerpt,/^2\s+1\.500 → 3\.000 s\nB$/);
});
