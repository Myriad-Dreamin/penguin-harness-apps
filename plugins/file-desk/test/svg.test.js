/**
 * - Inserting another layer must not move the selection to an unrelated element.
 * - A deleted, anonymous or repurposed layer must be selected again after an update.
 * - A large print layout offers only PNG sizes that fit a bounded canvas.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { findLayer, pngSizes } from "../client/svg.js";

const title={index:1,tag:"text",id:"headline",revision:"v1"};
const next=[{index:1,tag:"text",id:"caption"},{index:2,tag:"text",id:"headline"}];

test("review follows the same shape after a layer insertion",()=>{
  assert.equal(findLayer(next,title,"v2"),1);
});
test("a missing ID or changed kind cannot inherit a previous selection",()=>{
  assert.equal(findLayer(next.slice(0,1),title,"v2"),-1);
  assert.equal(findLayer(next,{...title,tag:"path"},"v2"),-1);
  const anonymous={...title,id:""};
  assert.equal(findLayer([anonymous],anonymous,"v1"),0);
  assert.equal(findLayer([anonymous],anonymous,"v2"),-1);
});
test("PNG sizes preserve aspect and do not allocate a poster-sized canvas by mistake",()=>{
  assert.ok(pngSizes(64,64).some(([w,h])=>w===128 && h===128));
  assert.deepEqual(pngSizes(8000,5000),[[4000,2500]]);
  assert.deepEqual(pngSizes(0,0),[]);
});
