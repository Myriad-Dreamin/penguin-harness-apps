// One parse per worker. The page may terminate it even during a synchronous library call.
export function receive(parse) {
  self.onmessage=async ({data:{file,ext,lang}})=>{
    globalThis.readerLanguage=lang;
    try {
      const result=await parse(file,ext);
      self.postMessage({result},result.bitmap ? [result.bitmap] : []);
    } catch (error) {
      self.postMessage({error:String(error?.message || error).slice(0,240)});
    }
  };
}
