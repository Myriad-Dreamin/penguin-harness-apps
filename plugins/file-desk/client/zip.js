import { differences } from "./entries.js";
import { records } from "./records.js";
import { review } from "./review.js";
import { maxSize, tooLarge } from "./source.js";
import { action, download, el, stem, zh } from "./tools.js";

// Only the compressed snapshot is hashed. Directory CRCs come from the writer;
// never call getData(), resolve a member as a URL or open a nested archive.
export async function contents(bytes) {
  if (bytes.length>maxSize) throw tooLarge();
  const { ZipReader, Uint8ArrayReader }=await import("@zip.js/zip.js");
  const reader=new ZipReader(new Uint8ArrayReader(bytes),{useWebWorkers:false});
  const entries=[], names=new Set();
  try {
    for await (const item of reader.getEntriesGenerator()) {
      const {filename:title,directory,uncompressedSize:size,compressedSize:stored,signature,encrypted}=item;
      if (entries.length>=10000) throw Error(zh("目录超过 1 万项。","More than 10,000 entries."));
      if (!title || title.length>1024 || title.includes("\n") || title.includes("\r") || title.includes("\0"))
        throw Error(zh("路径为空、过长或包含控制字符。","Empty, long or multiline path."));
      if (names.has(title)) throw Error(zh("无法逐项核对重复路径：","Ambiguous duplicate path: ")+title);
      names.add(title);
      const crc32=signature?.toString(16).padStart(8,"0");
      const body=directory ? zh("文件夹","Folder") :
        size.toLocaleString()+" B"+zh("，压缩后 ",", stored ")+stored.toLocaleString()+" B"+
        (crc32 ? zh("，目录 CRC-32 ",", listed CRC-32 ")+crc32 : "")+
        (encrypted ? zh("，已加密",", encrypted") : "");
      entries.push({title,body,key:title,stable:true,anchor:"#entry="+(entries.length+1),
        directory,size,stored,crc32,encrypted});
    }
  } finally { await reader.close(); }
  return entries;
}

export async function parseFile(file) {
  if (file.size>maxSize) throw tooLarge();
  const bytes=new Uint8Array(await file.arrayBuffer());
  const entries=await contents(bytes);
  const digest=await globalThis.crypto?.subtle?.digest("SHA-256",bytes);
  const sha256=digest && Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  return {entries,sha256,size:file.size};
}

export function viewZip(view,file) {
  return review(view,file,{render,compare,binary:true});
}

function compare(before,after) {
  const {changed,added,removed,examples}=differences(before,after);
  const box=el("section","",{className:"delta"});
  const summary=[
    added && zh("新增 ","Added ")+added,
    removed && zh("移除 ","Removed ")+removed,
    changed && zh("目录记录变化 ","Changed listings ")+changed
  ].filter(Boolean);
  box.append(el("b",summary.join(zh("，",", ")) || zh("目录记录相同","Same directory records")));
  for (const line of examples) box.append(el("div",line));
  if (before.sha256 && after.sha256) box.append(el("div",before.sha256===after.sha256 ?
    zh("整包 SHA-256 相同","Same ZIP SHA-256") : zh("整包 SHA-256 已变","ZIP SHA-256 changed")));
  return box;
}

export function checkDelivery(doc,paths,expected) {
  const required=[...new Set(paths.split("\n").filter(Boolean))];
  const index=new Map(doc.entries.map(e=>[e.title,e.size]));
  const missing=required.filter(path=>!index.has(path));
  const found=required.filter(path=>index.has(path)).map(path=>({path,size:index.get(path)}));
  const expectedSHA256=expected.trim().toLowerCase();
  const matches=expectedSHA256 && doc.sha256 ? expectedSHA256===doc.sha256 : null;
  return {required,found,missing,expectedSHA256,matches};
}

function render(view,doc) {
  const {source,tools}=view;
  const saved=view.spot.delivery || {};
  const list=el("div");
  const find=el("div","",{className:"zip-find"});
  const panel=el("section","",{className:"delivery"});
  const toggle=action("",()=>show(!saved.open));
  tools.append(find,toggle);
  view.show(list,panel);
  let reference=null, detail="", note="";
  records({...view,tools:find,show:node=>list.replaceChildren(node),
    publish:fn=>view.publish(reference=fn),
    remember:spot=>view.remember({...spot,delivery:saved}),
    detail:label=>view.detail(detail=label),
    status:label=>view.status(note=label)
  },doc.entries,zh("仅目录，整包 ","Directory only, ZIP ")+doc.size.toLocaleString()+" B");

  const expected=el("input","",{value:saved.expected || "",spellcheck:false,
    placeholder:zh("粘贴预期 SHA-256（可选）","Paste expected SHA-256 (optional)")});
  expected.ariaLabel=expected.placeholder;
  const paths=el("textarea","",{rows:3,value:saved.paths || "",spellcheck:false,
    placeholder:zh("每行一个完整路径","One exact path per line")});
  const label=el("label",zh("应交路径","Required paths"));
  label.append(paths);
  const result=el("div","",{ariaLive:"polite"});
  const hash=el("output");
  expected.hidden=!doc.sha256;
  panel.append(label,result,el("b",zh("整包 ","ZIP ")+doc.size.toLocaleString()+" B"),
    el("code",doc.sha256 ? "SHA-256  "+doc.sha256 : zh("无法计算 SHA-256","SHA-256 unavailable")),expected,hash);
  paths.oninput=expected.oninput=inspect;
  function inspect() {
    if (paths.value.length>8192 || expected.value.length>256) {
      result.textContent=zh("清单限 8192 字符，校验值限 256 字符。","Limit: 8,192 characters for paths, 256 for the digest.");
      hash.textContent="";
      view.publish(null);
      return;
    }
    const check=checkDelivery(doc,paths.value,expected.value);
    const {required,found,missing,matches}=check;
    const summary=required.length ? zh("已找到 ","Found ")+found.length+" / "+required.length : "";
    const issues=missing.map(path=>zh("缺少 ","Missing ")+path);
    const listed=found.map(({path,size})=>path+"  "+size.toLocaleString()+" B");
    result.textContent=[summary,...issues,...listed].filter(Boolean).join("\n");
    hash.textContent=matches===null ? "" : matches ?
      zh("整包 SHA-256 一致","ZIP SHA-256 matches") : zh("整包 SHA-256 不一致","ZIP SHA-256 mismatch");
    saved.paths=paths.value;
    saved.expected=expected.value;
    view.remember({...view.spot,delivery:saved});
    const excerpt=[summary,...issues,doc.size+" B",doc.sha256 && "SHA-256 "+doc.sha256,hash.textContent,
      ...listed].filter(Boolean).join("\n");
    view.publish(()=>({anchor:"#delivery",excerpt}),zh("导出清单","Export manifest"),()=>{
      const entries=doc.entries.map(({title:path,size,stored,crc32,directory,encrypted})=>
        ({path,size,stored,listedCRC32:crc32,directory,encrypted}));
      const report={file:source.name,bytes:doc.size,sha256:doc.sha256,...check,entries};
      download(stem(source.name)+"-manifest.json",JSON.stringify(report,null,2),"application/json");
    });
  }
  function show(open) {
    saved.open=!!open;
    list.hidden=find.hidden=saved.open;
    panel.hidden=!saved.open;
    toggle.textContent=open ? zh("查看目录","Directory") : zh("核对交付","Check delivery");
    if (open) {
      view.stage.scrollTop=0;
      view.detail(doc.entries.length+zh(" 项"," entries"));
      view.status(zh("仅核对目录，不解包","Directory only, no extraction"));
      inspect();
    } else {
      view.remember({...view.spot,delivery:saved});
      view.detail(detail);
      view.status(note);
      view.publish(reference);
    }
  }
  show(saved.open);
}
