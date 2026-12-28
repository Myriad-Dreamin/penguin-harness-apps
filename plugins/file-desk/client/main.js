import sample from "./Budget.csv";
import before from "./example/before.png";
import after from "./example/after.png";
import { pictureTypes, viewPicture, resumePicture } from "./pictures.js";
import { byId, zh, extension } from "./tools.js";
import { workspace, device, maxSize, tooLarge, media } from "./source.js";
import { viewTable } from "./tables.js";
import { viewWorkbook } from "./workbook.js";
import { viewDocument } from "./documents.js";
import { viewMedia } from "./media.js";

const picker = byId("picker");
const formats = ["xls","xlsx","ods","csv","tsv","docx","pptx","pdf",...pictureTypes,...media];
picker.accept = formats.map(x => "." + x).join(",");
let active;
let attached = false;

function setLanguage(lang) {
  if (lang?.startsWith("en")) {
    document.documentElement.lang = "en";
    document.title = byId("name").textContent = "File Desk";
    for (const [id, label] of Object.entries({open:"Open file",choose:"Choose a file",sample:"Example table",pictures:"Compare examples",resume:"Resume comparison",expand:"Full screen",
      retry:"Reload file",rescue:"Download my copy",copyTip:"Copy this reference"})) byId(id).textContent = label;
    document.querySelector("#welcome h1").textContent = "Drop a file here";
    document.querySelector("#welcome p").textContent = "Drop two screenshots, older first. Or open a spreadsheet, document, audio or video.";
    document.querySelector("[value=cancel]").textContent = "Cancel";
    document.querySelector("[value=discard]").textContent = "Discard changes";
    document.querySelector("#copy button").textContent = "Close";
  }
}
async function leave() {
  if (active?.saving) return false;
  if (!active?.dirty) return true;
  const dialog = byId("confirm");
  if (dialog.open) return false;
  byId("question").textContent = zh("放弃未保存的修改？原文件不变。","Discard unsaved changes? The original is unchanged.");
  return new Promise(resolve => {
    dialog.oncancel = () => resolve(false);
    dialog.querySelector("form").onsubmit = e => {
      e.preventDefault();
      dialog.close();
      resolve(e.submitter?.value === "discard");
    };
    dialog.showModal();
  });
}
function warning(message = "", copy, retry) {
  const panel = byId("problem");
  panel.hidden = !message;
  panel.querySelector("span").textContent = message;
  for (const [id, fn] of [["rescue",copy],["retry",retry]]) {
    byId(id).hidden = !fn;
    byId(id).onclick = fn || null;
  }
}
async function openLocal(files, handle) {
  if (attached || !files.length) return;
  const pair = files.length===2 && files.every(f=>pictureTypes.has(extension(f.name)));
  if (!pair && files.length!==1) {
    return warning(zh("请选择一个文件，或两张 PNG、JPEG、WebP 截图。","Choose one file or two PNG, JPEG or WebP screenshots."));
  }
  if (!await leave()) return;
  if (pair) openFile(device(files[1]),device(files[0]));
  else openFile(device(files[0],handle));
}

async function choose() {
  if (attached) return;
  if (window.showOpenFilePicker && window.top === window && window.isSecureContext) {
    try {
      const handles = await showOpenFilePicker({multiple:true});
      await openLocal(await Promise.all(handles.map(h=>h.getFile())),handles[0]);
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  picker.click();
}
byId("choose").onclick = byId("open").onclick = choose;
byId("pictures").onclick = () => openLocal([before,after].map((data,i)=>
  new File([data],i?"after.png":"before.png",{type:"image/png",lastModified:0})));
byId("sample").onclick = () => {
  const file = new File([sample],zh("展览预算.csv","Budget.csv"),{type:"text/csv",lastModified:0});
  openFile(device(file));
};
picker.onchange = () => {
  openLocal([...picker.files]);
  picker.value = "";
};
window.ondragover = e => {
  e.preventDefault();
  if (!attached && e.dataTransfer.types.includes("Files")) document.body.classList.add("drop");
};
window.ondragleave = () => document.body.classList.remove("drop");
window.ondrop = e => {
  e.preventDefault();
  document.body.classList.remove("drop");
  openLocal([...e.dataTransfer.files]);
};
window.addEventListener("beforeunload", e => {
  if (!attached && active?.dirty) { e.preventDefault(); e.returnValue = true; }
});
window.addEventListener("keydown", e => {
  const save = active?.saveButton || byId("save");
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && !save.hidden) {
    e.preventDefault();
    if (!save.disabled) save.click();
  }
});

async function cite(source, ref) {
  if (!ref) return;
  if (!pictureTypes.has(source.ext)) ref.excerpt = ref.excerpt?.slice(0, 3000) || "";
  if (source.cite) {
    source.cite(ref);
    return zh("已放入输入框，尚未发送", "Added to composer, not sent");
  }
  const text = "@" + source.path + ref.anchor + (ref.excerpt ? "\n" + ref.excerpt : "");
  try {
    await navigator.clipboard.writeText(text);
    return zh("已复制引用", "Reference copied");
  } catch {
    const dialog = byId("copy");
    const area = dialog.querySelector("textarea");
    area.value = text;
    dialog.showModal();
    area.select();
  }
}

async function openFile(source, previous) {
  active?.controller.abort();
  const controller = new AbortController();
  const { signal } = controller;
  const stage = byId("stage"), tools = byId("tools");
  const status = msg => { if (!signal.aborted) byId("state").textContent = msg || ""; };
  const detail = msg => { if (!signal.aborted) byId("detail").textContent = msg; };
  const retry = async () => {
    if (!signal.aborted && await leave()) {
      view.discard?.();
      openFile(source, previous);
    }
  };
  function button(id, label, fn) {
    if (signal.aborted) return;
    const b = byId(id);
    b.hidden = !fn;
    b.textContent = label;
    b.onclick = !fn ? null : async () => {
      try { await fn(); } catch { if (!signal.aborted) warning(zh("操作未完成，请重试。","Could not complete this action. Try again.")); }
    };
  }
  // Keep navigation and draft metadata in this tab, never file bytes or system handles.
  const place = "place:" + (source.key || [source.name,source.file.size,source.file.lastModified].join(":"));
  let spot = {};
  try { spot = JSON.parse(sessionStorage.getItem(place)) || {}; } catch {}
  const view = active = {
    spot,
    remember(position) {
      try { sessionStorage.setItem(place,JSON.stringify(position)); } catch {}
    },
    source, controller, signal, stage, tools, status, detail,
    show(...nodes) {
      if (signal.aborted) return;
      stage.replaceChildren(...nodes);
      tools.hidden = !tools.children.length;
    },
    warn(msg, copy) { if (!signal.aborted) warning(msg, copy, retry); },
    publish(reference, label, output) {
      button("quote", source.cite ? zh("引用到对话","Cite in chat") : zh("复制引用","Copy reference"),
        reference && (async () => { const msg = await cite(source,reference()); if (msg) status(msg); }));
      button("download",label || "",output);
    },
    editor({serialize, copy, discard, accepted, lock}) {
      view.discard = discard;
      button("save",source.save ? source.key ? zh("保存到工作区","Save to workspace") : zh("保存原件","Save file") :
        zh("下载修改版","Save a copy"), async () => {
        if (!view.dirty || view.saving) return;
        if (!source.save) {
          copy();
          status(zh("已请求下载，原件不变","Download requested, original unchanged"));
          return;
        }
        view.saving = true;
        byId("save").disabled = true;
        lock(true);
        status(zh("保存中…","Saving…"));
        try {
          await source.save(serialize());
          if (source.key && source.revision) {
            try { sessionStorage.setItem("saved:"+source.key,source.revision); } catch {}
          }
          accepted();
          if (signal.aborted) return;
          view.dirty = false;
          warning();
          status(zh("已保存","Saved"));
        } catch (error) {
          if (signal.aborted) return;
          status(zh("未保存","Not saved"));
          view.warn(error.status === 409 || error.status === 412 ?
            zh("原件已被修改，未覆盖。可先下载你的副本，再读取新版本。","The original changed. Nothing was overwritten. Save a copy before reloading.") :
            zh("保存失败。修改仍在，请先下载副本。","Save failed. Keep your edits by downloading a copy."), copy);
        } finally {
          view.saving = false;
          if (!signal.aborted) { lock(false); byId("save").disabled = !view.dirty; }
        }
      });
    },
    changed(count) {
      view.dirty = count > 0;
      if (signal.aborted) return;
      byId("save").disabled = !view.dirty || view.saving;
      status(view.dirty ? zh(count+" 处未保存", count+" unsaved") : "");
    }
  };
  warning();
  for (const id of ["save","quote","download"]) button(id,"",null);
  document.body.classList.toggle("inline",!!source.inline);
  byId("name").textContent = document.title = source.name;
  byId("name").title = source.path;
  byId("expand").hidden = !source.expand;
  byId("expand").onclick = () => {
    if (view.dirty) return view.warn(zh("先保存再全屏打开，以免丢失修改。","Save your edits before opening full screen."));
    source.expand();
  };
  byId("open").hidden = attached;
  stage.replaceChildren();
  stage.scrollTo(0,0);
  tools.replaceChildren();
  tools.hidden = true;
  detail("");
  status(zh("正在打开…","Opening…"));
  try {
    if (!formats.includes(source.ext)) throw Error(zh("请打开图片、表格、DOCX、PPTX、PDF 或音视频。","Choose an image, spreadsheet, DOCX, PPTX, PDF, audio or video file."));
    if (media.has(source.ext)) return viewMedia(view);
    const blob = await source.read(signal);
    if (blob.size > maxSize) throw tooLarge();
    if (pictureTypes.has(source.ext)) return await viewPicture(view,blob,previous,openLocal);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    signal.throwIfAborted();
    if (["csv","tsv"].includes(source.ext)) viewTable(view,bytes);
    else if (["xlsx","xls","ods"].includes(source.ext)) await viewWorkbook(view,bytes);
    else await viewDocument(view,bytes);
  } catch (error) {
    if (signal.aborted) return;
    stage.replaceChildren();
    tools.hidden = true;
    status(zh("无法打开","Cannot open"));
    view.warn(error.message?.slice(0,190) || zh("无法解析这个文件。","Could not parse this file."));
  }
}

async function launch() {
  if (location.protocol === "file:" || !location.pathname.includes("/workbenches/")) {
    setLanguage(new URLSearchParams(location.search).get("lang"));
    return;
  }
  const path = "../sdk/workbench.js";
  const sdk = await import(path);
  setLanguage(sdk.locale || document.documentElement.lang);
  let lastTarget;
  sdk.onFileContext?.(ctx => {
    try {
      const source = workspace(ctx, sdk);
      const target = JSON.stringify([source.key,ctx.mode,ctx.reloadKey,ctx.readOnly,ctx.writeUrl]);
      if (lastTarget === target) return;
      lastTarget = target;
      attached = true;
      openFile(source);
    } catch (error) { warning(error.message); }
  });
}
resumePicture(byId("resume"),openLocal);
launch().catch(() => warning(zh("工作区接口不可用，仍可打开本机文件。","Workspace unavailable. Local files can still be opened.")));
