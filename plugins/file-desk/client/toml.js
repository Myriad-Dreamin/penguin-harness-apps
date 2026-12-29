import { parseTOML, traverseNodes } from "toml-eslint-parser";
import { fields, readText, checkPath } from "./values.js";

export async function parseFile(file) {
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
          (node.type==="TOMLInlineTable" && !node.body.length))
        output.add(path,...node.range,node.type==="TOMLValue");
    },
    leaveNode(){}
  });
  return output.finish();
}
