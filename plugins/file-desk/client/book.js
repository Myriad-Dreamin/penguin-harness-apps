import { checkArchive } from "./archive.js";
import { column, checkGrid } from "./sheet.js";
import { zh } from "./tools.js";

// Read only stored values and formulas. Do not recalculate or round-trip the workbook.
export function readBook(XLSX,bytes,ext) {
  if (bytes[0]===0x50 && bytes[1]===0x4b) checkArchive(bytes);
  else if (ext!=="xls" || bytes[0]!==0xd0 || bytes[1]!==0xcf)
    throw Error(zh("工作簿格式不匹配。","Unexpected workbook format."));
  const book=XLSX.read(bytes,{type:"array",cellHTML:false,cellStyles:false,
    cellFormula:true,sheetRows:50001,bookVBA:false});
  const names=book.SheetNames.filter((_,i)=>!book.Workbook?.Sheets?.[i]?.Hidden);
  if (!names.length || names.length>64)
    throw Error(zh("请使用含 1 至 64 张可见表的工作簿。","Use a workbook with 1 to 64 visible sheets."));
  let count=0,chars=0;
  return names.map(name=>{
    const ws=book.Sheets[name];
    const end=XLSX.utils.decode_range(ws?.["!fullref"] || ws?.["!ref"] || "A1").e;
    let width=end.c+1, height=end.r+1, partial=false;
    if (!ws || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width<1 || height<1)
      throw Error(zh("工作表范围无效。","Invalid sheet dimensions."));
    try { checkGrid(height,width); }
    catch { partial=true; }
    if (partial || count+width*height>400000) {
      partial=true;
      width=Math.min(width,12);height=Math.min(height,40);
    }
    count+=width*height;
    const cells=new Map();
    for (const address of Object.keys(ws)) {
      if (address.startsWith("!")) continue;
      const {c,r}=XLSX.utils.decode_cell(address);
      if (r>=height || c>=width) continue;
      const cell=ws[address];
      if (cell.v==null && !cell.f) continue;
      const value=cell.v==null?"":String(cell.w ?? cell.v);
      const raw=cell.v==null?null:String(cell.v);
      const formula=cell.f?"="+cell.f:"";
      if (value.length>65536 || formula.length>65536 || raw?.length>65536)
        throw Error(zh("单元格超过 65536 个字符。","A cell exceeds 65,536 characters."));
      chars+=value.length+(raw?.length || 0)+formula.length;
      if (chars>8_000_000) throw Error(zh("工作簿文本超过预览上限。","Too much workbook text to preview."));
      cells.set(address,{r,c,value,formula,raw,type:cell.t});
    }
    return {name,width,height,cells,partial};
  });
}
export function describe(cell) {
  if (!cell) return "∅";
  const {value,raw,formula}=cell;
  const result=raw===null ? zh("无缓存值","No cached value") :
    value+(value!==raw?" ("+raw+")":"");
  return formula ? formula+" · "+zh("缓存：","Cached: ")+result : result;
}
export const at=(sheet,y,x)=>sheet.cells.get(column(x)+(y+1));

export function compareBooks(a,b) {
  const old=new Map(a.map(s=>[s.name,s]));
  let formulas=0,values=0,added=0,removed=0;
  const examples=[];
  const example=(...items)=>{
    if (examples.length<6) examples.push(items.map(s=>s.length>100?s.slice(0,100)+"…":s).join(" "));
  };
  for (const sheet of b) {
    const from=old.get(sheet.name);
    old.delete(sheet.name);
    if (!from) {added++;example("+",sheet.name);continue;}
    for (const address of new Set([...from.cells.keys(),...sheet.cells.keys()])) {
      if (from.partial || sheet.partial) {
        const {r,c}=from.cells.get(address) || sheet.cells.get(address);
        if (r>=Math.min(from.height,sheet.height) || c>=Math.min(from.width,sheet.width)) continue;
      }
      const x=from.cells.get(address), y=sheet.cells.get(address);
      const f=x?.formula!==y?.formula && (x?.formula || y?.formula);
      const v=x?.raw!==y?.raw || x?.value!==y?.value || x?.type!==y?.type;
      if (f) formulas++;
      if (v) values++;
      if (v || f) {
        const label=cell=>x && y && x.type!==y.type ? "["+cell.type+"] "+describe(cell) : describe(cell);
        example(sheet.name+"!"+address,label(x),"→",label(y));
      }
    }
  }
  for (const name of old.keys()) {removed++;example("−",name);}
  return {formulas,values,added,removed,examples,partial:[...a,...b].some(s=>s.partial)};
}
