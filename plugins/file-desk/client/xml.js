import { records, text } from "./records.js";
import { zh } from "./tools.js";

export function viewXML(view, bytes) {
  const doc = new DOMParser().parseFromString(text(bytes),"application/xml");
  if (doc.querySelector("parsererror")) throw Error(zh("请检查 XML 格式。","Check the XML syntax."));
  const items = [];
  // Keep only direct text. Never move an element, resource or stylesheet into the page.
  const nodes = doc.createTreeWalker(doc,NodeFilter.SHOW_ELEMENT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (items.length >= 10000) throw Error(zh("元素超过 1 万项。","More than 10,000 elements."));
    const attrs = Array.from(node.attributes,a=>a.name+"="+JSON.stringify(a.value));
    const content = Array.from(node.childNodes,n=>n.nodeType === Node.TEXT_NODE ||
      n.nodeType === Node.CDATA_SECTION_NODE ? n.textContent : "").join("").trim();
    const index = items.length+1;
    items.push({title:index+"   "+node.tagName,body:[...attrs,content].filter(Boolean).join("\n"),
      anchor:"#element="+index});
  }
  records(view,items);
}
