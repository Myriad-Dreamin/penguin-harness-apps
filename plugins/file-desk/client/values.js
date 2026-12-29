import { zh } from "./tools.js";

// Preserve keys as individual segments. A key "a.b" and a nested a → b never share a path.
export function fields(root) {
  const result = [];
  let labelSize = 0;
  function visit(value, path) {
    if (result.length >= 10000 || path.length > 80) throw Error(zh("数据层数或字段过多。","Too many levels or fields."));
    const container = value && typeof value === "object" && !(value instanceof Date);
    const keys = container ? Object.keys(value) : null;
    if (keys?.length) {
      if (keys.length > 10000) throw Error(zh("字段超过 1 万项。","More than 10,000 fields."));
      for (const key of keys)
        visit(value[key],[...path,Array.isArray(value) ? Number(key) : key]);
      return;
    }
    const title = "$"+path.map(k=>"["+JSON.stringify(k)+"]").join("");
    labelSize += title.length;
    if (labelSize > 2_000_000) throw Error(zh("字段路径太长。","Field paths are too long."));
    const body = typeof value === "bigint" ? String(value) : JSON.stringify(value);
    result.push({title,body,anchor:"#path="+encodeURIComponent(title)});
  }
  visit(root,[]);
  return result;
}
