import { parseTOML, traverseNodes } from "toml-eslint-parser";
import { fields, readText, kindOf, checkPath } from "./values.js";
import { parseFile as json } from "./json.js";

export async function parseFile(file,ext) {
  if (ext==="json") return json(file,ext);
  const source=await readText(file), output=fields(source);
  const paths=new WeakMap();
  traverseNodes(parseTOML(source.raw),{
    enterNode(node,parent) {
      let path=paths.get(parent) || [];
      if (parent?.type==="TOMLArray") path=[...path,parent.elements.indexOf(node)];
      if (node.type==="TOMLTable") path=node.resolvedKey;
      if (node.type==="TOMLKeyValue")
        path=[...path,...node.key.keys.map(k=>k.name ?? k.value)];
      checkPath(path);
      paths.set(node,path);
      if (node.type==="TOMLValue" || (node.type==="TOMLArray" && !node.elements.length) ||
          (node.type==="TOMLInlineTable" && !node.body.length)) {
        const kind=node.type==="TOMLValue" ? kindOf(node.value) : node.type==="TOMLArray" ? "array" : "object";
        output.add(path,...node.range,kind,node.type==="TOMLValue");
      }
    },
    leaveNode(){}
  });
  return output.finish();
}
