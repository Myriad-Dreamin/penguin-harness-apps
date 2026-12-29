import { library, zh } from "./tools.js";
import { viewTable } from "./tables.js";
import { sample, sampleRows } from "./sample.js";

export async function viewSQLite(view, bytes) {
  await library("sqlite");
  const SQL = await initSqlJs();
  view.signal.throwIfAborted();
  const db = new SQL.Database(bytes);
  view.signal.addEventListener("abort",()=>db.close(),{once:true});
  // SQLite itself quotes each identifier. Do not run views, triggers, or SQL from the file.
  db.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
  const result = db.exec("SELECT name, printf('\"%w\"', name) FROM pragma_table_list WHERE schema='main' AND type='table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name");
  const tables = new Map(result[0]?.values);
  if (!tables.size) throw Error(zh("没有可预览的表。","No tables to preview."));
  viewTable(view,null,{
    names:[...tables.keys()],
    read(name) {
      const statement = db.prepare("SELECT * FROM main."+tables.get(name)+" LIMIT "+sampleRows);
      try {
        const rows = [];
        while (statement.step()) rows.push(statement.get(null,{useBigInt:true}));
        return sample(statement.getColumnNames(),rows);
      } finally {
        statement.free();
      }
    }
  });
}
