/**
 * - Two ZIP members share a basename. The directory keeps both full paths without opening either.
 * - A dotted key and an equivalent-looking nested path keep separate citations, even after search.
 * - A calendar contains a recurring meeting. Its stored time zone survives and no new event is invented.
 * - A database sample retains large IDs, nulls and binary sizes without exporting the sample as a full table.
 * - A VCF contains two people. Telephone numbers stay with the right person.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { contents } from "../client/zip.js";
import { sample } from "../client/sample.js";
import { parseFile } from "../client/json.js";
import { calendarEntries } from "../client/calendar.js";

globalThis.document = {documentElement:{lang:"en"}};
const bytes = text => new TextEncoder().encode(text);

test("ZIP citations identify the correct folder, even for an empty member",async()=>{
  const items = await contents(zipSync({"a/log.txt":bytes("one"),"b/log.txt":bytes("")}));
  assert.deepEqual(items.map(e=>e.title),["a/log.txt","b/log.txt"]);
  assert.notEqual(items[0].anchor,items[1].anchor);
  assert.match(items[1].body,/^0 B/);
});
test("a dotted key, an array and a literal numeric key have unambiguous paths",async()=>{
  const {entries:items} = await parseFile(new Blob([JSON.stringify({"a.b":0,a:{b:false},b:[null],c:{"0":"#"}})]),"json");
  assert.deepEqual(items.map(e=>decodeURIComponent(e.anchor)),
    ['#path=$["a.b"]','#path=$["a"]["b"]','#path=$["b"][0]','#path=$["c"]["0"]']);
  assert.deepEqual(items.map(e=>e.body),["0","false","null",'"#"']);
});
test("one recurring meeting retains its source zone",()=>{
  const data = bytes("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:Review\r\nDTSTART;TZID=Asia/Shanghai:20260909T120000\r\nRRULE:FREQ=DAILY\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n");
  const entries = calendarEntries(data,false);
  assert.equal(entries.length,1);
  assert.match(entries[0].body,/12:00:00 Asia\/Shanghai/);
});
test("two people in a vCard file keep separate details",()=>{
  const data = bytes(["Quinn","Lou"].map((n,i)=>"BEGIN:VCARD\r\nVERSION:4.0\r\nFN:"+n+"\r\nTEL:123"+i+"\r\nEND:VCARD\r\n").join(""));
  const cards = calendarEntries(data,true);
  assert.deepEqual(cards.map(c=>[c.title,c.body]),[["Quinn","1230"],["Lou","1231"]]);
});

test("database cells keep exact IDs and show byte counts rather than expanding binary content",()=>{
  const table = sample(["id","memo","photo"],[[9007199254740993n,null,new Uint8Array(1024)]]);
  assert.equal(table.get(0,0),"id");
  assert.deepEqual([0,1,2].map(i=>table.get(1,i)),["9007199254740993","NULL","[1024 B]"]);
  assert.equal(table.export,undefined);
});
