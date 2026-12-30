// A selected ID can move, but a missing, reused or duplicate ID must not silently select another element.
// Two identical buttons without a unique ID stay distinguishable only on the original revision.
import test from "node:test";
import assert from "node:assert/strict";
import { address, locate } from "../client/html.js";

test("a moved button follows its unique id, not a recycled id or duplicate",()=>{
  const join={localName:"button",id:"join"};
  const place={...address([join],join),revision:"A"};
  const moved={...join};
  const heading={localName:"h1",id:"join"};
  assert.equal(locate([{localName:"button",id:"info"},moved],place,"B"),moved);
  for (const page of [[],[heading],[heading,moved],[moved,join]]) assert.equal(locate(page,place,"B"),undefined);
});
test("an ordinal never crosses versions, even for identical repeated IDs",()=>{
  for (const id of ["","same","场".repeat(100)]) {
    const page=[{localName:"button",id},{localName:"span"},{localName:"button",id}];
    const place={...address(page,page[2]),revision:"A"};
    assert.notDeepEqual(address(page,page[0]),address(page,page[2]));
    assert.equal(locate(page,place,"A"),page[2]);
    assert.equal(locate(page,place,"B"),undefined);
  }
});
