import { build } from "esbuild";
import { copyFile, mkdir, readFile, readdir, writeFile, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";

const root = "workbenches/file-desk";
const ui = root + "/ui";
const vendor = ui + "/vendor";
await mkdir(vendor, {recursive:true});
const manifest = JSON.parse(await readFile("manifest.json","utf8"));
if (process.argv.includes("--app-only")) {
  delete manifest.penguin.modules[0].contributes["WebModule.sessionTabs"][0].readExtensions;
}
await writeFile(root+"/package.json",JSON.stringify(manifest,null,2)+"\n");

const opts = { bundle:true,platform:"browser",target:"es2022",format:"iife",minify:true,legalComments:"inline" };
await build({...opts,loader:{".csv":"text",".png":"binary"},entryPoints:["client/main.js"],outfile:ui+"/main.js"});
for (const [file,name] of [
  ["@e965/xlsx/dist/xlsx.full.min.js","xlsx"],
  ["mammoth/mammoth.browser.min.js","mammoth"],
  ["dompurify/dist/purify.min.js","purify"]
]) await copyFile("node_modules/"+file,vendor+"/"+name+".js");

await build({...opts,stdin:{contents:'export {BASE_CSS,renderToHtml} from "@meshesha/pptxjs";',resolveDir:process.cwd()},
  globalName:"PPTX",outfile:vendor+"/pptx.js"});
for (const [file,variable] of [["pdf","pdfjsLib"],["pdf.worker","pdfjsWorker"]]) {
  await build({...opts,entryPoints:["node_modules/pdfjs-dist/build/"+file+".mjs"],
    define:{"import.meta.url":"location.href"},globalName:variable,outfile:vendor+"/"+file+".js"});
}
const deps=JSON.parse(readFileSync("package.json")).devDependencies;
const notices=[];
for (const id of Object.keys(deps)) {
  if (id==="esbuild") continue;
  const folder="node_modules/"+id;
  const pkg=JSON.parse(await readFile(folder+"/package.json","utf8"));
  const file=(await readdir(folder)).find(f=>/^licen[cs]e(\.\w+)?$/i.test(f));
  notices.push(id+" "+pkg.version+" · "+pkg.license+"\n"+(file?await readFile(folder+"/"+file,"utf8"):pkg.homepage));
}
await writeFile(vendor+"/NOTICE.txt",notices.join("\n\n"));
for (const file of await readdir(vendor)) {
  const size=(await stat(vendor+"/"+file)).size;
  console.log(file,size);
  if (size>5_000_000) throw Error("Asset exceeds the Workbench per-file limit: "+file);
}
