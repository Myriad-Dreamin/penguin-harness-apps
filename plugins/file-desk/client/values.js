import { zh } from "./tools.js";

export async function readText(file) {
  if (file.size>2*1024*1024) throw Error(zh("结构化文本超过 2 MiB。","Structured text exceeds 2 MiB."));
  const bytes=new Uint8Array(await file.arrayBuffer());
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if (raw.includes("\0")) throw Error(zh("检测到二进制内容。","Unexpected binary data."));
  return {raw,bom:bytes[0]===239 && bytes[1]===187 && bytes[2]===191};
}

export function checkPath(path) {
  if (path.length>80) throw Error(zh("字段层数超过 80。","More than 80 levels."));
}

// Types come from each reader, never from how a literal looks in the file.
export function kindOf(value) {
  if (value===null) return "null";
  if (value instanceof Date) return "date";
  return typeof value==="bigint" ? "number" : typeof value;
}

export function typeName(kind) {
  return zh({boolean:"布尔值",number:"数字",string:"字符串",object:"对象",array:"数组",date:"日期时间"}[kind] ?? kind,kind);
}

// Retain source spans, not a re-serialized object. In particular, numbers never
// round-trip through a JS Number, and dotted names are single path segments.
export function fields(source) {
  const entries=[], names=new Set();
  let total=0;
  function add(path,start,end,kind,scalar=true) {
    checkPath(path);
    const title="$"+path.map(k=>"["+JSON.stringify(k)+"]").join("");
    total+=title.length;
    if (entries.length>=10000 || total>2_000_000 || title.length>2000)
      throw Error(zh("字段过多或路径太长。","Too many fields or path too long."));
    if (names.has(title)) throw Error(zh("字段路径重复。","Duplicate field path."));
    names.add(title);
    const body=source.raw.slice(start,end);
    // The anchor is text in the composer, not a URL. Keep ordinary key paths legible.
    const pathAnchor="#path="+(["#","%","&"].some(c=>title.includes(c))?encodeURIComponent(title):title);
    entries.push({title,body,start,end,kind,editable:scalar && end>start && end-start<=65536,
      key:title,stable:!path.some(Number.isInteger),
      anchor:pathAnchor.length<=256?pathAnchor:"#entry="+(entries.length+1)});
  }
  return {add,finish(){
    if (!entries.length) throw Error(zh("没有可读取的字段。","No readable fields."));
    return {...source,entries};
  }};
}
