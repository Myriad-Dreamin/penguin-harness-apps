import * as sdk from "../sdk/workbench.js";
import { workspace, tooLarge, maxSize } from "./source.js";
import { byId, el, zh } from "./tools.js";

// A file selection is the lifetime of this document. Files owns the path, switching
// files, source editing and downloads of the original. Nothing opens on its own.
export function preview(read, input = "bytes") {
  const controller = new AbortController();
  const { signal } = controller;
  window.addEventListener("pagehide", () => controller.abort(), { once: true });
  const stage = byId("stage"), tools = byId("tools");
  const quote = byId("quote"), output = byId("download"), fallback = byId("citation");
  let resetLabel;
  const status = text => { byId("state").textContent = text; };
  const warn = text => { byId("problem").textContent = text; };

  sdk.onFileContext(async context => {
    try {
      const copyLabel = zh("复制引用","Copy reference");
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
          quote.textContent = copyLabel;
          quote.onclick = async () => {
            const ref = reference();
            if (!ref) return;
            const text = "@" + source.path + ref.anchor + (ref.excerpt ? "\n" + ref.excerpt.slice(0,3000) : "");
            try {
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
      quote.hidden = output.hidden = true;
      const info = el("details");
      info.append(el("summary",zh("无法预览，查看原因","Cannot preview. Show details")),
        el("p",String(error?.message || error).slice(0,500)));
      byId("problem").replaceChildren(info);
    }
  });
}
