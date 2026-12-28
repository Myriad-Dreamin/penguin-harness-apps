import { build } from "esbuild";
import { zipSync } from "fflate";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { media } from "./client/source.js";

// Each row builds a different installable Workbench, never a switch inside a shared app.
const readers = {
  csv: { title:"CSV / TSV table", titleZh:"CSV / TSV 表格", ext:["csv","tsv"], module:"tables", render:"viewTable", deps:["papaparse"] },
  pictures: { title:"Image comparison", titleZh:"截图对照", ext:["png","jpg","jpeg","webp"], module:"pictures", render:"viewPicture", input:"image", deps:["idb-keyval"] },
  workbook: { title:"Workbook", titleZh:"工作簿", ext:["xlsx","xls","ods"], module:"workbook", render:"viewWorkbook", deps:["@e965/xlsx","fflate","papaparse"] },
  docx: { title:"Word document", titleZh:"文档", ext:["docx"], module:"documents", render:"viewWord", deps:["mammoth","dompurify","fflate"] },
  pdf: { title:"PDF", ext:["pdf"], module:"documents", render:"viewPDF", deps:["pdfjs-dist"] },
  pptx: { title:"Slides", titleZh:"幻灯片", ext:["pptx"], module:"documents", render:"viewSlides", deps:["@meshesha/pptxjs","fflate"] },
  media: { title:"Media", titleZh:"音视频", ext:[...media], module:"media", render:"viewMedia", input:"stream", deps:[] }
};
const target = process.argv[2];
const reader = target && target !== "--app-only" ? readers[target] : null;
if (reader === undefined || (reader && !Object.hasOwn(readers,target))) throw Error("Choose "+Object.keys(readers).join(", "));
const root = "workbenches/file-desk";
const manifest = JSON.parse(await readFile("manifest.json","utf8"));
const deps = new Set(reader ? reader.deps : Object.values(readers).flatMap(r=>r.deps));
const opts = { bundle:true, platform:"browser", target:"es2022", format:"iife", minify:true, legalComments:"inline", write:false };
const assets = {};
async function bundle(options) {
  const result = await build({...opts,...options});
  return result.outputFiles[0].contents;
}

if (reader) {
  const { title, titleZh, module, render, ext, input } = reader;
  const name = manifest.name = target+"-preview";
  delete manifest.penguin.appCenter;
  manifest.penguin.modules[0].contributes["WebModule.sessionTabs"] = [{
    id:name+".main", key:"main", title, titleZh, readExtensions:ext,
    renderer:{iframe:{src:"ui/index.html"}}
  }];
  assets["index.ts"] = await readFile(root+"/index.ts");
  assets["ui/index.html"] = await readFile("preview/index.html");
  assets["ui/style.css"] = await bundle({
    stdin:{contents:'@import "./workbenches/file-desk/ui/style.css"; @import "./preview/preview.css";',loader:"css",resolveDir:process.cwd()}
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
  ["dompurify","dist/purify.min.js","purify"]
]) if (deps.has(id)) assets["ui/vendor/"+name+".js"] = await readFile("node_modules/"+id+"/"+file);

if (deps.has("@meshesha/pptxjs")) assets["ui/vendor/pptx.js"] = await bundle({
  stdin:{contents:'export {BASE_CSS,renderToHtml} from "@meshesha/pptxjs";',resolveDir:process.cwd()}, globalName:"PPTX"
});
if (deps.has("pdfjs-dist")) for (const [file,variable] of [["pdf","pdfjsLib"],["pdf.worker","pdfjsWorker"]]) {
  assets["ui/vendor/"+file+".js"] = await bundle({entryPoints:["node_modules/pdfjs-dist/build/"+file+".mjs"],
    define:{"import.meta.url":"location.href"},globalName:variable});
}
const notices = [];
for (const id of deps) {
  const folder = "node_modules/"+id;
  const pkg = JSON.parse(await readFile(folder+"/package.json","utf8"));
  const file = (await readdir(folder)).find(f=>/^licen[cs]e(\.\w+)?$/i.test(f));
  notices.push(id+" "+pkg.version+" · "+pkg.license+"\n"+(file?await readFile(folder+"/"+file,"utf8"):pkg.homepage));
}
if (notices.length) assets[reader?"ui/NOTICE.txt":"ui/vendor/NOTICE.txt"] = Buffer.from(notices.join("\n\n"));
for (const [path,bytes] of Object.entries(assets)) {
  if (bytes.length>5_000_000) throw Error("Asset exceeds the Workbench per-file limit: "+path);
}
if (reader) {
  await mkdir("dist",{recursive:true});
  const files = Object.entries(assets).map(([p,b])=>[manifest.name+"/"+p,b]);
  const zip = zipSync(Object.fromEntries(files),{mtime:new Date(2000,0,1)});
  await writeFile("dist/"+manifest.name+".zip",zip);
  console.log(manifest.name,zip.length,"bytes",reader.ext.join(" "));
} else {
  await mkdir(root+"/ui/vendor", {recursive:true});
  for (const [p,b] of Object.entries(assets)) await writeFile(root+"/"+p,b);
}
