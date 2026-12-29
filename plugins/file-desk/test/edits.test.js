/**
 * - A literal edit may not round large numbers, lose comments, or add another key.
 * - An address in an array is not a record identity. Duplicate keys are not writable.
 * - Subtitle translations leave cue settings, times and newlines intact. Dropped cues
 *   or repeated time spans must not silently acquire a unique citation.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseFile as json } from "../client/json.js";
import { parseFile as yaml } from "../client/yaml.js";
import { parseFile as toml } from "../client/toml.js";
import { parseFile as subs } from "../client/subtitles.js";
import { differences, serialize, verifyEdit } from "../client/entries.js";

async function edit(parse,input,ext,i,value) {
  const doc=await parse(new Blob([input]),ext);
  const changes=new Map([[i,value]]);
  const text=serialize(doc,changes);
  const next=await parse(new Blob([text]),ext);
  verifyEdit(doc,changes,next);
  return {text,entry:doc.entries[i],delta:differences(doc,next)};
}
for (const [ext,parse,input] of [
  ["json",json,'\ufeff{ "ui": { "size": 14 }, "serial": 9007199254740993 }'],
  ["yaml",yaml,'ui:\r\n  size: 14  # points\r\nserial: 9007199254740993\r\n'],
  ["toml",toml,'[ui]\nsize = 14 # points\nserial = 9007199254740993\n']
]) test(ext+": changing one value preserves other bytes and identifies just one change",async()=>{
  const {text,entry,delta}=await edit(parse,input,ext,0,"18");
  assert.equal(text,input.replace("14","18"));
  assert.equal(entry.key,'$["ui"]["size"]');
  assert.equal(delta.changed,1);
  assert.match(delta.examples[0],/14 → 18/);
});

test("arrays, quoted names and line-delimited values keep their physical addresses",async()=>{
  const {entry}=await edit(toml,'[[site]]\n"cache.ttl" = 10\n[[site]]\n"cache.ttl" = 20\n',"toml",1,"25");
  assert.equal(entry.key,'$["site"][1]["cache.ttl"]');
  assert.equal(entry.stable,false);
  const {entry:line}=await edit(json,'{"a":1}\n\n{"a":2}\n',"ndjson",1,"4");
  assert.equal(line.key,'$[2]["a"]');
  assert.equal(line.stable,false);
});

test("ambiguous or broken structures never become writable drafts",async()=>{
  for (const [parse,s] of [[json,'{"x":1,"x":2}'],[json,'{"x":1,}'],[yaml,'x: &k 1\ny: *k'],
    [yaml,"x: 1\nx: 2"],[toml,'x = 1\nx = 2'],[json,"[".repeat(82)+"0"+"]".repeat(82)]])
    await assert.rejects(parse(new Blob([s])));
  await assert.rejects(edit(json,'{"a":1}',"json",0,'2,"b":3'));
  await assert.rejects(edit(yaml,"x: 1","yaml",0,"2\ny: 3"));
  await assert.rejects(json(new Blob([new Uint8Array([255])])));
  await assert.rejects(yaml(new Blob(["x".repeat(2*1024*1024+1)])));
});

test("translate only the selected text of a styled VTT and a repeated SRT cue",async()=>{
  const raw="WEBVTT\r\n\r\nintro\r\n00:01.000 --> 00:02.100 align:start\r\nHello\r\nworld\r\n";
  const {text,entry}=await edit(subs,raw,"vtt",0,"欢迎");
  assert.equal(text,raw.replace("Hello\r\nworld","欢迎"));
  assert.equal(entry.anchor,"#t=1.000,2.100");
  const time="00:00:01,000 --> 00:00:02,000";
  const file="1\n"+time+"\nHi\n\n2\n"+time+"\nHi\n";
  const result=await edit(subs,file,"srt",1,"Bye");
  assert.equal(result.text,file.slice(0,-3)+"Bye\n");
  assert.equal(result.entry.stable,false);
  assert.ok(result.entry.anchor.endsWith("&cue=2"));
  await assert.rejects(subs(new Blob([file+"\n3\ninvalid\nLost\n"]),"srt"));
  await assert.rejects(subs(new Blob(["WEBVTT\n\n00:03.000 --> 00:01.000\nHi\n"]),"vtt"));
});
