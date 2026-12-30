/**
 * - An operator checks a config against a local JSON example. Different values are fine;
 *   missing paths, unexpected paths and quoted numbers must all be found without leaking values.
 * - An agent edits a repeated XML element. Its sibling and ancestor must not appear changed.
 * - Broken, excessively deep or DTD-based XML must never produce a partial set of fields.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { mismatches } from "../client/config.js";
import { differences } from "../client/entries.js";
import { parseFile as json } from "../client/json.js";
import { parseFile as yaml } from "../client/yaml.js";
import { parseFile as toml } from "../client/toml.js";
import { parseFile as xml } from "../client/xml.js";

for (const [ext,parse,input] of [
  ["json",json,'{"gate":{"limit":"75","old":true,"name":"west"}}'],
  ["yaml",yaml,'gate:\n  limit: "75"\n  old: true\n  name: west\n'],
  ["toml",toml,'[gate]\nlimit = "75"\nold = true\nname = "west"\n']
]) test(ext+": compare field paths and types, never the example's values",async()=>{
  const ref=await parse(new Blob(['{"gate":{"limit":10,"open":false,"name":"east"}}']),"json");
  const fields=ref.entries.map(e=>[e.key,e.kind]);
  const doc=await parse(new Blob([input]),ext);
  const issues=mismatches(fields,doc.entries);
  assert.equal(issues.length,3);
  assert.match(issues[0],/limit.*string.*number/);
  assert.match(issues[1],/old/);
  assert.match(issues[2],/open.*boolean/);
  assert.doesNotMatch(issues.join(" "),/10|75|west|east/);
  const fixed=await parse(new Blob([input.replace('"75"',"75").replace("old","open")]),ext);
  assert.deepEqual(mismatches(fields,fixed.entries),[]);
  assert.match(differences(doc,fixed).examples[0],/string → number/);
});

test("XML review identifies only the second gate, keeping its address and decoded text",async()=>{
  const input='<park><gate n="1">A &amp; B</gate><gate n="2"><![CDATA[A & B]]></gate></park>';
  const before=await xml(new Blob([input]));
  const after=await xml(new Blob([input.replace('n="2"','n="3"')]));
  const gate=before.entries[2];
  assert.equal(gate.anchor,"#element=3");
  assert.equal(gate.title,"/park/gate[2]");
  assert.match(gate.body,/A & B/);
  const delta=differences(before,after);
  assert.equal(delta.changed,1);
  assert.ok(delta.examples[0].includes(gate.title));
});

test("rejected XML never yields partial review rows",async()=>{
  for (const text of ["<park><gate></park>","<!DOCTYPE park><park/>","<a>".repeat(81)+"</a>".repeat(81)])
    await assert.rejects(xml(new Blob([text])));
});
