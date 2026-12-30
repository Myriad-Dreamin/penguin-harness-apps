import { Box3, LoadingManager, Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { zh } from "./tools.js";

const maxFaces = 60000;
function limit() {
  throw Error(zh("请简化为 4 MiB、6 万个三角面以内的静态网格。",
    "Simplify to a static mesh within 4 MiB and 60,000 triangles."));
}
function unsupported() {
  throw Error(zh("需要自包含的静态 GLB（三角面，无压缩）或二进制 STL。",
    "Use a self-contained static GLB (uncompressed triangles) or binary STL."));
}

// GLTFLoader has decoded the container but hasn't resolved any dependencies yet.
// Measure only the base geometry: never fetch URLs or decode embedded textures.
function geometryOnly({json}) {
  const {nodes,meshes,buffers,bufferViews,accessors}=json;
  if (buffers.length!==1 || buffers[0].uri!==undefined || json.skins?.length ||
      json.animations?.length || json.extensionsRequired?.length || json.scenes.length!==1) unsupported();
  if (json.scenes[0].nodes.length>256 || nodes.length>256 || meshes.length>256 || bufferViews.length>2048 || accessors.length>2048) limit();
  let bytes=0, count=0, parts=0;
  for (const b of bufferViews) {
    if (!Number.isSafeInteger(b.byteOffset??0) || !Number.isSafeInteger(b.byteLength) || b.byteLength<=0 || b.extensions) unsupported();
    if ((bytes+=b.byteLength)>8388608) limit();
  }
  for (const a of accessors) {
    if (!Number.isSafeInteger(a.count) || a.count<=0 || a.sparse || !bufferViews[a.bufferView]) unsupported();
    if ((count+=a.count)>1000000) limit();
  }
  // Object3D.clone deep-copies userData per instance. Keep names and transforms,
  // not the source authoring metadata or cameras that this viewer never uses.
  json.cameras=[];
  for (const node of nodes) {
    delete node.camera;
    if (node.children?.length>256 || node.name?.length>160) limit();
    if (node.extensions || node.skin!==undefined || node.weights) unsupported();
    if (node.mesh!==undefined && (parts+=meshes[node.mesh].primitives.length)>512) limit();
  }
  for (const mesh of meshes) {
    delete mesh.extras;
    delete mesh.extensions;
    if (mesh.primitives.length>512 || mesh.name?.length>160) limit();
    for (const primitive of mesh.primitives) {
      if ((primitive.mode??4)!==4 || primitive.extensions || primitive.targets) unsupported();
      primitive.attributes={POSITION:primitive.attributes.POSITION};
      delete primitive.material;
    }
  }
  return {name:"geometry-only"};
}

function part(name,anchor,geometries,matrix) {
  const box=new Box3(), point=new Vector3(), vertices=[];
  for (const {attributes:{position},index} of geometries) {
    const count=index ? index.count : position.count;
    if (!count || count%3 || position.itemSize!==3 || (index && index.itemSize!==1)) unsupported();
    for (let i=0;i<count;i++) {
      point.fromBufferAttribute(position,index ? index.getX(i) : i).applyMatrix4(matrix);
      if (!(point.lengthSq()<1e24)) unsupported();
      box.expandByPoint(point);
      vertices.push(point.x,point.y,point.z);
    }
  }
  return {name,anchor,vertices:new Float64Array(vertices),min:box.min.toArray(),max:box.max.toArray()};
}

export async function parseFile(file,ext) {
  if (file.size>4194304) limit();
  const data=await file.arrayBuffer();
  const parts=[];
  let faces=0;
  if (ext==="stl") {
    // STLLoader allocates from an untrusted face count, even on truncated input.
    if (file.size<84 || file.size!==84+50*new DataView(data).getUint32(80,true)) unsupported();
    if ((file.size-84)/50>maxFaces) limit();
    const geometry=new STLLoader().parse(data);
    parts.push(part("STL","#mesh",[geometry],new Matrix4()));
    faces=parts[0].vertices.length/9;
  } else {
    const loader=new GLTFLoader(new LoadingManager().setURLModifier(unsupported));
    loader.register(geometryOnly);
    const {scene,parser}=await loader.parseAsync(data,"");
    scene.updateMatrixWorld(true);
    // Match a Z-up print bed in mm. Keep one selection per GLB node, even
    // when its triangles are split between several material primitives.
    const bed=new Matrix4().set(1000,0,0,0, 0,0,-1000,0, 0,1000,0,0, 0,0,0,1);
    scene.traverse(object=>{
      const node=parser.associations.get(object)?.nodes;
      if (node===undefined) return;
      const definition=parser.json.nodes[node];
      if (definition.mesh===undefined) return;
      const geometry=object.isMesh ? [object.geometry] :
        object.children.filter(c=>c.isMesh && parser.associations.get(c)?.nodes===undefined).map(c=>c.geometry);
      if (geometry.length!==parser.json.meshes[definition.mesh].primitives.length) unsupported();
      for (const g of geometry) {
        faces+=(g.index || g.attributes.position).count/3;
        if (faces>maxFaces) limit();
      }
      const name=definition.name || parser.json.meshes[definition.mesh].name || "";
      if (typeof name!=="string") unsupported();
      parts.push(part(name,"#node="+node,geometry,bed.clone().multiply(object.matrixWorld)));
    });
  }
  if (!faces || !parts.length) unsupported();
  const box=new Box3();
  for (const p of parts) {
    box.expandByPoint(new Vector3(...p.min)).expandByPoint(new Vector3(...p.max));
  }
  if (box.min.equals(box.max)) unsupported();
  return {parts,faces,min:box.min.toArray(),max:box.max.toArray()};
}
