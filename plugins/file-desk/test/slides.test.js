/**
 * - Two labels show the same value. Only the selected object's ID, name and value enter the draft.
 * - A move with no text edit, an added slide and a note-only edit must not be lost.
 * - Replacing an image in place changes its slide, not the citation text.
 * - A damaged file cannot yield an actionable deck.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseFile } from "../client/deck.js";
import { slideReference, slideChanges } from "../client/slides.js";

const target={id:"7",name:"Actual",text:"68%",bounds:{x:85,y:10,width:120,height:130}};
const page={number:2,notes:"Hold for questions",shapes:[{...target,id:"4",name:"Plan"},target]};
const cover={number:1,shapes:[],notes:""};
const deck={width:1280,height:720,slides:[cover,page]};

test("equal values on a slide keep distinct anchors and do not disclose notes",()=>{
  assert.deepEqual(slideReference(page,target),{anchor:"#slide=2&shape=7",context:"Actual",excerpt:"68%"});
  assert.equal(slideReference(page,page.shapes[0]).anchor,"#slide=2&shape=4");
  assert.equal(slideReference(page).excerpt,"68%\n68%");
  assert.deepEqual(slideReference(page,"notes"),{anchor:"#slide=2&notes",excerpt:page.notes});
});
test("the comparison reports moves and notes separately from values and slide count",()=>{
  const changed={...page,shapes:[page.shapes[0],{...target,bounds:{...target.bounds,x:65}}]};
  assert.deepEqual(slideChanges(deck,deck),[]);
  const result=slideChanges(deck,{...deck,slides:[cover,changed,{...cover,number:3}]});
  assert.deepEqual(result.map(line=>line.page),[2,3]);
  assert.match(result[0].text,/#7.*position/i);
  assert.doesNotMatch(result[0].text,/#4/);
  const notes={...page,notes:"Discuss cost"};
  assert.match(slideChanges(deck,{...deck,slides:[cover,notes]})[0].text,/notes/i);
  assert.deepEqual(slideChanges(deck,{...deck,slides:[cover]}).map(line=>line.page),[2]);
});
test("image replacement is visible even at the same position, but data stays out of citations",()=>{
  const photo={id:"9",name:"Entrance",text:"",visuals:["image-a"]};
  const a={...cover,shapes:[photo]};
  const b={...cover,shapes:[{...photo,visuals:["image-b"]}]};
  const diff=slideChanges({slides:[a]},{slides:[b]});
  assert.equal(diff.length,1);
  assert.match(diff[0].text,/#9 Entrance/);
  assert.equal(slideReference(a,photo).excerpt,"");
});
test("an invalid archive does not yield a partial deck",async()=>{
  await assert.rejects(parseFile(new Blob(["not an office document"])));
});
