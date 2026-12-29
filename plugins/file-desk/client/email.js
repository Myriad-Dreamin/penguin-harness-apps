import PostalMime from "postal-mime";
import { records } from "./records.js";
import { zh } from "./tools.js";

export async function viewEmail(view, bytes) {
  const message = await PostalMime.parse(bytes);
  view.signal.throwIfAborted();
  const header = [message.from?.name,message.from?.address,message.date].filter(Boolean).join("  ");
  const body = [header,message.text || zh("没有纯文本正文","No plain text body")].filter(Boolean).join("\n\n");
  records(view,[
    {title:message.subject || zh("无主题","No subject"),body,anchor:"#message"},
    ...message.attachments.map((a,i)=>({
      title:a.filename || zh("附件 ","Attachment ")+(i+1),
      body:a.mimeType+"  "+a.content.byteLength.toLocaleString()+" B",
      anchor:"#attachment="+(i+1)
    }))
  ]);
}
