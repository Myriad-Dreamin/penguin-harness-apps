import { checkGrid } from "./sheet.js";
import { zh } from "./tools.js";

export const sampleRows = 200;
export function sample(columns, values) {
  checkGrid(values.length+1,columns.length);
  const display = value => {
    if (value instanceof Uint8Array) return "["+value.byteLength+" B]";
    if (value instanceof Date) return value.toISOString();
    if (value && typeof value === "object") return JSON.stringify(value,(_,x)=>typeof x === "bigint" ? String(x) : x);
    return value === null ? "NULL" : String(value ?? "");
  };
  return {
    height:values.length+1, width:columns.length,
    get:(r,c)=>r === 0 ? columns[c] : display(values[r-1][c]),
    note:zh("前 "+sampleRows+" 行以内，首行为列名","Up to "+sampleRows+" rows plus headers")
  };
}
