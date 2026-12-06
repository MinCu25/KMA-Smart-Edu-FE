import { $, esc, ico, modal, toast } from "./dom";
import {
  advisorFailureToast,
  closeAdvisorDialog,
  formatAdvisorScore,
  getAdvisorFailure,
} from "./feedback";
import {
  delay,
  type SimulatorApi,
  type SimulatorCourse,
  type SimulatorDraft,
  type SimulatorGrade,
  type SimulatorPreview,
  type SimulatorSnapshot,
} from "./simulator-api";
type Timer = ReturnType<typeof setTimeout> | undefined;
type RobotState = "idle" | "loading" | "done" | "error";
type SimulatorSession = {
  sessionId: string;
  snapshot: SimulatorSnapshot | null;
  draft: SimulatorDraft;
  previewVersion: number;
  analysisVersion: number;
  robotState: RobotState;
  lastTip: string | null;
  draftRevision: number;
  analyzedRevision?: number;
  previewErrorKey?: string;
  hasSpoken?: boolean;
  speechTimer?: Timer;
  speechAnimation?: Animation | null;
  tipTimer?: Timer;
  holdTimer?: Timer;
};
export function createSimulator(
  api: SimulatorApi,
  isBusy: () => boolean,
  sessionId: () => string,
) {
  const robotSvg = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22V13" stroke="#b33a52" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="10" r="5" fill="#cf6a80"/><rect x="8" y="40" width="12" height="25" rx="6" fill="#b33a52"/><rect x="80" y="40" width="12" height="25" rx="6" fill="#b33a52"/><rect x="17" y="23" width="66" height="53" rx="19" fill="#b33a52"/><rect x="23" y="30" width="54" height="37" rx="13" fill="#fff4f6"/><rect class="robot-eye" x="33" y="40" width="8" height="13" rx="4" fill="#84253c"/><rect class="robot-eye" x="59" y="40" width="8" height="13" rx="4" fill="#84253c"/><path d="M44 57q6 5 12 0" stroke="#84253c" stroke-width="2.5" fill="none" stroke-linecap="round"/><rect x="34" y="79" width="32" height="10" rx="5" fill="#cf6a80"/><path d="M79 14v10m-5-5h10" stroke="#cf6a80" stroke-width="2" stroke-linecap="round"/></svg>`;
  let sim: SimulatorSession | null = null;
  let previewTimer: Timer;
  const simDrafts = new Map<
    string,
    { snapshotId: string; draft: SimulatorDraft }
  >(); // FE draft only; per conversation, retained until tab reload. No messages.
  const midpoint = (c: SimulatorCourse) =>
    c.defaultGrade ??
    c.allowedGrades[Math.floor(c.allowedGrades.length / 2)].code;
  function simActive(v: SimulatorSession) {
    return (
      sim === v && $("#modal").open && $("#modal").classList.contains("whatif")
    );
  }
  function saveSimDraft(v: SimulatorSession) {
    if (!v.snapshot) return;
    simDrafts.set(v.sessionId, {
      snapshotId: v.snapshot.snapshotId,
      draft: { ...v.draft },
    });
  }
  const AUTO_TIP_MS = 8000,
    ANALYSIS_HOLD_MS = 120000,
    ROBOT_CHAR_MS = 16,
    MIN_THINKING_MS = 2200;
  const autoTips = [
    "Bạn cứ từ từ thử các mức điểm nhé!",
    "Đây là không gian thử nghiệm, bạn không cần lo thay đổi điểm thật.",
    "Một bước nhỏ hôm nay cũng là một bước tiến.",
    "Khi muốn tôi nhận xét bộ điểm, hãy bấm Phân tích bằng AI nhé!",
    "Tôi ở đây nếu bạn cần một góc nhìn khác.",
    "Bạn có thể thử bao nhiêu kịch bản tùy thích.",
    "Đừng quên dành thời gian nghỉ ngơi giữa những buổi học.",
    "Bạn chưa cần quyết định ngay đâu, cứ khám phá các lựa chọn trước.",
    "Sẵn sàng rồi thì gọi tôi nhé!",
    "Mỗi người có một nhịp học riêng. Hãy tìm kế hoạch phù hợp với mình.",
  ];
  function robotMode(v: SimulatorSession) {
    if (!simActive(v)) return;
    const mode = $("#robotMode"),
      changed = v.analyzedRevision !== v.draftRevision;
    mode.hidden = v.robotState === "idle";
    mode.textContent =
      v.robotState === "done"
        ? changed
          ? "Nhận xét AI · Bộ điểm cũ (đã thay đổi)"
          : "Nhận xét AI · Hiển thị 2 phút"
        : v.robotState === "loading"
          ? "Đang suy nghĩ"
          : v.robotState === "error"
            ? "Phân tích chưa thành công"
            : "";
  }
  // Typewriter rendering only: the mock API still returns a complete response.
  function cancelRobotSpeech(v: SimulatorSession) {
    clearTimeout(v.speechTimer);
    v.speechTimer = undefined;
    v.speechAnimation?.cancel();
    v.speechAnimation = null;
    const speech = document.getElementById("robotSpeech");
    if (speech) {
      speech.classList.remove("typing");
      speech.setAttribute("aria-busy", "false");
    }
  }
  function robotSay(
    v: SimulatorSession,
    text: string,
    state: RobotState = "idle",
    onComplete: () => void = () => {},
  ) {
    if (!simActive(v)) return;
    const bubble = $("#robotPanel .robot-bubble"),
      speech = $("#robotSpeech"),
      measure = $("#robotMeasure");
    const first = !v.hasSpoken,
      oldHeight = bubble.getBoundingClientRect().height;
    cancelRobotSpeech(v);
    v.hasSpoken = true;
    v.robotState = state;
    $("#robotPanel").dataset.state = state;
    robotMode(v);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Invisible layout copy reserves the final height; typing never pushes the frame down line by line.
    measure.textContent = text;
    speech.textContent = "";
    speech.scrollTop = 0;
    const newHeight = bubble.getBoundingClientRect().height;
    if (!reduced && typeof bubble.animate === "function") {
      const origin = first
        ? "translateY(9px) scale(.965)"
        : "translateY(3px) scale(.992)";
      v.speechAnimation = bubble.animate(
        [
          {
            height: `${first ? newHeight : oldHeight}px`,
            opacity: first ? 0 : 0.72,
            transform: origin,
          },
          { height: `${newHeight}px`, opacity: 1, transform: "none" },
        ],
        { duration: first ? 380 : 300, easing: "cubic-bezier(.2,.75,.25,1)" },
      );
    }
    if (reduced || state === "loading") {
      speech.textContent = text;
      onComplete();
      return;
    }
    const chars =
      typeof Intl.Segmenter === "function"
        ? [
            ...new Intl.Segmenter("vi", { granularity: "grapheme" }).segment(
              text,
            ),
          ].map((x) => x.segment)
        : Array.from(text);
    let i = 0;
    speech.classList.add("typing");
    speech.setAttribute("aria-busy", "true");
    function step() {
      if (!simActive(v)) return;
      const count = state === "done" ? 2 : 1;
      speech.textContent += chars.slice(i, i + count).join("");
      i += count;
      speech.scrollTop = speech.scrollHeight;
      if (i < chars.length) {
        v.speechTimer = setTimeout(step, ROBOT_CHAR_MS);
        return;
      }
      v.speechTimer = undefined;
      speech.classList.remove("typing");
      speech.setAttribute("aria-busy", "false");
      onComplete();
    }
    step();
  }
  function stopRobot(v: SimulatorSession | null) {
    if (!v) return;
    clearInterval(v.tipTimer);
    clearTimeout(v.holdTimer);
    cancelRobotSpeech(v);
  }
  // Ambient dialogue is independent of GPA preview and slider events.
  function nextTip(v: SimulatorSession) {
    if (!simActive(v) || v.robotState !== "idle") return;
    const choices = autoTips.filter((t) => t !== v.lastTip);
    const text = choices[Math.floor(Math.random() * choices.length)];
    v.lastTip = text;
    robotSay(v, text);
  }
  function startRobot(v: SimulatorSession) {
    stopRobot(v);
    v.robotState = "idle";
    nextTip(v);
    v.tipTimer = setInterval(() => nextTip(v), AUTO_TIP_MS);
  }
  function resumeRobot(v: SimulatorSession) {
    if (!simActive(v)) return;
    startRobot(v);
  }
  function holdRobot(
    v: SimulatorSession,
    text: string,
    state: RobotState = "done",
  ) {
    clearInterval(v.tipTimer);
    clearTimeout(v.holdTimer);
    robotSay(v, text, state, () => {
      if (simActive(v))
        v.holdTimer = setTimeout(
          () => resumeRobot(v),
          state === "done" ? ANALYSIS_HOLD_MS : 8000,
        );
    });
  }

  function previewStatus(
    text: string,
    loading = false,
    error = false,
    tone = "info",
  ) {
    const status = document.getElementById("previewStatus");
    if (!status) return;
    status.className =
      "preview-status" + (loading ? "" : " notice") + (error ? " error" : "");
    status.dataset.tone = error ? "error" : tone;
    status.setAttribute("aria-busy", String(loading));
    status.setAttribute("aria-atomic", "true");
    if (!loading) {
      status.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/>${tone === "success" ? '<path d="m8 12 3 3 5-6"/>' : '<path d="M12 11v5m0-8h.01"/>'}</svg>
      <strong>${esc(text)}</strong>`;
      return;
    }
    status.innerHTML =
      (loading ? '<i class="spinner" aria-hidden="true"></i>' : "") + esc(text);
  }
  function renderSimPreview(v: SimulatorSession, c: SimulatorPreview) {
    if (!simActive(v)) return;
    v.previewErrorKey = undefined;
    if ("snapshotRef" in c) {
      const kpis = [
        ["GPA kỳ dự kiến", formatAdvisorScore(c.semesterGpa)],
        ["GPA tích lũy dự kiến", formatAdvisorScore(c.cumulativeGpa)],
        ["Mục tiêu kỳ", formatAdvisorScore(c.semesterTargetGpa)],
      ];
      $("#sliderKpis").innerHTML = kpis
        .map(
          ([label, value]) =>
            "<div><small>" +
            esc(label) +
            "</small><strong>" +
            esc(value) +
            "</strong></div>",
        )
        .join("");
      $("#sliderKpis").classList.remove("pending");
      const status =
        c.meetsSemesterTarget == null
          ? "Chưa thể so với mục tiêu kỳ."
          : c.meetsSemesterTarget
            ? "Đạt mục tiêu kỳ trong giả định."
            : "Chưa đạt mục tiêu kỳ trong giả định.";
      const tone =
        c.meetsSemesterTarget == null
          ? "info"
          : c.meetsSemesterTarget
            ? "success"
            : "warning";
      previewStatus(status, false, false, tone);
      return;
    }
    $("#sliderKpis").innerHTML = [
      ["GPA kỳ", c.termGpa],
      ["GPA tích lũy cuối kỳ", c.cumulativeGpa],
      [`${c.remainingCredits} TC tiếp theo cần TB`, c.requiredRemainingGpa],
    ]
      .map(
        ([n, value]) =>
          `<div><small>${esc(n)}</small><strong>${esc(value)}</strong></div>`,
      )
      .join("");
    $("#sliderKpis").classList.remove("pending");
    previewStatus(
      `Mục tiêu kỳ ${c.termGoal} · ${c.meetsTermGoal ? "Đạt trong giả định" : "Chưa đạt trong giả định"}${c.remainingFeasible ? "" : " · Vượt cận GPA 4.00"}`,
      false,
      false,
      c.meetsTermGoal ? "success" : "warning",
    );
  }
  function formatSimGrade(grade: SimulatorGrade) {
    return grade.code + " · " + formatAdvisorScore(grade.points);
  }
  function renderSimRows(v: SimulatorSession) {
    if (!v.snapshot) return;
    const row = (c: SimulatorCourse) => {
      let isReal = c.status === "PUBLISHED",
        code = isReal ? c.actualGrade : v.draft[c.courseAttemptId],
        index = c.allowedGrades.findIndex((g) => g.code === code),
        g = c.allowedGrades[index];
      return `<div class="slider-row ${isReal ? "actual-row" : ""}"><div class="line"><b>${esc(c.name)}</b><span class="muted">${c.credits} TC</span><span class="spacer"></span><strong class="grade slider-value" id="sg-${c.courseAttemptId}">${esc(formatSimGrade(g))}</strong></div>${isReal ? `<div class="actual-tag">${ico("lock")} Điểm thật đã công bố · Không thể chỉnh sửa</div>` : `<div class="slider-line"><input type="range" min="0" max="${c.allowedGrades.length - 1}" step="1" value="${index}" style="--fill:${(100 * index) / Math.max(1, c.allowedGrades.length - 1)}%" data-range="${c.courseAttemptId}" aria-label="Điểm giả định ${esc(c.name)}" aria-valuetext="${esc(formatSimGrade(g))}"></div><div class="range-labels" id="labels-${c.courseAttemptId}">${c.allowedGrades.map((x, j) => `<span class="${j === index ? "selected" : ""}">${esc(x.code)}</span>`).join("")}</div>`}</div>`;
    };
    const pending = v.snapshot.courses.filter((c) => c.status === "PENDING"),
      published = v.snapshot.courses.filter((c) => c.status === "PUBLISHED");
    $("#simRows").innerHTML =
      `<div class="sim-section-title">${ico("sliders")} Môn chưa có kết quả <span class="sim-count">${pending.length} môn · Có thể điều chỉnh</span></div><div class="sim-course-grid">${pending.length ? pending.map(row).join("") : '<span class="muted">Không còn môn cần giả định.</span>'}</div>${published.length ? `<div class="sim-section-title">${ico("lock")} Môn đã công bố điểm <span class="sim-count">${published.length} môn · Chỉ đọc</span></div><div class="sim-course-grid">${published.map(row).join("")}</div>` : ""}`;
  }
  function schedulePreview(v: SimulatorSession, immediate = false) {
    clearTimeout(previewTimer);
    let version = ++v.previewVersion;
    $("#sliderKpis").classList.add("pending");
    previewStatus(
      immediate ? "Đang tính GPA…" : "Đang cập nhật giả định…",
      true,
    );
    const run = async () => {
      if (!simActive(v) || !v.snapshot || version !== v.previewVersion) return;
      try {
        const c = await api.preview(v.snapshot, { ...v.draft });
        if (simActive(v) && version === v.previewVersion)
          renderSimPreview(v, c);
      } catch (e) {
        if (simActive(v) && version === v.previewVersion) {
          handleSimulationError(v, e);
          $("#sliderKpis").classList.add("pending");
        }
      }
    };
    if (immediate) run();
    else previewTimer = setTimeout(run, 350);
  }
  function handleSimulationError(
    v: SimulatorSession,
    caught: unknown,
    analysis = false,
  ) {
    const error = getAdvisorFailure(caught);
    const key = [analysis, error.code, error.title, error.message].join("|");
    if (analysis || key !== v.previewErrorKey)
      advisorFailureToast(
        toast,
        error,
        analysis ? "Chưa thể tạo nhận xét AI" : undefined,
      );
    if (!analysis) v.previewErrorKey = key;
    if (!analysis || error.code === 4801)
      previewStatus("Chưa cập nhật được bản xem trước GPA.", false, true);
    if (error.code !== 4801) return;
    v.snapshot = null;
    $("#simReset").disabled = true;
    $("#simAnalyze").disabled = true;
    $("#simRows").replaceChildren();
    const reload = document.createElement("button");
    reload.type = "button";
    reload.className = "btn";
    reload.textContent = "Tải lại dữ liệu kỳ";
    reload.addEventListener("click", () =>
      closeAdvisorDialog($("#modal"), () => {
        void edit(true);
      }),
    );
    $("#simRows").append(reload);
  }
  function invalidateComment(v: SimulatorSession) {
    v.draftRevision++;
    if (v.robotState === "done") robotMode(v);
  }
  function onSimRange(el: HTMLInputElement) {
    const v = sim;
    if (!v || !simActive(v) || !v.snapshot) return;
    const c = v.snapshot.courses.find(
      (c) => c.courseAttemptId === el.dataset.range && c.status === "PENDING",
    );
    const g = c?.allowedGrades[+el.value];
    if (!c || !g) return;
    v.draft[c.courseAttemptId] = g.code;
    el.style.setProperty(
      "--fill",
      `${(100 * +el.value) / Math.max(1, c.allowedGrades.length - 1)}%`,
    );
    const label = formatSimGrade(g);
    el.setAttribute("aria-valuetext", label);
    $("#sg-" + c.courseAttemptId).textContent = label;
    $("#labels-" + c.courseAttemptId)
      .querySelectorAll("span")
      .forEach((x, i) => x.classList.toggle("selected", i === +el.value));
    saveSimDraft(v);
    invalidateComment(v);
    schedulePreview(v);
  }
  async function edit(reconcile = false) {
    if (!api.live && isBusy()) {
      toast("Hãy dừng phản hồi trước khi sửa giả định.");
      return;
    }
    const v: SimulatorSession = {
      sessionId: api.live ? "live-what-if" : sessionId(),
      snapshot: null,
      draft: {},
      previewVersion: 0,
      analysisVersion: 0,
      robotState: "idle",
      lastTip: null,
      draftRevision: 0,
    };
    sim = v;
    modal(
      "What-If Simulator",
      `<div class="whatif-intro"><span class="muted" id="simIntro">Đang tải snapshot học vụ…</span><span class="demo">MÔ PHỎNG · KHÔNG THAY ĐỔI ĐIỂM THẬT</span></div><div class="slider-kpis" id="sliderKpis"><div><small>GPA kỳ</small><strong>—</strong></div><div><small>GPA tích lũy cuối kỳ</small><strong>—</strong></div><div><small>${api.live ? "Mục tiêu kỳ" : "TC tiếp theo cần TB"}</small><strong>—</strong></div></div><div class="preview-status" id="previewStatus" role="status"><i class="spinner"></i> Đang tải dữ liệu học vụ…</div><div class="whatif-layout"><section><div id="simRows"></div><p class="slider-note">Chỉ chỉnh môn chưa có kết quả. Xem trước GPA dùng điểm đã công bố và các mức điểm bạn chọn.</p></section></div>`,
      `<button class="btn" id="simReset" data-act="resetSlider" disabled>Đặt lại</button><button class="btn primary" id="simAnalyze" data-act="applyEdit" disabled>${ico("spark")} Phân tích bằng AI</button>`,
    );
    $("#modal").classList.add("whatif");
    $("#robotDock").innerHTML =
      `<aside class="robot-panel" id="robotPanel" data-state="idle"><div class="robot-art">${robotSvg}</div><div class="robot-caption"><b>EduGPT</b><small>Trợ lý mô phỏng học tập</small></div><div class="robot-bubble"><div class="robot-mode" id="robotMode" hidden></div><div class="robot-speech-stack"><div id="robotMeasure" aria-hidden="true"></div><div id="robotSpeech" role="status" aria-live="polite" aria-atomic="true"></div></div></div></aside>`;
    $("#robotDock").hidden = false;
    startRobot(v);
    try {
      const snap = await api.getSnapshot();
      if (!simActive(v)) return;
      v.snapshot = snap;
      const saved = simDrafts.get(v.sessionId);
      snap.courses
        .filter((c) => c.status === "PENDING")
        .forEach((c) => {
          const old =
            saved?.snapshotId === snap.snapshotId || reconcile
              ? saved?.draft[c.courseAttemptId]
              : null;
          v.draft[c.courseAttemptId] =
            old && c.allowedGrades.some((g) => g.code === old)
              ? old
              : midpoint(c);
        });
      saveSimDraft(v);
      $("#simIntro").textContent =
        `${snap.semesterName ? snap.semesterName + " · " : ""}${snap.courses.length} học phần · ${snap.courses.reduce((a, c) => a + c.credits, 0)} TC · ${snap.courses.filter((c) => c.status === "PUBLISHED").length} đã có điểm thật`;
      renderSimRows(v);
      $("#simReset").disabled = false;
      $("#simAnalyze").disabled = !snap.courses.length;
      if (reconcile)
        toast(
          "Hãy đối chiếu các giả định với dữ liệu vừa tải.",
          "info",
          "Đã tải lại dữ liệu kỳ",
        );
      schedulePreview(v, true);
    } catch (e) {
      if (simActive(v)) {
        advisorFailureToast(toast, e, "Chưa thể tải dữ liệu mô phỏng GPA");
        previewStatus("Chưa tải được dữ liệu kỳ.", false, true);
      }
    }
  }
  function resetSimulator() {
    const v = sim;
    if (!v || !simActive(v) || !v.snapshot) return;
    v.snapshot.courses
      .filter((c) => c.status === "PENDING")
      .forEach((c) => (v.draft[c.courseAttemptId] = midpoint(c)));
    saveSimDraft(v);
    renderSimRows(v);
    invalidateComment(v);
    schedulePreview(v);
  }
  async function analyzeSimulator() {
    const v = sim;
    if (!v || !simActive(v) || !v.snapshot || $("#simAnalyze").disabled) return;
    const version = ++v.analysisVersion;
    clearInterval(v.tipTimer);
    clearTimeout(v.holdTimer);
    v.analyzedRevision = v.draftRevision;
    $("#simAnalyze").disabled = true;
    $("#simAnalyze").innerHTML = '<i class="spinner"></i> Đang phân tích…';
    robotSay(
      v,
      "Đợi tôi suy nghĩ một chút nhé! Tôi đang xem xét bộ điểm bạn chọn. Có thể sẽ mất một lúc.",
      "loading",
    );
    try {
      const [response] = await Promise.all([
        api.analyze(v.snapshot, { ...v.draft }),
        delay(MIN_THINKING_MS),
      ]);
      if (!simActive(v) || version !== v.analysisVersion) return;
      if (api.live && v.analyzedRevision === v.draftRevision)
        renderSimPreview(v, response.preview);
      holdRobot(v, response.comment, "done");
    } catch (e) {
      if (simActive(v) && version === v.analysisVersion) {
        handleSimulationError(v, e, true);
        holdRobot(v, "Chưa có nhận xét cho giả định này.", "idle");
      }
    } finally {
      if (simActive(v) && version === v.analysisVersion) {
        $("#simAnalyze").disabled = !v.snapshot || !v.snapshot.courses.length;
        $("#simAnalyze").innerHTML = ico("spark") + " Phân tích bằng AI";
      }
    }
  }
  $("#modal").addEventListener("close", () => {
    if ($("#modal").open) return;
    clearTimeout(previewTimer);
    stopRobot(sim);
    sim = null;
    $("#robotDock").hidden = true;
    $("#robotDock").innerHTML = "";
    $("#modal").classList.remove("whatif");
  });
  return {
    edit,
    reset: resetSimulator,
    analyze: analyzeSimulator,
    onRange: onSimRange,
    forgetDraft: (id: string) => simDrafts.delete(id),
  };
}
