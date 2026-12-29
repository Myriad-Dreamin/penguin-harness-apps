import { column } from "./sheet.js";

// Coordinates belong to one revision. Only an explicit, unique ID and a
// uniquely named column can follow a record through a different revision.
export function tableKeys(table) {
  const headers=Array.from({length:table.width},(_,x)=>table.get(0,x));
  const ids=headers.filter(h=>["id","uuid","编号"].includes(h.toLowerCase()));
  if (ids.length!==1) return;
  const key=ids[0], x=headers.indexOf(key), rows=new Map();
  for (let y=1;y<table.height;y++) {
    const value=table.get(y,x);
    if (!value.trim() || rows.has(value)) return;
    rows.set(value,y);
  }
  const unique=name=>name && headers.indexOf(name)===headers.lastIndexOf(name);
  return { key,rows,headers,
    at(r,c) {
      const value=table.get(r,x), field=headers[c];
      if (r && unique(field) && value.length<=200 && field.length<=200) return {key,value,field};
    },
    find(id) {
      if (id && id.key===key && rows.has(id.value) && unique(id.field) && headers.includes(id.field))
        return {r:rows.get(id.value),c:headers.indexOf(id.field)};
    }
  };
}

export function compareTables(before,after) {
  const a=tableKeys(before), b=tableKeys(after);
  const keyed=!!a && !!b && a.key===b.key && a.headers.length===b.headers.length &&
    a.headers.every((h,i)=>h===b.headers[i]);
  const result={keyed,moved:0,added:0,removed:0,changed:0,examples:[]};
  const sample=(...values)=>{
    if (result.examples.length<6) result.examples.push(values.map(v=>String(v).slice(0,96)));
  };
  const seen=new Set();
  for(let y=keyed?1:0;y<after.height;y++){
    const key=keyed ? after.get(y,b.headers.indexOf(b.key)) : "";
    const old=keyed ? a.rows.get(key) : y<before.height?y:undefined;
    if(old===undefined){result.added++;sample("+",key||y+1);continue;}
    seen.add(old);
    if(old!==y)result.moved++;
    for(let x=0;x<Math.max(before.width,after.width);x++){
      const from=before.get(old,x), to=after.get(y,x);
      if(from===to)continue;
      result.changed++;
      sample([key, column(x)+(y+1)].filter(Boolean).join(" · "),from,"→",to);
    }
  }
  for(let y=keyed?1:0;y<before.height;y++) if(!seen.has(y)){
    result.removed++;
    sample("−",keyed ? before.get(y,a.headers.indexOf(a.key)) : y+1);
  }
  return result;
}
