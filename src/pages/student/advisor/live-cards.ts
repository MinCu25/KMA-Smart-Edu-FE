import type {
  AcademicProgressResponse,
  AdvisorAcademicProfileResponse,
  AdvisorMessagePayloadResponse,
  ChatResponse,
  CitationResponse,
  GpaGoalResponse,
  GraduationGoalResponse,
  MinimumExamScoreResponse,
  PrerequisiteDependencyImpactResponse,
  PrerequisiteImpactResponse,
} from "../../../../docs/fe-api-contract";

import { esc, ico, renderStatusBadge, requireElement } from "./dom";

import { formatAdvisorScore } from "./feedback";

import { createAdvisorStreamingDots, renderAdvisorText } from "./response";

export type AdvisorAnswer = {
  content: string;
  payload?: Partial<AdvisorMessagePayloadResponse> | null;
  citations?: ChatResponse["citations"];
};

const subject = (
  value:
    | { subjectCode: string | null; subjectName: string | null }
    | null
    | undefined,
) =>
  value
    ? [value.subjectCode, value.subjectName].filter(Boolean).join(" · ")
    : "";
const label = {
  SATISFIED: "Đáp ứng",
  BLOCKED: "Bị chặn",
  INSUFFICIENT_DATA: "Thiếu dữ liệu",
};
const comparison = {
  EXACT: "đúng",
  AT_MOST: "tối đa",
  AT_LEAST: "ít nhất",
  REMOVE: "bỏ điều kiện",
  UNSPECIFIED: "chưa rõ",
};

function table(headers: string[], rows: (string | number | null)[][]) {
  if (!rows.length) return "";
  return `<div class="live-advisor-table"><table><thead><tr>${headers.map((item) => `<th scope="col">${esc(item)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((item) => `<td>${esc(item)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function card(title: string, content: string) {
  return `<section class="live-advisor-card"><h3>${esc(title)}</h3>${content}</section>`;
}

function resultCard(title: string, icon: string, content: string, badge = "") {
  return `<section class="result live-advisor-result">
    <div class="result-head">${ico(icon)} ${esc(title)}${badge ? '<span class="spacer"></span>' + badge : ""}</div>
    ${content}</section>`;
}

function metrics(items: [string, string | number][]) {
  return `<div class="result-kpis">${items
    .map(
      ([title, value]) => `
    <div><small>${esc(title)}</small><strong>${esc(value)}</strong></div>`,
    )
    .join("")}</div>`;
}

function goalStatus(goal: GpaGoalResponse) {
  if (goal.preview?.meetsSemesterTarget === true) return "Đạt mục tiêu kỳ";
  if (goal.preview?.meetsSemesterTarget === false)
    return "Chưa đạt mục tiêu kỳ";
  return (
    {
      TARGET_NOT_SET: "Chưa đặt mục tiêu kỳ",
      NO_COURSES: "Chưa có học phần",
      INFEASIBLE: "Không thể đạt theo điều kiện",
      SEARCH_LIMIT_REACHED: "Chưa tìm được phương án",
      NEEDS_CLARIFICATION: "Cần xác nhận điều kiện",
      SOLVED: "",
    }[goal.status] ?? ""
  );
}

export function goalBadge(goal: GpaGoalResponse) {
  const status = goalStatus(goal);
  return status
    ? renderStatusBadge(status, goal.preview?.meetsSemesterTarget === true ? "success" : "warning")
    : "";
}

function gpaCard(goal: GpaGoalResponse) {
  const { preview, snapshot } = goal;
  const grades = preview?.courses?.length
    ? `<div class="live-advisor-table"><table>
    <thead><tr><th scope="col">Học phần</th><th scope="col">TC</th><th scope="col">Điểm chữ</th><th scope="col">Hệ 4</th></tr></thead>
    <tbody>${preview.courses
      .map(
        (row) => `<tr>
      <td>${esc([row.subjectCode, row.subjectName].filter(Boolean).join(" · "))}
        <small class="muted live-grade-origin">${row.hasPublishedGrade ? "Đã công bố" : "Giả định"}</small>
      </td><td>${esc(row.credits)}</td>
      <td><span class="grade${row.grade4 === 0 ? " bad" : row.grade4 >= 3.5 ? " good" : ""}">${esc(row.gradeLetters?.join("/") || "—")}</span></td>
      <td>${formatAdvisorScore(row.grade4)}</td></tr>`,
      )
      .join("")}</tbody></table></div>`
    : "";
  const kpis = preview
    ? metrics([
        ["GPA học kỳ", formatAdvisorScore(preview.semesterGpa)],
        ["GPA tích lũy cuối kỳ", formatAdvisorScore(preview.cumulativeGpa)],
        ["Mục tiêu học kỳ", formatAdvisorScore(preview.semesterTargetGpa)],
      ])
    : "";
  const restrictions = table(
    ["Điều kiện", "Mức điểm", "Trạng thái"],
    [
      [goal.conditions, "Đã áp dụng"] as const,
      [goal.pendingConditions, "Cần xác nhận"] as const,
    ].flatMap(([items, status]) =>
      (items ?? []).map((item) => [
        item.courseReference ||
          snapshot?.courses?.find(
            (row) => row.enrollmentId === item.enrollmentId,
          )?.subjectCode ||
          "Học phần",
        [comparison[item.comparison], item.gradeLetter]
          .filter(Boolean)
          .join(" "),
        status,
      ]),
    ),
  );
  const upper =
    goal.maximumPossibleSemesterGpa == null
      ? ""
      : `<p>GPA kỳ tối đa theo điều kiện: ${formatAdvisorScore(goal.maximumPossibleSemesterGpa)}</p>`;
  const notes = [
    goal.optimal === false &&
      preview &&
      "Đã tìm được phương án đáp ứng, chưa chứng minh tối ưu.",
  ].filter(Boolean);
  return (
    resultCard(
      "Kịch bản học tập",
      "book",
      `
    ${snapshot?.semester?.semesterName ? `<p class="live-result-context muted">${esc(snapshot.semester.semesterName)}</p>` : ""}
    ${!preview && goal.message ? `<p class="live-result-context">${esc(goal.message)}</p>` : ""}
    ${grades}${kpis}
    ${
      restrictions || upper || notes.length
        ? `<details class="live-result-details"><summary>Điều kiện và phạm vi tính</summary>
      ${restrictions}${upper}${notes.map((note) => `<p>${esc(note)}</p>`).join("")}</details>`
        : ""
    }
  `,
      goalBadge(goal),
    ) +
    `<div class="actions">
    ${goal.status === "TARGET_NOT_SET" ? `<button type="button" class="btn" data-act="openStudentProfile">Đặt mục tiêu học kỳ</button>` : ""}
    ${preview ? `<button type="button" class="btn" data-draft="Hãy tính lại phương án GPA kỳ này với điều kiện sau: ">${ico("target")} Đổi điều kiện</button>` : ""}
    <button type="button" class="btn" data-act="edit">${ico("sliders")} Mở What-If</button>
  </div>`
  );
}

function prerequisiteCard(result: PrerequisiteImpactResponse) {
  const effects = (rows: PrerequisiteDependencyImpactResponse[]) =>
    rows
      .map((impact) => {
        const path = impact.path?.map(subject).filter(Boolean).join(" → ");
        return `${label[impact.status] || "Ảnh hưởng"}: ${path || subject(impact.subject)}`;
      })
      .join("; ") || "—";
  const rows = (result.courses ?? []).map((row) => [
    subject(row.subject),
    [
      label[row.prerequisiteStatus],
      ...(row.prerequisites ?? []).map(
        ({ subject: course, passedBeforeSemester }) =>
          `${subject(course)} (${passedBeforeSemester === true ? "đã đạt" : passedBeforeSemester === false ? "chưa đạt" : "chưa đủ dữ liệu"})`,
      ),
    ]
      .filter(Boolean)
      .join(" · "),
    row.failureAssumptionApplicable
      ? effects(row.directImpacts ?? [])
      : "Đã có kết quả đạt",
    row.failureAssumptionApplicable ? effects(row.indirectImpacts ?? []) : "—",
  ]);
  return resultCard(
    "Phân tích tiên quyết",
    "network",
    `<div class="result-body"><p>${esc(result.message)}</p>
    ${table(["Học phần", "Đầu vào", "Ảnh hưởng trực tiếp", "Ảnh hưởng gián tiếp"], rows)}
    </div>`,
  );
}

function examCard(exam: MinimumExamScoreResponse) {
  const courseResult = (score: number | null, letter: string | null) =>
    [formatAdvisorScore(score), letter].filter(Boolean).join(" · ");
  const result =
    exam.minimumExamScore == null
      ? exam.maximumCourseScore10 == null
        ? ""
        : `<p>Tổng kết cao nhất: ${esc(courseResult(exam.maximumCourseScore10, exam.maximumGradeLetter))}</p>`
      : `<p><strong>Điểm thi tối thiểu: ${formatAdvisorScore(exam.minimumExamScore)}</strong>
        ${exam.minimumExamScoreTwoDecimals == null ? "" : `· Nhập hai chữ số: ${formatAdvisorScore(exam.minimumExamScoreTwoDecimals)}`}</p>
      ${exam.achievedCourseScore10 == null ? "" : `<p>Tổng kết tại mức thi này: ${esc(courseResult(exam.achievedCourseScore10, exam.achievedGradeLetter))}</p>`}`;
  return resultCard(
    "Điểm thi tối thiểu",
    "calc",
    `<div class="result-body"><p>${esc(exam.message)}</p>${result}
    ${table(
      [
        "TP1",
        "TP2",
        "Điểm quá trình",
        "Điểm chữ mục tiêu",
        "Ngưỡng tổng kết hệ 10",
      ],
      [
        [
          formatAdvisorScore(exam.componentScore1),
          formatAdvisorScore(exam.componentScore2),
          formatAdvisorScore(exam.processScore),
          exam.targetGradeLetter ?? "—",
          formatAdvisorScore(exam.targetMinimumScore10),
        ],
      ],
    )}</div>`,
  );
}

function profileCard(profile: AdvisorAcademicProfileResponse) {
  return card(
    "Hồ sơ học vụ",
    table(
      ["GPA kỳ", "GPA tích lũy", "Tín chỉ tích lũy", "Mục tiêu kỳ"],
      [
        [
          formatAdvisorScore(profile.currentSemesterGpa),
          formatAdvisorScore(profile.cumulativeGpa),
          profile.accumulatedCredits ?? "—",
          formatAdvisorScore(profile.semesterTargetGpa),
        ],
      ],
    ),
  );
}

function academicProgressCard(progress: AcademicProgressResponse) {
  const change = progress.completedSemesterGpaChange;
  const semesters = table(
    ["Học kỳ", "Kết quả", "Số môn đã có điểm", "Tín chỉ có điểm", "GPA học kỳ"],
    (progress.semesters ?? []).map((row) => [
      row.semesterName || row.startDate,
      !row.ended
        ? "Đang học"
        : row.resultsComplete
          ? "Đã đủ điểm"
          : "Còn thiếu điểm",
      `${row.gradedCourseCount} / ${row.courseCount}`,
      `${row.gradedCredits} / ${row.registeredCredits}`,
      formatAdvisorScore(row.semesterGpa),
    ]),
  );
  const failed = table(
    ["Học phần", "Tín chỉ"],
    (progress.latestFailedCourses ?? []).map((row) => [
      subject(row),
      row.credits,
    ]),
  );
  return resultCard(
    "Diễn biến học tập",
    "book",
    `
    ${metrics([
      ["GPA tích lũy", formatAdvisorScore(progress.cumulativeGpa)],
      [
        "Tín chỉ tích lũy",
        `${progress.accumulatedCredits ?? "—"} / ${progress.requiredGraduationCredits ?? "—"}`,
      ],
      [
        "Thay đổi GPA giữa hai kỳ đã đủ điểm",
        `${(change ?? 0) > 0 ? "+" : ""}${formatAdvisorScore(change)}`,
      ],
    ])}
    <div class="result-body">
      <p>Tín chỉ còn thiếu so với ngưỡng tốt nghiệp: <strong>${esc(progress.creditsToRequirement ?? "—")}</strong>
        · Số môn có nhiều lượt học ghi nhận được: <strong>${esc(progress.observedRetakenSubjectCount ?? "—")}</strong></p>
      <h4>Kết quả theo học kỳ</h4>
      ${semesters || "<p>Chưa có kết quả học kỳ trong phạm vi dữ liệu.</p>"}
      ${
        failed
          ? `<details class="live-result-details">
        <summary>Học phần chưa đạt${progress.historyComplete ? "" : " đã ghi nhận"}${progress.latestFailedCredits == null ? "" : ` · ${esc(progress.latestFailedCredits)} tín chỉ`}</summary>
        ${failed}</details>`
          : ""
      }
    </div>`,
    progress.historyComplete
      ? renderStatusBadge("Đủ lịch sử", "success")
      : renderStatusBadge("Lịch sử chưa đầy đủ", "warning"),
  );
}

function graduationGoalCard(goal: GraduationGoalResponse) {
  const statuses = {
    ANALYZED: "Đã phân tích",
    UNREACHABLE: "Chưa thể đạt theo kế hoạch",
    TARGET_NOT_SET: "Chưa đặt mục tiêu",
    NEEDS_CLARIFICATION: "Cần xác nhận môn tự chọn",
    DATA_INCOMPLETE: "Dữ liệu chưa đầy đủ",
  };
  const status = statuses[goal.status];
  const remaining = table(
    ["Học phần", "Nhóm", "Tín chỉ", "Lượt học"],
    (goal.remainingCourses ?? []).map((row) => [
      subject(row),
      row.subjectType === "ELECTIVE" ? "Tự chọn" : "Bắt buộc",
      row.credits,
      row.replacedEnrollmentId != null
        ? `Học lại · thay điểm ${formatAdvisorScore(row.replacedGrade4)} hệ 4`
        : row.registeredEnrollmentId != null
          ? "Đã đăng ký"
          : "Dự kiến",
    ]),
  );
  const electives = table(
    ["Học phần tự chọn", "Tín chỉ"],
    (goal.availableElectiveCourses ?? []).map((row) => [
      subject(row),
      row.credits,
    ]),
  );
  const selected = goal.electiveCourseReferences ?? [];
  const pending = goal.pendingElectiveCourseReferences ?? [];

  return resultCard(
    "Phân tích mục tiêu tốt nghiệp",
    "target",
    `
    ${metrics([
      ["GPA mục tiêu", formatAdvisorScore(goal.targetGpa)],
      [
        "Trung bình hệ 4 cần đạt",
        formatAdvisorScore(goal.requiredAverageGrade4),
      ],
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
    status
      ? renderStatusBadge(status, goal.status === "ANALYZED" ? "success" : "warning")
      : "",
  );
}

export function advisorPayload(row: AdvisorAnswer) {
  const payload = row.payload;
  if (
    payload?.type === "eduhub.advisor.message" &&
    [1, 2, 3].includes(payload.schemaVersion ?? 0)
  )
    return payload;
}

function academicArtifacts(payload: AdvisorAnswer["payload"]) {
  return payload
    ? [
        payload.gpaGoal && gpaCard(payload.gpaGoal),
        payload.prerequisiteImpact &&
          prerequisiteCard(payload.prerequisiteImpact),
        payload.examScore && examCard(payload.examScore),
        payload.academicProgress &&
          academicProgressCard(payload.academicProgress),
        payload.graduationGoal && graduationGoalCard(payload.graduationGoal),
        payload.academicProfile &&
          !payload.gpaGoal &&
          profileCard(payload.academicProfile),
      ]
        .filter(Boolean)
        .join("")
    : "";
}

function citationTitle(citation: CitationResponse) {
  return [
    citation.referenceCode && `[${citation.referenceCode}]`,
    citation.sourceTitle,
    citation.pageNumber != null && `Trang ${citation.pageNumber}`,
    !citation.sourceAvailable && "Nguồn không còn khả dụng",
  ].filter(Boolean).join(" · ");
}

function citationSnippet(citation: CitationResponse) {
  return citation.sourceAvailable && citation.snippet
    ? `<p>${esc(citation.snippet)}</p>`
    : "";
}

function historySources(citations: CitationResponse[] = []) {
  return citations
    .map(
      (citation) => `<details class="source"><summary>${esc(citationTitle(citation))}</summary>
        ${citationSnippet(citation)}</details>`,
    )
    .join("");
}

function readCitations(citations: unknown): CitationResponse[] | undefined {
  if (!Array.isArray(citations)) return;
  const areCitationsValid = citations.every((citation: unknown) => {
    if (!citation || typeof citation !== "object") return false;
    const fields = citation as Record<string, unknown>;
    return typeof fields.sourceTitle === "string" && fields.sourceTitle.trim().length > 0
      && typeof fields.sourceAvailable === "boolean"
      && (fields.referenceCode == null || typeof fields.referenceCode === "string")
      && (fields.snippet == null || typeof fields.snippet === "string")
      && (fields.pageNumber == null || Number.isInteger(fields.pageNumber))
      && (fields.sourceId == null || Number.isInteger(fields.sourceId))
      && (fields.chunkId == null || Number.isInteger(fields.chunkId));
  });
  if (areCitationsValid) return citations;
}

const MINIMUM_SOURCE_LOADING_MS = 3000;

export function createAdvisorSources(
  container: HTMLElement,
  onUpdate: () => void,
  onSettled: () => void,
) {
  let startedAt: number | undefined;
  let citations: CitationResponse[] | null | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let loadingDots: HTMLElement | undefined;
  let isSettled = false;

  function stopLoading() {
    clearTimeout(timer);
    timer = undefined;
    loadingDots?.remove();
    loadingDots = undefined;
  }

  function settle() {
    stopLoading();
    isSettled = true;
    onSettled();
  }

  function showSourcesIfReady() {
    if (isSettled || startedAt === undefined || citations === undefined) return;
    const remainingMs = MINIMUM_SOURCE_LOADING_MS - (performance.now() - startedAt);
    if (remainingMs > 0) {
      timer ??= setTimeout(() => {
        timer = undefined;
        showSourcesIfReady();
      }, remainingMs);
      return;
    }

    if (citations === null) {
      const error = document.createElement("p");
      error.className = "advisor-stream-status";
      error.setAttribute("role", "status");
      error.textContent = "Không thể hiển thị nguồn tham chiếu.";
      container.replaceChildren(error);
    } else {
      container.innerHTML = citations.length ? card(
        "Nguồn thông tin tham chiếu",
        `<ul>${citations.map((citation) => `<li>
          <strong>${esc(citationTitle(citation))}</strong>${citationSnippet(citation)}
        </li>`).join("")}</ul>`,
      ) : "";
    }
    settle();
    onUpdate();
  }

  function beginVerification() {
    if (isSettled || startedAt !== undefined) return;
    const loading = document.createElement("p");
    loading.className = "advisor-stream-status";
    loading.setAttribute("role", "status");
    loading.textContent = "Đang tổng hợp các nguồn thông tin";
    loadingDots = createAdvisorStreamingDots();
    loading.append(loadingDots);
    container.append(loading);
    startedAt = performance.now();
    onUpdate();
    showSourcesIfReady();
  }

  return {
    beginVerification,
    stopLoading,
    receive(componentCitations: unknown) {
      citations ??= readCitations(componentCitations);
      showSourcesIfReady();
    },
    complete(confirmedCitations: unknown) {
      citations ??= readCitations(confirmedCitations) ?? null;
      // Phản hồi đã lưu xác nhận Ollama sinh xong nếu SSE ngắt hoặc không gửi agent.verifying.
      if (startedAt === undefined) beginVerification();
      else showSourcesIfReady();
      return citations ?? [];
    },
    cancel() {
      container.replaceChildren();
      settle();
    },
  };
}

export function finish(
  node: HTMLElement,
  row: AdvisorAnswer,
  { streamedText }: { streamedText?: string } = {},
) {
  const payload = advisorPayload(row);
  const extras = requireElement(node, ".extras");
  const isLiveAnswer = streamedText !== undefined;
  extras.innerHTML = academicArtifacts(payload)
    + (isLiveAnswer ? "" : historySources(row.citations ?? []));
  if (payload?.gpaGoal) {
    if (!isLiveAnswer) requireElement(node, ".prose").hidden = true;
    if (row.content && row.content !== streamedText) {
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
  } else if (!isLiveAnswer) {
    renderAdvisorText(requireElement(node, ".prose"), row.content);
  }
  const copyText = streamedText ?? row.content;
  if (copyText)
    extras.insertAdjacentHTML(
      "beforeend",
      `<div class="msg-actions"><button type="button" data-copy="${esc(copyText)}" title="Sao chép câu trả lời" aria-label="Sao chép câu trả lời">${ico("copy")}</button></div>`,
    );
}
