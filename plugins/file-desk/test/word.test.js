/**
 * - A new heading must not turn later unchanged terms into apparent edits.
 * - Deleting a repeated clause must not attach that clause to a surviving one.
 * - Do not report unchanged text when a rewrite exceeds the comparison budget.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { paragraphChanges } from "../client/word.js";

test("a new heading and a changed amount use old and new paragraph positions",()=>{
  const before=["Design","600","Due on receipt"];
  const after=["Quotation","Design","1200","Due on receipt"];
  assert.deepEqual(paragraphChanges(before,after),[
    {old:0,current:0,removed:[],added:["Quotation"]},
    {old:1,current:2,removed:["600"],added:["1200"]}
  ]);
  assert.deepEqual(paragraphChanges(after,after),[]);
});

test("removing a duplicate clause has no new text to cite",()=>{
  const changes=paragraphChanges(["Scope","A","A","Payment"],["Scope","A","Payment"]);
  assert.equal(changes.length,1);
  assert.deepEqual(changes[0].removed,["A"]);
  assert.deepEqual(changes[0].added,[]);
});

test("a wholesale rewrite can stop without pretending the text matches",()=>{
  assert.equal(paragraphChanges(Array(1000).fill("old"),Array(1000).fill("new")),undefined);
});
