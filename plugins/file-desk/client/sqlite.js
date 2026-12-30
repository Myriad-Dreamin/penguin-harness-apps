import { library, zh } from "./tools.js";
import { sample, sampleRows } from "./sample.js";
import { dataTable } from "./data-table.js";

function rows(db,sql,args) {
  const statement=db.prepare(sql,args);
  try {
    const result=[];
    while (statement.step()) result.push(statement.get(null,{useBigInt:true}));
    return result;
  } finally { statement.free(); }
}

export function database(db) {
  db.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
  // SQLite quotes the identifiers. No user SQL, views, virtual tables or
  // generated expressions are part of the sample or the aggregate.
  const tables=new Map(rows(db,`SELECT name, printf('"%w"',name) FROM pragma_table_list()
    WHERE schema='main' AND type='table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name LIMIT 1001`));
  if (!tables.size) throw Error(zh("没有可预览的表。","No tables to preview."));
  if (tables.size>1000) throw Error(zh("表数超过 1000。","Over 1,000 tables."));
  const names=[...tables.keys()];
  return {names,read(name) {
    const table=tables.get(name);
    const fields=rows(db,`SELECT name, printf('"%w"',name) FROM pragma_table_info(?, 'main') ORDER BY cid LIMIT 513`,[name]);
    if (!table || !fields.length || fields.length>512) throw Error(zh("请选择 1–512 列的表。","Choose a table with 1–512 columns."));
    const columns=fields.map(([label])=>label), quoted=fields.map(([,id])=>id);
    const from=" FROM main."+table+" NOT INDEXED";
    const grid=sample(columns,rows(db,"SELECT "+quoted.join(",")+from+" LIMIT "+sampleRows));
    function inspect(column,measure) {
      const key=quoted[column], metric=quoted[measure];
      const value="CASE WHEN typeof("+metric+") IN ('integer','real') THEN "+metric+" END";
      const totals=metric ? ", count("+value+"), sum("+value+")" : "";
      const context="SELECT "+key+", typeof("+key+"), count(*)"+totals+"\n"+from+
        "\n GROUP BY typeof("+key+"), "+key+" COLLATE BINARY"+
        "\n ORDER BY 3 DESC, 2, 1 COLLATE BINARY LIMIT "+(sampleRows+1);
      if (context.length>1500) throw Error(zh("表名或列名太长。","Table or column name too long."));
      const groups=rows(db,context);
      const entries=groups.slice(0,sampleRows).map(([group,type,count,numeric,total],i)=>{
        if (type==="blob" || type==="text" && group.length>160)
          throw Error(zh("请选择短文本或数字分组。","Group by a short text or numeric column."));
        const label=type==="text"?JSON.stringify(group):type==="null"?"NULL":String(group);
        const values=[count+zh(" 条记录"," rows")];
        if (metric) values.push(columns[measure]+zh(" 合计 "," sum ")+(total??"NULL"),
          zh("数值 ","Numeric ")+numeric+" / "+count);
        return {
          title:name+" · "+columns[column]+" = "+label+" ("+type+")",
          body:values.join(" · "),
          anchor:"#table="+(names.indexOf(name)+1)+"&group="+(column+1)+"&result="+(i+1)
        };
      });
      const note=groups.length>sampleRows ? zh("全表 · 仅列前 200 组","All rows · top 200 groups only"):
        zh("全表 · "+groups.length+" 组","All rows · "+groups.length+" groups");
      return {entries,context,note};
    }
    return {columns,grid,inspect};
  }};
}

export async function viewSQLite(view, bytes) {
  await library("sqlite");
  const SQL=await initSqlJs();
  view.signal.throwIfAborted();
  const db=new SQL.Database(bytes);
  view.signal.addEventListener("abort",()=>db.close(),{once:true});
  dataTable(view,database(db),zh("分组汇总","Group totals"),true);
}
