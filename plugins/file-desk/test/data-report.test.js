/**
 * - Duplicate IDs are reported at their source rows, not at a filtered position.
 * - SQLite groups include rows beyond the preview, but not views or generated columns.
 * - Saved notebook results can be compared after moving a cell, never by a duplicate ID.
 */
import test from "node:test";
import assert from "node:assert/strict";
import initSqlJs from "sql.js";
import { database } from "../client/sqlite.js";
import { quality } from "../client/parquet.js";
import { notebook, notebookChanges } from "../client/notebook.js";

test("missing IDs stay distinct from literal NULL and repeated 64-bit keys",()=>{
  const rows=[[null],["NULL"],["  "],[9007199254740993n],[9007199254740992n],[9007199254740993n]];
  const {entries,note}=quality(["id"],rows,300,0);
  assert.match(note,/6 of 300/);
  assert.equal(entries.length,3);
  assert.equal(entries[1].anchor,"#column=1&row=4");
  assert.match(entries[1].title,/9007199254740993.*4, 6/);
  assert.match(entries[2].title,/1, 3/);
});

test("group totals read the full table and count only stored numbers",async()=>{
  const SQL=await initSqlJs();
  const db=new SQL.Database();
  try {
    db.run(`CREATE TABLE "a""b" ("group" TEXT, "v""x", derived AS (length("group")));
      CREATE VIEW ignored AS SELECT 1;
      WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<200)
        INSERT INTO "a""b" SELECT 'site', i FROM seq;
      INSERT INTO "a""b" VALUES ('site', NULL), ('site', '7'), ('site', 9007199254740993);`);
    const book=database(db);
    assert.deepEqual(book.names,['a"b']);
    const table=book.read(book.names[0]);
    assert.deepEqual(table.columns,["group",'v"x']);
    assert.equal(table.grid.height,201);
    const result=table.inspect(0,1);
    assert.match(result.entries[0].body,/203 rows.*9007199254761093.*201 \/ 203/);
    assert.equal(db.exec(result.context)[0].values[0][2],203);
    assert.throws(()=>db.run('DELETE FROM "a""b"'));
  } finally { db.close(); }
});

test("saved text is compared by unique cell ID; HTML-only output is omitted",()=>{
  const parse=(...cells)=>notebook(new TextEncoder().encode(JSON.stringify({cells})));
  const a={id:"a",cell_type:"code",source:["x=1"],outputs:[{text:["1"]}]};
  const b={id:"b",cell_type:"code",source:"plot()",outputs:[{data:{"text/html":"<script>bad()</script>"}}]};
  const before=parse(a,b), after=parse(b,{...a,source:"x=2"});
  assert.doesNotMatch(before[1].body,/bad/);
  assert.ok(notebookChanges(before,after).lines.some(line=>line.includes("Rerun")));
  assert.equal(notebookChanges(before,parse(a,a)).keyed,false);
  assert.ok(parse(a,a).every(cell=>!cell.stable));
});
