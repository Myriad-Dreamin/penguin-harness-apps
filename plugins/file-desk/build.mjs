import { build } from "esbuild";
import { release } from "./release.mjs";
import { zipSync } from "fflate";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { media, pictureTypes } from "./client/source.js";

// Each row builds a different installable Workbench, never a switch inside a shared app.
const desktop = {
  csv: { css:"analysis", title:"CSV / TSV table", titleZh:"CSV / TSV 表格", ext:["csv","tsv"], module:"csv", render:"viewCsv", worker:"sheet", editText:true, deps:["papaparse"] },
  pictures: { title:"Image comparison", titleZh:"截图对照", ext:[...pictureTypes], module:"pictures", render:"viewShots", worker:"image", deps:["idb-keyval","image-size"] },
  workbook: { css:"analysis", title:"Workbook", titleZh:"工作簿", ext:["xlsx","xls","xlsm","xlsb","ods"], module:"workbook", render:"viewSheets", worker:"sheets", deps:["@e965/xlsx","fflate","papaparse"] },
  docx: { css:"word", title:"Word document", titleZh:"文档", ext:["docx"], module:"documents", render:"viewWord", worker:"word-reader", deps:["mammoth","dompurify","fflate","diff"] },
  pdf: { css:"pdf", title:"PDF", ext:["pdf"], module:"documents", render:"viewPDF", deps:["pdfjs-dist"] },
  pptx: { css:"slides", title:"Slides", titleZh:"幻灯片", ext:["pptx"], module:"slides", render:"viewSlides", worker:"deck", deps:["@meshesha/pptxjs","fflate"] },
  media: { css:"video", title:"Media", titleZh:"音视频", ext:[...media], module:"media", render:"viewMedia", input:"stream", deps:["media-captions"] }
};
const readers = {
  ...desktop,
  svg: { css:"svg", title:"SVG artwork", titleZh:"矢量设计", ext:["svg"], module:"svg", render:"viewSVG", input:"blob", editText:true, deps:[] },
  html: { css:"html", title:"Web page", titleZh:"网页审阅", ext:["html","htm"], module:"html", render:"viewHTML", input:"blob", deps:["dompurify"] },
  maps: { css:"maps", title:"Offline map", titleZh:"离线地图", ext:["geojson","gpx","kml"], module:"maps", render:"viewMaps", worker:"geography", editText:true, deps:["@tmcw/togeojson","d3-geo","@xmldom/xmldom","@placemarkio/check-geojson","jsonc-parser"] },
  model: { css:"model", title:"Model inspection", titleZh:"模型检查", ext:["glb","stl"], module:"model", render:"viewModel", worker:"mesh", deps:["three"] },
  diff: { title:"Patch review", titleZh:"补丁审阅", ext:["diff","patch"], module:"diff", render:"viewDiff", deps:["diff"] },
  zip: { css:"delivery", title:"ZIP contents", titleZh:"压缩包目录", ext:["zip","jar","war","ear","aar","apk","aab","ipa","vsix","xpi","whl","nupkg","kmz"], module:"zip", render:"viewZip", worker:"zip", deps:["@zip.js/zip.js"] },
  tar: { title:"TAR contents / gzip text", titleZh:"TAR 目录 / Gzip 文本", ext:["tar","tgz","gz"], module:"tar", render:"viewTar", deps:["modern-tar"] },
  xml: { title:"XML elements", titleZh:"XML 元素", ext:["xml","rss","atom","xsd","xsl","xslt"], module:"entries", render:"viewXML", worker:"xml", deps:["saxes","xmlchars"] },
  font: { title:"Font specimen", titleZh:"字体试排", ext:["ttf","otf","woff","woff2"], module:"font", render:"viewFont", deps:[] },
  subtitles: { title:"Subtitles", titleZh:"字幕", ext:["srt","vtt"], module:"entries", render:"viewEntries", worker:"subtitles", editText:true, deps:["media-captions"] },
  notebook: { title:"Jupyter notebook", titleZh:"Jupyter 笔记本", ext:["ipynb"], module:"notebook", render:"viewNotebook", deps:[] },
  email: { title:"Email", titleZh:"邮件", ext:["eml"], module:"email", render:"viewEmail", deps:["postal-mime"] },
  calendar: { title:"Calendar", titleZh:"日程", ext:["ics"], module:"calendar", render:"viewCalendar", deps:["ical.js"] },
  contacts: { title:"Contacts", titleZh:"联系人", ext:["vcf","vcard"], module:"calendar", render:"viewContacts", deps:["ical.js"] },
  json: { title:"JSON values", titleZh:"JSON 数据", ext:["json","har","jsonl","ndjson"], module:"config", render:"viewConfig", worker:"json", editText:true, deps:["jsonc-parser"] },
  yaml: { title:"YAML values", titleZh:"YAML 数据", ext:["yaml","yml"], module:"config", render:"viewConfig", worker:"yaml", editText:true, deps:["yaml","jsonc-parser"] },
  toml: { title:"TOML values", titleZh:"TOML 数据", ext:["toml"], module:"config", render:"viewConfig", worker:"toml", editText:true, deps:["toml-eslint-parser","eslint-visitor-keys","jsonc-parser"] },
  parquet: { title:"Parquet", ext:["parquet"], module:"parquet", render:"viewParquet", deps:["hyparquet","papaparse"] },
  sqlite: { title:"SQLite", ext:["sqlite","sqlite3","db","db3"], module:"sqlite", render:"viewSQLite", deps:["sql.js","papaparse"] }
};

const opts = { bundle:true, platform:"browser", target:"es2022", format:"iife", minify:true, legalComments:"inline", write:false };
async function bundle(options) {
  const result = await build({...opts,...options});
  return result.outputFiles[0].contents;
}

function readerFor(target) {
  if (!Object.hasOwn(readers,target)) throw Error("Choose "+Object.keys(readers).join(", "));
  return readers[target];
}

async function pack(target, reader, publish = false) {
  const root = "workbenches/file-desk";
  const manifest = JSON.parse(await readFile("manifest.json","utf8"));
  const deps = new Set(reader ? reader.deps : Object.values(desktop).flatMap(r=>r.deps));
  const assets = {};

  if (reader) {
    const { title, titleZh, module, render, ext, worker, css, input = worker && 'blob' } = reader;
    const name = manifest.name = target+"-preview";
    delete manifest.penguin.appCenter;
    const { contributes } = manifest.penguin.modules[0];
    const tab = {
      id:name+".main", key:"main", title, titleZh, isolated:true,
      ...(reader.filePreview ? {} : {readExtensions:ext, editText:reader.editText}),
      renderer:{iframe:{src:"ui/index.html"}}
    };
    contributes["WebModule.sessionTabs"] = [tab];
    if (reader.filePreview) contributes["WebModule.filePreviews"] = [
      {id:name+".files", tab:tab.key, extensions:ext}
    ];
    assets["index.ts"] = await readFile(root+"/index.ts");
    const page = await readFile("preview/index.html","utf8");
    assets["ui/index.html"] = Buffer.from(target === "sqlite"
      ? page.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") : page);
    const styles=["workbenches/file-desk/ui/style","preview/preview"];
    if (!Object.hasOwn(desktop,target)) styles.push("preview/records");
    if (css) styles.push("client/"+css);
    assets["ui/style.css"] = await bundle({
      stdin:{contents:styles.map(path=>'@import "./'+path+'.css";').join("\n"),loader:"css",resolveDir:process.cwd()}
    });
    if (worker) assets["ui/reader.worker.js"] = await bundle({
      // media-captions' DOM-free export provides cues without window.VTTCue.
      conditions:worker==="subtitles"?["node"]:[],
      stdin:{resolveDir:process.cwd(),contents:
        `import { receive } from "./client/worker.js";
         import { parseFile } from "./client/${worker}.js";
         receive(parseFile);`}
    });
    assets["ui/main.js"] = await bundle({
      format:"esm", external:["../sdk/workbench.js"],
      stdin:{resolveDir:process.cwd(),contents:
        `import { preview } from "./client/preview.js";
         import { ${render} } from "./client/${module}.js";
         preview(${render}, ${JSON.stringify(input)});`}
    });
  } else {
    assets["ui/main.js"] = await bundle({loader:{".csv":"text",".png":"binary"},entryPoints:["client/main.js"]});
  }
  assets["package.json"] = Buffer.from(JSON.stringify(manifest,null,2)+"\n");
  for (const [id,file,name] of [
    ["@e965/xlsx","dist/xlsx.full.min.js","xlsx"],
    ["mammoth","mammoth.browser.min.js","mammoth"],
    ["dompurify","dist/purify.min.js","purify"],
    ["sql.js","dist/sql-wasm-inline.js","sqlite"]
  ]) if (deps.has(id) && !(reader?.worker && name==="xlsx")) assets["ui/vendor/"+name+".js"] = await readFile("node_modules/"+id+"/"+file);

  if (deps.has("@meshesha/pptxjs") && !reader?.worker) assets["ui/vendor/pptx.js"] = await bundle({
    stdin:{contents:'export {BASE_CSS,renderToHtml} from "@meshesha/pptxjs";',resolveDir:process.cwd()}, globalName:"PPTX"
  });
  if (deps.has("pdfjs-dist")) for (const [file,variable] of [["pdf","pdfjsLib"],["pdf.worker","pdfjsWorker"]]) {
    assets["ui/vendor/"+file+".js"] = await bundle({entryPoints:["node_modules/pdfjs-dist/build/"+file+".mjs"],
      define:{"import.meta.url":"location.href"},globalName:variable});
  }
  const notices = [];
  const lock = JSON.parse(await readFile("package-lock.json","utf8"));
  for (const id of deps) {
    const folder = "node_modules/"+id;
    const pkg = JSON.parse(await readFile(folder+"/package.json","utf8"));
    const file = (await readdir(folder)).find(f=>/^licen[cs]e(\.\w+)?$/i.test(f));
    notices.push(id+" "+pkg.version+" · "+pkg.license+"\n"+lock.packages[folder].resolved+
      "\n"+(file?await readFile(folder+"/"+file,"utf8"):(pkg.homepage || pkg.repository?.url || "")));
  }
  if (notices.length) assets[reader?"ui/NOTICE.txt":"ui/vendor/NOTICE.txt"] = Buffer.from(notices.join("\n\n"));
  for (const [path,bytes] of Object.entries(assets)) {
    if (bytes.length>5_000_000) throw Error("Asset exceeds the Workbench per-file limit: "+path);
  }
  if (reader) {
    if (publish) return {manifest, assets};
    await mkdir("dist",{recursive:true});
    const files = Object.entries(assets).map(([p,b])=>[manifest.name+"/"+p,b]);
    const zip = zipSync(Object.fromEntries(files),{mtime:new Date(2000,0,1)});
    await writeFile("dist/"+manifest.name+".zip",zip);
    console.log(manifest.name,zip.length,"bytes",reader.ext.join(" "));
  } else {
    await mkdir(root+"/ui/vendor", {recursive:true});
    for (const [p,b] of Object.entries(assets)) await writeFile(root+"/"+p,b);
  }
}

if (process.argv[2] === "--release") {
  const [, , , tag, ...selected] = process.argv;
  const targets = selected.length ? selected : Object.keys(readers);
  await release(tag, targets, target => pack(target,readerFor(target),true));
} else if (process.argv[3] === "--file-preview") {
  // npm run build -- csv --file-preview: a read-only page binding, not a release target.
  if (process.argv[2] !== "csv") throw Error("Only csv supports --file-preview");
  await pack("csv", {...readers.csv, ext:["csv"], filePreview:true});
} else {
  const target = process.argv[2];
  await pack(target,target && target !== "--app-only" ? readerFor(target) : null);
}
