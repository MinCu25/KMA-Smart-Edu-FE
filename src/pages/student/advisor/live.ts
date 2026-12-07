import type {
  AdvisorMessagePayloadResponse,
  AdvisorRequestState,
  ChatResponse,
  ChatSessionSummaryResponse,
  PageResponse,
} from "../../../../docs/fe-api-contract";
import type { AdvisorFailure } from "../../../services/api/advisorProtocol";
import { requireElement } from "./dom";
import type * as dom from "./dom";
import {
  advisorPayload,
  finish,
  goalBadge,
  type AdvisorAnswer,
} from "./live-cards";
import { advisorUuid, type AdvisorBridge, type AdvisorPending } from "./bridge";
import { createAdvisorChatSettings } from "./chat-settings";
import {
  appendAdvisorSkeletonRows,
  advisorFailureToast,
  getAdvisorFailure,
  advisorTerminalOutcome,
  formatAdvisorScore,
  reportAdvisorDiagnostic,
} from "./feedback";
import {
  createAdvisorHistorySearch,
  type AdvisorHistoryRow,
  focusHistoryAction,
  manageAdvisorHistory,
  renderAdvisorHistory,
} from "./history";
import {
  createAdvisorTextStream,
  type AdvisorProgressStep,
  renderAdvisorProgress,
} from "./response";
const componentFields = {
  academic_profile: "academicProfile",
  gpa_goal: "gpaGoal",
  prerequisite_impact: "prerequisiteImpact",
  exam_score: "examScore",
  academic_progress: "academicProgress",
  graduation_goal: "graduationGoal",
} as const;

type TurnPayload = Partial<
  Pick<
    AdvisorMessagePayloadResponse,
    (typeof componentFields)[keyof typeof componentFields]
  >
>;
type Turn = {
  question: string;
  node: HTMLElement;
  clientRequestId: string;
  sequence: number;
  tools: Map<string, AdvisorProgressStep>;
  payload: TurnPayload;
  requestId?: string;
  final: boolean;
  stopping: boolean;
  pendingLabel?: string;
  startedAt: number;
  elapsedMs?: number;
  text: ReturnType<typeof createAdvisorTextStream>;
  streamStatus: HTMLElement;
  hasLivePreview?: boolean;
  response?: AdvisorAnswer;
  stream?: AdvisorPending<void>;
  statusTimer?: ReturnType<typeof setTimeout>;
  stopInitiated?: boolean;
};
type SessionChange =
  | { operation: "renameSession"; title: string }
  | { operation: "updateSessionPin"; pinned: boolean }
  | { operation: "deleteSession" };

export function createLiveAdvisor({
  bridge,
  $,
  esc,
  ico,
  modal,
  toast,
  welcome,
  userNode,
  aiNode,
  setBusy: setComposerBusy,
  scroll,
  onOpen,
}: {
  bridge: AdvisorBridge;
  $: typeof dom.$;
  esc: typeof dom.esc;
  ico: typeof dom.ico;
  modal: typeof dom.modal;
  toast: typeof dom.toast;
  welcome: () => void;
  userNode: (text: string) => void;
  aiNode: () => HTMLElement;
  setBusy: (busy: boolean) => void;
  scroll: () => void;
  onOpen: () => void;
}) {
  const request = bridge.request;
  const chatSettings = createAdvisorChatSettings(bridge);
  let sessionId: string | undefined;
  let messages: (AdvisorAnswer & { role: "USER" | "ASSISTANT" })[] = [];
  let active: Turn | undefined;
  let selectedVersion = 0;
  let loading = false;
  let listVersion = 0;
  let historyRequest:
    AdvisorPending<PageResponse<ChatSessionSummaryResponse>> | undefined;
  let sessions = new Map<string, ChatSessionSummaryResponse>();
  const pendingSessionIds = new Set<string>();
  let historyPage = 0;
  let historyRetryPage = 0;
  let historyLast = true;
  let historyHasLoaded = false;
  let historyError: string | undefined;
  let historyLoading = false;
  const historySearch = createAdvisorHistorySearch({
    $,
    ico,
    toast,
    getRecentSessions: () => ({
      content: [...sessions.values()],
      page: historyPage,
      last: historyLast,
      hasLoaded: historyHasLoaded,
    }),
    loadPage: (query) => bridge.start("sessions", query),
    openSession(id) {
      if (active || loading) {
        toast("Hãy dừng hoặc chờ hội thoại hiện tại tải xong.");
        return false;
      }
      void open(id);
      return true;
    },
  });

  function setBusy(busy: boolean) {
    setComposerBusy(busy);
    chatSettings.setBusy(busy);
  }

  function updateScenario() {
    const latest = [...messages]
      .reverse()
      .find((row) => advisorPayload(row)?.gpaGoal);
    const goal = latest && advisorPayload(latest)?.gpaGoal;
    $("#scenarioEmpty").hidden = Boolean(goal);
    $("#scenarioData").hidden = !goal;
    $("#scenarioData").innerHTML = goal?.preview
      ? `<div class="scenario-tag">Phương án trong hội thoại</div>
        <div class="line"><span>GPA kỳ dự kiến</span><b>${formatAdvisorScore(goal.preview.semesterGpa)}</b></div>
        <div class="line"><span>GPA tích lũy cuối kỳ</span><b>${formatAdvisorScore(goal.preview.cumulativeGpa)}</b></div>
        <div class="line"><span>Mục tiêu kỳ</span><b>${formatAdvisorScore(goal.preview.semesterTargetGpa)}</b></div>
        <div class="scenario-status-row">${goalBadge(goal)}</div>`
      : goal
        ? `<p>${esc(goal.message)}</p>`
        : "";
  }

  function updateFollowups() {
    const latest = [...messages]
      .reverse()
      .find((row) => row.role === "ASSISTANT");
    const payload = latest && advisorPayload(latest);
    const prompts = payload?.gpaGoal
      ? [
          "Tôi có thể hạ mức điểm giả định của môn nào và vẫn đạt mục tiêu?",
          "Phân tích mục tiêu GPA tốt nghiệp",
        ]
      : payload?.prerequisiteImpact
        ? ["Nếu tôi phải học lại một môn thì nên điều chỉnh kế hoạch thế nào?"]
        : latest?.citations?.length
          ? ["Quy định này áp dụng thế nào với chương trình đào tạo của tôi?"]
          : [];
    $("#followups").innerHTML = prompts.length
      ? '<span class="follow-label">Hỏi tiếp</span>' +
        prompts
          .map(
            (prompt) =>
              `<button type="button" data-prompt="${esc(prompt)}">${esc(prompt)}</button>`,
          )
          .join("")
      : "";
  }

  function render() {
    $("#thread").replaceChildren();
    $("#thread").setAttribute("aria-busy", "false");
    if (!messages.length) welcome();
    for (const row of messages) {
      if (row.role === "USER") userNode(row.content);
      else finish(aiNode(), row);
    }
    updateScenario();
    updateFollowups();
    requestAnimationFrame(scroll);
  }

  function renderHistory() {
    const list = $("#histList");
    const rows = [...sessions.values()].map((session) => ({
      id: session.sessionId,
      title: session.title || "Cuộc trò chuyện",
      pinned: session.pinned === true,
    }));
    renderAdvisorHistory(list, rows, {
      ico,
      activeId: sessionId,
      pending: historyLoading || Boolean(historyError),
      pendingIds: pendingSessionIds,
      open,
      async pin(session) {
        try {
          await updateSession(
            session,
            { operation: "updateSessionPin", pinned: !session.pinned },
            session.pinned ? "Đã bỏ ghim hội thoại." : "Đã ghim hội thoại.",
          );
        } catch (error) {
          advisorFailureToast(toast, error);
        } finally {
          focusHistoryAction(session.id, ".pin");
        }
      },
      manage,
    });
    if (historyLoading || historyError) {
      if (historyLoading) appendAdvisorSkeletonRows(list, rows.length ? 2 : 5);
      const note = document.createElement("p");
      note.className = "empty";
      note.setAttribute("role", "status");
      note.textContent = historyLoading
        ? "Đang tải lịch sử…"
        : (historyError ?? "");
      list.append(note);
    }
    if (!historyLoading && (historyError || !historyLast)) {
      const nextPage = historyError ? historyRetryPage : historyPage + 1;
      const more = document.createElement("button");
      more.type = "button";
      more.className = "btn live-advisor-more";
      more.textContent = historyError ? "Tải lại lịch sử" : "Xem thêm";
      more.addEventListener("click", () => void loadSessions(nextPage));
      list.append(more);
    }
  }

  function forgetSession(id: string) {
    sessions.delete(id);
    if (sessionId !== id) return;
    // Bỏ lựa chọn và kết nối phía FE; DELETE không tự hủy lượt model đang chạy trên BE.
    const previousTurn = active;
    active = undefined;
    clearTimeout(previousTurn?.statusTimer);
    previousTurn?.text.cancel();
    previousTurn?.stream?.abort();
    setBusy(false);
    newChat();
  }

  async function updateSession(
    session: AdvisorHistoryRow,
    change: SessionChange,
    successMessage: string,
  ) {
    const { operation, ...changes } = change;
    if (pendingSessionIds.has(session.id)) return;
    pendingSessionIds.add(session.id);
    renderHistory();
    try {
      const summary = await request(operation, {
        sessionId: session.id,
        ...changes,
      });
      if (operation === "deleteSession") forgetSession(session.id);
      else if (summary && sessions.has(session.id))
        sessions.set(session.id, summary);
      // Đọc lại từ trang đầu để thứ tự ghim và ranh giới phân trang luôn do BE quyết định.
      const refreshed = await loadSessions(0, false);
      if (refreshed === false) {
        toast(
          "Thao tác đã được lưu, nhưng chưa tải lại được lịch sử.",
          "warning",
          successMessage,
        );
      } else toast(successMessage, "success");
    } catch (error) {
      if (getAdvisorFailure(error).code === 4602) {
        forgetSession(session.id);
        await loadSessions(0, false);
      }
      throw error;
    } finally {
      pendingSessionIds.delete(session.id);
      renderHistory();
    }
  }

  function manage(row: AdvisorHistoryRow) {
    if (active || loading) {
      toast("Hãy chờ hội thoại hiện tại tải hoặc trả lời xong.");
      return;
    }
    manageAdvisorHistory(row.title, {
      modal,
      toast,
      serverBacked: true,
      onRename: (title) =>
        updateSession(
          row,
          { operation: "renameSession", title },
          "Đã đổi tên hội thoại.",
        ),
      onDelete: () =>
        updateSession(row, { operation: "deleteSession" }, "Đã xóa hội thoại."),
      onRestoreFocus: () => focusHistoryAction(row.id, ".history-manage"),
    });
  }

  async function loadSessions(page = 0, reportFailure = true) {
    const version = ++listVersion;
    historyRequest?.abort();
    historyRetryPage = page;
    historyLoading = true;
    historyError = undefined;
    renderHistory();
    try {
      historyRequest = bridge.start("sessions", { page, size: 20 });
      const result = await historyRequest.promise;
      if (version !== listVersion) return;
      if (page === 0) sessions = new Map();
      for (const row of result.content ?? []) sessions.set(row.sessionId, row);
      historyPage = page;
      historyLast = result.last;
      historyHasLoaded = true;
      historySearch.refreshRecent();
      return true;
    } catch (error) {
      if (version !== listVersion) return;
      historyError = "Chưa tải được lịch sử hội thoại.";
      if (reportFailure) advisorFailureToast(toast, error);
      return false;
    } finally {
      if (version === listVersion) {
        historyRequest = undefined;
        historyLoading = false;
        renderHistory();
      }
    }
  }

  async function open(id: string, reportFailure = true) {
    if (active) {
      toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
      return;
    }
    const version = ++selectedVersion;
    loading = true;
    $("#thread").replaceChildren();
    $("#thread").setAttribute("aria-busy", "true");
    appendAdvisorSkeletonRows($("#thread"), 3);
    try {
      const detail = await request("session", { sessionId: id });
      if (version !== selectedVersion) return;
      sessionId = detail.sessionId;
      messages = detail.messages ?? [];
      $("#prompt").value = "";
      renderHistory();
      render();
      onOpen();
    } catch (error) {
      if (version !== selectedVersion) return;
      render();
      if (reportFailure) advisorFailureToast(toast, error);
    } finally {
      if (version === selectedVersion) loading = false;
    }
  }

  function newChat() {
    if (active) {
      toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
      return;
    }
    selectedVersion++;
    loading = false;
    sessionId = undefined;
    messages = [];
    $("#prompt").value = "";
    renderHistory();
    render();
    onOpen();
    $("#prompt").focus();
  }

  function showTrace(turn: Turn) {
    renderAdvisorProgress(
      requireElement(turn.node, ".trace"),
      [...turn.tools.values()],
      {
        pendingLabel: turn.pendingLabel,
        elapsedMs: turn.elapsedMs,
      },
    );
  }

  function accept(turn: Turn, response: ChatResponse) {
    if (active !== turn || turn.response) return;
    clearTimeout(turn.statusTimer);
    turn.elapsedMs = performance.now() - turn.startedAt;
    turn.pendingLabel = undefined;
    showTrace(turn);
    sessionId = response.sessionId;
    const payload = advisorPayload(response);
    const fromEvent: AdvisorAnswer =
      response.payload == null && Object.keys(turn.payload).length
        ? {
            ...response,
            payload: {
              ...turn.payload,
              schemaVersion: 3,
              type: "eduhub.advisor.message",
            },
          }
        : payload
          ? { ...response, payload: { ...turn.payload, ...payload } }
          : response;
    turn.response = fromEvent;
    const preserveStreamedText = turn.hasLivePreview === true && turn.text.hasContent;
    function finishTurn() {
      if (active !== turn) return;
      turn.final = true;
      finish(turn.node, fromEvent, { preserveStreamedText });
      messages.push(
        { role: "USER", content: turn.question },
        { role: "ASSISTANT", ...fromEvent },
      );
      updateScenario();
      updateFollowups();
      void loadSessions();
      conclude(turn);
    }
    if (preserveStreamedText) {
      finishTurn();
      return;
    }
    turn.text.complete(fromEvent.content, finishTurn);
    if (turn.stopInitiated || turn.hasLivePreview) turn.text.flush();
  }

  function conclude(turn: Turn, outcome?: AdvisorFailure) {
    if (active !== turn) return;
    clearTimeout(turn.statusTimer);
    turn.text.cancel();
    turn.streamStatus.hidden = true;
    if (outcome && !outcome.suppressed)
      toast(
        outcome.message || outcome.title || "Lượt trả lời chưa hoàn tất.",
        outcome.tone,
        outcome.message ? outcome.title : undefined,
      );
    if (!turn.final) {
      turn.final = true;
      requireElement(turn.node, ".prose").textContent =
        outcome?.tone === "info" && outcome.title === "Đã dừng lượt trả lời"
          ? "Lượt trả lời đã dừng."
          : "Lượt trả lời chưa hoàn tất.";
    }
    turn.elapsedMs ??= performance.now() - turn.startedAt;
    turn.pendingLabel = undefined;
    for (const tool of turn.tools.values()) {
      if (!tool.running) continue;
      tool.running = false;
      tool.note = "Chưa hoàn tất";
    }
    showTrace(turn);
    active = undefined;
    setBusy(false);
    scroll();
  }

  const unknownTurn = {
    title: "Chưa xác định được kết quả lượt trả lời",
    message: "Hãy kiểm tra lịch sử hội thoại trước khi gửi lại.",
    tone: "error",
  } satisfies AdvisorFailure;

  function settleTurn(
    turn: Turn,
    state: AdvisorRequestState,
    code?: number | null,
    response?: ChatResponse | null,
  ) {
    if (active !== turn) return;
    if (state === "COMPLETED" && response) {
      accept(turn, response);
      return;
    }
    if (state === "FAILED")
      reportAdvisorDiagnostic("agentFailure", code ?? undefined);
    const outcome =
      state === "COMPLETED" ? unknownTurn : advisorTerminalOutcome(state, code);
    conclude(turn, outcome);
    if (code === 4609 && sessionId) void open(sessionId, false);
  }

  async function recover(turn: Turn, requestId?: string) {
    if (!requestId) return false;
    const status = await request("status", { requestId });
    if (active !== turn || turn.stopping || turn.response) return true;
    if (status.clientRequestId !== turn.clientRequestId) {
      conclude(turn, {
        title: "Lượt gửi trùng đã được đối chiếu",
        message:
          status.state === "RUNNING"
            ? "Một lượt khác của bạn đang xử lý."
            : "Hãy xem kết quả lượt trước trong lịch sử.",
        tone: "info",
      });
      void loadSessions(0, false);
      return true;
    }
    turn.requestId = requestId;
    if (status.state === "RUNNING") {
      if (!turn.text.hasContent)
        requireElement(turn.node, ".prose").textContent =
          "Đang xác minh trạng thái lượt trả lời…";
      clearTimeout(turn.statusTimer);
      turn.statusTimer = setTimeout(
        () =>
          recover(turn, requestId).catch((error) => {
            if (active === turn && !turn.stopping)
              conclude(
                turn,
                getAdvisorFailure(error).suppressed
                  ? getAdvisorFailure(error)
                  : unknownTurn,
              );
          }),
        2500,
      );
    } else {
      settleTurn(turn, status.state, status.errorCode, status.response);
    }
    return true;
  }

  async function send(raw: string) {
    const question = raw.trim();
    if (!question || active || loading) return;
    if (question.length > 2000) {
      toast("Câu hỏi tối đa 2.000 ký tự.", "warning", "Câu hỏi quá dài");
      return;
    }
    const settings = chatSettings.getSelection();
    if (!settings) return;
    const prompt = $("#prompt");
    prompt.value = "";
    prompt.style.height = "";
    document.querySelector(".welcome")?.remove();
    userNode(question);
    const node = aiNode();
    const prose = requireElement(node, ".prose");
    const streamStatus = document.createElement("p");
    streamStatus.className = "advisor-stream-status";
    streamStatus.setAttribute("role", "status");
    streamStatus.hidden = true;
    prose.after(streamStatus);
    const turn: Turn = {
      question,
      node,
      clientRequestId: advisorUuid(),
      sequence: 0,
      tools: new Map(),
      payload: {},
      requestId: undefined,
      final: false,
      stopping: false,
      pendingLabel: "Đang chờ trợ lý…",
      startedAt: performance.now(),
      text: createAdvisorTextStream(prose, scroll),
      streamStatus,
    };
    active = turn;
    setBusy(true);
    showTrace(turn);
    scroll();
    turn.stream = bridge.start(
      "stream",
      {
        message: question,
        sessionId,
        clientRequestId: turn.clientRequestId,
        ...settings,
      },
      (frame) => {
        const envelope = frame.data;
        if (active !== turn || turn.stopInitiated || turn.response) return;
        if (
          !turn.requestId &&
          frame.event === "agent.started" &&
          frame.data.data.clientRequestId === turn.clientRequestId
        )
          turn.requestId = envelope.requestId;
        if (
          turn.requestId !== envelope.requestId ||
          envelope.sequence <= turn.sequence
        )
          return;
        turn.sequence = envelope.sequence;
        if (frame.event === "agent.started") {
          turn.pendingLabel = "Đang phân tích yêu cầu…";
          showTrace(turn);
        } else if (frame.event === "tool.started") {
          const data = frame.data.data;
          turn.pendingLabel = undefined;
          turn.tools.set(data.toolCallId, {
            label: data.displayMessage,
            running: true,
          });
          showTrace(turn);
        } else if (
          frame.event === "tool.completed" ||
          frame.event === "tool.failed"
        ) {
          const tool = turn.tools.get(frame.data.data.toolCallId);
          if (tool) {
            tool.running = false;
            if (frame.event === "tool.failed")
              tool.note = frame.data.data.displayMessage || "Gặp lỗi";
            showTrace(turn);
          }
        } else if (frame.event === "agent.synthesizing") {
          turn.pendingLabel = frame.data.data.displayMessage;
          showTrace(turn);
        } else if (frame.event === "text.preview") {
          const { text, replace } = frame.data.data;
          if (typeof text !== "string" || typeof replace !== "boolean") return;
          turn.hasLivePreview = true;
          turn.text.showPreview(text, replace);
          turn.streamStatus.textContent = "Bản nháp";
          turn.streamStatus.hidden = !turn.text.hasContent;
          if (turn.pendingLabel) {
            turn.pendingLabel = undefined;
            showTrace(turn);
          }
        } else if (frame.event === "agent.verifying") {
          turn.hasLivePreview = true;
          turn.text.flush();
          turn.streamStatus.textContent = frame.data.data.displayMessage;
          turn.streamStatus.hidden = false;
          turn.pendingLabel = undefined;
          showTrace(turn);
          scroll();
        } else if (frame.event === "text.delta") {
          if (turn.hasLivePreview) return;
          if (turn.pendingLabel) {
            turn.pendingLabel = undefined;
            showTrace(turn);
          }
          turn.text.append(frame.data.data.delta);
        } else if (
          frame.event === "ui.component" &&
          frame.data.data.schemaVersion === 1 &&
          frame.data.data.type !== "knowledge_sources" &&
          Object.hasOwn(componentFields, frame.data.data.type)
        ) {
          const data = frame.data.data;
          Object.assign(turn.payload, {
            [componentFields[data.type as keyof typeof componentFields]]:
              data.payload,
          });
        } else if (frame.event === "context.updated") {
          const data: TurnPayload = frame.data.data;
          for (const field of Object.values(componentFields)) {
            if (Object.hasOwn(data, field))
              Object.assign(turn.payload, { [field]: data[field] });
          }
        } else if (frame.event === "agent.completed") {
          settleTurn(turn, "COMPLETED", undefined, frame.data.data);
        } else if (frame.event === "agent.error") {
          settleTurn(turn, "FAILED", frame.data.data.code);
        } else if (
          frame.event === "agent.cancelled" ||
          frame.event === "agent.limit_reached"
        ) {
          settleTurn(
            turn,
            frame.event === "agent.cancelled" ? "CANCELLED" : "LIMIT_REACHED",
          );
        }
      },
    );
    try {
      await turn.stream.promise;
      if (active !== turn || turn.stopInitiated || turn.response) return;
      if (!(await recover(turn, turn.requestId))) {
        reportAdvisorDiagnostic("stream");
        conclude(turn, unknownTurn);
      }
    } catch (caught) {
      const error = getAdvisorFailure(caught);
      if (active !== turn || turn.stopInitiated || turn.response) return;
      if (error.suppressed) {
        conclude(turn, error);
        return;
      }
      const requestId = turn.requestId || error.requestId;
      try {
        if (requestId && (await recover(turn, requestId))) return;
      } catch {
        void loadSessions(0, false);
      }
      const invalidSetting =
        error.code === 1001
          ? error.errors?.find(({ field }) => field === "model" || field === "think")
          : undefined;
      if (
        !requestId &&
        !prompt.value &&
        (invalidSetting || error.code === 4605 || error.code === 4606 || error.code === 4613)
      ) {
        prompt.value = raw;
        prompt.dispatchEvent(new Event("input"));
      }
      let message = error.message || unknownTurn.message;
      if (invalidSetting?.field === "model") {
        message = "Mô hình đã chọn không khả dụng. Hãy chọn mô hình khác hoặc tải lại danh sách.";
      } else if (invalidSetting?.field === "think") {
        message = "Hãy tắt chế độ suy nghĩ hoặc tải lại danh sách mô hình.";
      }
      conclude(
        turn,
        requestId || error.code === 4612
          ? unknownTurn
          : {
              title: error.title || unknownTurn.title,
              message,
              tone: error.tone || "error",
            },
      );
      if (error.code === 4609 && sessionId) void open(sessionId, false);
    }
  }

  async function stop() {
    const turn = active;
    if (!turn || turn.stopping) return;
    turn.text.flush();
    if (active !== turn) return;
    turn.stopping = true;
    turn.stopInitiated = true;
    clearTimeout(turn.statusTimer);
    const unknownStop = {
      ...unknownTurn,
      title: "Chưa xác nhận được việc dừng lượt trả lời",
    };
    try {
      if (!turn.requestId) {
        conclude(turn, unknownStop);
        return;
      }
      const status = await request("cancel", { requestId: turn.requestId });
      if (status.state === "RUNNING") {
        turn.stopping = false;
        await recover(turn, turn.requestId);
      } else {
        settleTurn(turn, status.state, status.errorCode, status.response);
      }
    } catch (caught) {
      const error = getAdvisorFailure(caught);
      if (error.suppressed) conclude(turn, error);
      else {
        turn.stopping = false;
        try {
          if (!(await recover(turn, turn.requestId)))
            conclude(turn, unknownStop);
        } catch {
          conclude(turn, unknownStop);
          void loadSessions(0, false);
        }
      }
    } finally {
      turn.stream?.abort();
    }
  }

  return {
    send,
    stop,
    newChat,
    render,
    start() {
      void loadSessions();
      void chatSettings.load();
    },
    search() {
      historySearch.open();
    },
  };
}
