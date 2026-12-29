export const byId = id => document.getElementById(id);
export const zh = (chinese, english) => (globalThis.document?.documentElement.lang ?? globalThis.readerLanguage ?? "en").startsWith("zh") ? chinese : english;
export function el(tag, text = "", props = {}) {
  return Object.assign(document.createElement(tag), { textContent: text }, props);
}
export const action = (title, onclick) => el("button", title, { onclick });
export function download(name, data, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const href = URL.createObjectURL(blob);
  el("a", "", { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 15000);
}
export const stem = name => name.slice(0, name.lastIndexOf("."));
export const extension = name => name.split(".").at(-1).toLowerCase();
const scripts = new Map();
export function library(name) {
  if (!scripts.has(name)) {
    scripts.set(name, new Promise((resolve, reject) => {
      const script = el("script", "", { src: "vendor/" + name + ".js" });
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(name);
        reject(Error(zh("文件组件未找到，请完整解压应用。", "Component missing. Unpack the full app folder.")));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(name);
}
export function pager(size, turn) {
  const current = el("output");
  const last = action(zh("上页", "Prev"), () => show(page - 1));
  const next = action(zh("下页", "Next"), () => show(page + 1));
  let page = 1;
  function show(n, term) {
    page = Math.min(size, Math.max(1, n));
    last.disabled = page === 1;
    next.disabled = page === size;
    current.value = page + " / " + size;
    turn(page, term);
  }
  return { nodes: [last, current, next], show, get page() { return page; } };
}
