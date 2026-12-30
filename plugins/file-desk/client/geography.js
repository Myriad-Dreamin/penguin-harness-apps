import { check } from "@placemarkio/check-geojson";
import { gpx, kml } from "@tmcw/togeojson";
import { DOMParser } from "@xmldom/xmldom";
import { geoArea, geoLength, geoStream } from "d3-geo";
import { parseFile as jsonFields } from "./json.js";
import { readText } from "./values.js";
import { zh } from "./tools.js";

const radius = 6371008.8;
const invalid = () => Error(zh("请检查坐标和几何类型。","Check the coordinates and geometry types."));

function decode(raw,ext) {
  if (ext==="geojson") {
    try { return check(raw); }
    catch (err) { throw Error(zh("GeoJSON 有误：","Invalid GeoJSON: ")+(err.issues?.[0]?.message || err.message)); }
  }
  const parser = new DOMParser({onError(){ throw Error(zh("XML 格式有误。","Invalid XML.")); }});
  const doc = parser.parseFromString(raw,"application/xml");
  if (doc.doctype || doc.documentElement.localName!==ext) throw invalid();
  if (ext==="kml") return kml(doc);
  const routes = gpx(doc);
  // togeojson can drop invalid points. Never bridge such a gap with a shorter route.
  const expected = ["wpt","trkpt","rtept"].reduce((n,tag)=>n+doc.getElementsByTagName(tag).length,0);
  let count=0;
  geoStream(routes,{point(){count++;},lineStart(){},lineEnd(){}});
  if (count!==expected) throw invalid();
  return routes;
}

// GeoJSON uses the opposite winding convention to d3's spherical polygons.
// Normalize a drawing copy only: reading and restoring always use the original bytes.
function measure(geometry) {
  const {type,coordinates}=geometry;
  if (type==="Polygon" || type==="MultiPolygon") {
    for (const rings of type==="Polygon"?[coordinates]:coordinates) {
      rings.forEach((ring,i)=>{
        const large=geoArea({type:"Polygon",coordinates:[ring]})>2*Math.PI;
        if (large!==(i>0)) ring.reverse();
      });
    }
    const area=geoArea(geometry);
    if (area>2*Math.PI) throw invalid();
    return {kind:"area",value:area*radius*radius};
  }
  if (type==="LineString" || type==="MultiLineString")
    return {kind:"line",value:geoLength(geometry)*radius};
  if (type==="Point" || type==="MultiPoint") return {kind:"point"};
  throw invalid();
}

export async function parseFile(file,ext) {
  // A valid track can have more vertices than the JSON field editor supports.
  // Its map remains available; only an exact field model can enable edits.
  const doc=ext==="geojson" ? await jsonFields(file,ext).catch(async err=>({
    ...await readText(file),fieldError:err.message
  })) : await readText(file);
  const root=decode(doc.raw,ext);
  if (root.crs) throw Error(zh("请先转换为 WGS 84 经纬度。","Convert to WGS 84 longitude and latitude first."));
  const collection=root.type==="FeatureCollection";
  const features=collection ? root.features : [root.type==="Feature"?root:{geometry:root}];
  const layers=[], keys=new Map();
  let missing=0, total=0;
  function add(geometry,feature,index,part="") {
    if (!geometry) { missing++;return; }
    if (geometry.type==="GeometryCollection") {
      geometry.geometries.forEach((g,i)=>add(g,feature,index,part+"."+(i+1)));
      return;
    }
    let first,last,count=0;
    geoStream(geometry,{
      point(x,y) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>180 || Math.abs(y)>85)
          throw Error(zh("经度须在 ±180°、纬度在 ±85° 内。","Longitude must be within ±180°, latitude within ±85°."));
        first??=[x,y];last=[x,y];count++;
      },lineStart(){},lineEnd(){},polygonStart(){},polygonEnd(){}
    });
    if (!count) throw invalid();
    total+=count;
    if (layers.length>=500 || total>30000)
      throw Error(zh("地图超过 500 个图层或 3 万个顶点。","Map exceeds 500 layers or 30,000 vertices."));
    const {id,properties:p}=feature;
    const label=[p?.name,p?.title,p?.名称,id].find(s=>typeof s==="string" && s.trim());
    const number=(index+1)+part;
    const name=label?.slice(0,100).toWellFormed().replace(/[\p{Cc}\p{Cf}\ufffe\uffff]/gu," ").trim() || "#"+number;
    const identity=typeof id==="string" || Number.isSafeInteger(id)?["id",id]:label?["name",label]:null;
    const key=identity?JSON.stringify([...identity,part]):collection?null:"root"+part;
    if (key) keys.set(key,(keys.get(key)||0)+1);
    const context=ext==="geojson" && collection?"features["+index+"]"+part:ext.toUpperCase()+" #"+number;
    const properties=(collection?'$["features"]['+index+']':'$')+'["properties"]';
    layers.push({geometry,...measure(geometry),first,last,count,key,name,context,number,properties});
  }
  features.forEach((feature,i)=>add(feature.geometry,feature,i));
  if (!layers.length) throw Error(zh("没有可绘制的点、路线或区域。","No points, routes or areas to draw."));
  for (const layer of layers) if (!layer.key || keys.get(layer.key)!==1 || layer.key.length>512) layer.key=null;
  return {...doc,layers,missing};
}
