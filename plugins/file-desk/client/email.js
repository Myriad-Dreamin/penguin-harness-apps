import PostalMime from "postal-mime";
import { records } from "./records.js";
import { download, stem, zh } from "./tools.js";

const address = person => [person?.name,person?.address].filter(Boolean).join(" ");

export async function mailEntries(bytes) {
  const message = await PostalMime.parse(bytes);
  const draft = message.headers.some(h=>h.key==="x-unsent" && h.value.trim()==="1");
  const title = message.subject || zh("无主题","No subject");
  const text = message.text || "";
  if (text.length>2*1024*1024) throw Error(zh("正文过长，请查看原件。","Message text too long. See the original."));
  const body = [
    message.from && zh("发件人：","From: ")+address(message.from),
    message.replyTo?.length && zh("回复至：","Reply to: ")+message.replyTo.map(address).join(", "),
    message.to?.length && zh("收件人：","To: ")+message.to.map(address).join(", "),
    message.date,
    !text.trim() && zh("没有纯文本正文","No plain text body")
  ].filter(Boolean).join("\n");
  const entries = [{title:(draft?zh("草稿：","Draft: "):"")+title,body,text,anchor:"#message"}];

  // Keep the decoded line numbers, including blank lines. Never load HTML or attachments.
  const lines = text.replaceAll("\r\n","\n").split("\n",10002);
  if (lines.length>10001) throw Error(zh("正文超过 1 万行。","More than 10,000 lines of text."));
  lines.forEach((line,i)=>{
    if (line.trim()) entries.push({title:zh("第 "+(i+1)+" 行","Line "+(i+1)),body:line,
      anchor:"#message&line="+(i+1),line:i+1});
  });
  message.attachments.forEach((a,i)=>entries.push({
    title:a.filename || zh("附件 ","Attachment ")+(i+1),
    body:a.mimeType+"  "+a.content.byteLength.toLocaleString()+" B",
    anchor:"#attachment="+(i+1)
  }));
  return entries;
}

export async function viewEmail(view, bytes) {
  const entries = await mailEntries(bytes);
  view.signal.throwIfAborted();
  view.onRecord = (item,row,entry)=>{
    if (!item) return;
    view.status("");
    if (entry!==0 && !item.line) return;
    const excerpt = item.line ? entries[0].title+"\n"+item.body :
      [item.title,item.body,item.text].filter(Boolean).join("\n");
    if (excerpt.length>3000) view.status(zh("引用只含前 3000 字","Reference limited to 3,000 characters"));
    else if (item.text) view.status(zh("已选全文，可改选单行","Whole message selected. Pick a line to narrow it."));
    const save = ()=>download(stem(view.source.name)+"-"+item.line+".txt",excerpt+"\n","text/plain;charset=utf-8");
    view.publish(()=>({anchor:item.anchor,excerpt}),zh("导出待办","Save task"),item.line ? save : null);
    view.remember({entry,revision:view.source.revision});
    return true;
  };
  records(view,entries);
}
