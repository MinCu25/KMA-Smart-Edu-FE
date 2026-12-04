const advisorScoreFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
  useGrouping: false,
});

function closeAdvisorDialog(dialog, afterClose = () => {}) {
  if (!dialog?.open) { afterClose(); return; }
  if (dialog.hasAttribute("data-closing")) return;
  dialog.dataset.closing = "";
  const panel = dialog.matches("#modal.whatif") ? dialog.querySelector(".modal-frame") : dialog;
  const finish = () => {
    if (!dialog.isConnected || !dialog.hasAttribute("data-closing")) return;
    dialog.close();
    dialog.removeAttribute("data-closing");
    afterClose();
  };
  const animations = panel?.getAnimations() ?? [];
  if (animations.length) void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
  else finish();
}

function appendAdvisorSkeletonRows(container, count) {
  for (let index = 0; index < count; index++) {
    const row = document.createElement(container.tagName === "UL" ? "li" : "div");
    row.className = "advisor-skeleton-row";
    row.setAttribute("aria-hidden", "true");
    row.innerHTML = `<span class="advisor-skeleton-bar advisor-skeleton-avatar"></span><span class="advisor-skeleton-copy"><span class="advisor-skeleton-bar advisor-skeleton-title"></span><span class="advisor-skeleton-bar advisor-skeleton-preview"></span></span>`;
    container.append(row);
  }
}

function formatAdvisorScore(value) {
  return Number.isFinite(value) ? advisorScoreFormat.format(value === 0 ? 0 : value) : "—";
}

function reportAdvisorDiagnostic(event, code) {
  if (window.parent !== window)
    window.parent.postMessage({ type: "eduhub:advisor-diagnostic", event, code }, window.location.origin);
}

function advisorFailureToast(toast, error, title) {
  if (error?.suppressed) return;
  toast(error?.message || "Hãy kiểm tra trạng thái trước khi tiếp tục.", error?.tone || "error", title || error?.title);
}

function advisorTerminalOutcome(state, code) {
  switch (state) {
    case "COMPLETED": return { title: "", message: "", tone: "success" };
    case "CANCELLED": return { title: "Đã dừng lượt trả lời", message: "", tone: "info" };
    case "LIMIT_REACHED": return {
      title: "Lượt trả lời đã chạm giới hạn xử lý",
      message: "Hãy thu hẹp câu hỏi nếu muốn gửi một lượt mới.",
      tone: "warning",
    };
    default: return code === 4609 ? {
      title: "Hội thoại đã thay đổi",
      message: "Hãy tải lại hội thoại trước khi gửi câu hỏi lần nữa.",
      tone: "warning",
    } : {
      title: "Trợ lý chưa hoàn tất lượt trả lời",
      message: "Hãy kiểm tra hội thoại trước khi tiếp tục.",
      tone: "error",
    };
  }
}

function createAdvisorBridge() {
  const pending = new Map();
  const origin = window.location.origin;
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.origin !== origin ||
        event.data?.type !== "eduhub:advisor-response") return;
    const { id, frame, done, result, error } = event.data;
    const entry = pending.get(id);
    if (!entry) return;
    try {
      if (frame) entry.onFrame?.(frame);
    } catch {
      window.parent.postMessage({ type: "eduhub:advisor-abort", id }, origin);
      reportAdvisorDiagnostic("stream");
      entry.finish({ message: "Không thể hiển thị dữ liệu trả về từ trợ lý.", tone: "error" });
      return;
    }
    if (done || error) entry.finish(error, result);
  });

  function start(operation, args, onFrame) {
    const id = String(createAdvisorBridge.nextId = (createAdvisorBridge.nextId ?? 0) + 1);
    function abort() {
      const entry = pending.get(id);
      if (!entry) return;
      window.parent.postMessage({ type: "eduhub:advisor-abort", id }, origin);
      entry.finish({ message: "Đã dừng yêu cầu." });
    }
    const promise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const entry = pending.get(id);
        if (!entry) return;
        const mayWrite = ["stream", "cancel", "renameSession", "updateSessionPin", "deleteSession"].includes(operation);
        entry.finish({
          message: mayWrite
            ? "Máy chủ chưa trả lời. Hãy kiểm tra kết quả trước khi thực hiện lại."
            : "Đã hết thời gian chờ phản hồi từ trợ lý.",
          title: mayWrite ? "Chưa xác định được kết quả thao tác" : "Yêu cầu trợ lý quá thời gian chờ",
        });
        window.parent.postMessage({ type: "eduhub:advisor-abort", id, timeout: true }, origin);
      }, operation === "stream" || operation === "analyze" ? 95000 : 20000);
      pending.set(id, {
        onFrame,
        finish(error, result) {
          clearTimeout(timeout);
          pending.delete(id);
          if (error) reject(Object.assign(new Error(error.message), error));
          else resolve(result);
        },
      });
      window.parent.postMessage({ type: "eduhub:advisor-request", id, operation, args }, origin);
    });
    return { promise, abort };
  }

  return { start, request: (operation, args) => start(operation, args).promise };
}

function advisorUuid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function renderAdvisorText(container, text) {
  function appendInline(node, value) {
    let offset = 0;
    for (const match of value.matchAll(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)) {
      node.append(document.createTextNode(value.slice(offset, match.index)));
      const token = match[0];
      const bold = token.startsWith("**");
      const element = document.createElement(token.startsWith("`") ? "code" : bold ? "strong" : "em");
      element.textContent = token.slice(bold ? 2 : 1, bold ? -2 : -1);
      node.append(element);
      offset = match.index + token.length;
    }
    node.append(document.createTextNode(value.slice(offset)));
  }

  const fragment = document.createDocumentFragment();
  let paragraph;
  let list;
  for (const sourceLine of (text ?? "").split(/\r?\n/)) {
    const line = sourceLine.trim();
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    const item = /^(?:([-+*])|(\d+)[.)])\s+(.+)$/.exec(line);
    if (item) {
      paragraph = undefined;
      const kind = item[2] ? "ol" : "ul";
      if (list?.localName !== kind) {
        list = document.createElement(kind);
        if (item[2]) list.start = Number(item[2]);
        fragment.append(list);
      }
      const member = document.createElement("li");
      appendInline(member, item[3]);
      list.append(member);
    } else {
      list = undefined;
      if (!line) {
        paragraph = undefined;
      } else if (heading) {
        paragraph = undefined;
        const title = document.createElement("h3");
        appendInline(title, heading[1]);
        fragment.append(title);
      } else {
        if (!paragraph) {
          paragraph = document.createElement("p");
          fragment.append(paragraph);
        } else {
          paragraph.append(document.createElement("br"));
        }
        appendInline(paragraph, line);
      }
    }
  }
  container.classList.add("live-advisor-prose");
  container.replaceChildren(fragment);
}

function createAdvisorTextStream(container, onUpdate) {
  const text = document.createTextNode("");
  const cursor = document.createElement("span");
  cursor.className = "cursor";
  let characters = [];
  let position = 0;
  let timer;
  let completion;
  let mounted = false;
  let cancelled = false;

  function schedule() {
    if (!cancelled && timer === undefined) timer = setTimeout(tick, 16);
  }

  function reveal(count) {
    if (!count && !completion) return;
    if (!mounted) {
      container.replaceChildren(text, cursor);
      mounted = true;
    }
    const end = Math.min(position + count, characters.length);
    text.appendData(characters.slice(position, end).join(""));
    position = end;
    onUpdate();
    if (position === characters.length && completion) {
      const done = completion;
      completion = undefined;
      cursor.remove();
      done();
    }
  }

  function tick() {
    timer = undefined;
    if (cancelled) return;
    reveal(4);
    if (position < characters.length) schedule();
  }

  return {
    get hasContent() { return characters.length > 0; },
    append(delta) {
      if (cancelled || typeof delta !== "string" || !delta) return;
      for (const character of delta) characters.push(character);
      schedule();
    },
    complete(content, done) {
      if (cancelled) return;
      // The final response is authoritative, but queued text must still appear gradually.
      characters = Array.from(content ?? "");
      if (!(content ?? "").startsWith(text.data)) {
        text.data = "";
        position = 0;
      }
      completion = done;
      schedule();
    },
    flush() {
      if (cancelled) return;
      clearTimeout(timer);
      timer = undefined;
      reveal(characters.length - position);
      cursor.remove();
    },
    cancel() {
      cancelled = true;
      clearTimeout(timer);
      completion = undefined;
      cursor.remove();
    },
  };
}

function createLiveSimulator(bridge) {
  return {
    async getSnapshot() {
      const snapshot = await bridge.request("snapshot");
      const options = snapshot.gradeOptions.map(({ grade4, letters }) => ({
        code: letters.join("/"), points: grade4,
      }));
      return {
        snapshotId: snapshot.snapshotRef,
        semesterName: snapshot.semester.semesterName,
        termGoal: snapshot.semesterTargetGpa,
        graduationGoal: snapshot.graduationTargetGpa,
        courses: snapshot.courses.map((row) => ({
          courseAttemptId: String(row.enrollmentId),
          enrollmentId: row.enrollmentId,
          name: `${row.subjectCode} · ${row.subjectName}`,
          credits: row.credits,
          status: row.canAdjustGrade ? "PENDING" : "PUBLISHED",
          actualGrade: row.actualGradeLetter ?? "—",
          defaultGrade: options.find(({ points }) => points === snapshot.defaultGrade4)?.code,
          allowedGrades: row.canAdjustGrade ? options : [{ code: row.actualGradeLetter ?? "—", points: row.actualGrade4 }],
        })),
      };
    },
    preview: (input) => bridge.request("preview", input),
    analyze: (input) => bridge.request("analyze", input),
  };
}

function renderAdvisorHistory(list, rows, { ico, activeId, pending, pendingIds = new Set(), open, pin, manage }) {
  list.replaceChildren();
  for (const [label, pinned] of [["Đã ghim", true], ["Gần đây", false]]) {
    const group = document.createElement("div");
    group.className = "group";
    group.textContent = label;
    list.append(group);
    const items = rows.filter((row) => row.pinned === pinned);
    if (!items.length && !pending) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = pinned ? "Chưa ghim hội thoại" : "Chưa có hội thoại";
      list.append(empty);
    }
    for (const row of items) {
      const wrapper = document.createElement("div");
      wrapper.className = "hrow";
      wrapper.classList.toggle("active", row.id === activeId);
      wrapper.dataset.historyId = row.id;

      const title = document.createElement("button");
      title.type = "button";
      title.className = "ht";
      title.textContent = row.title;
      title.title = row.title;
      title.disabled = pendingIds.has(row.id);
      if (row.id === activeId) title.setAttribute("aria-current", "true");
      title.addEventListener("click", () => open(row.id));

      const pinLabel = row.pinned ? "Bỏ ghim" : "Ghim";
      const pinButton = historyAction("pin" + (row.pinned ? " on" : ""), pinLabel, ico("pin"));
      pinButton.disabled = pendingIds.has(row.id);
      pinButton.setAttribute("aria-pressed", String(row.pinned));
      pinButton.setAttribute("aria-label", pinLabel + " " + row.title);
      pinButton.addEventListener("click", () => {
        pin(row);
        list.querySelector(`[data-history-id="${CSS.escape(row.id)}"] .pin`)?.focus({ preventScroll: true });
      });
      const more = historyAction("history-manage", "Tùy chọn hội thoại", ico("more"));
      more.disabled = pendingIds.has(row.id);
      more.setAttribute("aria-label", "Tùy chọn hội thoại " + row.title);
      more.setAttribute("aria-haspopup", "dialog");
      more.addEventListener("click", () => manage(row));
      wrapper.append(title, pinButton, more);
      list.append(wrapper);
    }
  }
}

function historyAction(className, label, icon) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.title = label;
  button.innerHTML = icon;
  return button;
}

function focusHistoryAction(id, action) {
  const target = document.querySelector(`[data-history-id="${CSS.escape(id)}"] ${action}`);
  const fallback = document.querySelector("#history:not([inert]) .ht") || document.getElementById("prompt");
  (target || fallback).focus({ preventScroll: true });
}

function manageAdvisorHistory(title, { modal, toast, serverBacked = false, onRename, onDelete, onRestoreFocus }) {
  modal("Tùy chọn hội thoại",
    `<form id="historyRenameForm" class="history-rename-form">
      <label for="historyRename">Tên hội thoại</label>
      <input id="historyRename" name="title" type="text" maxlength="255" aria-describedby="historyTitleError" required>
    </form><p id="historyTitleError" class="history-action-error" hidden></p>`,
    `<button type="button" class="btn history-delete">Xóa hội thoại</button>
      <button type="submit" class="btn primary" form="historyRenameForm">Lưu tên</button>`);
  const dialog = document.getElementById("modal");
  let isSubmitting = false;
  const preventPendingClose = (event) => { if (isSubmitting) event.preventDefault(); };
  dialog.addEventListener("cancel", preventPendingClose);
  dialog.addEventListener("close", () => dialog.removeEventListener("cancel", preventPendingClose), { once: true });

  async function submitAction(action, button, pendingLabel) {
    if (isSubmitting) return;
    isSubmitting = true;
    const originalLabel = button.textContent;
    const errorNotice = dialog.querySelector(".history-action-error");
    errorNotice.hidden = true;
    dialog.setAttribute("aria-busy", "true");
    const controls = [...dialog.querySelectorAll("button, input")];
    controls.forEach((control) => { control.disabled = true; });
    button.textContent = pendingLabel;
    try {
      await action();
      closeAdvisorDialog(dialog, onRestoreFocus);
    } catch (error) {
      const fieldError = error.errors?.find(({ field }) => field === "title")?.message;
      if (fieldError) {
        errorNotice.textContent = fieldError;
        errorNotice.hidden = false;
        input.setAttribute("aria-invalid", "true");
      }
      advisorFailureToast(toast, error, error.title || "Chưa thể cập nhật hội thoại");
    } finally {
      isSubmitting = false;
      dialog.removeAttribute("aria-busy");
      controls.forEach((control) => { control.disabled = false; });
      button.textContent = originalLabel;
      if (dialog.open) button.focus();
    }
  }

  const input = dialog.querySelector("#historyRename");
  input.value = title;
  input.focus();
  input.select();
  input.addEventListener("input", () => {
    input.setCustomValidity("");
    input.removeAttribute("aria-invalid");
    dialog.querySelector(".history-action-error").hidden = true;
  });
  input.form.addEventListener("submit", (event) => {
    event.preventDefault();
    const next = input.value.normalize("NFC").trim().replace(/\s+/gu, " ");
    if (!next || next.length > 255) {
      input.setCustomValidity("Tên hội thoại phải có từ 1 đến 255 ký tự.");
      input.reportValidity();
      return;
    }
    void submitAction(() => onRename(next), dialog.querySelector('[form="historyRenameForm"]'), "Đang lưu…");
  });
  dialog.querySelector(".history-delete").addEventListener("click", () => {
    modal("Xóa hội thoại",
      `<p>Bạn muốn xóa <strong class="history-delete-title"></strong> khỏi lịch sử hội thoại?</p>
        ${serverBacked ? '<p class="muted">Hội thoại sẽ được xóa khỏi danh sách trên các thiết bị của bạn.</p>' : ""}
        <p class="history-action-error" role="alert" hidden></p>`,
      '<button type="button" class="btn" data-act="close">Hủy</button><button type="button" class="btn primary history-delete-confirm">Xóa hội thoại</button>');
    dialog.querySelector(".history-delete-title").textContent = title;
    dialog.querySelector('[data-act="close"].btn').focus();
    const confirmButton = dialog.querySelector(".history-delete-confirm");
    confirmButton.addEventListener("click", () => void submitAction(onDelete, confirmButton, "Đang xóa…"));
  });
}

function createAdvisorHistorySearch({ $, ico, getRecentSessions, loadPage, openSession, toast, supportsDateFilters = true }) {
  const dialog = $("#historySearchDialog");
  const input = $("#historySearchInput");
  const fromDate = $("#historySearchFromDate");
  const toDate = $("#historySearchToDate");
  const results = $("#historySearchResults");
  const status = $("#historySearchStatus");
  const moreButton = $("#historySearchMore");
  const searchDelayMilliseconds = 250;
  let searchRevision = 0;
  let searchTimer;
  let searchRequest;
  let sessions = [];
  let currentPage = 0;
  let requestedPage = 0;
  let isLastPage = true;
  let isLoading = false;
  let loadError = "";

  $("#historySearchFilters").hidden = !supportsDateFilters;
  const readQuery = () => ({ keyword: input.value.trim(), fromDate: fromDate.value, toDate: toDate.value });
  const hasFilters = () => Object.values(readQuery()).some(Boolean);

  function renderResults() {
    results.replaceChildren();
    results.setAttribute("aria-busy", String(isLoading));
    $("#historySearchLabel").textContent = hasFilters() ? "Kết quả tìm kiếm" : "Hội thoại gần đây";
    for (const session of sessions) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-search-result";
      button.dataset.sessionId = session.sessionId;
      const icon = document.createElement("span");
      icon.className = "history-search-result-icon";
      icon.innerHTML = ico(session.pinned ? "pin" : "book");
      if (session.pinned) icon.title = "Đã ghim";
      const content = document.createElement("span");
      content.className = "history-search-result-content";
      const title = document.createElement("strong");
      title.textContent = session.title || "Cuộc trò chuyện";
      content.append(title);
      if (session.lastMessage) {
        const preview = document.createElement("span");
        preview.className = "history-search-preview";
        preview.textContent = session.lastMessage;
        content.append(preview);
      }
      button.append(icon, content);
      const timestamp = session.lastMessageAt || session.startedAt;
      if (timestamp) {
        const date = new Date(timestamp);
        if (!Number.isNaN(date.getTime())) {
          const time = document.createElement("time");
          time.dateTime = timestamp;
          time.textContent = date.toLocaleDateString("vi-VN", { day: "numeric", month: "short" });
          button.append(time);
        }
      }
      button.addEventListener("click", () => {
        if (openSession(session.sessionId) === false) return;
        closeAdvisorDialog(dialog, () => $("#prompt").focus());
      });
      item.append(button);
      results.append(item);
    }
    if (isLoading && !sessions.length) appendAdvisorSkeletonRows(results, 5);
    status.classList.toggle("is-error", Boolean(loadError));
    status.replaceChildren();
    if (isLoading) {
      const spinner = document.createElement("i");
      spinner.className = "spinner";
      status.append(spinner, document.createTextNode("Đang tìm hội thoại…"));
    } else {
      status.textContent = loadError || (sessions.length ? `${sessions.length} hội thoại`
        : hasFilters() ? "Không tìm thấy hội thoại phù hợp." : "Bạn chưa có hội thoại nào.");
    }
    moreButton.hidden = !loadError && isLastPage;
    moreButton.disabled = isLoading;
    moreButton.textContent = loadError ? "Thử lại" : "Xem thêm";
  }

  function cancelPendingSearch() {
    // Đổi revision ngay khi nhập hoặc đóng popup để phản hồi cũ không ghi đè kết quả mới.
    searchRevision++;
    clearTimeout(searchTimer);
    searchRequest?.abort();
    searchRequest = undefined;
    isLoading = false;
  }

  function restoreRecentSessions() {
    const recent = getRecentSessions();
    if (!recent.hasLoaded) return false;
    sessions = [...recent.content];
    currentPage = recent.page;
    requestedPage = recent.page;
    isLastPage = recent.last;
    loadError = "";
    renderResults();
    return true;
  }

  async function fetchSearchPage(page, revision = searchRevision) {
    isLoading = true;
    loadError = "";
    requestedPage = page;
    renderResults();
    try {
      const pendingRequest = loadPage({ ...readQuery(), page, size: 20 });
      searchRequest = pendingRequest;
      const response = await pendingRequest.promise;
      if (!dialog.open || revision !== searchRevision) return;
      const combined = page === 0 ? response.content : [...sessions, ...response.content];
      sessions = [...new Map(combined.map((session) => [session.sessionId, session])).values()];
      currentPage = page;
      isLastPage = response.last;
    } catch (error) {
      if (!dialog.open || revision !== searchRevision) return;
      loadError = "Chưa tải được kết quả tìm kiếm.";
      if (toast) advisorFailureToast(toast, error, "Chưa thể tìm hội thoại");
    } finally {
      if (dialog.open && revision === searchRevision) {
        searchRequest = undefined;
        isLoading = false;
        renderResults();
      }
    }
  }

  function scheduleSearch() {
    cancelPendingSearch();
    sessions = [];
    currentPage = 0;
    isLastPage = true;
    loadError = "";
    if (!fromDate.validity.valid || !toDate.validity.valid || (fromDate.value && toDate.value && fromDate.value > toDate.value)) {
      loadError = "Khoảng ngày không hợp lệ. Ngày bắt đầu không được sau ngày kết thúc.";
      renderResults();
      moreButton.hidden = true;
      return;
    }
    if (!hasFilters() && restoreRecentSessions()) return;
    isLoading = true;
    renderResults();
    const revision = searchRevision;
    searchTimer = setTimeout(() => void fetchSearchPage(0, revision), searchDelayMilliseconds);
  }

  input.addEventListener("input", (event) => { if (!event.isComposing) scheduleSearch(); });
  input.addEventListener("compositionend", scheduleSearch);
  fromDate.addEventListener("change", scheduleSearch);
  toDate.addEventListener("change", scheduleSearch);
  $("#historySearchResetDates").addEventListener("click", () => {
    fromDate.value = "";
    toDate.value = "";
    scheduleSearch();
  });
  moreButton.addEventListener("click", () => void fetchSearchPage(loadError ? requestedPage : currentPage + 1));
  $("#historySearchClose").addEventListener("click", () => closeAdvisorDialog(dialog));
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeAdvisorDialog(dialog);
  });
  dialog.addEventListener("close", () => { if (!dialog.open) cancelPendingSearch(); });
  dialog.addEventListener("click", (event) => {
    const bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom)) closeAdvisorDialog(dialog);
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.isComposing || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    const buttons = [...results.querySelectorAll(".history-search-result")];
    const index = buttons.indexOf(document.activeElement);
    if (!buttons.length || (document.activeElement !== input && index === -1)) return;
    event.preventDefault();
    if (event.key === "ArrowUp" && index === 0) input.focus();
    else buttons[event.key === "ArrowDown" ? Math.min(index + 1, buttons.length - 1)
      : index === -1 ? buttons.length - 1 : index - 1].focus();
  });

  return {
    open() {
      if (dialog.open) { dialog.removeAttribute("data-closing"); input.focus(); return; }
      cancelPendingSearch();
      input.value = "";
      fromDate.value = "";
      toDate.value = "";
      $("#historySearchFilters").open = false;
      sessions = [];
      isLastPage = true;
      dialog.showModal();
      // Dùng ngay danh sách đã tải; chỉ gọi thêm khi chưa có dữ liệu hoặc người dùng tìm/lật trang.
      if (!restoreRecentSessions()) void fetchSearchPage(0);
      input.focus();
    },
    refreshRecent() {
      if (dialog.open && !hasFilters() && !isLoading) restoreRecentSessions();
    },
  };
}

function createLiveAdvisor({ bridge, $, esc, ico, modal, toast, welcome, userNode, aiNode, setBusy, scroll, onOpen }) {
  const request = bridge.request;
  let sessionId;
  let messages = [];
  let active;
  let selectedVersion = 0;
  let loading = false;
  let listVersion = 0;
  let historyRequest;
  let sessions = new Map();
  const pendingSessionIds = new Set();
  let historyPage = 0;
  let historyRetryPage = 0;
  let historyLast = true;
  let historyHasLoaded = false;
  let historyError;
  let historyLoading = false;
  const historySearch = createAdvisorHistorySearch({
    $, ico, toast,
    getRecentSessions: () => ({ content: [...sessions.values()], page: historyPage, last: historyLast, hasLoaded: historyHasLoaded }),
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

  const subject = (value) => value ? [value.subjectCode, value.subjectName].filter(Boolean).join(" · ") : "";
  const componentFields = {
    academic_profile: "academicProfile",
    gpa_goal: "gpaGoal",
    prerequisite_impact: "prerequisiteImpact",
    exam_score: "examScore",
    academic_progress: "academicProgress",
    graduation_goal: "graduationGoal",
  };
  const label = {
    SATISFIED: "Đáp ứng",
    BLOCKED: "Bị chặn",
    INSUFFICIENT_DATA: "Thiếu dữ liệu",
  };
  const comparison = { EXACT: "đúng", AT_MOST: "tối đa", AT_LEAST: "ít nhất", REMOVE: "bỏ điều kiện", UNSPECIFIED: "chưa rõ" };

  function table(headers, rows) {
    if (!rows.length) return "";
    return `<div class="live-advisor-table"><table><thead><tr>${headers.map((item) => `<th scope="col">${esc(item)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((row) => `<tr>${row.map((item) => `<td>${esc(item)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  function card(title, content) {
    return `<section class="live-advisor-card"><h3>${esc(title)}</h3>${content}</section>`;
  }

  function resultCard(title, icon, content, badge = "") {
    return `<section class="result live-advisor-result">
      <div class="result-head">${ico(icon)} ${esc(title)}${badge ? '<span class="spacer"></span>' + badge : ""}</div>
      ${content}</section>`;
  }

  function metrics(items) {
    return `<div class="result-kpis">${items.map(([title, value]) => `
      <div><small>${esc(title)}</small><strong>${esc(value)}</strong></div>`).join("")}</div>`;
  }

  function goalStatus(goal) {
    if (goal.preview?.meetsSemesterTarget === true) return "Đạt mục tiêu kỳ";
    if (goal.preview?.meetsSemesterTarget === false) return "Chưa đạt mục tiêu kỳ";
    return {
      TARGET_NOT_SET: "Chưa đặt mục tiêu kỳ",
      NO_COURSES: "Chưa có học phần",
      INFEASIBLE: "Không thể đạt theo điều kiện",
      SEARCH_LIMIT_REACHED: "Chưa tìm được phương án",
      NEEDS_CLARIFICATION: "Cần xác nhận điều kiện",
    }[goal.status] ?? "";
  }

  function goalBadge(goal) {
    const status = goalStatus(goal);
    return status ? `<span class="status${goal.preview?.meetsSemesterTarget === true ? "" : " warn"}">${esc(status)}</span>` : "";
  }

  function gpaCard(goal) {
    const { preview, snapshot } = goal;
    const grades = preview?.courses?.length ? `<div class="live-advisor-table"><table>
      <thead><tr><th scope="col">Học phần</th><th scope="col">TC</th><th scope="col">Điểm chữ</th><th scope="col">Hệ 4</th></tr></thead>
      <tbody>${preview.courses.map((row) => `<tr>
        <td>${esc([row.subjectCode, row.subjectName].filter(Boolean).join(" · "))}
          <small class="muted live-grade-origin">${row.hasPublishedGrade ? "Đã công bố" : "Giả định"}</small>
        </td><td>${esc(row.credits)}</td>
        <td><span class="grade${row.grade4 === 0 ? " bad" : row.grade4 >= 3.5 ? " good" : ""}">${esc(row.gradeLetters?.join("/") || "—")}</span></td>
        <td>${formatAdvisorScore(row.grade4)}</td></tr>`).join("")}</tbody></table></div>` : "";
    const kpis = preview ? metrics([
      ["GPA học kỳ", formatAdvisorScore(preview.semesterGpa)],
      ["GPA tích lũy cuối kỳ", formatAdvisorScore(preview.cumulativeGpa)],
      ["Mục tiêu học kỳ", formatAdvisorScore(preview.semesterTargetGpa)],
    ]) : "";
    const restrictions = table(["Điều kiện", "Mức điểm", "Trạng thái"],
      [[goal.conditions, "Đã áp dụng"], [goal.pendingConditions, "Cần xác nhận"]].flatMap(([items, status]) =>
        (items ?? []).map((item) => [item.courseReference || snapshot?.courses?.find((row) => row.enrollmentId === item.enrollmentId)?.subjectCode || "Học phần",
          [comparison[item.comparison], item.gradeLetter].filter(Boolean).join(" "), status])));
    const upper = goal.maximumPossibleSemesterGpa == null ? "" :
      `<p>GPA kỳ tối đa theo điều kiện: ${formatAdvisorScore(goal.maximumPossibleSemesterGpa)}</p>`;
    const notes = [goal.optimal === false && preview && "Đã tìm được phương án đáp ứng, chưa chứng minh tối ưu."].filter(Boolean);
    return resultCard("Kịch bản học tập", "book", `
      ${snapshot?.semester?.semesterName ? `<p class="live-result-context muted">${esc(snapshot.semester.semesterName)}</p>` : ""}
      ${!preview && goal.message ? `<p class="live-result-context">${esc(goal.message)}</p>` : ""}
      ${grades}${kpis}
      ${restrictions || upper || notes.length ? `<details class="live-result-details"><summary>Điều kiện và phạm vi tính</summary>
        ${restrictions}${upper}${notes.map((note) => `<p>${esc(note)}</p>`).join("")}</details>` : ""}
    `, goalBadge(goal)) + `<div class="actions">
      ${goal.status === "TARGET_NOT_SET" ? `<button type="button" class="btn" data-act="openStudentProfile">Đặt mục tiêu học kỳ</button>` : ""}
      ${preview ? `<button type="button" class="btn" data-draft="Hãy tính lại phương án GPA kỳ này với điều kiện sau: ">${ico("target")} Đổi điều kiện</button>` : ""}
      <button type="button" class="btn" data-act="edit">${ico("sliders")} Mở What-If</button>
    </div>`;
  }

  function prerequisiteCard(result) {
    const effects = (rows) => rows.map((impact) => {
      const path = impact.path?.map(subject).filter(Boolean).join(" → ");
      return `${label[impact.status] || "Ảnh hưởng"}: ${path || subject(impact.subject)}`;
    }).join("; ") || "—";
    const rows = (result.courses ?? []).map((row) => [
      subject(row.subject),
      [label[row.prerequisiteStatus], ...(row.prerequisites ?? []).map(({ subject: course, passedBeforeSemester }) =>
        `${subject(course)} (${passedBeforeSemester === true ? "đã đạt" : passedBeforeSemester === false ? "chưa đạt" : "chưa đủ dữ liệu"})`)]
        .filter(Boolean).join(" · "),
      row.failureAssumptionApplicable ? effects(row.directImpacts ?? []) : "Đã có kết quả đạt",
      row.failureAssumptionApplicable ? effects(row.indirectImpacts ?? []) : "—",
    ]);
    return resultCard("Phân tích tiên quyết", "network", `<div class="result-body"><p>${esc(result.message)}</p>
      ${table(["Học phần", "Đầu vào", "Ảnh hưởng trực tiếp", "Ảnh hưởng gián tiếp"], rows)}
      </div>`);
  }

  function examCard(exam) {
    const courseResult = (score, letter) =>
      [formatAdvisorScore(score), letter].filter(Boolean).join(" · ");
    const result = exam.minimumExamScore == null
      ? exam.maximumCourseScore10 == null ? "" : `<p>Tổng kết cao nhất: ${esc(courseResult(exam.maximumCourseScore10, exam.maximumGradeLetter))}</p>`
      : `<p><strong>Điểm thi tối thiểu: ${formatAdvisorScore(exam.minimumExamScore)}</strong>
          ${exam.minimumExamScoreTwoDecimals == null ? "" : `· Nhập hai chữ số: ${formatAdvisorScore(exam.minimumExamScoreTwoDecimals)}`}</p>
        ${exam.achievedCourseScore10 == null ? "" : `<p>Tổng kết tại mức thi này: ${esc(courseResult(exam.achievedCourseScore10, exam.achievedGradeLetter))}</p>`}`;
    return resultCard("Điểm thi tối thiểu", "calc", `<div class="result-body"><p>${esc(exam.message)}</p>${result}
      ${table(["TP1", "TP2", "Điểm quá trình", "Điểm chữ mục tiêu", "Ngưỡng tổng kết hệ 10"], [[
        formatAdvisorScore(exam.componentScore1), formatAdvisorScore(exam.componentScore2), formatAdvisorScore(exam.processScore), exam.targetGradeLetter ?? "—",
        formatAdvisorScore(exam.targetMinimumScore10),
      ]])}</div>`);
  }

  function profileCard(profile) {
    return card("Hồ sơ học vụ", table(["GPA kỳ", "GPA tích lũy", "Tín chỉ tích lũy", "Mục tiêu kỳ"], [[
      formatAdvisorScore(profile.currentSemesterGpa), formatAdvisorScore(profile.cumulativeGpa),
      profile.accumulatedCredits ?? "—", formatAdvisorScore(profile.semesterTargetGpa),
    ]]));
  }

  function academicProgressCard(progress) {
    const change = progress.completedSemesterGpaChange;
    const semesters = table(["Học kỳ", "Kết quả", "Số môn đã có điểm", "Tín chỉ có điểm", "GPA học kỳ"],
      (progress.semesters ?? []).map((row) => [
        row.semesterName || row.startDate,
        !row.ended ? "Đang học" : row.resultsComplete ? "Đã đủ điểm" : "Còn thiếu điểm",
        `${row.gradedCourseCount} / ${row.courseCount}`,
        `${row.gradedCredits} / ${row.registeredCredits}`,
        formatAdvisorScore(row.semesterGpa),
      ]));
    const failed = table(["Học phần", "Tín chỉ"],
      (progress.latestFailedCourses ?? []).map((row) => [subject(row), row.credits]));
    return resultCard("Diễn biến học tập", "book", `
      ${metrics([
        ["GPA tích lũy", formatAdvisorScore(progress.cumulativeGpa)],
        ["Tín chỉ tích lũy", `${progress.accumulatedCredits ?? "—"} / ${progress.requiredGraduationCredits ?? "—"}`],
        ["Thay đổi GPA giữa hai kỳ đã đủ điểm", `${change > 0 ? "+" : ""}${formatAdvisorScore(change)}`],
      ])}
      <div class="result-body">
        <p>Tín chỉ còn thiếu so với ngưỡng tốt nghiệp: <strong>${esc(progress.creditsToRequirement ?? "—")}</strong>
          · Số môn có nhiều lượt học ghi nhận được: <strong>${esc(progress.observedRetakenSubjectCount ?? "—")}</strong></p>
        <h4>Kết quả theo học kỳ</h4>
        ${semesters || "<p>Chưa có kết quả học kỳ trong phạm vi dữ liệu.</p>"}
        ${failed ? `<details class="live-result-details">
          <summary>Học phần chưa đạt${progress.historyComplete ? "" : " đã ghi nhận"}${progress.latestFailedCredits == null ? "" : ` · ${esc(progress.latestFailedCredits)} tín chỉ`}</summary>
          ${failed}</details>` : ""}
      </div>`,
    `<span class="status${progress.historyComplete ? "" : " warn"}">${progress.historyComplete ? "Đủ lịch sử" : "Lịch sử chưa đầy đủ"}</span>`);
  }

  function graduationGoalCard(goal) {
    const statuses = {
      ANALYZED: "Đã phân tích",
      UNREACHABLE: "Chưa thể đạt theo kế hoạch",
      TARGET_NOT_SET: "Chưa đặt mục tiêu",
      NEEDS_CLARIFICATION: "Cần xác nhận môn tự chọn",
      DATA_INCOMPLETE: "Dữ liệu chưa đầy đủ",
    };
    const status = statuses[goal.status];
    const remaining = table(["Học phần", "Nhóm", "Tín chỉ", "Lượt học"],
      (goal.remainingCourses ?? []).map((row) => [
        subject(row),
        row.subjectType === "ELECTIVE" ? "Tự chọn" : "Bắt buộc",
        row.credits,
        row.replacedEnrollmentId != null
          ? `Học lại · thay điểm ${formatAdvisorScore(row.replacedGrade4)} hệ 4`
          : row.registeredEnrollmentId != null ? "Đã đăng ký" : "Dự kiến",
      ]));
    const electives = table(["Học phần tự chọn", "Tín chỉ"],
      (goal.availableElectiveCourses ?? []).map((row) => [subject(row), row.credits]));
    const selected = goal.electiveCourseReferences ?? [];
    const pending = goal.pendingElectiveCourseReferences ?? [];

    return resultCard("Phân tích mục tiêu tốt nghiệp", "target", `
      ${metrics([
        ["GPA mục tiêu", formatAdvisorScore(goal.targetGpa)],
        ["Trung bình hệ 4 cần đạt", formatAdvisorScore(goal.requiredAverageGrade4)],
        ["GPA tối đa theo kế hoạch", formatAdvisorScore(goal.maximumPossibleGpa)],
      ])}
      <div class="result-body">
        ${goal.message ? `<p>${esc(goal.message)}</p>` : ""}
        ${goal.remainingCredits == null ? "" : `<p>Tín chỉ trong kế hoạch còn lại: <strong>${esc(goal.remainingCredits)}</strong></p>`}
        ${selected.length ? `<p>Môn tự chọn đã đối chiếu: ${esc(selected.join(", "))}${goal.electiveSelectionConfirmed ? " · Đã xác nhận" : " · Chờ xác nhận"}</p>` : ""}
        ${pending.length ? `<p>Cần làm rõ lựa chọn: ${esc(pending.join(", "))}</p>` : ""}
        ${remaining ? `<details class="live-result-details"><summary>Học phần còn lại trong kế hoạch</summary>${remaining}</details>` : ""}
        ${electives ? `<details class="live-result-details"${goal.status === "NEEDS_CLARIFICATION" ? " open" : ""}><summary>Danh mục học phần tự chọn</summary>${electives}</details>` : ""}
        ${goal.status === "TARGET_NOT_SET" ? '<div class="actions"><button type="button" class="btn" data-act="openStudentProfile">Đặt GPA mục tiêu tốt nghiệp</button></div>' : ""}
      </div>`,
    status ? `<span class="status${goal.status === "ANALYZED" ? "" : " warn"}">${esc(status)}</span>` : "");
  }

  function advisorPayload(row) {
    const payload = row.payload;
    if (payload?.type === "eduhub.advisor.message" && [1, 2, 3].includes(payload.schemaVersion)) return payload;
  }

  function artifacts(row, payload) {
    const content = payload ? [
      payload.gpaGoal && gpaCard(payload.gpaGoal),
      payload.prerequisiteImpact && prerequisiteCard(payload.prerequisiteImpact),
      payload.examScore && examCard(payload.examScore),
      payload.academicProgress && academicProgressCard(payload.academicProgress),
      payload.graduationGoal && graduationGoalCard(payload.graduationGoal),
      payload.academicProfile && !payload.gpaGoal && profileCard(payload.academicProfile),
    ].filter(Boolean).join("") : "";
    const citations = (row.citations ?? []).map((citation) => `<details class="source"><summary>
      ${esc([citation.referenceCode && `[${citation.referenceCode}]`, citation.sourceTitle,
        citation.pageNumber != null && `Trang ${citation.pageNumber}`, !citation.sourceAvailable && "Nguồn không còn khả dụng"].filter(Boolean).join(" · "))}
      </summary>${citation.sourceAvailable && citation.snippet ? `<p>${esc(citation.snippet)}</p>` : ""}</details>`).join("");
    return content + citations;
  }

  function finish(node, row) {
    const payload = advisorPayload(row);
    const prose = node.querySelector(".prose");
    const extras = node.querySelector(".extras");
    extras.innerHTML = artifacts(row, payload);
    if (payload?.gpaGoal) {
      prose.hidden = true;
      prose.replaceChildren();
      if (row.content) {
        const details = document.createElement("details");
        details.className = "live-result-details";
        const summary = document.createElement("summary");
        summary.textContent = "Xem giải thích đầy đủ";
        const explanation = document.createElement("div");
        explanation.className = "prose";
        renderAdvisorText(explanation, row.content);
        details.append(summary, explanation);
        extras.append(details);
      }
    } else {
      renderAdvisorText(prose, row.content);
    }
    if (row.content) extras.insertAdjacentHTML("beforeend",
      `<div class="msg-actions"><button type="button" data-copy="${esc(row.content)}" title="Sao chép câu trả lời" aria-label="Sao chép câu trả lời">${ico("copy")}</button></div>`);
  }

  function updateScenario() {
    const latest = messages.findLast((row) => advisorPayload(row)?.gpaGoal);
    const goal = latest && advisorPayload(latest).gpaGoal;
    $("#scenarioEmpty").hidden = Boolean(goal);
    $("#scenarioData").hidden = !goal;
    $("#scenarioData").innerHTML = goal?.preview
      ? `<div class="scenario-tag">Phương án trong hội thoại</div>
        <div class="line"><span>GPA kỳ dự kiến</span><b>${formatAdvisorScore(goal.preview.semesterGpa)}</b></div>
        <div class="line"><span>GPA tích lũy cuối kỳ</span><b>${formatAdvisorScore(goal.preview.cumulativeGpa)}</b></div>
        <div class="line"><span>Mục tiêu kỳ</span><b>${formatAdvisorScore(goal.preview.semesterTargetGpa)}</b></div>
        <div class="scenario-status-row">${goalBadge(goal)}</div>`
      : goal ? `<p>${esc(goal.message)}</p>` : "";
  }

  function updateFollowups() {
    const latest = messages.findLast((row) => row.role === "ASSISTANT");
    const payload = latest && advisorPayload(latest);
    const prompts = payload?.gpaGoal
      ? ["Tôi có thể hạ mức điểm giả định của môn nào và vẫn đạt mục tiêu?", "Phân tích mục tiêu GPA tốt nghiệp"]
      : payload?.prerequisiteImpact
        ? ["Nếu tôi phải học lại một môn thì nên điều chỉnh kế hoạch thế nào?"]
        : latest?.citations?.length ? ["Quy định này áp dụng thế nào với chương trình đào tạo của tôi?"] : [];
    $("#followups").innerHTML = prompts.length
      ? '<span class="follow-label">Hỏi tiếp</span>' + prompts.map((prompt) =>
        `<button type="button" data-prompt="${esc(prompt)}">${esc(prompt)}</button>`).join("")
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
      id: session.sessionId, title: session.title || "Cuộc trò chuyện", pinned: session.pinned === true,
    }));
    renderAdvisorHistory(list, rows, {
      ico, activeId: sessionId, pending: historyLoading || Boolean(historyError), pendingIds: pendingSessionIds, open,
      async pin(session) {
        try {
          await updateSession("updateSessionPin", session, { pinned: !session.pinned },
            session.pinned ? "Đã bỏ ghim hội thoại." : "Đã ghim hội thoại.");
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
      note.textContent = historyLoading ? "Đang tải lịch sử…" : historyError;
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

  function forgetSession(id) {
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

  async function updateSession(operation, session, changes, successMessage) {
    if (pendingSessionIds.has(session.id)) return;
    pendingSessionIds.add(session.id);
    renderHistory();
    try {
      const summary = await request(operation, { sessionId: session.id, ...changes });
      if (operation === "deleteSession") forgetSession(session.id);
      else if (sessions.has(session.id)) sessions.set(session.id, summary);
      // Đọc lại từ trang đầu để thứ tự ghim và ranh giới phân trang luôn do BE quyết định.
      const refreshed = await loadSessions(0, false);
      if (refreshed === false) {
        toast("Thao tác đã được lưu, nhưng chưa tải lại được lịch sử.", "warning", successMessage);
      } else toast(successMessage, "success");
    } catch (error) {
      if (error.code === 4602) {
        forgetSession(session.id);
        await loadSessions(0, false);
      }
      throw error;
    } finally {
      pendingSessionIds.delete(session.id);
      renderHistory();
    }
  }

  function manage(row) {
    if (active || loading) {
      toast("Hãy chờ hội thoại hiện tại tải hoặc trả lời xong.");
      return;
    }
    manageAdvisorHistory(row.title, {
      modal, toast, serverBacked: true,
      onRename: (title) => updateSession("renameSession", row, { title }, "Đã đổi tên hội thoại."),
      onDelete: () => updateSession("deleteSession", row, {}, "Đã xóa hội thoại."),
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

  async function open(id, reportFailure = true) {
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

  function showTrace(turn) {
    const trace = turn.node.querySelector(".trace");
    if (!turn.tools.size) {
      trace.innerHTML = turn.final ? "" : '<div class="thinking"><i class="spinner"></i> Đang chờ trợ lý…</div>';
      return;
    }
    const toolCount = turn.tools.size;
    const allCompleted = [...turn.tools.values()].every(({ state }) => state === "Hoàn tất");
    trace.innerHTML = `<details class="tools"${turn.final ? "" : " open"}><summary>${turn.final && allCompleted ? ico("check") : ""}
      ${turn.final && allCompleted ? `Đã chạy ${toolCount} công cụ học vụ` : `Công cụ học vụ (${toolCount})`}</summary>
      <div class="steps">${[...turn.tools.values()].map(({ label, state }) =>
        `<div class="step">${state === "Đang chạy" ? '<i class="spinner"></i>' : state === "Hoàn tất" ? ico("check") : ""}
          <div>${esc(label)} <code>${esc(state)}</code></div></div>`).join("")}</div></details>`;
  }

  function accept(turn, response) {
    if (active !== turn || turn.response) return;
    clearTimeout(turn.statusTimer);
    sessionId = response.sessionId;
    const payload = advisorPayload(response);
    const fromEvent = response.payload == null && Object.keys(turn.payload).length
      ? { ...response, payload: { ...turn.payload, schemaVersion: 3, type: "eduhub.advisor.message" } }
      : payload ? { ...response, payload: { ...turn.payload, ...payload } } : response;
    turn.response = fromEvent;
    turn.text.complete(fromEvent.content, () => {
      if (active !== turn) return;
      turn.final = true;
      finish(turn.node, fromEvent);
      messages.push({ role: "USER", content: turn.question }, { role: "ASSISTANT", ...fromEvent });
      updateScenario();
      updateFollowups();
      void loadSessions();
      conclude(turn);
    });
    if (turn.stopInitiated) turn.text.flush();
  }

  function conclude(turn, outcome) {
    if (active !== turn) return;
    clearTimeout(turn.statusTimer);
    turn.text.cancel();
    if (outcome && !outcome.suppressed) toast(outcome.message || outcome.title, outcome.tone, outcome.message ? outcome.title : undefined);
    if (!turn.final) {
      turn.final = true;
      turn.node.querySelector(".prose").textContent = outcome?.tone === "info" && outcome.title === "Đã dừng lượt trả lời"
        ? "Lượt trả lời đã dừng."
        : "Lượt trả lời chưa hoàn tất.";
    }
    for (const tool of turn.tools.values()) if (tool.state === "Đang chạy") tool.state = "Đã kết thúc";
    showTrace(turn);
    active = undefined;
    setBusy(false);
    scroll();
  }

  const unknownTurn = {
    title: "Chưa xác định được kết quả lượt trả lời",
    message: "Hãy kiểm tra lịch sử hội thoại trước khi gửi lại.",
    tone: "error",
  };

  function settleTurn(turn, state, code, response) {
    if (active !== turn) return;
    if (state === "COMPLETED" && response) {
      accept(turn, response);
      return;
    }
    if (state === "FAILED") reportAdvisorDiagnostic("agentFailure", code);
    const outcome = state === "COMPLETED" ? unknownTurn : advisorTerminalOutcome(state, code);
    conclude(turn, outcome);
    if (code === 4609 && sessionId) void open(sessionId, false);
  }

  async function recover(turn, requestId) {
    if (!requestId) return false;
    const status = await request("status", { requestId });
    if (active !== turn || turn.stopping || turn.response) return true;
    if (status.clientRequestId !== turn.clientRequestId) {
      conclude(turn, {
        title: "Lượt gửi trùng đã được đối chiếu",
        message: status.state === "RUNNING" ? "Một lượt khác của bạn đang xử lý." : "Hãy xem kết quả lượt trước trong lịch sử.",
        tone: "info",
      });
      void loadSessions(0, false);
      return true;
    }
    turn.requestId = requestId;
    if (status.state === "RUNNING") {
      if (!turn.text.hasContent)
        turn.node.querySelector(".prose").textContent = "Đang xác minh trạng thái lượt trả lời…";
      clearTimeout(turn.statusTimer);
      turn.statusTimer = setTimeout(() => recover(turn, requestId).catch((error) => {
        if (active === turn && !turn.stopping)
          conclude(turn, error.suppressed ? error : unknownTurn);
      }), 2500);
    } else {
      settleTurn(turn, status.state, status.errorCode, status.response);
    }
    return true;
  }

  async function send(raw) {
    const question = raw.trim();
    if (!question || active || loading) return;
    if (question.length > 2000) {
      toast("Câu hỏi tối đa 2.000 ký tự.", "warning", "Câu hỏi quá dài");
      return;
    }
    $(".welcome")?.remove();
    userNode(question);
    const turn = {
      question, node: aiNode(), clientRequestId: advisorUuid(), sequence: 0,
      tools: new Map(), payload: {}, requestId: undefined, final: false, stopping: false,
    };
    turn.text = createAdvisorTextStream(turn.node.querySelector(".prose"), () => {
      if (!turn.tools.size) turn.node.querySelector(".trace").replaceChildren();
      scroll();
    });
    active = turn;
    setBusy(true);
    showTrace(turn);
    scroll();
    turn.stream = bridge.start("stream", { message: question, sessionId, clientRequestId: turn.clientRequestId }, ({ event, data: envelope }) => {
      if (active !== turn || turn.stopInitiated || turn.response) return;
      const data = envelope.data;
      if (!turn.requestId && event === "agent.started" && data.clientRequestId === turn.clientRequestId) turn.requestId = envelope.requestId;
      if (turn.requestId !== envelope.requestId || envelope.sequence <= turn.sequence) return;
      turn.sequence = envelope.sequence;
      if (event === "tool.started") {
        turn.tools.set(data.toolCallId, { label: data.displayMessage, state: "Đang chạy" });
        showTrace(turn);
      } else if (event === "tool.completed" || event === "tool.failed") {
        const tool = turn.tools.get(data.toolCallId);
        if (tool) {
          tool.state = event === "tool.completed" ? "Hoàn tất" : data.displayMessage || "Gặp lỗi";
          showTrace(turn);
        }
      } else if (event === "text.delta") {
        turn.text.append(data.delta);
      } else if (event === "ui.component" && data.schemaVersion === 1 && Object.hasOwn(componentFields, data.type)) {
        turn.payload[componentFields[data.type]] = data.payload;
      } else if (event === "context.updated") {
        for (const field of Object.values(componentFields))
          if (Object.hasOwn(data, field)) turn.payload[field] = data[field];
      } else if (event === "agent.completed") {
        settleTurn(turn, "COMPLETED", undefined, data);
      } else if (event === "agent.error") {
        settleTurn(turn, "FAILED", data.code);
      } else if (event === "agent.cancelled" || event === "agent.limit_reached") {
        settleTurn(turn, event === "agent.cancelled" ? "CANCELLED" : "LIMIT_REACHED");
      }
    });
    try {
      await turn.stream.promise;
      if (active !== turn || turn.stopInitiated || turn.response) return;
      if (!(await recover(turn, turn.requestId))) {
        reportAdvisorDiagnostic("stream");
        conclude(turn, unknownTurn);
      }
    } catch (error) {
      if (active !== turn || turn.stopInitiated || turn.response) return;
      if (error.suppressed) {
        conclude(turn, error);
        return;
      }
      const requestId = turn.requestId || error.requestId;
      try {
        if (requestId && await recover(turn, requestId)) return;
      } catch {
        void loadSessions(0, false);
      }
      conclude(turn, requestId || error.code === 4612 ? unknownTurn : {
        title: error.title || unknownTurn.title,
        message: error.message || unknownTurn.message,
        tone: error.tone || "error",
      });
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
    const unknownStop = { ...unknownTurn, title: "Chưa xác nhận được việc dừng lượt trả lời" };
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
    } catch (error) {
      if (error.suppressed) conclude(turn, error);
      else {
        turn.stopping = false;
        try {
          if (!(await recover(turn, turn.requestId))) conclude(turn, unknownStop);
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
    send, stop, newChat, render,
    start() {
      void loadSessions();
    },
    search() {
      historySearch.open();
    },
  };
}
