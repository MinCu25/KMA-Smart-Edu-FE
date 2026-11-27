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
      entry.finish({ message: "Không thể hiển thị dữ liệu trả về từ trợ lý." });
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
        entry.finish({ message: "Yêu cầu trợ lý quá thời gian chờ." });
        window.parent.postMessage({ type: "eduhub:advisor-abort", id }, origin);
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

function renderAdvisorHistory(list, rows, { ico, activeId, searching, pending, open, pin, manage }) {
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
      empty.textContent = searching ? "Không có kết quả" : pinned ? "Chưa ghim hội thoại" : "Chưa có hội thoại";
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
      if (row.id === activeId) title.setAttribute("aria-current", "true");
      title.addEventListener("click", () => open(row.id));

      const pinLabel = row.pinned ? "Bỏ ghim" : "Ghim";
      const pinButton = historyAction("pin" + (row.pinned ? " on" : ""), pinLabel, ico("pin"));
      pinButton.setAttribute("aria-label", pinLabel + " " + row.title);
      pinButton.addEventListener("click", () => {
        pin(row);
        list.querySelector(`[data-history-id="${CSS.escape(row.id)}"] .pin`)?.focus({ preventScroll: true });
      });
      const more = historyAction("history-manage", "Tùy chọn hội thoại", ico("more"));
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

function manageAdvisorHistory(title, { modal, local = false, onRename, onDelete, onRestoreFocus }) {
  modal("Tùy chọn hội thoại",
    `<form id="historyRenameForm" class="history-rename-form">
      <label for="historyRename">Tên hội thoại</label>
      <input id="historyRename" name="title" type="text" maxlength="120" required>
    </form>`,
    `<button type="button" class="btn history-delete">Xóa hội thoại</button>
      <button type="submit" class="btn primary" form="historyRenameForm">Lưu tên</button>`);
  const dialog = document.getElementById("modal");
  const input = dialog.querySelector("#historyRename");
  input.value = title;
  input.focus();
  input.select();
  input.addEventListener("input", () => input.setCustomValidity(""));
  input.form.addEventListener("submit", (event) => {
    event.preventDefault();
    const next = input.value.trim();
    if (!next) {
      input.setCustomValidity("Nhập tên hội thoại.");
      input.reportValidity();
      return;
    }
    dialog.close();
    onRename(next);
    onRestoreFocus();
  });
  dialog.querySelector(".history-delete").addEventListener("click", () => {
    modal("Xóa hội thoại",
      `<p>Bạn muốn xóa <strong class="history-delete-title"></strong> khỏi lịch sử trên trình duyệt này?</p>
        ${local ? '<p class="muted">Cuộc hội thoại vẫn được lưu trên máy chủ.</p>' : ""}`,
      '<button type="button" class="btn" data-act="close">Hủy</button><button type="button" class="btn primary history-delete-confirm">Xóa hội thoại</button>');
    dialog.querySelector(".history-delete-title").textContent = title;
    dialog.querySelector('[data-act="close"].btn').focus();
    dialog.querySelector(".history-delete-confirm").addEventListener("click", () => {
      dialog.close();
      onDelete();
      onRestoreFocus();
    });
  });
}

function readAdvisorHistoryPreferences(key) {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(key)) ?? {}));
  } catch {
    return null;
  }
}

function createLiveAdvisor({ bridge, $, esc, ico, normalize, modal, toast, welcome, userNode, aiNode, setBusy, scroll, onOpen }) {
  const request = bridge.request;
  let sessionId;
  let messages = [];
  let active;
  let selectedVersion = 0;
  let loading = false;
  let listVersion = 0;
  let searchTimer;
  let historyKey;
  let preferences = new Map();
  let sessions = new Map();
  let historyPage = 0;
  let historyLast = true;
  let historyQuery = "";
  let historyError;
  let historyLoading = false;

  const number = (value, digits = 2) => typeof value === "number" ? value.toFixed(digits) : "—";
  const subject = (value) => value ? [value.subjectCode, value.subjectName].filter(Boolean).join(" · ") : "";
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
        <td>${number(row.grade4)}</td></tr>`).join("")}</tbody></table></div>` : "";
    const kpis = preview ? `<div class="result-kpis">${[
      ["GPA học kỳ", preview.semesterGpa],
      ["GPA tích lũy cuối kỳ", preview.cumulativeGpa],
      ["Mục tiêu học kỳ", preview.semesterTargetGpa],
    ].map(([title, value]) => `<div><small>${esc(title)}</small><strong>${number(value)}</strong></div>`).join("")}</div>` : "";
    const restrictions = table(["Điều kiện", "Mức điểm", "Trạng thái"],
      [[goal.conditions, "Đã áp dụng"], [goal.pendingConditions, "Cần xác nhận"]].flatMap(([items, status]) =>
        (items ?? []).map((item) => [item.courseReference || snapshot?.courses?.find((row) => row.enrollmentId === item.enrollmentId)?.subjectCode || "Học phần",
          [comparison[item.comparison], item.gradeLetter].filter(Boolean).join(" "), status])));
    const upper = goal.maximumPossibleSemesterGpa == null ? "" :
      `<p>GPA kỳ tối đa theo điều kiện: ${number(goal.maximumPossibleSemesterGpa)}</p>`;
    const notes = [goal.optimal === false && preview && "Đã tìm được phương án đáp ứng, chưa chứng minh tối ưu.",
      preview?.scopeNotice].filter(Boolean);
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
      ${result.scopeNotice ? `<p>${esc(result.scopeNotice)}</p>` : ""}</div>`);
  }

  function examCard(exam) {
    const result = exam.minimumExamScore == null
      ? exam.maximumCourseScore10 == null ? "" : `<p>Tổng kết cao nhất: ${number(exam.maximumCourseScore10)}</p>`
      : `<p><strong>Điểm thi tối thiểu: ${number(exam.minimumExamScore, 3)}</strong>
          ${exam.minimumExamScoreTwoDecimals == null ? "" : `· Nhập hai chữ số: ${number(exam.minimumExamScoreTwoDecimals)}`}</p>`;
    return resultCard("Điểm thi tối thiểu", "calc", `<div class="result-body"><p>${esc(exam.message)}</p>${result}
      ${table(["TP1", "TP2", "Điểm quá trình", "Điểm chữ mục tiêu"], [[
        number(exam.componentScore1, 3), number(exam.componentScore2, 3), number(exam.processScore, 1), exam.targetGradeLetter ?? "—",
      ]])}</div>`);
  }

  function profileCard(profile) {
    return card("Hồ sơ học vụ", table(["GPA kỳ", "GPA tích lũy", "Tín chỉ tích lũy", "Mục tiêu kỳ"], [[
      number(profile.currentSemesterGpa), number(profile.cumulativeGpa),
      profile.accumulatedCredits ?? "—", number(profile.semesterTargetGpa),
    ]]));
  }

  function advisorPayload(row) {
    const payload = row.payload;
    if (payload?.type === "eduhub.advisor.message" && [1, 2].includes(payload.schemaVersion)) return payload;
  }

  function artifacts(row, payload) {
    const content = payload ? [
      payload.gpaGoal && gpaCard(payload.gpaGoal),
      payload.prerequisiteImpact && prerequisiteCard(payload.prerequisiteImpact),
      payload.examScore && examCard(payload.examScore),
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
        <div class="line"><span>GPA kỳ dự kiến</span><b>${number(goal.preview.semesterGpa)}</b></div>
        <div class="line"><span>GPA tích lũy cuối kỳ</span><b>${number(goal.preview.cumulativeGpa)}</b></div>
        <div class="line"><span>Mục tiêu kỳ</span><b>${number(goal.preview.semesterTargetGpa)}</b></div>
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
    const rows = new Map();
    const query = normalize(historyQuery);
    for (const [id, session] of sessions) {
      const preference = preferences.get(id);
      if (preference?.hidden) continue;
      const title = preference?.name || session.title || "Cuộc trò chuyện";
      if (preference?.name && !normalize(title).includes(query)) continue;
      rows.set(id, { id, title, pinned: preference?.pinned === true });
    }
    // Keep pinned sessions and renamed matches available across server pages.
    for (const [id, preference] of preferences) {
      const title = preference?.name || preference?.originalTitle;
      if (preference?.hidden || rows.has(id) || !title || !normalize(title).includes(query)) continue;
      if (preference.pinned || (query && preference.name)) {
        rows.set(id, { id, title, pinned: preference.pinned === true });
      }
    }
    renderAdvisorHistory(list, [...rows.values()], {
      ico, activeId: sessionId, searching: Boolean(query), pending: historyLoading || Boolean(historyError), open,
      pin: (row) => {
        savePreference(row, { pinned: !row.pinned },
          row.pinned ? "Đã bỏ ghim trên trình duyệt này." : "Đã ghim trên trình duyệt này.");
      },
      manage,
    });
    if (historyLoading || historyError) {
      const note = document.createElement("p");
      note.className = "empty";
      note.setAttribute("role", "status");
      note.textContent = historyLoading ? "Đang tải lịch sử…" : historyError;
      list.append(note);
    }
    if (!historyLoading && (historyError || !historyLast)) {
      const nextPage = historyError ? historyPage : historyPage + 1;
      const more = document.createElement("button");
      more.type = "button";
      more.className = "btn live-advisor-more";
      more.textContent = historyError ? "Tải lại lịch sử" : "Xem thêm";
      more.addEventListener("click", () => void loadSessions(nextPage));
      list.append(more);
    }
  }

  function savePreference(row, patch, message) {
    if (historyKey) preferences = readAdvisorHistoryPreferences(historyKey) ?? preferences;
    const previous = preferences.get(row.id);
    const next = { ...previous, ...patch };
    if (next.hidden) {
      preferences.set(row.id, { hidden: true });
    } else if (next.name || next.pinned) {
      next.originalTitle = sessions.get(row.id)?.title || previous?.originalTitle || row.title;
      preferences.set(row.id, next);
    } else {
      preferences.delete(row.id);
    }
    try {
      if (historyKey) localStorage.setItem(historyKey, JSON.stringify(Object.fromEntries(preferences)));
      toast(message, "success");
    } catch {
      toast("Trình duyệt chỉ lưu được thay đổi trong tab hiện tại.", "warning");
    }
    renderHistory();
  }

  function manage(row) {
    if (active || loading) {
      toast("Hãy chờ hội thoại hiện tại tải hoặc trả lời xong.");
      return;
    }
    manageAdvisorHistory(row.title, {
      modal, local: true,
      onRename(title) {
        savePreference(row, { name: title }, "Đã đổi tên trên trình duyệt này.");
      },
      onDelete() {
        if (sessionId === row.id) newChat();
        savePreference(row, { hidden: true }, "Đã xóa khỏi lịch sử trên trình duyệt này.");
      },
      onRestoreFocus: () => focusHistoryAction(row.id, ".history-manage"),
    });
  }

  async function loadSessions(page = 0) {
    const version = ++listVersion;
    if (page === 0) sessions = new Map();
    historyPage = page;
    historyQuery = $("#search").value.trim();
    historyLoading = true;
    historyError = undefined;
    renderHistory();
    try {
      const result = await request("sessions", { page, keyword: historyQuery });
      if (version !== listVersion) return;
      for (const row of result.content ?? []) sessions.set(row.sessionId, row);
      historyLast = result.last;
    } catch (error) {
      if (version !== listVersion) return;
      historyError = error.message;
    } finally {
      if (version === listVersion) {
        historyLoading = false;
        renderHistory();
      }
    }
  }

  async function open(id) {
    if (active) {
      toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
      return;
    }
    const version = ++selectedVersion;
    loading = true;
    $("#thread").textContent = "Đang tải hội thoại…";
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
      showNotice(error.message);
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

  function showNotice(text) {
    toast(text, "error");
    const note = document.createElement("p");
    note.className = "live-advisor-notice";
    note.setAttribute("role", "status");
    note.textContent = text;
    $("#thread").append(note);
    scroll();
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
    turn.final = true;
    sessionId = response.sessionId;
    const fromEvent = response.payload == null && Object.keys(turn.payload).length
      ? { ...response, payload: { ...turn.payload, schemaVersion: 2, type: "eduhub.advisor.message" } }
      : response;
    finish(turn.node, fromEvent);
    messages.push({ role: "USER", content: turn.question }, { role: "ASSISTANT", ...fromEvent });
    updateScenario();
    updateFollowups();
    void loadSessions();
  }

  function conclude(turn, notice = "", tone) {
    if (active !== turn) return;
    if (notice && tone) toast(notice, tone);
    if (!turn.final) {
      turn.final = true;
      turn.node.querySelector(".prose").textContent = notice || "Lượt trả lời đã dừng.";
    }
    for (const tool of turn.tools.values()) if (tool.state === "Đang chạy") tool.state = "Đã kết thúc";
    showTrace(turn);
    active = undefined;
    setBusy(false);
    scroll();
  }

  async function recover(turn, requestId) {
    if (!requestId) return false;
    const status = await request("status", { requestId });
    if (active !== turn || turn.stopping) return true;
    if (status.clientRequestId !== turn.clientRequestId) {
      conclude(turn, status.state === "RUNNING" ? "Một lượt khác của bạn đang chạy." : "Lượt trước đã kết thúc. Hãy kiểm tra lịch sử.");
      void loadSessions();
      return true;
    }
    if (status.state === "COMPLETED" && status.response) {
      accept(turn, status.response);
      conclude(turn);
      return true;
    }
    if (status.state === "CANCELLED") {
      conclude(turn, "Lượt trả lời đã dừng.");
      return true;
    }
    return false;
  }

  async function send(raw) {
    const question = raw.trim();
    if (!question || active || loading) return;
    if (question.length > 2000) {
      showNotice("Câu hỏi tối đa 2.000 ký tự.");
      return;
    }
    $(".welcome")?.remove();
    userNode(question);
    const turn = {
      question, node: aiNode(), clientRequestId: advisorUuid(), sequence: 0,
      tools: new Map(), payload: {}, requestId: undefined, final: false, stopping: false,
    };
    active = turn;
    setBusy(true);
    showTrace(turn);
    scroll();
    const componentFields = {
      academic_profile: "academicProfile", gpa_goal: "gpaGoal",
      prerequisite_impact: "prerequisiteImpact", exam_score: "examScore",
    };
    turn.stream = bridge.start("stream", { message: question, sessionId, clientRequestId: turn.clientRequestId }, ({ event, data: envelope }) => {
      if (active !== turn || turn.stopping) return;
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
        turn.node.querySelector(".prose").append(document.createTextNode(data.delta));
        scroll();
      } else if (event === "ui.component" && data.schemaVersion === 1 && Object.hasOwn(componentFields, data.type)) {
        turn.payload[componentFields[data.type]] = data.payload;
      } else if (event === "agent.completed") {
        accept(turn, data);
        conclude(turn);
      } else if (event === "agent.error") {
        conclude(turn, data.message || "Trợ lý chưa thể hoàn tất câu trả lời.", "error");
        if (data.code === 4609 && sessionId) void open(sessionId);
      } else if (event === "agent.cancelled" || event === "agent.limit_reached") {
        conclude(turn, event === "agent.cancelled" ? "Lượt trả lời đã dừng." : "Lượt trả lời đã chạm giới hạn xử lý.", event === "agent.limit_reached" ? "warning" : undefined);
      }
    });
    try {
      await turn.stream.promise;
      if (active === turn && !turn.stopping && !(await recover(turn, turn.requestId)))
        conclude(turn, "Kết nối trả lời đã ngắt. Kiểm tra lịch sử trước khi gửi lại.", "error");
    } catch (error) {
      if (active !== turn || turn.stopping) return;
      try {
        if (await recover(turn, turn.requestId || error.requestId)) return;
      } catch {
        void loadSessions();
      }
      const wait = Number(error.retryAfter);
      conclude(turn, wait > 0 ? `${error.message} Hãy thử lại sau ${wait} giây.` : error.message, "error");
    }
  }

  async function stop() {
    const turn = active;
    if (!turn || turn.stopping) return;
    turn.stopping = true;
    try {
      if (turn.requestId) {
        const status = await request("cancel", { requestId: turn.requestId });
        if (status.state === "COMPLETED" && status.response) accept(turn, status.response);
        conclude(turn, status.state === "CANCELLED" ? "Đã dừng trả lời." : "Lượt trả lời đã kết thúc.");
      } else {
        conclude(turn, "Đã đóng kết nối trước khi nhận mã lượt trả lời.");
      }
    } catch (error) {
      conclude(turn, "Chưa xác nhận được việc dừng. " + error.message, "error");
      void loadSessions();
    } finally {
      turn.stream?.abort();
    }
  }

  return {
    send, stop, newChat, render,
    start(accountId) {
      historyKey = `eduhub:advisor-history:v1:${accountId}`;
      preferences = readAdvisorHistoryPreferences(historyKey) ?? new Map();
      void loadSessions();
    },
    search() {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => void loadSessions(), 250);
    },
  };
}
