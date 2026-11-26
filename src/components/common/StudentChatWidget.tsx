import { useEffect, useId, useRef, useState } from "react";
import { Minus, X } from "lucide-react";
import { LiveChat } from "../../pages/live/LiveChat";
import { PageErrorBoundary } from "./PageErrorBoundary";
import advisorMascot from "../../assets/advisor-mascot-3d.webp";
import "./student-chat-widget.css";

const greetingKey = "kma-advisor-greeting-dismissed";
const greetingInterval = 3500;
const greetings = [
  {
    title: "Chào bạn!",
    text: "Mình có thể giúp bạn tra cứu quy chế và thủ tục học vụ.",
  },
  {
    title: "Đăng ký học phần",
    text: "Bạn có thể hỏi mình về học phần tiên quyết và cách đăng ký.",
  },
  {
    title: "Xét tốt nghiệp",
    text: "Mình có thể giúp bạn tìm hiểu các điều kiện xét tốt nghiệp.",
  },
];
let dismissedInMemory = false;

function hasDismissedGreeting() {
  try {
    return dismissedInMemory || sessionStorage.getItem(greetingKey) === "1";
  } catch {
    return dismissedInMemory;
  }
}

function rememberDismissal() {
  dismissedInMemory = true;
  try {
    sessionStorage.setItem(greetingKey, "1");
  } catch {
    // The in-memory flag also works when session storage is unavailable.
  }
}

export function StudentChatWidget() {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [greetingsDismissed, setGreetingsDismissed] =
    useState(hasDismissedGreeting);
  const [greetingIndex, setGreetingIndex] = useState(-1);
  const [page, setPage] = useState<"chat" | "chat-history">("chat");
  const launcher = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const greetingBubble = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const greeting = greetingsDismissed ? undefined : greetings[greetingIndex];

  useEffect(() => {
    if (greetingsDismissed) return;
    const timer = window.setInterval(() => {
      if (
        !document.hidden &&
        !greetingBubble.current?.matches(":hover, :focus-within")
      ) {
        setGreetingIndex((index) => (index + 1) % greetings.length);
      }
    }, greetingInterval);
    return () => window.clearInterval(timer);
  }, [greetingsDismissed]);

  useEffect(() => {
    if (open) collapseButton.current?.focus({ preventScroll: true });
  }, [open]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  function toggleChat() {
    dismissGreetings();
    setStarted(true);
    setOpen((value) => !value);
  }

  function dismissGreetings() {
    rememberDismissal();
    setGreetingsDismissed(true);
  }

  return (
    <div className="student-chat-widget">
      {greeting && (
        <div className="student-chat-greeting" ref={greetingBubble}>
          <div key={greetingIndex} className="student-chat-greeting-copy">
            <strong>{greeting.title}</strong>
            <p>{greeting.text}</p>
          </div>
          <button
            className="student-chat-greeting-close"
            type="button"
            aria-label="Ẩn lời gợi ý"
            onClick={() => {
              dismissGreetings();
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
        data-greeting={Boolean(greeting)}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggleChat}
      >
        <span className="student-chat-launcher-icon">
          <img
            key={greeting ? greetingIndex : "idle"}
            className="student-chat-mascot"
            src={advisorMascot}
            alt=""
            width={48}
            height={48}
          />
        </span>
        <span>Trợ lý AI</span>
      </button>
    </div>
  );
}
