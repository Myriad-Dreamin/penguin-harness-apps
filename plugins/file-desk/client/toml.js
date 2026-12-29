import { parse } from "smol-toml";
import { fields } from "./values.js";
import { records, text } from "./records.js";

export function viewTOML(view, bytes) {
  records(view,fields(parse(text(bytes),{integersAsBigInt:"asNeeded"})));
}
