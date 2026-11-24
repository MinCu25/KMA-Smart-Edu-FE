import { useId, useRef, useState } from "react";
import { MessageCircle, Minus } from "lucide-react";
import { LiveChat } from "../../pages/live/LiveChat";
import { PageErrorBoundary } from "./PageErrorBoundary";
import "./student-chat-widget.css";

export function StudentChatWidget() {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [page, setPage] = useState<"chat" | "chat-history">("chat");
  const launcher = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  function close() {setOpen(false);launcher.current?.focus();}
  return <div className="student-chat-widget">
    {started && <section id={panelId} hidden={!open} className="student-chat-panel" role="region" aria-label="Trợ lý học vụ AI"
      onKeyDown={e=>{if(e.key === "Escape"){e.stopPropagation();close();}}}>
      <header><span className="widget-avatar"><MessageCircle size={20}/></span>
        <div><strong>Trợ lý học vụ AI</strong><small>Hỏi đáp quy chế và thông tin học vụ</small></div>
        <button type="button" aria-label="Thu gọn chat" onClick={close}><Minus size={20}/></button>
      </header>
      <div className="widget-chat-body"><PageErrorBoundary>
        <LiveChat page={page} embedded onNavigate={next=>setPage(next === "chat-history" ? "chat-history" : "chat")}/>
      </PageErrorBoundary></div>
    </section>}
    <button ref={launcher} type="button" className="student-chat-launcher" aria-expanded={open} aria-controls={panelId}
      onClick={()=>{setStarted(true);setOpen(value=>!value);}}>
      <MessageCircle size={22}/><span>Trợ lý AI</span>
    </button>
  </div>;
}
