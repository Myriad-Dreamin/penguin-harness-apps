import { parseDocument, isScalar, isMap, isSeq } from "yaml";
import { fields, readText, kindOf, checkPath } from "./values.js";
import { zh } from "./tools.js";
import { parseFile as json } from "./json.js";

export async function parseFile(file,ext) {
  if (ext==="json") return json(file,ext);
  const source=await readText(file), output=fields(source);
  const doc=parseDocument(source.raw,{stringKeys:true,uniqueKeys:true,prettyErrors:false});
  const issue=doc.errors[0] || doc.warnings[0];
  if (issue) throw issue;
  function collect(node,path) {
    checkPath(path);
    if (!node?.range || node.anchor || node.tag || !(isMap(node) || isSeq(node) || isScalar(node)))
      throw Error(zh("此 YAML 含锚点、别名、标签或空文档。","YAML anchors, aliases, tags or an empty document."));
    if (isMap(node) && node.items.length) {
      for (const {key,value} of node.items) {
        if (!isScalar(key) || typeof key.value!=="string" || key.anchor || key.tag)
          throw Error(zh("仅支持字符串键。","Use string keys."));
        collect(value,[...path,key.value]);
      }
    } else if (isSeq(node) && node.items.length) {
      node.items.forEach((value,i)=>collect(value,[...path,i]));
    } else {
      const kind=isMap(node) ? "object" : isSeq(node) ? "array" : kindOf(node.value);
      output.add(path,node.range[0],node.range[1],kind,isScalar(node) &&
        node.type!=="BLOCK_LITERAL" && node.type!=="BLOCK_FOLDED");
    }
  }
  collect(doc.contents,[]);
  return output.finish();
}
