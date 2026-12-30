import { action, download, el, pager, stem, zh } from "./tools.js";
import { column, exportSheet } from "./sheet.js";

// Work in integer cents. Don't guess a locale or round a row into agreement.
function cents(text) {
  const n=Number(text), value=Math.round(n*100);
  if (n===parseFloat(text) && Math.abs(value)<1e15 && value/100===n) return value;
  return null;
}

function totals(rows) {
  const total={sum:0,base:0,count:0,excluded:0,checks:0};
  for (const {value,other,diff,reason} of rows) {
    if (reason) total.checks++;
    if (diff===null) { total.excluded++;continue; }
    total.count++;
    total.sum+=value;
    total.base+=other;
    if ([total.sum,total.base,total.sum-total.base,diff].some(n=>Math.abs(n)>=1e15))
      throw Error(zh("金额超出精确计算范围，请拆分后再试。","Amount too large for exact totals. Split the sheet."));
  }
  return total;
}

export function summarize(model,{group,amount,base=-1,unique=-1}) {
  const read=model.stored || model.get;
  const keys=new Map(), rows=[], members=new Map();
  for (let r=1;r<model.height;r++) {
    const key=unique<0?"":model.get(r,unique).trim();
    if (key) keys.set(key,(keys.get(key)||0)+1);
    const value=cents(read(r,amount)), other=base<0?0:cents(read(r,base));
    const name=model.get(r,group);
    const row={r,key,name,value,other,diff:value===null || other===null?null:value-other};
    rows.push(row);
    if (!members.has(name)) members.set(name,[]);
    members.get(name).push(row);
  }
  for (const row of rows) {
    const {key,value,other,diff}=row;
    const alerts=[];
    if (diff===null) alerts.push(zh("金额无效，未计入","Invalid amount, excluded"));
    else if (diff!==0) alerts.push(diff>0?zh("偏高","Above"):zh("偏低","Below"));
    row.keyIssue=unique>=0 && (!key || keys.get(key)>1);
    if (row.keyIssue) alerts.push(!key?zh("缺号","Missing ID"):zh("重复","Duplicate"));
    row.reason=alerts.join(" / ");
    row.col=value===null?amount:other===null?base:row.keyIssue?unique:amount;
  }
  const groups=Array.from(members,([name,items])=>({name,items,...totals(items)}));
  return {rows,total:totals(rows),groups:groups.sort((a,b)=>b.sum-a.sum)};
}

const num=new Intl.NumberFormat("en-US",{maximumFractionDigits:2});
const format=n=>n===null?"—":num.format(n/100);
const difference=n=>n>0?"+"+format(n):format(n);
const short=text=>text.length>56?text.slice(0,56)+"…":text;
const heading=(model,x)=>column(x)+"  "+model.get(0,x).slice(0,96);
const empty=()=>zh("（空白）","(blank)");

export function analysis(view,model,locate) {
  const {spot,source}=view;
  const panel=el("section","",{className:"analysis"});
  const fields=el("div","",{className:"fields"});
  const summary=el("div","",{className:"totals"});
  const toolbar=el("div","",{className:"reports"});
  const sheet=el("table");
  const filter=el("select","",{id:"report",ariaLabel:zh("查看结果","Show results")});
  const previous=spot.analysis;
  const headers=Array.from({length:model.width},(_,x)=>heading(model,x));
  const saved=previous?.setup && previous.columns && Object.entries(previous.columns).every(([x,label])=>headers[x]===label);
  const defaults={group:0,base:-1,unique:-1,
    amount:headers.findLastIndex((_,x)=>cents((model.stored||model.get)(1,x))!==null)};
  if (defaults.amount<0) defaults.amount=model.width-1;
  if (model.width>1 && (defaults.amount===0 || ["id","编号","uuid"].includes(model.get(0,0).toLowerCase())))
    defaults.group=1;
  const options=saved?previous.setup:defaults;
  const picks={};
  for (const [key,title] of Object.entries({
    group:zh("分组","Group by"),amount:zh("金额","Amount"),base:zh("对照","Compare to"),unique:zh("查重","Check IDs")
  })) {
    const label=el("label",title);
    const input=picks[key]=el("select","",{id:key,ariaLabel:title});
    if (defaults[key]===-1) input.add(new Option(zh("无","None"),"-1"));
    headers.forEach((text,x)=>input.add(new Option(text,String(x))));
    input.value=String(options[key]);
    input.onchange=update;
    label.append(input);
    fields.append(label);
  }
  panel.append(fields,summary,toolbar,sheet);
  function update() {
    const setup=Object.fromEntries(Object.entries(picks).map(([key,input])=>[key,Number(input.value)]));
    const {group,amount,base,unique}=setup;
    const columns=Object.fromEntries(Object.values(setup).filter(x=>x>=0).map(x=>[x,headers[x]]));
    view.remember({...view.spot,analysis:{columns,setup}});
    view.detail("");
    summary.replaceChildren();
    toolbar.replaceChildren();
    sheet.replaceChildren();
    view.publish(null);
    if (amount===base) {
      summary.textContent=zh("请选择不同的金额和对照列。","Choose different amount and comparison columns.");
      return;
    }
    let data;
    try { data=summarize(model,setup); }
    catch (error) { summary.textContent=error.message;return; }
    const {rows,groups,total}=data;
    const compared=base>=0, checking=unique>=0;
    function metric(label,value) {
      const node=el("div",label);
      node.append(el("b",value));
      summary.append(node);
    }
    const notes=[];
    if (model.stored) notes.push(zh("按存储值，不重算公式","Stored values; formulas not recalculated"));
    if (rows.some(v=>v.key && v.keyIssue)) notes.push(zh("重复项未扣除","Duplicates not deducted"));
    if (total.excluded) notes.push(zh("仅计入有效数字，最多两位小数","Only numbers with up to two decimal places count"));
    view.detail(notes.join(" / ")||zh("首行为列名","First row as headers"));
    filter.replaceChildren();
    const entries=new Map();
    function choice(key,text,list) {
      entries.set(key,list);
      filter.add(new Option(text+" ("+list.length+")",key));
    }
    choice("groups",zh("分组汇总","Groups"),groups);
    choice("checks",zh("待核对","To check"),rows.filter(v=>v.reason));
    if (compared) {
      choice("over",zh("高于对照","Above reference"),rows.filter(v=>v.diff>0));
      choice("under",zh("低于对照","Below reference"),rows.filter(v=>v.diff<0));
    }
    if (checking) choice("keys",zh("重复或缺号","Duplicate or missing IDs"),rows.filter(v=>v.keyIssue));
    if (total.excluded) choice("excluded",zh("未计入","Excluded"),rows.filter(v=>v.diff===null));
    choice("all",zh("全部明细","All rows"),rows);
    const min=Math.min(0,...groups.map(g=>g.sum));
    const span=Math.max(0,...groups.map(g=>g.sum))-min||1;
    const label=x=>headers[x].trim();
    function drill({name,items}) {
      if (entries.has("one")) filter.remove(filter.length-1);
      choice("one",short(name)||empty(),items);
      filter.value="one";
      show();
    }
    function show() {
      const grouped=filter.value==="groups", list=entries.get(filter.value);
      const col=item=>filter.value==="keys"?unique:["over","under"].includes(filter.value)?amount:item.col;
      const address=item=>column(col(item))+(item.r+1);
      summary.replaceChildren();
      let stats;
      try { stats=grouped?total:totals(list); }
      catch (error) {
        sheet.replaceChildren();
        summary.textContent=error.message;
        view.publish(null);
        return;
      }
      metric(zh("计入行数","Included"),stats.count+" / "+(grouped?rows:list).length);
      metric(zh("金额合计","Amount"),stats.count?format(stats.sum):"—");
      if (compared) {
        metric(zh("对照合计","Reference"),stats.count?format(stats.base):"—");
        metric(zh("差额","Difference"),stats.count?difference(stats.sum-stats.base):"—");
      }
      const headings=grouped?[label(group),zh("计入","Count")]:[zh("原格","Cell"),label(group)];
      if (checking && !grouped) headings.push(label(unique));
      if (grouped && total.excluded) headings.push(zh("未计入","Excluded"));
      headings.push(label(amount));
      if (compared) headings.push(label(base),zh("差额","Difference"));
      headings.push(grouped?zh("待核对","To check"):zh("核对","Review"));
      const head=el("thead"), titles=el("tr"), body=el("tbody");
      for (const text of headings) titles.append(el("th",text,{title:text,scope:"col"}));
      head.append(titles);
      sheet.replaceChildren(head,body);
      function turn(page) {
        body.replaceChildren();
        const start=(page-1)*20;
        for (const item of list.slice(start,start+20)) {
          const tr=el("tr");
          const cell=text=>{
            const td=el("td",short(text),{title:text.slice(0,256)});
            tr.append(td);
            return td;
          };
          if (grouped) {
            const link=action(short(item.name)||empty(),()=>drill(item));
            link.title=item.name.slice(0,256);
            cell("").append(link);
            cell(String(item.count));
            if (total.excluded) cell(String(item.excluded));
            const amountCell=cell(item.count?format(item.sum):"—");
            const bar=el("i");
            bar.style.width=Math.abs(item.sum)/span*100+"%";
            bar.style.left=(Math.min(item.sum,0)-min)/span*100+"%";
            amountCell.className="magnitude";
            amountCell.append(bar);
            if (compared) {
              cell(item.count?format(item.base):"—");
              cell(item.count?difference(item.sum-item.base):"—");
            }
            cell(String(item.checks));
          } else {
            const link=action(address(item),()=>locate(item.r,col(item)));
            link.dataset.source=address(item);
            cell("").append(link);
            cell(item.name||empty());
            if (checking) cell(item.key||empty());
            cell(item.value===null?model.get(item.r,amount)||empty():format(item.value));
            if (compared) {
              cell(item.other===null?model.get(item.r,base)||empty():format(item.other));
              cell(difference(item.diff));
            }
            cell(item.reason||"—");
          }
          body.append(tr);
        }
      }
      toolbar.replaceChildren(filter);
      if (list.length>20) {
        const pages=pager(Math.ceil(list.length/20),turn);
        toolbar.append(...pages.nodes);
        pages.show(1);
      } else turn(1);
      if (!list.length) toolbar.append(el("span",zh("没有符合条件的行","No matching rows")));
      const save=()=>{
        const table=list.map(item=>{
          const values=grouped?[item.name,item.count]:[address(item),item.name];
          if (checking && !grouped) values.push(item.key);
          if (grouped && total.excluded) values.push(item.excluded);
          const a=grouped?(item.count?item.sum:null):item.value;
          const b=grouped?(item.count?item.base:null):item.other;
          values.push(a===null?grouped?"":model.get(item.r,amount):a/100);
          if (compared) values.push(b===null?grouped?"":model.get(item.r,base):b/100,a===null||b===null?"":(a-b)/100);
          values.push(grouped?item.checks:item.reason);
          return values;
        });
        const name=stem(source.name)+(spot.sheet?"-"+spot.sheet:"")+(grouped?"-summary.csv":"-details.csv");
        download(name,exportSheet([headings,...table]),"text/csv;charset=utf-8");
      };
      view.publish(null,grouped?zh("导出汇总","Export groups"):zh("导出明细","Export details"),list.length?save:null);
    }
    filter.onchange=show;
    show();
  }
  update();
  if (previous && !saved) view.status(zh("列名已变，请重新确认分析列。","Headers changed. Check the selected columns."));
  return panel;
}
