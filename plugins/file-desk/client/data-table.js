import { action, el, zh } from "./tools.js";
import { report } from "./data-report.js";
import { viewTable } from "./tables.js";

// The sample keeps its grid coordinates. A report selection belongs to one
// revision and one column choice, never to a numbered row in the sample.
export function dataTable(view, book, title, summarize=false) {
  let current, {analysis:saved,...position}=view.spot;
  function grid() {
    view.tools.replaceChildren(action(title,()=>inspect()));
    const remember=place=>{ position=place; view.remember(place); };
    viewTable({...view,trackVersion:true,spot:position,remember},null,{
      names:book.names,
      read(name) { current=book.read(name); return current.grid; }
    });
  }
  function inspect(spot={}) {
    const choose=(label,initial)=>{
      const field=el("select","",{ariaLabel:label,onchange:()=>show()});
      current.columns.forEach((name,i)=>field.add(new Option(name,""+i)));
      if (Number.isInteger(initial) && current.columns[initial]!=null) field.value=""+initial;
      return field;
    };
    const key=choose(summarize?zh("分组列","Group by"):zh("检查列","Check column"),spot.keyColumn ?? position.c);
    const back=action(zh("返回样本","Back to sample"),()=>{ view.remember(position); grid(); });
    const fields=[back,key];
    let metric;
    if (summarize) {
      metric=choose(zh("求和列","Sum column"),spot.metric);
      metric.add(new Option(zh("只计行数","Count rows"),"-1"),0);
      if (spot.metric==null || spot.metric===-1) metric.value="-1";
      fields.push(metric);
    }
    function show(selection={}) {
      view.tools.replaceChildren(...fields);
      view.publish(null);
      view.stage.replaceChildren();
      const keyColumn=Number(key.value), measure=metric && Number(metric.value);
      try {
        const data=current.inspect(keyColumn,measure);
        const remember=place=>view.remember({...position,revision:view.source.revision,
          analysis:{keyColumn,metric:measure,...place}});
        report({...view,spot:selection,remember},data);
        if (data.context) {
          const sql=el("details","",{className:"partial"});
          sql.append(el("summary",zh("查看 SQL","Show SQL")),el("pre",data.context));
          view.stage.prepend(sql);
        }
      } catch(error) {
        view.detail("");
        view.status(String(error.message || error).slice(0,180));
      }
    }
    show(spot);
  }
  grid();
  if (saved && saved.revision && saved.revision===view.source.revision) inspect(saved);
}
