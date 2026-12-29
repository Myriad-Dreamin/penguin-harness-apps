import * as XLSX from "@e965/xlsx";
import { readBook } from "./book.js";

export async function parseFile(file,ext) {
  return readBook(XLSX,new Uint8Array(await file.arrayBuffer()),ext);
}
