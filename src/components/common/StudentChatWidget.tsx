import { useEffect, useId, useRef, useState } from "react";
import { MessageCircle, Minus, X } from "lucide-react";
import { LiveChat } from "../../pages/live/LiveChat";
import { PageErrorBoundary } from "./PageErrorBoundary";
import advisorMascot from "../../assets/advisor-mascot.webp";
import "./student-chat-widget.css";

const greetingKey = "kma-advisor-greeted";
let greetedInMemory = false;

function hasSeenGreeting() {
  try {
    return greetedInMemory || sessionStorage.getItem(greetingKey) === "1";
  } catch {
    return greetedInMemory;
  }
}

function rememberGreeting() {
  greetedInMemory = true;
  try {
    sessionStorage.setItem(greetingKey, "1");
  } catch {
    // The in-memory flag also works when session storage is unavailable.
  }
}

export function StudentChatWidget() {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [page, setPage] = useState<"chat" | "chat-history">("chat");
  const launcher = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const greetingBubble = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const showMascot = greeting || started || hasSeenGreeting();

  useEffect(() => {
    if (started || hasSeenGreeting()) return;
    const timer = window.setTimeout(() => {
      rememberGreeting();
      setGreeting(true);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [started]);

  useEffect(() => {
    if (!greeting) return;
    const timer = window.setTimeout(() => {
      if (!greetingBubble.current?.matches(":hover, :focus-within")) {
        setGreeting(false);
      }
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [greeting]);

  useEffect(() => {
    if (open) collapseButton.current?.focus({ preventScroll: true });
  }, [open]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  function toggleChat() {
    rememberGreeting();
    setGreeting(false);
    setStarted(true);
    setOpen((value) => !value);
  }

  return (
    <div className="student-chat-widget">
      {greeting && (
        <div className="student-chat-greeting" ref={greetingBubble}>
          <div role="status">
            <strong>Chào bạn!</strong>
            <p>Mình có thể giúp bạn tra cứu quy chế và thủ tục học vụ.</p>
          </div>
          <button
            className="student-chat-greeting-close"
            type="button"
            aria-label="Ẩn lời chào"
            onClick={() => {
              setGreeting(false);
              launcher.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      <section
        id={panelId}
        data-open={open}
        inert={!open}
        className="student-chat-panel"
        role="region"
        aria-label="Trợ lý học vụ AI"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
      >
        <header>
          <span className="widget-avatar">
            <img src={advisorMascot} alt="" width={32} height={32} />
          </span>
          <div>
            <strong>Trợ lý học vụ AI</strong>
            <small>Hỏi đáp quy chế và thông tin học vụ</small>
          </div>
          <button
            ref={collapseButton}
            type="button"
            aria-label="Thu gọn chat"
            onClick={close}
          >
            <Minus size={20} />
          </button>
        </header>
        {started && (
          <div className="widget-chat-body">
            <PageErrorBoundary>
              <LiveChat
                page={page}
                embedded
                onNavigate={(next) =>
                  setPage(next === "chat-history" ? "chat-history" : "chat")
                }
              />
            </PageErrorBoundary>
          </div>
        )}
      </section>
      <button
        ref={launcher}
        type="button"
        className="student-chat-launcher"
        data-greeting={greeting}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggleChat}
      >
        <span className="student-chat-launcher-icon">
          <img
            className="student-chat-mascot"
            src={advisorMascot}
            hidden={!showMascot}
            alt=""
            width={40}
            height={40}
          />
          {!showMascot && <MessageCircle size={22} aria-hidden="true" />}
        </span>
        <span>Trợ lý AI</span>
      </button>
    </div>
  );
}
