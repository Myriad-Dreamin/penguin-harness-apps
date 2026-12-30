// Split font runs must not invent spaces. Repeated phrases must identify their
// occurrence. Stale ranges and overlarge pages must not produce partial quotes.
import test from "node:test";
import assert from "node:assert/strict";
import { pageText, pageRange, passage } from "../client/pdf.js";

test("a quotation preserves PDF line endings and spaces, not font boundaries",()=>{
  const {words}=pageText({items:[
    {str:"十"},{str:"人"},{str:"",hasEOL:true},{str:"Room "},{str:"2"}
  ]});
  assert.equal(words,"十人\nRoom 2");
  assert.equal(passage(2,words,1,8).excerpt,"人\nRoom ");
});
test("identical text on the same page carries a distinct character range",()=>{
  const words="🌳 east\neast";
  const first=passage(3,words,3,7),last=passage(3,words,8,12);
  assert.equal(first.anchor,"#page=3");
  assert.equal(first.excerpt,last.excerpt);
  assert.ok(last.context.endsWith("8–11"));
  assert.notEqual(first.context,last.context);
});
test("no partial passage survives an invalid range or dense page",()=>{
  assert.equal(passage(1,"note",1,8),undefined);
  assert.equal(passage(1,"   ",0,3),undefined);
  const large=pageText({items:[{str:"page"},{str:"x".repeat(300001)}]});
  assert.ok(large.limited);
  assert.equal(large.words,"");
});

// The browser may represent a drag boundary as a text offset or a child index.
test("dragging up to the next span omits its space; dragging past a run includes every character",()=>{
  const spans=["Notes: ","17.5"," ","hours"].map(textContent=>({nodeType:1,textContent}));
  const {words,starts}=pageText({items:spans.map(span=>({str:span.textContent}))});
  const number={nodeType:3,parentElement:spans[1]};
  function quote(startContainer,startOffset,endContainer,endOffset) {
    const range={startContainer,startOffset,endContainer,endOffset};
    return passage(2,words,...pageRange(range,spans,starts))?.excerpt;
  }
  assert.equal(quote(number,0,spans[2],0),"17.5");
  assert.equal(quote(spans[0],1,number,2),"17");
  assert.equal(quote(spans[1],0,spans[3],1),"17.5 hours");
  assert.equal(quote(number,0,{nodeType:1,textContent:"other view"},1),undefined);
});
