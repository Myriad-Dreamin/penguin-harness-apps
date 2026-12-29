import JSONL from "jsonl-parse-stringify";
import { records, text } from "./records.js";
import { fields } from "./values.js";

export function viewJSON(view, bytes) {
  const input = text(bytes);
  const lines = ["jsonl","ndjson"].includes(view.source.ext);
  records(view,fields(lines ? (JSONL.default || JSONL).parse(input) : JSON.parse(input)));
}
