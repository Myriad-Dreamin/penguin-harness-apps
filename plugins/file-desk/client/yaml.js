import { parse } from "yaml";
import { fields } from "./values.js";
import { records, text } from "./records.js";

export function viewYAML(view, bytes) {
  records(view,fields(parse(text(bytes),{maxAliasCount:0,intAsBigInt:true})));
}
