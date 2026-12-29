import Papa from "papaparse";
import { zh } from "./tools.js";

const limit = () => Error(zh("表格过大。请将每张表拆到 20 万格、5 万行、512 列以内。","Use up to 200,000 cells, 50,000 rows and 512 columns per sheet."));
export function checkGrid(height,width) {
  if (height > 50_000 || width > 512 || height * width > 200_000) throw limit();
}
export function column(i) {
  let label = "";
  for (let n = i + 1; n > 0; n = Math.floor((n-1) / 26)) label = String.fromCharCode(65+(n-1)%26) + label;
  return label;
}

export async function parseFile(file,ext) {
  return parseTable(new Uint8Array(await file.arrayBuffer()),ext);
}
export function delimited(bytes,ext) {
  return tableModel(parseTable(bytes,ext));
}
function parseTable(bytes, ext) {
  const bom = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191;
  let raw;
  try { raw = new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
  catch { throw Error(zh("不是 UTF-8，请将文件另存为 UTF-8 后打开。","Save the original as UTF-8 before editing.")); }
  if (raw.includes("\0")) throw Error(zh("疑似二进制文件，请确认格式。","Unexpected binary data."));
  const delimiter = ext === "csv" ? "," : "\t";
  const rows = [], starts = [0];
  let width = 1, newline = "\n";
  Papa.parse(raw, { delimiter, skipEmptyLines:false, step(result) {
    if (result.errors.length) throw Error(zh("请检查第 "+(rows.length+1)+" 行的引号或分隔符，未改动文件。",
      "Check quoting or delimiters at row "+(rows.length+1)+". The file was not changed."));
    if (result.data.some(value=>value.length>65536))
      throw Error(zh("单元格超过 65536 个字符。","A cell exceeds 65,536 characters."));
    newline = result.meta.linebreak;
    rows.push(result.data);
    width = Math.max(width, result.data.length);
    checkGrid(rows.length,width);
    starts.push(result.meta.cursor);
  }});
  if (rows.length && starts.at(-2) === raw.length && raw.endsWith(newline)) { rows.pop(); starts.pop(); }
  if (!rows.length) { rows.push([""]); starts.push(0); }

  return {rows,starts,raw,width,bom,delimiter,newline};
}

export function tableModel({rows,starts,raw,width,bom,delimiter,newline}) {
  const changes = new Map();
  const index = (r,c) => r * width + c;
  function get(r,c) { return changes.get(index(r,c)) ?? rows[r][c] ?? ""; }
  function set(r,c,text) {
    if ((rows[r][c] ?? "") === text) changes.delete(index(r,c));
    else changes.set(index(r,c),text);
  }
  function restore(pairs) {
    if (!Array.isArray(pairs)) return;
    for (const pair of pairs) {
      if (!Array.isArray(pair)) continue;
      const [k,value] = pair;
      if (Number.isInteger(k) && k>=0 && k<rows.length*width && typeof value === "string") changes.set(k,value);
    }
  }
  function serialize() {
    if (!changes.size) return (bom?"\ufeff":"") + raw;
    const edited = new Map();
    for (const [k,val] of changes) {
      const r = Math.floor(k / width);
      if (!edited.has(r)) edited.set(r,rows[r].slice());
      edited.get(r)[k % width] = val;
    }
    const chunks = rows.map((row,i) => {
      const original = raw.slice(starts[i],starts[i+1]);
      if (!edited.has(i)) return original;
      return Papa.unparse([edited.get(i)],{delimiter,newline}) + (original.endsWith(newline) ? newline : "");
    });
    return (bom?"\ufeff":"") + chunks.join("");
  }
  return { width, height:rows.length, get, set, restore, serialize, changes,
    changed:(r,c) => changes.has(index(r,c)) };
}
export function exportSheet(table) {
  return "\ufeff"+Papa.unparse(table, { escapeFormulae:true });
}
