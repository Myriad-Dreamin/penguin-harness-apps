import { FlateErrorCode } from "fflate";
import * as XLSX from "@e965/xlsx";
import { zh } from "./tools.js";
import { readBook } from "./book.js";

export async function parseFile(file,ext) {
  try { return readBook(XLSX,new Uint8Array(await file.arrayBuffer()),ext); }
  catch (error) {
    if (error.code===FlateErrorCode.InvalidZipData)
      throw Error(zh("无法读取工作簿的压缩目录，请检查文件是否完整。","Cannot read the workbook directory. Check for a truncated file."));
    throw error;
  }
}
