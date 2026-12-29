import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// One application of the normal Apps packaging rules per reader. No handler list
// lives in Web. The release's index is an ordinary source for the plugin registry.
export async function release(tag, targets, build) {
  if (!tag || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(tag))
    throw Error("Pass the GitHub release tag, then optional handler names");
  const repo = process.env.GITHUB_REPOSITORY || "Prism-Shadow/penguin-harness-apps";
  const scope = repo.startsWith("Prism-Shadow/") ? "penguinharness" : repo.split("/")[0].toLowerCase();
  const repository = "https://github.com/"+repo;
  const packages = [], index = [];
  await mkdir("dist", {recursive:true});
  const out = resolve("dist",tag);
  await mkdir(out);
  for (const target of new Set(targets)) {
    const {manifest, assets} = await build(target);
    const {name:slug,version} = manifest, name = "@"+scope+"/"+slug;
    const {title,titleZh,readExtensions} = manifest.penguin.modules[0].contributes["WebModule.sessionTabs"][0];
    const path = "workbenches/"+slug;
    const keywords = readExtensions.map(ext=>"preview-"+ext);
    const description = "Inline "+title+" preview for Files in PenguinHarness.";
    const license = "Apache-2.0";
    const source = await mkdtemp(resolve("dist",".handler-"));
    const put = async (file,body) => {
      const location = resolve(source,file);
      await mkdir(dirname(location),{recursive:true});
      await writeFile(location,body);
    };
    try {
      await put("package.json", JSON.stringify({name,version,description,license,repository,keywords,
        type:"module",files:["ifaces.json","workbenches"]},null,2)+"\n");
      await put("tsconfig.json", await readFile("tsconfig.json"));
      const contributes = {
        "PluginLibraryModule.cards":[{id:slug+".card",title,titleZh,category:"utilities"}],
        "PluginLibraryModule.workbenches":[{id:slug+".workbench.main",name:slug,path}]
      };
      await put("src/index.ts",`import { Component, type Plugin } from "@prismshadow/penguin-core/plugin";
@Component({contributes:${JSON.stringify(contributes)}})
export class FilePreview {}
export default {modules:[FilePreview]} satisfies Plugin;
`);
      for (const [key,data] of Object.entries(assets)) await put(path+"/"+key,data);
      execFileSync("penguin-kit",["build"],{cwd:source,stdio:"inherit"});
      const [pack] = JSON.parse(execFileSync("npm",["pack","--ignore-scripts","--json","--pack-destination",out],{cwd:source,encoding:"utf8"}));
      const table = JSON.parse(await readFile(source+"/ifaces.json","utf8"));
      const pages = table.modules.FilePreview.contributes["PluginLibraryModule.workbenches"];
      const shipped = new Set(pack.files.map(f=>f.path));
      if (pages.length!==1 || pages[0].path!==path || !shipped.has("ifaces.json") ||
          Object.keys(assets).some(file=>!shipped.has(path+"/"+file))) throw Error("Incomplete package "+name);
      const file = slug+"-"+version+".tgz";
      await rename(out+"/"+pack.filename,out+"/"+file);
      const integrity = pack.integrity;
      packages.push({name,version,file,integrity});
      index.push({name,version,description,title,titleZh,authors:[repo.split("/")[0]],license,repository,
        keywords,integrity,downloadBytes:pack.size,categories:["utilities"],
        channels:[{kind:"github",url:repository+"/releases/download/"+tag+"/"+file}]});
      console.log(file,pack.size,keywords.join(" "));
    } finally {
      await rm(source,{recursive:true,force:true});
    }
  }
  await writeFile(out+"/packages.json",JSON.stringify(packages,null,2)+"\n");
  await writeFile(out+"/index.json",JSON.stringify(index,null,2)+"\n");
}
