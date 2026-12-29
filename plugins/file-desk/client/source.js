import { zh, extension } from "./tools.js";
export const pictureTypes = new Set(["png","jpg","jpeg","webp","bmp","avif","ico"]);
export const media = new Set(["mp4","webm","mov","m4v","mp3","ogg","wav","m4a","flac","oga","opus"]);
export const maxSize = 24 * 1024 * 1024;
// Only the trusted standalone Desk understands file URLs. Embedded readers receive
// a single selection and opaque operations on it from the Workbench SDK.
export function selection(ctx) {
  if (typeof ctx.read!=="function") throw Error(zh("请更新文件预览宿主。","Update the preview host."));
  let revision,pinned;
  const save=async text=>{
    if (!revision) throw Error("Missing file version");
    revision=await ctx.saveText(text,revision);
    if (!revision) throw Error(zh("请重新打开文件核对已保存版本。","Reopen the file to check the saved version."));
  };
  const key=path=>"file-desk:"+JSON.stringify([ctx.scope,path]);
  return {
    name:ctx.name,path:ctx.path,ext:extension(ctx.name),scope:ctx.scope,key:key(ctx.path),
    latest:()=>ctx.version,changes:ctx.changes,next:()=>selection(ctx),
    get revision() { return revision; },
    get pinned() { return pinned; },
    get save() { return !ctx.readOnly && ctx.saveText && revision ? save : null; },
    async read(signal) {
      signal?.throwIfAborted();
      const snapshot=await ctx.read();
      signal?.throwIfAborted();
      revision=snapshot.revision;
      pinned=snapshot.pinned && {path:snapshot.pinned.path,hash:snapshot.pinned.tag};
      return snapshot.file;
    },
    cite:ctx.addReference && (ref=>ctx.addReference(ref.anchor,
      [ref.context,ref.excerpt].filter(Boolean).join("\n").slice(0,3000),revision)),
    pin:ctx.pin,
    reopen({path}) {
      return {path,ext:extension(path),key:key(path),async read(signal) {
        signal.throwIfAborted();
        const snapshot=await ctx.readPinned(path);
        signal.throwIfAborted();
        this.revision=snapshot.revision;
        return snapshot.file;
      }};
    }
  };
}

export function workspace(ctx, sdk) {
  const url = new URL(ctx.fileUrl, location.href);
  if (url.origin !== location.origin || !["http:", "https:"].includes(url.protocol) ||
      !url.pathname.startsWith(sdk.apiBase + "/") || !url.pathname.endsWith("/files/content") && !url.pathname.endsWith("/workspace-files/content") ||
      url.searchParams.getAll("path").length !== 1 || url.searchParams.get("path") !== ctx.path) throw Error(zh("工作区文件位置无效。", "Invalid workspace file location."));
  let revision;
  const inline = ctx.mode === "inline";
  const writable = !ctx.readOnly && (typeof ctx.saveText==="function" ||
    (ctx.writeUrl === ctx.fileUrl && typeof sdk.saveFileText === "function"));
  const key = "file-desk:" + url.href;
  const scope = new URL(url);
  scope.searchParams.delete("path");
  return {
    name: ctx.name, path: ctx.path, ext: extension(ctx.name), url: url.href, key,
    inline, scope: scope.href,
    changes:ctx.changes, latest:()=>ctx.version,
    next:()=>workspace(ctx,sdk),
    // Use the URL previously given to this page for the user's chosen image, never a constructed relative path.
    reopen({path, fileUrl}) {
      const other = workspace({path, name:path.split("/").at(-1), fileUrl, readOnly:true},sdk);
      if (other.scope !== scope.href) throw Error("Different workspace");
      return other;
    },
    get revision() { return revision; },
    get save() { return writable && revision ? save : null; },
    async read(signal) {
      const timeout=AbortSignal.timeout(15000);
      const response = await fetch(url, { mode: "same-origin", cache: "no-store",
        signal:signal?AbortSignal.any([signal,timeout]):timeout, redirect: "error" });
      if (!response.ok || response.status === 206) throw Error(zh("不能读取完整文件。", "Could not read the complete file."));
      revision = response.headers.get("etag");
      if (Number(response.headers.get("content-length")) > maxSize) {
        await response.body?.cancel();
        throw tooLarge();
      }
      // Content-Length may be missing or describe compressed bytes.
      let total=0;
      const parts=[];
      if (response.body) for await (const part of response.body) {
        total+=part.byteLength;
        if (total>maxSize) throw tooLarge();
        parts.push(part);
      }
      return new Blob(parts,{type:response.headers.get("content-type") || ""});
    },
    cite: ctx.addReference ? ref => ctx.addReference(ref.anchor, [ref.context,ref.excerpt].filter(Boolean).join("\n"),revision)
      : inline && sdk.addChatReference && (ref => sdk.addChatReference({ ...ref, path:ctx.path })),
    expand: inline && sdk.requestFillApp && (() => sdk.requestFillApp())
  };
  async function save(text) {
    if (!revision || !writable) throw Error("read-only");
    revision = ctx.saveText ? await ctx.saveText(text,revision) : (await sdk.saveFileText(text,revision,ctx)).etag;
    if (!revision) throw Error(zh("请重新打开文件核对已保存版本。","Reopen the file to check the saved version."));
  }
}
export const tooLarge = () => Error(zh("非媒体文件请控制在 24 MiB 以内。", "Open a document of up to 24 MiB."));
export function device(file, handle) {
  let initial = file;
  return {
    name: file.name, path: file.name, ext: extension(file.name), file,
    async read() { return handle ? (initial = await handle.getFile()) : file; },
    save: !handle ? null : async text => {
      const latest = await handle.getFile();
      if (latest.size !== initial.size || latest.lastModified !== initial.lastModified) {
        throw Object.assign(Error("changed"), { status: 409 });
      }
      const stream = await handle.createWritable();
      try {
        await stream.write(text);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
      initial = await handle.getFile();
    }
  };
}
