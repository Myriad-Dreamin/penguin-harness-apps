/**
 * - Separate GPX segments never include the travel between recordings.
 * - A hole reduces an area's size regardless of ring winding. The source stays intact.
 * - A KML reference to a remote image is not a map layer.
 * - Invalid points must not turn into an apparently shorter route.
 * - A literal change on one layer preserves a similarly named field and every other byte.
 * - A long route remains readable without offering partial field edits.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseFile } from "../client/geography.js";
import { serialize, verifyEdit } from "../client/entries.js";

const read=(text,ext)=>parseFile(new Blob([text]),ext);
test("GPX reports two runs, not the gap between them",async()=>{
  const {layers:[track]}=await read('<gpx><trk><name>Hill</name>'+
    '<trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.01"/></trkseg>'+
    '<trkseg><trkpt lat="0" lon="2"/><trkpt lat="0" lon="2.01"/></trkseg></trk></gpx>',"gpx");
  assert.equal(Math.round(track.value),2224);
  assert.equal(track.name,"Hill");
});

test("GeoJSON excludes the courtyard without changing source text",async()=>{
  const text=JSON.stringify({type:"Polygon",coordinates:[
    [[0,0],[.02,0],[.02,.02],[0,.02],[0,0]],
    [[.005,.005],[.015,.005],[.015,.015],[.005,.015],[.005,.005]]
  ]});
  const {layers:[park],raw}=await read(text,"geojson");
  assert.ok(park.value>3700000 && park.value<3720000);
  assert.equal(raw,text);
});

test("KML keeps the landmark, not the external style",async()=>{
  const {layers}=await read('<kml><Placemark><name>Pier</name><Style><IconStyle>'+
    '<Icon><href>https://example.invalid/untrusted.png</href></Icon></IconStyle></Style>'+
    '<Point><coordinates>120,31</coordinates></Point></Placemark></kml>',"kml");
  assert.deepEqual(layers.map(l=>[l.name,l.first]),[["Pier",[120,31]]]);
  assert.equal(JSON.stringify(layers).includes("untrusted"),false);
});

test("an invalid point stops the map rather than silently connecting its neighbours",async()=>{
  await assert.rejects(read('<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="none" lon="1"/>'+
    '<trkpt lat="0" lon="2"/></trkseg></trk></gpx>',"gpx"));
  await assert.rejects(read('{"type":"LineString","coordinates":[[0,0],[90,160]]}',"geojson"));
});

test("rename just the selected layer's dotted property, preserving coordinates and BOM",async()=>{
  const entry='{"type":"Feature","properties":{"a.b":"Pier","a":{"b":"Pier"}},'+
    '"geometry":{"type":"Point","coordinates":[120.0000000000000001,30]}}';
  const raw='\ufeff{"type":"FeatureCollection",\r\n "features":['+entry+', '+entry+']}';
  const doc=await read(raw,"geojson");
  const i=doc.entries.findIndex(e=>e.key===doc.layers[1].properties+'["a.b"]');
  assert.equal(doc.entries[i].anchor,'#path=$["features"][1]["properties"]["a.b"]');
  const edits=new Map([[i,'"Quay"']]);
  const result=serialize(doc,edits);
  verifyEdit(doc,edits,await read(result,"geojson"));
  assert.equal(result,raw.replace(entry+', '+entry,entry+', '+entry.replace("Pier","Quay")));
});

test("a long route still has a map, never a partial property editor",async()=>{
  const coordinates=Array.from({length:5100},(_,i)=>[i/10000,30]);
  const doc=await read(JSON.stringify({type:"LineString",coordinates}),"geojson");
  assert.equal(doc.layers[0].count,5100);
  assert.ok(doc.layers[0].value>49000);
  assert.equal(doc.entries,undefined);
  assert.ok(doc.fieldError);
});
