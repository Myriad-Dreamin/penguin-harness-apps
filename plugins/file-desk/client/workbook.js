import { library, el, zh } from "./tools.js";
import { exportSheet } from "./sheet.js";
import { at, describe, readBook, compareBooks } from "./book.js";
import { viewTable } from "./tables.js";
import { analysis } from "./analysis.js";
import { review } from "./review.js";

export async function viewWorkbook(view, bytes) {
  await library("xlsx");
  render(view,readBook(XLSX,bytes,view.source.ext));
}

export function viewSheets(view,file) {
  return review(view,file,{render,compare,binary:true});
}

export function workbookTable(sheet) {
  const {width,height,partial}=sheet;
  const get=(r,c)=>at(sheet,r,c)?.value ?? "";
  const info=(r,c)=>describe(at(sheet,r,c));
  const stored=(r,c)=>{
    const cell=at(sheet,r,c);
    // Error cells may store numeric error codes, never amounts.
    return ["n","s","str"].includes(cell?.type)?cell.raw ?? "":"";
  };
  return {width,height,get,info,partial,stored,
    formula:(r,c)=>at(sheet,r,c)?.formula,
    note:partial ? zh("只读样本 · 仅左上 ","Sample only · top left ")+height+" × "+width : "",
    export:partial?null:()=>exportSheet(Array.from({length:height},(_,y)=>Array.from({length:width},(_,x)=>get(y,x))))};
}

function render(view,sheets) {
  const book={
    names:sheets.map(s=>s.name),
    read:name=>workbookTable(sheets.find(s=>s.name===name))
  };
  viewTable(view,null,book,null,view.trackVersion && analysis);
}

function compare(a,b) {
  const {formulas,values,added,removed,examples,partial}=compareBooks(a,b);
  const box=el("section","",{className:"delta"});
  const summary=[
    partial && zh("部分工作表仅比较样本","Some sheets sampled"),
    formulas && formulas+zh(" 个公式变更"," formula changes"),
    values && values+zh(" 个值变更"," value changes"),
    added && "+"+added+zh(" 张表"," sheets"),
    removed && "−"+removed+zh(" 张表"," sheets"),
    !examples.length && zh("可见公式和存储值相同","Same visible formulas and stored values")
  ].filter(Boolean);
  box.append(el("b",summary.join(" · ")));
  for (const line of examples) box.append(el("div",line));
  return box;
}
