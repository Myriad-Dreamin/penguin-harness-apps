import { el, zh } from "./tools.js";
import { review } from "./review.js";
import { parseFile } from "./guard.js";
import { tableModel } from "./sheet.js";
import { compareTables } from "./table-keys.js";
import { viewTable } from "./tables.js";
import { analysis } from "./analysis.js";

function comparison(delta) {
  const {changed,moved,added,removed,keyed,examples}=delta;
  const summary=[
    !keyed && zh("按位置对比","By position"),
    changed && changed+zh(" 格修改"," cells edited"),
    moved && moved+zh(" 行移动"," rows moved"),
    added && "+"+added+zh(" 行"," rows"),
    removed && "−"+removed+zh(" 行"," rows"),
    !changed && !added && !removed && !moved && zh("单元格值相同","Same cell values")
  ].filter(Boolean).join(" · ");
  const box=el("section","",{className:"delta"});
  box.append(el("b",summary));
  for (const parts of examples) box.append(el("div",parts.join(" ")));
  return box;
}

export function viewCsv(view,file) {
  return review(view,file,{
    decode:async(...args)=>tableModel(await parseFile(...args)),
    render:(view,model)=>viewTable(view,null,null,model,analysis),
    compare:(a,b)=>comparison(compareTables(a,b))
  });
}
