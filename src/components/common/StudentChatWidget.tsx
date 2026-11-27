import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import "./student-chat-widget.css";

const greetingKey = "kma-advisor-robot-greeting-dismissed";
const greetingInterval = 2000;
const greetings = [
  "Hello, bạn nhớ mình không?",
  "Chào bạn, hôm nay học thế nào rồi?",
  "Mình thấy bạn rồi nè!",
  "Có môn nào bạn đang thắc mắc không?",
  "Muốn xem tiến độ học tập cùng mình không?",
  "Bấm vào mình để mở Trợ lý AI nhé.",
  "Nghỉ một nhịp rồi học tiếp nha.",
  "Bạn có muốn thử tính GPA không?",
  "Mình luôn sẵn sàng nghe bạn hỏi.",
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

export function StudentChatWidget({ openAdvisor }: { openAdvisor: () => void }) {
  const [greetingsDismissed, setGreetingsDismissed] =
    useState(hasDismissedGreeting);
  const [greetingIndex, setGreetingIndex] = useState(-1);
  const launcher = useRef<HTMLButtonElement>(null);
  const greeting = greetingsDismissed ? undefined : greetings[greetingIndex];
  const pose = ["hop", "tilt", "nod"][Math.max(greetingIndex, 0) % 3];

  const greet = useCallback(() => {
    setGreetingIndex((index) => (index + 1) % greetings.length);
  }, []);

  useEffect(() => {
    if (greetingsDismissed) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) greet();
    }, greetingInterval);
    return () => window.clearInterval(timer);
  }, [greet, greetingsDismissed]);

  function dismissGreetings() {
    rememberDismissal();
    setGreetingsDismissed(true);
  }

  return (
    <div className="student-chat-widget">
      {greeting && (
        <div className="student-chat-greeting">
          <div key={greetingIndex} className="student-chat-greeting-copy">
            <p>{greeting}</p>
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
      <button
        ref={launcher}
        type="button"
        className="student-chat-launcher"
        aria-label="Mở Trợ lý AI trong tab mới"
        data-greeting={Boolean(greeting)}
        data-pose={pose}
        onPointerEnter={() => { if (!greetingsDismissed) greet(); }}
        onPointerMove={(event) => {
          const button = event.currentTarget;
          const bounds = button.getBoundingClientRect();
          const gaze = Math.max(-5, Math.min(5, (event.clientX - bounds.left - 28) / 5));
          button.style.setProperty("--robot-gaze", `${gaze}px`);
        }}
        onPointerLeave={(event) => event.currentTarget.style.removeProperty("--robot-gaze")}
        onFocus={() => { if (!greetingsDismissed) greet(); }}
        onClick={openAdvisor}
      >
        <span className="student-chat-launcher-icon">
          <svg
            className="student-chat-mascot"
            viewBox="0 0 100 100"
            width="43"
            height="43"
            aria-hidden="true"
          >
            <path d="M50 22V13" stroke="#ed93a6" strokeWidth="4" strokeLinecap="round" />
            <circle className="student-chat-mascot-light" cx="50" cy="10" r="5" fill="#ffc1cd" />
            <rect x="8" y="40" width="12" height="25" rx="6" fill="#e28197" />
            <rect x="80" y="40" width="12" height="25" rx="6" fill="#e28197" />
            <rect x="17" y="23" width="66" height="53" rx="19" fill="#e28197" />
            <rect x="23" y="30" width="54" height="37" rx="13" fill="#fff4f6" />
            <g className="student-chat-mascot-gaze">
              <rect className="student-chat-mascot-eye" x="33" y="40" width="8" height="13" rx="4" fill="#84253c" />
              <rect className="student-chat-mascot-eye" x="59" y="40" width="8" height="13" rx="4" fill="#84253c" />
            </g>
            <g key={greeting ? greetingIndex : "idle"}>
              <path className="student-chat-mascot-smile" d="M44 57q6 5 12 0" stroke="#84253c" strokeWidth="2.5" fill="none" strokeLinecap="round" />
              <ellipse className="student-chat-mascot-mouth" cx="50" cy="57" rx="4.5" ry="3" fill="#84253c" />
            </g>
            <rect x="34" y="79" width="32" height="10" rx="5" fill="#ffc1cd" />
            <path d="M79 14v10m-5-5h10" stroke="#ffc1cd" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </span>
        <span>Trợ lý AI</span>
      </button>
    </div>
  );
}
