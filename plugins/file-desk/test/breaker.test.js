/**
 * - A worker that stops replying is terminated. Reopening the same version must
 *   not start another parse automatically, but an explicit retry or new tag can.
 * - Leaving a page cancels work without poisoning a readable file; an invalid
 *   draft must not block the next read of the still-valid original.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseFile, parseSnapshot } from "../client/guard.js";

globalThis.document={documentElement:{lang:"en"}};
const memory=new Map();
globalThis.sessionStorage={
  getItem:key=>memory.get(key), setItem:(key,value)=>memory.set(key,value), removeItem:key=>memory.delete(key)
};
const file=new Blob(['{"a":1}']);
const source={key:"doc.json",ext:"json",revision:"r1"};
const jobs=[];
globalThis.Worker=class {
  postMessage(){jobs.push(this);}
  terminate(){this.stopped=true;}
  reply(data){this.onmessage({data});}
};
const signal=new AbortController().signal;

test("a 4-second stall trips just the current version and a manual retry can reset it",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const pending=assert.rejects(parseSnapshot(source,file,signal),/4 seconds/);
  const job=jobs.at(-1);
  t.mock.timers.tick(4000);
  await pending;
  assert.ok(job.stopped);
  await assert.rejects(parseSnapshot(source,file,signal),/paused/);
  assert.equal(jobs.at(-1),job);
  const retry=parseSnapshot(source,file,signal,{retry:true});
  jobs.at(-1).reply({result:[1]});
  assert.deepEqual(await retry,[1]);
  const again=parseSnapshot(source,file,signal);
  jobs.at(-1).reply({error:"invalid structure"});
  await assert.rejects(again,/invalid structure/);
  const repaired=parseSnapshot({...source,revision:"r2"},file,signal);
  jobs.at(-1).reply({result:[2]});
  assert.deepEqual(await repaired,[2]);
});

test("navigation and failed draft validation leave the original available",async()=>{
  const controller=new AbortController();
  const reading=parseSnapshot(source,file,controller.signal);
  controller.abort();
  await assert.rejects(reading,{name:"AbortError"});
  assert.ok(jobs.at(-1).stopped);
  const draft=parseFile(source,new Blob(["{"]),signal);
  jobs.at(-1).reply({error:"incomplete"});
  await assert.rejects(draft,/incomplete/);
  const original=parseSnapshot(source,file,signal);
  jobs.at(-1).reply({result:[1]});
  assert.deepEqual(await original,[1]);
});

test("a page decoder also pauses on error until the user retries or replaces the file",async()=>{
  const source={key:"art.svg",revision:"rev-4"};
  let attempts=0;
  const decode=async()=>{attempts++;throw Error("no canvas");};
  await assert.rejects(parseSnapshot(source,file,signal,{decode}),/no canvas/);
  await assert.rejects(parseSnapshot(source,file,signal,{decode}),/paused/);
  assert.equal(attempts,1);
  await assert.rejects(parseSnapshot(source,file,signal,{decode,retry:true}),/no canvas/);
  assert.equal(attempts,2);
  const next={...source,revision:"rev-5"};
  assert.equal(await parseSnapshot(next,file,signal,{decode:async()=>"ok"}),"ok");
  assert.ok(!memory.has("blocked:art.svg"));
});
