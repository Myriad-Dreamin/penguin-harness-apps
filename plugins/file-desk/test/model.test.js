/**
 * - GLB nodes share a name and a mesh. Measurements reflect each placement in print axes.
 * - A binary STL keeps the exported bed dimensions. A cut-off copy is not measurable.
 * - A model pointing to a separate buffer must fail before a network request.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { parseFile } from "../client/mesh.js";

test("shared geometry has distinct GLB node references and transformed millimetre bounds",async t=>{
  if (!globalThis.FileReader) {
    globalThis.FileReader=class {
      async readAsArrayBuffer(blob) { this.result=await blob.arrayBuffer(); this.onloadend(); }
    };
    t.after(()=>delete globalThis.FileReader);
  }
  const one=new Mesh(new BoxGeometry(.04,.03,.06),new MeshStandardMaterial());
  one.name="Cup";
  const two=one.clone();
  two.position.set(.1,.03,0);
  two.scale.y=2;
  const glb=await new GLTFExporter().parseAsync(new Scene().add(one,two),{binary:true});
  const {parts}=await parseFile(new Blob([glb]),"glb");
  assert.deepEqual(parts.map(p=>p.name),["Cup","Cup"]);
  assert.notEqual(parts[0].anchor,parts[1].anchor);
  assert.deepEqual(parts.map(p=>p.max.map(Math.round)),[[20,30,15],[120,30,60]]);
});

test("binary STL preserves the print bounds and refuses a truncated part",async()=>{
  const box=new Mesh(new BoxGeometry(30,18,74));
  const file=new Blob([new STLExporter().parse(box,{binary:true})]);
  const mesh=await parseFile(file,"stl");
  assert.deepEqual(mesh.min,[-15,-9,-37]);
  assert.deepEqual(mesh.max,[15,9,37]);
  await assert.rejects(parseFile(file.slice(0,file.size-1),"stl"));
});

test("external geometry cannot trigger a secondary read",async t=>{
  const fetch=t.mock.method(globalThis,"fetch",()=>{throw Error("unexpected request");});
  const json={asset:{version:"2.0"},buffers:[{uri:"https://example.invalid/part.bin",byteLength:120}]};
  await assert.rejects(parseFile(new Blob([JSON.stringify(json)]),"glb"),/self-contained/);
  assert.equal(fetch.mock.callCount(),0);
});
