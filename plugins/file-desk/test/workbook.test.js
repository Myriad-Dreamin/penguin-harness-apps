/**
 * - A formula can change without a changed cache, or the other way around.
 * - Visibility and size limits apply per sheet. A sample may never claim the
 *   omitted cells were removed.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "@e965/xlsx";
import { parseFile } from "../client/sheets.js";
import { at, compareBooks, describe } from "../client/book.js";

function book(formula,total,wide=false) {
  const b=XLSX.utils.book_new();
  const visible=XLSX.utils.aoa_to_sheet([["id","value","total"],["A",2,{t:"n",f:formula,v:total}]]);
  if (wide) visible["!ref"]="A1:ZZ100";
  XLSX.utils.book_append_sheet(b,visible,"Cost");
  XLSX.utils.book_append_sheet(b,XLSX.utils.aoa_to_sheet([["internal"]]),"Hidden");
  XLSX.utils.book_set_sheet_visibility(b,1,1);
  return new Blob([XLSX.write(b,{bookType:"xlsx",type:"array"})]);
}
test("distinguish formula-only, cache-only and combined changes on visible sheets",async()=>{
  const old=await parseFile(book("B2*2",4),"xlsx");
  assert.deepEqual(old.map(v=>v.name),["Cost"]);
  assert.match(describe(at(old[0],1,2)),/=B2\*2.*4/);
  for (const [formula,value,f,v] of [["2*B2",4,1,0],["B2*2",6,0,1],["B2*3",6,1,1]]) {
    const diff=compareBooks(old,await parseFile(book(formula,value),"xlsx"));
    assert.equal(diff.formulas,f);
    assert.equal(diff.values,v);
    assert.ok(diff.examples[0].includes("Cost!C2"));
  }
});
test("a formula without a cached result is distinct from a zero result",async()=>{
  const missing=await parseFile(book("B2*0",undefined),"xlsx");
  const zero=await parseFile(book("B2*0",0),"xlsx");
  assert.equal(at(missing[0],1,2).raw,null);
  assert.match(describe(at(missing[0],1,2)),/No cached value/);
  assert.equal(at(zero[0],1,2).raw,"0");
  assert.equal(compareBooks(missing,zero).values,1);
});
test("oversize worksheets only expose a bounded sample; a corrupt file has no model",async()=>{
  const first=await parseFile(book("B2*2",4,true),"xlsx");
  assert.equal(first[0].partial,true);
  assert.ok(first[0].height<=40 && first[0].width<=12);
  assert.equal(at(first[0],1,0).value,"A");
  await assert.rejects(parseFile(new Blob(["wrong format"]),"xlsx"));
  await assert.rejects(parseFile(new Blob(["PKtruncated"]),"xlsx"));
});
