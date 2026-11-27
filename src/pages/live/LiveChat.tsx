import { useErrorToast } from "../../hooks/useErrorToast";
﻿import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  AlertTriangle,
  ChartNoAxesColumn,
  FileText,
  GitBranch,
  BookOpen,
  GraduationCap,
  History,
  MessageSquare,
  PanelRight,
  Plus,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ChatHistoryMessageResponse,
  ChatResponse,
  ChatSessionDetailResponse,
  ChatSessionSummaryResponse,
  PageResponse,
  StudentAcademicOverviewResponse,
} from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import type { Page, PageProps } from "../../types/navigation";
import { useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";
import "./advisor-chat.css";

const prompts = [
  {
    label: "Đăng ký học phần",
    description: "Điều kiện, thời gian, giới hạn tín chỉ",
    question: "Điều kiện đăng ký học phần là gì?",
    icon: BookOpen,
  },
  {
    label: "Điều kiện tiên quyết",
    description: "Học phần cần hoàn thành trước",
    icon: GitBranch,
    question: "Điều kiện tiên quyết của học phần là gì?",
  },
  {
    label: "Cách tính GPA",
    description: "Thang điểm, học lại và cải thiện điểm",
    icon: ChartNoAxesColumn,
    question: "Điểm trung bình tích lũy (GPA) được tính như thế nào?",
  },
  {
    label: "Điều kiện tốt nghiệp",
    description: "Tín chỉ, GPA và chứng chỉ yêu cầu",
    icon: GraduationCap,
    question: "Sinh viên cần đáp ứng những điều kiện nào để tốt nghiệp?",
  },
];
const documentTopics = [
  "Quy chế đào tạo tín chỉ",
  "Quy định học lại, cải thiện",
  "Chuẩn đầu ra ngoại ngữ",
];

export function LiveChat({
  page,
  onNavigate,
  embedded = false,
}: { page: Page; embedded?: boolean } & PageProps) {
  const request = useLiveRequest();
  const [session, setSession] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useErrorToast(error);
  const [pending, setPending] = useState("");
  const [revision, reload] = useState(0);
  const [pageNumber, setPageNumber] = useState(0);
  const [search, setSearch] = useState("");
  const [keyword, setKeyword] = useState("");
  const [historyOpen, setHistoryOpen] = useState(
    () =>
      page === "chat-history" ||
      typeof window === "undefined" ||
      window.innerWidth > 820,
  );
  const [profileOpen, setProfileOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth > 820,
  );
  const [recent, setRecent] = useState<{
    sessionId: string;
    messages: ChatHistoryMessageResponse[];
  }>();
  const composer = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const historyToggle = useRef<HTMLButtonElement>(null);
  const historyClose = useRef<HTMLButtonElement>(null);
  const profileToggle = useRef<HTMLButtonElement>(null);
  const historyPage = page === "chat-history";
  const showHistory = embedded ? historyPage : historyOpen;
  const showConversation = !embedded || !historyPage;

  useEffect(() => {
    const timer = setTimeout(() => {
      setPageNumber(0);
      setKeyword(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const list = useCallback(() => {
    const query = new URLSearchParams({ page: String(pageNumber) });
    if (keyword) query.set("keyword", keyword);
    return request<PageResponse<ChatSessionSummaryResponse>>(
      "chatSessions",
      undefined,
      undefined,
      query,
    );
  }, [request, pageNumber, keyword]);
  const detail = useCallback(
    () => request<ChatSessionDetailResponse>("chatSession", session),
    [request, session],
  );
  const loadProfile = useCallback(
    () => request<StudentAcademicOverviewResponse>("academicOverview"),
    [request],
  );
  const sessions = useLiveData(showHistory ? list : undefined, revision, true);
  const conversation = useLiveData(session ? detail : undefined, revision);
  const profile = useLiveData(
    !embedded && profileOpen ? loadProfile : undefined,
    0,
    true,
  );
  const messages =
    conversation?.data?.messages ??
    (recent?.sessionId === session ? recent?.messages : undefined);
  const busy = !!pending;
  const canSend = !busy && (!session || !!messages);
  const welcome = !session && !busy;
  const earnedCredits = profile?.data?.accumulatedCredits;
  const requiredCredits = profile?.data?.requiredGraduationCredits;

  useEffect(() => {
    if (thread.current)
      thread.current.scrollTop =
        messages?.length || pending ? thread.current.scrollHeight : 0;
  }, [messages, pending, showConversation]);

  function openConversation(id?: string) {
    setSession(id);
    if (id !== recent?.sessionId) setRecent(undefined);
    setMessage("");
    setError("");
    if (embedded && historyPage) {
      toggleHistory();
    } else if (!embedded && window.innerWidth <= 820) {
      setHistoryOpen(false);
      historyToggle.current?.focus();
    }
  }

  async function send() {
    const question = message.trim();
    if (!question || !canSend) return;
    setPending(question);
    setError("");
    try {
      const response = await request<ChatResponse>("sendChat", undefined, {
        message: question,
        sessionId: session,
      });
      setRecent({
        sessionId: response.sessionId,
        messages: [
          ...(messages ?? []),
          {
            messageId: `user-${response.messageId}`,
            role: "USER",
            content: question,
            intent: null,
            citations: [],
            sentAt: null,
          },
          { ...response, role: "ASSISTANT", sentAt: null },
        ],
      });
      setSession(response.sessionId);
      setMessage("");
      reload((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.code === 4609) reload((n) => n + 1);
    } finally {
      setPending("");
    }
  }

  function suggest(question: string) {
    setMessage(question);
    composer.current?.focus();
  }

  function toggleHistory() {
    if (embedded) {
      onNavigate(historyPage ? "chat" : "chat-history");
      requestAnimationFrame(() => {
        (historyPage ? historyToggle : historyClose).current?.focus();
      });
    } else {
      setHistoryOpen(!showHistory);
      if (showHistory) historyToggle.current?.focus();
    }
  }

  return (
    <div
      className={`advisor-chat${embedded ? " advisor-embedded" : ""}`}
      data-history={showHistory}
    >
      <header className="advisor-top" hidden={!showConversation}>
        {!embedded && (
          <button
            type="button"
            className="advisor-labeled-action"
            onClick={() => onNavigate("academic")}
          >
            <ArrowLeft size={17} /> Về cổng sinh viên
          </button>
        )}
        <span className="advisor-mark">
          <Sparkles size={18} />
        </span>
        <div>
          <h1>Trợ lý AI</h1>
          <p>
            {conversation?.data?.title || "Hỏi đáp quy chế và thông tin học vụ"}
          </p>
        </div>
        {embedded ? (
          <>
            <button
              ref={historyToggle}
              type="button"
              aria-label="Lịch sử hội thoại"
              title="Lịch sử hội thoại"
              onClick={toggleHistory}
            >
              <History size={18} />
            </button>
            <button
              type="button"
              aria-label="Trò chuyện mới"
              title="Trò chuyện mới"
              disabled={busy}
              onClick={() => openConversation()}
            >
              <Plus size={18} />
            </button>
          </>
        ) : (
          <div className="advisor-top-actions">
            {!showHistory && (
              <button
                type="button"
                className="advisor-labeled-action"
                disabled={busy}
                onClick={() => openConversation()}
              >
                <Plus size={17} /> Chat mới
              </button>
            )}
            <button
              ref={historyToggle}
              type="button"
              className="advisor-labeled-action"
              aria-expanded={showHistory}
              onClick={toggleHistory}
            >
              <History size={17} /> Lịch sử
            </button>
            <button
              className="advisor-profile-toggle"
              ref={profileToggle}
              type="button"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((value) => !value)}
            >
              <PanelRight size={16} /> Bảng học vụ
            </button>
          </div>
        )}
      </header>
      <div
        className="advisor-history-frame"
        data-open={showHistory}
        inert={!showHistory}
        hidden={embedded && !showHistory}
      >
        <aside
          className="advisor-history"
          aria-label="Lịch sử hội thoại"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            toggleHistory();
          }}
        >
          <header>
            <h2>Lịch sử hội thoại</h2>
            <button
              ref={historyClose}
              type="button"
              aria-label="Đóng lịch sử"
              onClick={toggleHistory}
            >
              <X size={17} />
            </button>
          </header>
          <button
            className="advisor-new"
            type="button"
            disabled={busy}
            onClick={() => openConversation()}
          >
            <Plus size={17} /> Trò chuyện mới
          </button>
          <label className="advisor-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Tìm hội thoại"
              placeholder="Tìm hội thoại"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="advisor-history-items">
            {sessions?.data ? (
              sessions.data.content.length ? (
                sessions.data.content.map((row) => (
                  <button
                    type="button"
                    key={row.sessionId}
                    className="advisor-history-item"
                    aria-pressed={row.sessionId === session}
                    disabled={busy}
                    onClick={() => openConversation(row.sessionId)}
                    title={row.title}
                  >
                    <MessageSquare size={15} />{" "}
                    <span>{row.title || "Cuộc trò chuyện"}</span>
                  </button>
                ))
              ) : (
                <p>
                  {keyword
                    ? "Không tìm thấy hội thoại."
                    : "Chưa có cuộc trò chuyện."}
                </p>
              )
            ) : (
              <DataStatus error={sessions?.error} />
            )}
          </div>
          {sessions?.data && (pageNumber > 0 || !sessions.data.last) && (
            <nav
              className="advisor-history-pages"
              aria-label="Phân trang hội thoại"
            >
              <button
                type="button"
                disabled={!pageNumber}
                onClick={() => setPageNumber((n) => n - 1)}
              >
                Trước
              </button>
              <span>Trang {pageNumber + 1}</span>
              <button
                type="button"
                disabled={sessions.data.last}
                onClick={() => setPageNumber((n) => n + 1)}
              >
                Sau
              </button>
            </nav>
          )}
        </aside>
      </div>
      <div className="advisor-main" hidden={!showConversation}>
        <div className="advisor-work">
          <section
            className="advisor-conversation"
            data-welcome={welcome}
            aria-label="Hội thoại"
          >
            {welcome && (
              <div className="advisor-welcome">
                <span className="advisor-mark">
                  <Sparkles size={26} />
                </span>
                <h2>Bạn muốn tìm hiểu gì?</h2>
              </div>
            )}
            <div
              className="advisor-messages"
              hidden={welcome}
              ref={thread}
              aria-live="polite"
            >
              <div className="advisor-thread">
                {session && !messages && (
                  <DataStatus error={conversation?.error} />
                )}
                {messages?.map((row) => (
                  <article
                    key={row.messageId}
                    className={
                      row.role === "USER"
                        ? "advisor-question"
                        : "advisor-answer"
                    }
                  >
                    {row.role === "ASSISTANT" && (
                      <span className="advisor-mark">
                        <Sparkles size={16} />
                      </span>
                    )}
                    <div>
                      {row.role === "ASSISTANT" && <strong>Trợ lý AI</strong>}
                      <p>{row.content}</p>
                      {!!row.citations.length && (
                        <div className="advisor-citations">
                          {row.citations.map((citation, index) => (
                            <details key={index}>
                              <summary>
                                {citation.referenceCode &&
                                  `[${citation.referenceCode}] `}
                                {citation.sourceTitle}
                                {citation.pageNumber != null &&
                                  ` · Trang ${citation.pageNumber}`}
                                {!citation.sourceAvailable &&
                                  " · Nguồn không còn khả dụng"}
                              </summary>
                              {citation.sourceAvailable && citation.snippet && (
                                <p>{citation.snippet}</p>
                              )}
                            </details>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {pending && (
                  <>
                    <article className="advisor-question">
                      <div>
                        <p>{pending}</p>
                      </div>
                    </article>
                    <p className="advisor-typing" role="status">
                      <span className="advisor-typing-dots" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      Trợ lý đang trả lời…
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="advisor-compose">
              {error && (
                <div className="advisor-error" role="alert">
                  <AlertTriangle size={17} />
                  <span>{error}</span>
                  {message.trim() && canSend && (
                    <button type="button" onClick={() => void send()}>
                      Thử lại
                    </button>
                  )}
                </div>
              )}
              {conversation?.error && !messages && (
                <button type="button" onClick={() => reload((n) => n + 1)}>
                  Tải lại hội thoại
                </button>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <textarea
                  ref={composer}
                  aria-label="Nhập câu hỏi"
                  placeholder="Hỏi về học phần, quy chế hoặc GPA…"
                  rows={1}
                  required
                  maxLength={2000}
                  value={message}
                  disabled={busy}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <button
                  type="submit"
                  aria-label="Gửi câu hỏi"
                  title="Gửi câu hỏi"
                  disabled={!canSend || !message.trim()}
                >
                  <Send size={18} />
                </button>
              </form>
              {!embedded && (
                <p className="advisor-compose-hint">
                  Enter để gửi, Shift + Enter để xuống dòng
                </p>
              )}
            </div>
            {welcome && (
              <div className="advisor-prompts">
                {prompts.map(({ label, description, question, icon: Icon }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => suggest(question)}
                  >
                    <span className="advisor-prompt-icon">
                      <Icon size={17} />
                    </span>
                    <span>
                      <strong>{label}</strong>
                      <small>{description}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
          {!embedded && (
            <div
              className="advisor-profile-frame"
              data-open={profileOpen}
              inert={!profileOpen}
            >
              <aside
                className="advisor-profile"
                aria-label="Bảng học vụ"
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  setProfileOpen(false);
                  profileToggle.current?.focus();
                }}
              >
                <section>
                  <h2>
                    <GraduationCap size={17} /> Hồ sơ học tập
                  </h2>
                  {profile?.data ? (
                    <dl>
                      <div>
                        <dt>GPA tích lũy</dt>
                        <dd>{profile.data.cumulativeGpa?.toFixed(2) ?? "—"}</dd>
                      </div>
                      <div>
                        <dt>GPA mục tiêu</dt>
                        <dd>
                          {profile.data.student.targetGpa?.toFixed(2) ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt>Tín chỉ tích lũy</dt>
                        <dd>
                          {profile.data.accumulatedCredits ?? "—"}
                          {profile.data.requiredGraduationCredits != null &&
                            ` / ${profile.data.requiredGraduationCredits}`}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <DataStatus error={profile?.error} />
                  )}
                  {earnedCredits != null &&
                    requiredCredits != null &&
                    requiredCredits > 0 && (
                      <>
                        <progress
                          aria-label="Tiến độ tích lũy tín chỉ"
                          value={Math.min(earnedCredits, requiredCredits)}
                          max={requiredCredits}
                        />
                        {requiredCredits > earnedCredits && (
                          <small>
                            Còn {requiredCredits - earnedCredits} tín chỉ cần
                            tích lũy
                          </small>
                        )}
                      </>
                    )}
                  <button type="button" onClick={() => onNavigate("academic")}>
                    Xem học vụ cá nhân →
                  </button>
                </section>
                <section>
                  <h2>
                    <FileText size={17} /> Tra cứu văn bản
                  </h2>
                  {documentTopics.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        suggest(
                          `Cho tôi biết quy định về ${topic.toLowerCase()}.`,
                        )
                      }
                    >
                      <FileText size={15} /> {topic}
                    </button>
                  ))}
                </section>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
