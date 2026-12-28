import * as sdk from "../sdk/workbench.js";
import { workspace, tooLarge, maxSize } from "./source.js";
import { byId, zh } from "./tools.js";

// A file selection is the lifetime of this document. Files owns the path, switching
// files, source editing and downloads of the original. Nothing opens on its own.
export function preview(read, input = "bytes") {
  const controller = new AbortController();
  const { signal } = controller;
  window.addEventListener("pagehide", () => controller.abort(), { once: true });
  const stage = byId("stage"), tools = byId("tools");
  const quote = byId("quote"), output = byId("download"), fallback = byId("citation");
  const status = text => { byId("state").textContent = text; };
  const warn = text => { byId("problem").textContent = text; };

  sdk.onFileContext(async context => {
    try {
      const source = workspace({ ...context, readOnly: true }, sdk);
      const key = "place:" + source.key;
      let spot = {};
      try { spot = JSON.parse(sessionStorage.getItem(key)) || {}; } catch {}
      const view = {
        source, signal, tools, stage, spot, status, warn,
        remember(position) {
          try { sessionStorage.setItem(key, JSON.stringify(position)); } catch {}
        },
        detail(text) { byId("detail").textContent = text; },
        show(...nodes) { warn(""); stage.replaceChildren(...nodes); },
        publish(reference, label, download) {
          fallback.hidden = true;
          output.hidden = !download;
          output.textContent = label || "";
          output.onclick = download || null;
          quote.hidden = !reference;
          quote.textContent = source.cite ? zh("引用到对话","Cite in chat") : zh("复制引用","Copy reference");
          quote.onclick = async () => {
            const ref = reference();
            if (!ref) return;
            if (source.cite) {
              source.cite(ref);
              return status(zh("已放入输入框，尚未发送","Added to composer, not sent"));
            }
            const text = "@" + source.path + ref.anchor + (ref.excerpt ? "\n" + ref.excerpt.slice(0,3000) : "");
            try {
              await navigator.clipboard.writeText(text);
              status(zh("已复制引用","Reference copied"));
            } catch {
              fallback.value = text;
              fallback.ariaLabel = quote.textContent;
              fallback.hidden = false;
              fallback.select();
              fallback.onblur = () => { fallback.hidden = true; };
              status(zh("请复制选中的引用","Copy the selected reference"));
            }
          };
        }
      };
      window.addEventListener("keydown", event => {
        if (view.saveButton && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          view.saveButton.click();
        }
      });
      if (input === "stream") return read(view);
      status(zh("正在读取…","Loading…"));
      const blob = await source.read(signal);
      if (blob.size > maxSize) throw tooLarge();
      const data = input === "image" ? blob : new Uint8Array(await blob.arrayBuffer());
      signal.throwIfAborted();
      await read(view, data);
    } catch (error) {
      if (signal.aborted) return;
      status("");
      warn(error.message || zh("无法预览文件。","Cannot preview this file."));
    }
  });
}
