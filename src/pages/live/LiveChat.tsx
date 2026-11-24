import { useCallback, useState } from "react";
import { Card } from "../../components/common";
import type {
  ChatResponse,
  ChatSessionDetailResponse,
  ChatSessionSummaryResponse,
  PageResponse,
} from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import type { Page, PageProps } from "../../types/navigation";
import { useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";

export function LiveChat({
  page,
  onNavigate,
  embedded = false,
}: { page: Page; embedded?: boolean } & PageProps) {
  const request = useLiveRequest();
  const [session, setSession] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const [pageNumber, setPageNumber] = useState(0);
  const history = page === "chat-history";
  const list = useCallback(
    () =>
      request<PageResponse<ChatSessionSummaryResponse>>(
        "chatSessions",
        undefined,
        undefined,
        new URLSearchParams({ page: String(pageNumber) }),
      ),
    [request, pageNumber],
  );
  const detail = useCallback(
    () => request<ChatSessionDetailResponse>("chatSession", session),
    [request, session],
  );
  const sessions = useLiveData(history ? list : undefined);
  const conversation = useLiveData(session ? detail : undefined, revision);
  async function send() {
    const question = message.trim();
    if (!question || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await request<ChatResponse>("sendChat", undefined, {
        message: question,
        sessionId: session,
      });
      setSession(response.sessionId);
      setMessage("");
      reload((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.code === 4609) reload((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={embedded ? "embedded-chat" : "live-chat-page"}>
      {!embedded && <h1>Trợ lý AI</h1>}
      <nav className="chat-tabs" aria-label="Trợ lý AI">
        <button
          className={!history ? "selected" : ""}
          onClick={() => onNavigate("chat")}
        >
          Hỏi đáp
        </button>
        <button
          className={history ? "selected" : ""}
          onClick={() => onNavigate("chat-history")}
        >
          Lịch sử hỏi đáp
        </button>
      </nav>
      {history && (
        <Card title="Cuộc trò chuyện">
          {sessions?.data ? (
            <>
              {!sessions.data.content.length && <p>Chưa có cuộc trò chuyện.</p>}
              <ul>
                {sessions.data.content.map((row) => (
                  <li key={row.sessionId}>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        setSession(row.sessionId);
                        if (embedded) onNavigate("chat");
                        setMessage("");
                        setError("");
                      }}
                    >
                      {row.title}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                className="btn"
                disabled={!pageNumber}
                onClick={() => setPageNumber((n) => n - 1)}
              >
                Trang trước
              </button>
              <button
                className="btn"
                disabled={sessions.data.last}
                onClick={() => setPageNumber((n) => n + 1)}
              >
                Trang sau
              </button>
            </>
          ) : (
            <DataStatus error={sessions?.error} />
          )}
        </Card>
      )}
      {(!embedded || !history) && (
        <Card
          className="chat-conversation"
          title={conversation?.data?.title ?? "Hỏi đáp quy chế học vụ"}
          action={
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                setSession(undefined);
                setMessage("");
                setError("");
              }}
            >
              Cuộc trò chuyện mới
            </button>
          }
        >
          <div className="chat-messages">
            {!session && (
              <p className="widget-welcome">
                Xin chào! Bạn muốn tìm hiểu quy chế hoặc thông tin học vụ nào?
              </p>
            )}
            {session &&
              (conversation?.data ? (
                conversation.data.messages.map((row) => (
                  <article
                    className={
                      row.role === "USER"
                        ? "student-question"
                        : "student-answer"
                    }
                    key={row.messageId}
                  >
                    <strong>{row.role === "USER" ? "Bạn" : "Trợ lý"}</strong>
                    <p style={{ whiteSpace: "pre-wrap" }}>{row.content}</p>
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
                        {citation.sectionTitle && (
                          <p>{citation.sectionTitle}</p>
                        )}
                        {citation.sourceAvailable && <p>{citation.snippet}</p>}
                      </details>
                    ))}
                  </article>
                ))
              ) : (
                <DataStatus error={conversation?.error} />
              ))}
          </div>
          <form
            className="form-row"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label>
              Câu hỏi{" "}
              <textarea
                placeholder="Nhập câu hỏi về quy chế học vụ…"
                required
                maxLength={2000}
                value={message}
                disabled={busy}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            <button
              className="btn primary"
              disabled={
                busy || !message.trim() || (!!session && !conversation?.data)
              }
            >
              {busy ? "Đang gửi…" : "Gửi"}
            </button>
          </form>
          {conversation?.error && (
            <button className="btn" onClick={() => reload((n) => n + 1)}>
              Tải lại hội thoại
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </Card>
      )}
    </div>
  );
}
