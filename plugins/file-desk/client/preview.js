import { onFileContext } from "../sdk/workbench.js";
import { selection, tooLarge, maxSize } from "./source.js";
import { action, byId, el, zh } from "./tools.js";

// A file selection is the lifetime of this document. Files owns the path, switching
// files, source editing and downloads of the original. Nothing opens on its own.
export function preview(read, input = "bytes") {
  let controller = new AbortController();
  window.addEventListener("pagehide", () => controller.abort(), { once: true });
  const stage = byId("stage"), tools = byId("tools");
  const quote = byId("quote"), output = byId("download"), fallback = byId("citation");
  const cite = el("button",zh("加入对话","Add to chat"),{id:"cite",hidden:true});
  const refresh = el("button","",{id:"refresh",hidden:true});
  quote.before(refresh);
  quote.after(cite);
  let resetLabel;
  const status = text => { byId("state").textContent = text; };
  const warn = (text, recover) => {
    const problem=byId("problem");
    problem.textContent=text;
    if (recover) problem.append(action(zh("下载草稿","Download draft"),recover));
  };

  onFileContext(context => open(selection(context)));
  async function open(source, snapshot) {
    const { signal } = controller;
    try {
      const copyLabel = zh("复制引用","Copy reference");
      const key = "place:" + source.key;
      let spot = {};
      try { spot = JSON.parse(sessionStorage.getItem(key)) || {}; } catch {}
      const view = {
        source, signal, tools, stage, spot, status, warn,
        remember(position) {
          view.spot=position;
          try { sessionStorage.setItem(key, JSON.stringify(position)); } catch {}
        },
        detail(text) { byId("detail").textContent = text; },
        show(...nodes) { warn(""); stage.replaceChildren(...nodes); },
        publish(reference, label, download) {
          fallback.hidden = true;
          output.hidden = !download;
          output.textContent = label || "";
          output.onclick = download || null;
          cite.hidden = !reference || !view.source.cite;
          cite.onclick = async () => {
            const ref=reference();
            if (!ref) return;
            try {
              await view.source.cite(ref);
              status(zh("已加入草稿，尚未发送","Added to draft, not sent"));
            } catch { warn(zh("无法加入草稿，请复制引用。","Could not stage the reference. Copy it instead.")); }
          };
          quote.hidden = !reference;
          quote.textContent = copyLabel;
          quote.onclick = async () => {
            const ref = reference();
            if (!ref) return;
            const excerpt = [ref.context,ref.excerpt].filter(Boolean).join("\n");
            const text = "@" + source.path + ref.anchor + (excerpt ? "\n" + excerpt.slice(0,3000) : "");
            try {
              if (document.featurePolicy?.allowsFeature("clipboard-write")===false) throw Error();
              await navigator.clipboard.writeText(text);
              clearTimeout(resetLabel);
              quote.textContent = zh("复制成功","Copied");
              resetLabel = setTimeout(() => { quote.textContent = copyLabel; }, 1400);
            } catch {
              fallback.value = text;
              fallback.ariaLabel = zh("请复制选中的引用","Copy the selected reference");
              fallback.hidden = false;
              fallback.select();
              fallback.onblur = () => { fallback.hidden = true; };
            }
          };
        }
      };
      window.addEventListener("keydown", event => {
        if (view.saveButton && !view.saveButton.hidden && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          view.saveButton.click();
        }
      },{signal});
      status(zh("正在读取…","Loading…"));
      const blob = snapshot ?? await source.read(signal);
      if (blob.size > maxSize) throw tooLarge();
      if (input === "stream") source.file=blob;
      const data = input !== "bytes" ? blob : new Uint8Array(await blob.arrayBuffer());
      signal.throwIfAborted();
      await read(view, data);
      // Readers with a comparison own the old and new versions. A plain reader
      // keeps its current place until the user explicitly loads a new snapshot.
      if (view.trackVersion || signal.aborted) return;
      refresh.hidden=false;
      const changed=()=>{
        const stale=source.latest()!==source.revision;
        refresh.textContent=stale ? zh("有更新 · 载入","Changed · Reload") : zh("检查更新","Check for changes");
        refresh.classList.toggle("action",stale);
        quote.disabled=cite.disabled=stale;
      };
      refresh.textContent=zh("检查更新","Check for changes");
      source.changes?.addEventListener("change",changed,{signal});
      refresh.onclick=async()=>{
        refresh.disabled=true;
        try {
          const next=source.next(), file=await next.read(signal);
          if (next.revision===source.revision) {
            quote.disabled=cite.disabled=false;
            refresh.textContent=zh("检查更新","Check for changes");
            refresh.classList.remove("action");
            status(zh("已是最新版本","Up to date"));
            return;
          }
          controller.abort();
          controller=new AbortController();
          refresh.hidden=true;
          refresh.onclick=null;
          tools.hidden=quote.disabled=cite.disabled=false;
          tools.replaceChildren();
          view.show();
          view.publish(null);
          view.detail("");
          await open(next,file);
        } catch {
          if (!signal.aborted) warn(zh("读取失败，仍显示上一版。","Read failed. Showing the previous version."));
        } finally { refresh.disabled=false; }
      };
    } catch (error) {
      if (signal.aborted) return;
      status("");
      cite.hidden = quote.hidden = output.hidden = true;
      byId("problem").textContent=zh("无法预览，请切回原件或重新选择。","Cannot preview. Try Original or select again.");
      const info = el("details");
      info.append(el("summary",zh("查看原因","Show details")),
        el("p",String(error?.message || error).slice(0,500)));
      byId("problem").append(info);
    }
  }
}
