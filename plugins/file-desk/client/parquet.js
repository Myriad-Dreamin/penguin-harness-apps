import { parquetMetadata, parquetReadObjects } from "hyparquet";
import { zh } from "./tools.js";
import { viewTable } from "./tables.js";
import { sample, sampleRows } from "./sample.js";

export async function viewParquet(view, bytes) {
  const file = bytes.buffer;
  const metadata = parquetMetadata(file);
  const columns = metadata.schema.slice(1);
  if (!columns.length || columns.length > 512 || columns.some(c=>c.num_children))
    throw Error(zh("请选择不超过 512 列的平面表。","Choose a flat table with at most 512 columns."));
  // A reader may inflate a whole row group even for a small sample.
  let size = 0, count = 0;
  for (const group of metadata.row_groups) {
    if (count >= sampleRows) break;
    count += Number(group.num_rows);
    size += Number(group.total_byte_size);
    if (size > 64 * 1024 * 1024) throw Error(zh("行组过大，无法取样。","Row group too large to sample."));
  }
  const rows = await parquetReadObjects({file,metadata,rowEnd:sampleRows});
  view.signal.throwIfAborted();
  const names = columns.map(c=>c.name);
  const grid = sample(names,rows.map(row=>names.map(name=>row[name])));
  viewTable(view,null,{names:["Parquet"],read:()=>grid});
}
