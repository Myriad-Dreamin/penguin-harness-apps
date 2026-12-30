import { action, el, zh } from "./tools.js";

export function text(bytes) {
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}

// The selected record, not its position in the filtered results, owns the citation.
export function records(view, entries, note = "", renderBody) {
  if (entries.length > 10000) throw Error(zh("条目超过 1 万项。","More than 10,000 entries."));
  if (!entries.length) {
    view.status(zh("没有可预览的条目。","Nothing to preview."));
    return;
  }
  const label = zh("查找","Find");
  const filter = el("input","",{type:"search",ariaLabel:label,placeholder:label});
  const prev = action(zh("上页","Prev"),()=>page(offset-40));
  const next = action(zh("下页","Next"),()=>page(offset+40));
  const list = el("div","",{className:"records"});
  let visible = entries, active, offset = 0;
  function select(item, row, extend=false) {
    active?.setAttribute("aria-pressed","false");
    active = row;
    row.setAttribute("aria-pressed","true");
    const entry=entries.indexOf(item);
    if (view.onRecord?.(item,row,entry,extend)) return;
    view.publish(()=>({anchor:item.anchor,excerpt:[item.title,item.body].filter(Boolean).join("\n")}));
    view.remember({entry,revision:view.source.revision,key:item.stable?item.key:undefined});
  }
  function page(start, pick = start) {
    offset = start;
    prev.hidden = next.hidden = visible.length <= 40;
    prev.disabled = start === 0;
    const end = Math.min(start+40,visible.length);
    next.disabled = end === visible.length;
    list.replaceChildren();
    view.stage.scrollTop = 0;
    view.detail(visible.length ? (start+1)+"–"+end+" / "+visible.length : zh("没有匹配项","No matches"));
    if (!visible.length || pick<0) {
      view.publish(null);
      view.onRecord?.(null,null,-1);
    }
    for (let i=start; i<end; i++) {
      const item = visible[i];
      const row = action("",event=>select(item,row,event.shiftKey));
      row.setAttribute("aria-pressed","false");
      row.append(el("b",item.title));
      if (item.body || view.onRecord) row.append(renderBody ? renderBody(item,row) : el("span",item.body));
      list.append(row);
    }
    if (pick>=start && pick<end) select(visible[pick],list.children[pick-start]);
    if (pick > start) active?.scrollIntoView({block:"nearest"});
  }
  filter.oninput = () => {
    const term = filter.value.trim().toLocaleLowerCase();
    visible = term ? entries.filter(e=>[e.title,e.body].some(s=>s?.toLocaleLowerCase().includes(term))) : entries;
    page(0);
  };
  view.tools.append(filter,prev,next);
  view.show(list);
  view.status(note);
  let index=0;
  const {spot}=view;
  if (Number.isInteger(spot.entry)) {
    if (view.source.revision && spot.revision===view.source.revision && entries[spot.entry])
      index=spot.entry;
    else if (view.source.revision || spot.revision) {
      index=spot.key ? entries.findIndex(e=>e.stable && e.key===spot.key) : -1;
      if (index<0) view.status(zh("文件已变，无法确认原选项，请重新选择","File changed. Select the item again."));
    }
  }
  page(index<0?0:index-index%40,index);
}
