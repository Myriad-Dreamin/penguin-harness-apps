import test from "node:test";
import assert from "node:assert/strict";
import { delimited } from "../client/sheet.js";
import { tableKeys, compareTables } from "../client/table-keys.js";
import { changes } from "../client/diff.js";

globalThis.document = {documentElement:{lang:"en"}};
const bytes = text => new TextEncoder().encode(text);
const csv = text => delimited(bytes(text),"csv");
const original=csv("id,category,cost\nA01,Sign,2300\nB02,Print,1650\n");

test("a budget follows the ID and field, not the old row and column numbers",()=>{
  const selected=tableKeys(original).at(2,2);
  const sorted=csv("category,cost,id\nPrint,1750,B02\nSign,2300,A01\n");
  assert.deepEqual(tableKeys(sorted).find(selected),{r:1,c:1});
  const next=csv("id,category,cost\nB02,Print,1750\nA01,Sign,2300\n");
  assert.deepEqual(compareTables(original,next),{keyed:true,changed:1,moved:2,added:0,removed:0,
    examples:[["B02 · C2","1650","→","1750"]]});
});
test("duplicate or missing identifiers and duplicate headers never resolve to the first match",()=>{
  const id=tableKeys(original).at(2,2);
  for(const bad of ["id,cost\nB02,45\nB02,56","vendor,cost\nB02,45","id,cost\nC03,99","id,cost,cost\nB02,45,99"]) {
    assert.equal(tableKeys(csv(bad))?.find(id),undefined);
  }
});
test("a TSV edit preserves BOM, CRLF and untouched quoted records",()=>{
  const tab=delimited(bytes('\ufeffid\tcost\r\n"A01"\t2300\r\nB02\t1650\r\n'),"tsv");
  tab.set(2,1,"1750");
  assert.equal(tab.serialize(),'\ufeffid\tcost\r\n"A01"\t2300\r\nB02\t1750\r\n');
});
test("two patch files with the same line address have distinct selectable hunks",()=>{
  const patch=name=>"--- a/"+name+"\n+++ b/"+name+"\n@@ -1 +1 @@\n-1650\n+1750\n";
  const entries=changes(bytes(patch("x/fee.csv")+patch("y/fee.csv")));
  assert.deepEqual(entries.map(x=>x.anchor),["#file=1&hunk=1","#file=2&hunk=1"]);
  assert.match(entries[1].title,/y\/fee\.csv/);
  assert.equal(entries[1].body,"-1650\n+1750");
  assert.throws(()=>changes(bytes("not a patch")));
});
