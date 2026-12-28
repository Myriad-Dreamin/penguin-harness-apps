import { library, zh } from "./tools.js";
import { checkArchive } from "./archive.js";
import { checkGrid, exportSheet } from "./sheet.js";
import { viewTable } from "./tables.js";

export async function viewWorkbook(view, bytes) {
  const book = await workbook(bytes, view.source.ext);
  return viewTable(view, null, book);
}

async function workbook(bytes, ext) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) checkArchive(bytes);
  else if (ext !== "xls" || bytes[0] !== 0xd0 || bytes[1] !== 0xcf) {
    throw Error(zh("此工作簿格式不匹配。","This file is not a supported workbook."));
  }
  await library("xlsx");
  const book = XLSX.read(bytes, {type:"array",cellHTML:false,cellFormula:false,cellStyles:false});
  const names = book.SheetNames.filter((_, i) => !book.Workbook?.Sheets?.[i]?.Hidden);
  if (!names.length) throw Error(zh("没有可见工作表。","No visible sheets."));
  return { names, read(name) {
    const ws = book.Sheets[name];
    const end = XLSX.utils.decode_range(ws["!ref"] || "A1").e;
    const width = end.c+1, height = end.r+1;
    checkGrid(height,width);
    const rows = XLSX.utils.sheet_to_json(ws, {header:1,raw:false,range:{s:{r:0,c:0},e:end},defval:""});
    return { width, height, get:(r,c) => String(rows[r]?.[c] ?? ""), export:() => exportSheet(rows) };
  }};
}
