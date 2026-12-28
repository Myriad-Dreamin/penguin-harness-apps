import test from "node:test";
import assert from "node:assert/strict";
import { delimited,column,exportSheet } from "../client/sheet.js";
globalThis.document={documentElement:{lang:"zh-CN"}};
const parse=(s,ext="csv")=>delimited(new TextEncoder().encode(s),ext);

test("one edit leaves the UTF-8 BOM, untouched quoted rows, leading zeros and CRLF intact",()=>{
  const s='\ufeff"单号","款项","进度"\r\n001,"North, East",待签\r\n002,"报价\r\n含""税""",未付\r\n';
  const m=parse(s);
  assert.deepEqual([m.height,m.width,m.get(2,1)],[3,3,'报价\r\n含"税"']);
  assert.equal(m.serialize(),s);
  m.set(1,2,"已签");
  assert.equal(m.serialize(),s.replace("待签","已签"));
  m.set(1,2,"待签");
  assert.equal(m.changes.size,0);
  assert.equal(m.serialize(),s);
});
test("ragged TSV, a literal tab and empty records are not a comma file",()=>{
  const s="a\tb\tc\n1\n\t\tend\n\n";
  const m=parse(s,"tsv");
  assert.equal(m.height,4);
  m.set(1,2,"x\ty");
  assert.equal(m.serialize(),'a\tb\tc\n1\t\t"x\ty"\n\t\tend\n\n');
});
test("edit, serialize then reopen exact multi-line field and quote",()=>{
  const m=parse("product,cost\nbread,25");
  m.set(1,0,'rice,\n"bread"');
  assert.equal(parse(m.serialize()).get(1,0),'rice,\n"bread"');
  assert.equal(parse(m.serialize()).height,2);
  for(const s of ["","\r\n","\n\n","\ufeff","a\n\nb\n",'id,n\n"x","y"']) assert.equal(parse(s).serialize(),s);
});
test("reject malformed input rather than silently rewriting it",()=>{
  assert.throws(()=>parse('a,b\nfoo,"unterminated'));
  assert.throws(()=>parse("x".repeat(1)+"\0y"));
  assert.throws(()=>delimited(Uint8Array.of(0xff,0xff),"csv"));
  assert.throws(()=>parse(",".repeat(513)));
});
test("coordinates and explicitly exported sheet values",()=>{
  assert.deepEqual([0,25,26,51,52,701,702].map(column),["A","Z","AA","AZ","BA","ZZ","AAA"]);
  assert.ok(exportSheet([["=1+2"]]).includes("'=1+2"));
});
