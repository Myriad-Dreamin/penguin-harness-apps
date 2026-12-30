import { visit, printParseErrorCode } from "jsonc-parser";
import { checkPath, fields, readText, kindOf } from "./values.js";
import { zh } from "./tools.js";

export async function parseFile(file, ext) {
  const source=await readText(file), output=fields(source);
  function collect(text,base,line) {
    const containers=[];
    const pathOf=path=>line===undefined?path:[line,...path];
    const open=kind=>(offset,_length,_line,_col,getPath)=>{
      const path=pathOf(getPath());
      checkPath(path);
      containers.push({kind,path,offset,names:new Set(),empty:true});
      if (containers.length>1) containers.at(-2).empty=false;
    };
    const close=(offset,length)=>{
      const {kind,path,offset:start,empty}=containers.pop();
      if (empty) output.add(path,base+start,base+offset+length,kind,false);
    };
    visit(text,{
      onArrayBegin:open("array"), onArrayEnd:close, onObjectBegin:open("object"), onObjectEnd:close,
      onObjectProperty(key){
        const names=containers.at(-1).names;
        if (names.has(key)) throw Error(zh("JSON 键名重复。","Duplicate JSON key."));
        names.add(key);
      },
      onLiteralValue(value,start,length,_line,_col,getPath) {
        if (containers.length) containers.at(-1).empty=false;
        output.add(pathOf(getPath()),base+start,base+start+length,kindOf(value));
      },
      onError(code,_offset,_length,row,col){
        const where=(line ?? row)+1;
        throw Error(zh("JSON 第 "+where+" 行、第 "+(col+1)+" 列有误","Invalid JSON at line "+where+", column "+(col+1))+
          " · "+printParseErrorCode(code));
      }
    },{disallowComments:true,allowTrailingComma:false});
  }
  if (ext==="jsonl" || ext==="ndjson") {
    let base=0, line=0;
    for (const text of source.raw.split("\n")) {
      if (text.trim()) collect(text,base,line);
      base+=text.length+1;
      line++;
    }
  } else collect(source.raw,0);
  return output.finish();
}
