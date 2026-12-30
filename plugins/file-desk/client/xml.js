import { SaxesParser } from "saxes";
import { readText } from "./values.js";
import { zh } from "./tools.js";

// Show direct text and attributes without creating a DOM or resolving external resources.
// Sibling numbers identify positions, not identities to carry to a new revision.
export async function parseFile(file) {
  const {raw}=await readText(file);
  const parser=new SaxesParser({xmlns:true});
  const entries=[], stack=[];
  let total=0;
  parser.on("doctype",()=>{throw Error(zh("不支持含 DTD 的 XML。","XML with a DTD is not supported."));});
  parser.on("xmldecl",({encoding})=>{
    if (encoding && new TextDecoder(encoding).encoding!=="utf-8")
      throw Error(zh("请使用 UTF-8 编码的 XML。","Use UTF-8 XML."));
  });
  parser.on("opentag",({name,attributes})=>{
    const parent=stack.at(-1);
    const ordinal=(parent?.counts.get(name) ?? 0)+1;
    parent?.counts.set(name,ordinal);
    const title=parent ? parent.item.title+"/"+name+"["+ordinal+"]" : "/"+name;
    total+=title.length;
    if (entries.length>=10000 || stack.length>=80 || total>2_000_000 || title.length>2000)
      throw Error(zh("XML 元素过多或路径过长。","Too many XML elements or path too long."));
    const item={key:title,title,anchor:"#element="+(entries.length+1)};
    entries.push(item);
    const attrs=Object.values(attributes).map(a=>"@"+a.name+"="+JSON.stringify(a.value)).sort();
    stack.push({item,attrs,text:[],counts:new Map()});
  });
  const direct=text=>stack.at(-1)?.text.push(text);
  parser.on("text",direct);
  parser.on("cdata",direct);
  parser.on("closetag",()=>{
    const {item,attrs,text,counts}=stack.pop();
    const body=text.join("");
    if (body && (!counts.size || body.trim())) attrs.push(JSON.stringify(body));
    item.body=attrs.join("\n");
  });
  parser.write(raw).close();
  return {entries};
}
