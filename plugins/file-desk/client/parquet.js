import { parquetMetadata, parquetReadObjects } from "hyparquet";
import { zh } from "./tools.js";
import { dataTable } from "./data-table.js";
import { sample, sampleRows } from "./sample.js";

function literal(value) {
  if (value instanceof Uint8Array) return "["+value.length+" B]";
  if (typeof value==="string") return JSON.stringify(value.slice(0,128))+(value.length>128?"…":"");
  return value instanceof Date ? value.toISOString() : String(value);
}

export function quality(columns, rows, total, column) {
  const field=columns[column], byValue=new Map(), missing=[];
  rows.forEach((row,i)=>{
    const value=row[column];
    if (value==null || typeof value==="string" && !value.trim()) missing.push(i+1);
    else {
      if (typeof value==="object" && !(value instanceof Date))
        throw Error(zh("请选择非二进制的标量列。","Select a non-binary scalar column."));
      const key=value instanceof Date ? value.toISOString() : value;
      if (!byValue.has(key)) byValue.set(key,[]);
      byValue.get(key).push(i+1);
    }
  });
  const duplicates=[...byValue.values()].filter(group=>group.length>1);
  const note=rows.length===total ? zh("全表 "+total+" 条","All "+total+" rows") :
    zh("仅前 "+rows.length+" 条，共 "+total+" 条","First "+rows.length+" of "+total+" rows only");
  const label=literal(field);
  const anchor="#column="+(column+1);
  const entries=[{
    title:label+" · "+note,
    body:zh("缺失 "+missing.length+" 条 · 重复 "+duplicates.length+" 组",
      missing.length+" missing · "+duplicates.length+" repeated values"),
    anchor
  }];
  function issue(numbers,reason) {
    const source=numbers.join(", ");
    const examples=numbers.slice(0,3).map(n=>{
      const row=rows[n-1];
      const context=columns.map((name,i)=>literal(name)+": "+literal(row[i])).join(" · ");
      return n+"   "+context.slice(0,540)+(context.length>540?"…":"");
    });
    entries.push({
      anchor:anchor+"&row="+numbers[0],
      title:label+" · "+reason+zh(" · 原始行 "," · Source rows ")+source,
      body:[note,...examples,numbers.length>3?"…":""].filter(Boolean).join("\n")
    });
  }
  for (const numbers of duplicates)
    issue(numbers,zh("重复值 ","Repeated ")+literal(rows[numbers[0]-1][column]));
  if (missing.length) issue(missing,zh("缺失（NULL 或空白）","Missing (NULL or blank)"));
  return {entries,note};
}

export async function viewParquet(view, bytes) {
  const file=bytes.buffer;
  const metadata=parquetMetadata(file);
  const columns=metadata.schema.slice(1);
  const names=columns.map(c=>c.name);
  if (!columns.length || columns.length>512 || columns.some(c=>c.num_children) || new Set(names).size!==names.length)
    throw Error(zh("请选择列名不重复、最多 512 列的平面表。","Choose a flat table with up to 512 uniquely named columns."));
  // A reader may inflate a whole row group even for a small sample.
  let size=0, count=0;
  for (const group of metadata.row_groups) {
    if (count>=sampleRows) break;
    count+=Number(group.num_rows);
    size+=Number(group.total_byte_size);
    if (!Number.isSafeInteger(size) || size<0 || size>64*1024*1024)
      throw Error(zh("行组过大，无法取样。","Row group too large to sample."));
  }
  const total=Number(metadata.num_rows);
  const objects=await parquetReadObjects({file,metadata,rowEnd:sampleRows});
  view.signal.throwIfAborted();
  if (!Number.isSafeInteger(total) || objects.length!==Math.min(sampleRows,total))
    throw Error(zh("行数与元数据不符。","Row count differs from metadata."));
  const rows=objects.map(row=>names.map(name=>row[name]));
  const grid=sample(names,rows);
  dataTable(view,{names:["Parquet"],read:()=>({
    grid,columns:names,inspect:column=>quality(names,rows,total,column)
  })},zh("查缺 / 查重","Missing & duplicates"));
}
