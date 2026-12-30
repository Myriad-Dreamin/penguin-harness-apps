/**
 * - Budget edits and refunds change totals without penny drift. Bad amounts
 *   must not become zero expenses against valid budgets.
 * - Both sides of duplicate receipts stay in the total until verified.
 * - Sales comparisons use stored workbook amounts, not formatted strings.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { delimited } from "../client/sheet.js";
import { summarize } from "../client/analysis.js";
import * as XLSX from "@e965/xlsx";
import { readBook } from "../client/book.js";
import { workbookTable } from "../client/workbook.js";

const csv=s=>delimited(new TextEncoder().encode(s),"csv");

test("compare paired amounts only and recalculate edits without rounding rows",()=>{
  const model=csv("project,cost,budget\nA,0.30,0.10\nA,-0.20,0\nB,,75\nB,1.234,1");
  const setup={group:0,amount:1,base:2};
  const {total,rows}=summarize(model,setup);
  assert.deepEqual(total,{sum:10,base:10,count:2,excluded:2,checks:4});
  assert.deepEqual(rows.map(v=>v.diff),[20,-20,null,null]);
  model.set(2,1,"-0.10");
  assert.equal(summarize(model,setup).total.sum,20);
});

test("locate every duplicate and missing receipt without removing expenses",()=>{
  const model=csv("area,receipt,expense\nEast,019,125\nWest,019,65\nEast,,10\nWest,19,30");
  const {rows,total}=summarize(model,{group:0,amount:2,unique:1});
  assert.deepEqual(rows.filter(v=>v.keyIssue).map(v=>[v.r,v.col]),[[1,1],[2,1],[3,1]]);
  assert.equal(total.sum,23000);
});

test("rank stored sales without counting error codes or an uncached formula",()=>{
  const book=XLSX.utils.book_new();
  const data=[["zone","revenue","target"],["A",1120,1200],["B",2010,1900],
    ["B",{t:"n",f:"C4"},500],["A",{t:"e",v:7},100]];
  const sheet=XLSX.utils.aoa_to_sheet(data);
  sheet.B2.z="#,##0.00";
  XLSX.utils.book_append_sheet(book,sheet,"Sales");
  const file=XLSX.write(book,{type:"array",bookType:"xlsx"});
  const model=workbookTable(readBook(XLSX,new Uint8Array(file),"xlsx")[0]);
  assert.equal(model.get(1,1),"1,120.00");
  const {groups,total}=summarize(model,{group:0,amount:1,base:2});
  assert.deepEqual(groups.map(v=>[v.name,v.sum-v.base]),[["B",11000],["A",-8000]]);
  assert.equal(total.excluded,2);
});
