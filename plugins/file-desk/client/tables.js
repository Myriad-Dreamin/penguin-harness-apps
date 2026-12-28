import { action, el, zh, download, stem, library } from "./tools.js";
import { checkArchive } from "./archive.js";
import { checkGrid, column, delimited, exportSheet } from "./sheet.js";

async function workbook(bytes, ext) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) checkArchive(bytes);
  else if (ext !== "xls" || bytes[0] !== 0xd0 || bytes[1] !== 0xcf) {
    throw Error(zh("此工作簿格式不匹配。","This file is not a supported workbook."));
  }
  await library("xlsx");
  const book = XLSX.read(bytes, {type:"array",cellHTML:false,cellFormula:false,cellStyles:false});
  const names = book.SheetNames.filter((_, i) => !book.Workbook?.Sheets?.[i]?.Hidden);
  if (!names.length) throw Error(zh("没有可见工作表。","No visible sheets."));
  return { names, read(name) {
    const ws = book.Sheets[name];
    const end = XLSX.utils.decode_range(ws["!ref"] || "A1").e;
    const width = end.c+1, height = end.r+1;
    checkGrid(height,width);
    const rows = XLSX.utils.sheet_to_json(ws, {header:1,raw:false,range:{s:{r:0,c:0},e:end},defval:""});
    return { width, height, get:(r,c) => String(rows[r]?.[c] ?? ""), export:() => exportSheet(rows) };
  }};
}

export async function viewTable(view,bytes) {
  const { source, signal, tools, stage } = view;
  const isText = ["csv","tsv"].includes(source.ext);
  const book = isText ? null : await workbook(bytes, source.ext);
  signal.throwIfAborted();
  const editable = isText && (!source.key || source.save);
  const sheet = el("select","",{ariaLabel:zh("工作表","Sheet")});
  for (const name of book?.names || []) sheet.add(new Option(name,name));
  if (book && Number.isInteger(view.spot.tab) && book.names[view.spot.tab]) sheet.selectedIndex=view.spot.tab;
  let model = book ? book.read(sheet.value) : delimited(bytes,source.ext);
  const grid = el("table","",{className:"grid",role:"grid"});
  const ref = el("b"), bar = el("div","",{className:"line"});
  const field = el("textarea","",{ariaLabel:zh("单元格内容","Cell value"),readOnly:!editable,spellcheck:false});
  const search = el("input","",{type:"search",placeholder:zh("查找","Find"),ariaLabel:zh("查找单元格","Find cell")});
  let r=0, c=0, anchor=null, block="", focusCell;
  const { spot }=view;
  const address = (y,x) => column(x)+(y+1);
  function range() {
    const [y,x] = anchor || [r,c];
    const top = Math.min(y,r), left = Math.min(x,c), bottom = Math.max(r,y), right = Math.max(c,x);
    const label = address(top,left) + (y===r && x===c ? "" : ":"+address(bottom,right));
    return { top,left,bottom,right,label };
  }
  function excerpt() {
    const {top,left,bottom,right,label} = range();
    let text = "";
    for (let y=top; y<=bottom && text.length<3000; ++y) {
      for (let x=left; x<=right && text.length<3000; ++x) text += (x===left?"":"\t")+model.get(y,x);
      if (y<bottom) text+="\n";
    }
    return {anchor:"#"+(book?sheet.value+"!":"")+label,excerpt:text};
  }
  const prev = action(zh("上屏","Prev"),() => select(r-60,c));
  const next = action(zh("下屏","Next"),() => select(r+60,c));
  const tail = el("output");
  const arrow = action(zh("下一处","Next match"),find);
  function render() {
    const first = Math.floor(r/60)*60;
    const start = Math.floor(c/24)*24;
    const last = Math.min(model.height,first+60), end = Math.min(model.width,start+24);
    const key = first+":"+start;
    if (block !== key) {
      block=key;
      const head=el("thead"), row=el("tr"), body=el("tbody");
      row.append(el("th",start>0?"…":""));
      for (let x=start;x<end;x++) row.append(el("th",column(x),{scope:"col"}));
      head.append(row);
      for (let y=first;y<last;y++) {
        const line=el("tr");
        line.append(el("th",String(y+1),{scope:"row"}));
        for (let x=start;x<end;x++) {
          const td=el("td",model.get(y,x),{tabIndex:-1});
          td.dataset.cell=address(y,x);
          td.onmousedown=e=>{if (e.shiftKey) e.preventDefault();};
          td.onclick=e=>select(y,x,e.shiftKey);
          td.ondblclick=()=>{field.focus();field.select();};
          td.classList.toggle("changed",!!model.changed?.(y,x));
          line.append(td);
        }
        body.append(line);
      }
      grid.replaceChildren(head,body);
      stage.scrollTo(0,0);
    }
    const {top,left,right,bottom,label} = range();
    for (const line of grid.tBodies[0].rows) {
      const y=first+line.sectionRowIndex;
      for (let i=1; i<line.cells.length; i++) {
        const td=line.cells[i], x=start+i-1;
        const current=y===r && x===c;
        td.setAttribute("aria-selected", current?"true":"false");
        td.tabIndex=current?0:-1;
        td.classList.toggle("range",y>=top && y<=bottom && x>=left && x<=right);
        if (current) focusCell=td;
      }
    }
    ref.textContent = label;
    field.value = model.get(r,c);
    field.readOnly = !editable || !!anchor || !!view.saving;
    prev.disabled=first===0;
    next.disabled=last===model.height;
    prev.hidden=next.hidden=model.height<=60;
    tail.value=model.height>60?(first+1)+"–"+last+" / "+model.height:"";
    leftCols.hidden=rightCols.hidden=model.width<=24;
    leftCols.disabled=start===0;
    rightCols.disabled=end===model.width;
    let summary = model.height + zh(" 行 × "," rows × ")+model.width+zh(" 列"," cols");
    if (anchor) {
      let sum=0,count=0;
      for (let y=top;y<=bottom;y++) for(let x=left;x<=right;x++) {
        const text=model.get(y,x).trim();
        if (text && Number.isFinite(Number(text))) { sum+=Number(text);count++; }
      }
      summary=label+" · "+zh("已选 ","Selected ")+((bottom-top+1)*(right-left+1));
      if (count) summary+=zh(" · 合计 "," · Sum ")+Number(sum.toPrecision(12));
    } else summary+=editable?zh(" · Shift 点选区域"," · Shift-click for range"):zh(" · 只读"," · Read only");
    view.detail(summary);
  }
  const leftCols=action("←",()=>select(r,c-24)), rightCols=action("→",()=>select(r,c+24));
  leftCols.title=zh("前 24 列","Previous columns");
  rightCols.title=zh("后 24 列","Next columns");
  function select(y,x,extend=false) {
    anchor=extend?(anchor || [r,c]):null;
    r=Math.min(model.height-1,Math.max(y,0));
    c=Math.min(model.width-1,Math.max(x,0));
    view.remember({tab:sheet.selectedIndex,r,c});
    render();
    focusCell.focus({preventScroll:true});
    focusCell.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function find() {
    const term=search.value.trim().toLocaleLowerCase();
    if (!term) { search.focus();return; }
    const total=model.width*model.height;
    for (let offset=1;offset<=total;offset++) {
      const i=(r*model.width+c+offset)%total, y=Math.floor(i/model.width), x=i%model.width;
      if (model.get(y,x).toLocaleLowerCase().includes(term)) {
        select(y,x);
        search.focus();
        view.status(address(r,c));
        return;
      }
    }
    view.status(zh("未找到","No matches"));
  }
  search.onkeydown=e=>{ if (e.key==="Enter") find(); };
  sheet.onchange=()=>{
    try {
      model=book.read(sheet.value);
      sheet.dataset.active=sheet.value;
      block="";
      select(0,0);
      view.status("");
    } catch (error) { sheet.value=sheet.dataset.active; view.status(error.message); }
  };
  sheet.dataset.active=sheet.value;
  grid.onkeydown=e=>{
    const move = {ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];
    if (move) { e.preventDefault(); select(r+move[0],c+move[1],e.shiftKey); }
    else if (e.key==="Enter" || e.key==="F2") { e.preventDefault();field.focus();field.select(); }
  };
  field.onkeydown=e=>{
    if (e.key==="Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); select(r+1,c); }
  };
  bar.append(ref,field);
  if (book) tools.append(sheet);
  tools.append(search,arrow,prev,tail,next,leftCols,rightCols,bar);
  view.show(grid);
  view.status("");
  if (book) {
    view.publish(excerpt,zh("导出此表","Export sheet"),()=>{
      download(stem(source.name)+"-"+sheet.value+".csv",model.export(),"text/csv;charset=utf-8");
    });
  } else {
    view.publish(excerpt);
    if (editable) {
      const copy=()=>download(stem(source.name)+"-edit."+source.ext,model.serialize(),"text/plain;charset=utf-8");
      function discard() {
        if (source.key) try { sessionStorage.removeItem(source.key); } catch {}
      }
      function draft() {
        view.changed(model.changes.size);
        if (!source.key) return;
        if (!model.changes.size) { discard(); return; }
        try {
          const data=JSON.stringify({etag:source.revision, edits:[...model.changes]});
          if (data.length > 160000) throw Error();
          sessionStorage.setItem(source.key,data);
        } catch {
          discard();
          view.warn(zh("无法在切换时保留草稿，请先保存或下载。","Save before switching: this draft cannot be kept."),copy);
        }
      }
      view.editor({ serialize:()=>model.serialize(),copy,discard,
        accepted() {
          discard();
          if (signal.aborted) return;
          model=delimited(new TextEncoder().encode(model.serialize()),source.ext);
          block="";
          render();
        },
        lock(value) { field.readOnly=value || !!anchor; }
      });
      if (source.save) {
        const saveCopy = action(zh("另存副本","Save copy"),copy);
        bar.append(saveCopy);
      }
      field.oninput=()=>{
        if (field.readOnly) return;
        model.set(r,c,field.value);
        focusCell.textContent=field.value;
        focusCell.classList.toggle("changed",model.changed(r,c));
        draft();
      };
      if (source.key) {
        try {
          const cached=JSON.parse(sessionStorage.getItem(source.key));
          if (!cached && source.revision && sessionStorage.getItem("saved:"+source.key)===source.revision) {
            view.status(zh("已保存","Saved"));
          }
          if (cached && cached.etag===source.revision) {
            model.restore(cached.edits);
            view.changed(model.changes.size);
            if (model.changes.size) view.status(zh("已恢复未保存草稿","Draft restored"));
          } else if (cached) view.warn(zh("原件已更新，旧草稿未套用。","File changed; previous draft was not applied."),
            ()=>download(stem(source.name)+"-edits.json",JSON.stringify(cached,null,2),"application/json"));
        } catch {}
      }
    }
  }
  if (Number.isInteger(spot.r) && Number.isInteger(spot.c)) {
    select(spot.r,spot.c);
  } else render();
}
