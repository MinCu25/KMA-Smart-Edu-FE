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
import { formatDate } from "../../../utils/formatDate";

import { formatAdvisorScore } from "./feedback";

import { createAdvisorStreamingDots, renderAdvisorText } from "./response";
import { revealAdvisorResults } from "./reveal";
import { advisorQuickView, enableAdvisorQuickViews } from "./quick-view";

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
  return `<div class="live-advisor-table" data-advisor-reveal><table><thead><tr>${headers.map((item) => `<th scope="col">${esc(item)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr data-advisor-reveal>${row.map((item) => `<td>${esc(item)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function card(title: string, content: string) {
  return `<section class="live-advisor-card"><h3 data-advisor-reveal>${esc(title)}</h3>${content}</section>`;
}

function resultCard(title: string, icon: string, content: string, badge = "") {
  return `<section class="result live-advisor-result">
    <div class="result-head" data-advisor-reveal>${ico(icon)} ${esc(title)}${badge ? '<span class="spacer"></span>' + badge : ""}</div>
    ${content}</section>`;
}

function metrics(items: [string, string | number][]) {
  return `<div class="result-kpis" data-advisor-reveal>${items
    .map(
      ([title, value]) => `
    <div data-advisor-reveal><small>${esc(title)}</small><strong>${esc(value)}</strong></div>`,
    )
    .join("")}</div>`;
}

function compactItems(items: string[], moreLabel: string, limit = 3) {
  return items.slice(0, limit).join("") + (items.length > limit
    ? `<details class="live-result-details advisor-more-items" data-advisor-reveal>
      <summary>${esc(moreLabel)} · ${items.length - limit}</summary>${items.slice(limit).join("")}</details>`
    : "");
}

function flowPath(
  nodes: { subjectCode: string | null; subjectName: string | null }[],
  status: keyof typeof label,
  caption: string,
) {
  return `<div class="advisor-flow" data-advisor-reveal>
    <span class="advisor-flow-caption">${esc(caption)} · ${esc(label[status])}</span>
    <ol class="advisor-flow-path" aria-label="${esc(caption)}">${nodes.map((node) => `<li>
      <span class="advisor-flow-node" data-tone="${status === "BLOCKED" ? "warning" : "neutral"}" title="${esc(subject(node))}">
        <strong>${esc(node.subjectCode || node.subjectName || "Học phần")}</strong>
        ${node.subjectCode && node.subjectName ? `<small>${esc(node.subjectName)}</small>` : ""}
      </span></li>`).join("")}</ol></div>`;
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
    ? `<div class="live-advisor-table" data-advisor-reveal><table>
    <thead><tr><th scope="col">Học phần</th><th scope="col">TC</th><th scope="col">Điểm chữ</th><th scope="col">Hệ 4</th></tr></thead>
    <tbody>${preview.courses
      .map(
        (row) => `<tr data-advisor-reveal>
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
    ${snapshot?.semester?.semesterName ? `<p class="live-result-context muted" data-advisor-reveal>${esc(snapshot.semester.semesterName)}</p>` : ""}
    ${!preview && goal.message ? `<p class="live-result-context" data-advisor-reveal>${esc(goal.message)}</p>` : ""}
    ${kpis}
    ${grades ? `<details class="live-result-details" data-advisor-reveal><summary>Phương án điểm · ${preview!.courses.length} học phần</summary>${grades}</details>` : ""}
    ${
      restrictions || upper || notes.length
        ? `<details class="live-result-details" data-advisor-reveal><summary>Điều kiện và phạm vi tính</summary>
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
  const courses = (result.courses ?? []).map((row, index) => {
    const effects = (impacts: PrerequisiteDependencyImpactResponse[], caption: string) =>
      impacts.map((impact) => flowPath(
        impact.path?.length ? impact.path : [row.subject, impact.subject],
        impact.status,
        caption,
      ));
    const paths = row.failureAssumptionApplicable ? [
      ...effects(row.directImpacts ?? [], "Trực tiếp"),
      ...effects(row.indirectImpacts ?? [], "Gián tiếp"),
    ] : [];
    const inputs = (row.prerequisites ?? []).map(({ subject: course, passedBeforeSemester }) =>
      `<li><span>${esc(subject(course))}</span><small>${passedBeforeSemester === true ? "Đã đạt" : passedBeforeSemester === false ? "Chưa đạt" : "Chưa đủ dữ liệu"}</small></li>`).join("");
    return `<details class="advisor-course-branch" data-advisor-reveal${index === 0 ? " open" : ""}>
      <summary><span>${esc(subject(row.subject))}</span><small>${esc(label[row.prerequisiteStatus])}</small></summary>
      <div class="advisor-course-body">
        ${inputs ? `<p class="muted">Đầu vào trước kỳ</p><ul class="advisor-inputs">${inputs}</ul>` : '<p class="muted">Không có điều kiện đầu vào được ghi nhận.</p>'}
        ${!row.failureAssumptionApplicable ? "<p>Đã có kết quả đạt; không áp dụng giả định trượt.</p>"
          : `<p class="muted">Giả định riêng: nếu không đạt học phần này</p>${compactItems(paths, "Xem thêm chuỗi ảnh hưởng", 2) || "<p>Không ghi nhận học phần bị ảnh hưởng.</p>"}`}
      </div></details>`;
  });
  return resultCard(
    "Phân tích tiên quyết",
    "network",
    `<div class="result-body" data-advisor-reveal><p data-advisor-reveal>${esc(result.message)}</p>
    ${result.scopeNotice ? `<p class="muted" data-advisor-reveal>${esc(result.scopeNotice)}</p>` : ""}
    <div class="advisor-course-map">${compactItems(courses, "Xem thêm học phần")}</div>
    </div>`,
  );
}

function examCard(exam: MinimumExamScoreResponse, isLiveAnswer: boolean) {
  const { gradeThresholds } = exam;
  if (Array.isArray(gradeThresholds) && gradeThresholds.length) {
    const rows = [...gradeThresholds]
      .sort((first, second) => second.targetMinimumScore10 - first.targetMinimumScore10)
      .map((threshold) => [
        threshold.targetGradeLetter,
        formatAdvisorScore(threshold.targetMinimumScore10),
        threshold.reachable
          ? formatAdvisorScore(threshold.minimumExamScore)
          : "Chưa thể đạt kể cả khi thi 10",
        threshold.reachable ? formatAdvisorScore(threshold.minimumExamScoreTwoDecimals) : "—",
      ]);
    return resultCard(
      "Điểm thi tối thiểu theo từng mức điểm chữ",
      "calc",
      `<div class="result-body" data-advisor-reveal>
        ${metrics([
          ["TP1", formatAdvisorScore(exam.componentScore1)],
          ["TP2", formatAdvisorScore(exam.componentScore2)],
          ["Điểm quá trình", formatAdvisorScore(exam.processScore)],
        ])}
        ${table(["Điểm chữ", "Ngưỡng hệ 10", "Điểm thi tối thiểu", "Nếu nhập 2 chữ số thập phân"], rows)}
      </div>`,
    );
  }

  const courseResult = (score: number | null, letter: string | null) =>
    [formatAdvisorScore(score), letter].filter(Boolean).join(" · ");
  const solved = exam.minimumExamScore != null;
  const summary = solved || exam.maximumCourseScore10 != null
    ? `<div class="advisor-score-flow" data-advisor-reveal aria-label="Quá trình, kết quả và mục tiêu">
        <div><small>Quá trình</small><strong>${formatAdvisorScore(exam.processScore)}</strong></div>
        <span aria-hidden="true">→</span>
        ${solved
          ? `<div><small>Thi tối thiểu</small><strong>${formatAdvisorScore(exam.minimumExamScore)}</strong></div>`
          : `<div><small>Tổng kết cao nhất khi thi 10</small><strong>${esc(courseResult(exam.maximumCourseScore10, exam.maximumGradeLetter))}</strong></div>`}
        <span aria-hidden="true">→</span>
        <div><small>Mục tiêu</small><strong>${esc(exam.targetGradeLetter ?? "—")}</strong><small>≥ ${formatAdvisorScore(exam.targetMinimumScore10)} hệ 10</small></div>
      </div>`
    : "";
  const detailsTitle = "Chi tiết điểm và cách nhập";
  const details = `<p>TP1: ${formatAdvisorScore(exam.componentScore1)} · TP2: ${formatAdvisorScore(exam.componentScore2)}</p>
    ${solved && exam.minimumExamScoreTwoDecimals != null ? `<p>Nếu nhập 2 chữ số thập phân: ${formatAdvisorScore(exam.minimumExamScoreTwoDecimals)}</p>` : ""}
    ${solved && exam.achievedCourseScore10 != null ? `<p>Tổng kết tại mức thi này: ${esc(courseResult(exam.achievedCourseScore10, exam.achievedGradeLetter))}</p>` : ""}`;
  return resultCard(
    "Điểm thi tối thiểu",
    "calc",
    `<div class="result-body" data-advisor-reveal>
      ${exam.subjectName ? `<p data-advisor-reveal><strong>${esc(exam.subjectName)}</strong></p>` : ""}
      <p data-advisor-reveal>${esc(exam.message)}</p>
      ${summary}
      ${isLiveAnswer
        ? `<div class="advisor-exam-quick-view" data-advisor-reveal>${advisorQuickView("Chi tiết điểm", detailsTitle, details, true)}</div>`
        : `<details class="live-result-details" data-advisor-reveal><summary>${detailsTitle}</summary>${details}</details>`}
      </div>`,
  );
}

function profileCard(profile: AdvisorAcademicProfileResponse) {
  return card(
    "Hồ sơ học vụ",
    metrics([
      ["GPA kỳ", formatAdvisorScore(profile.currentSemesterGpa)],
      ["GPA tích lũy", formatAdvisorScore(profile.cumulativeGpa)],
      ["Tín chỉ tích lũy", profile.accumulatedCredits ?? "—"],
      ["Mục tiêu kỳ", formatAdvisorScore(profile.semesterTargetGpa)],
    ]),
  );
}

function academicProgressCard(progress: AcademicProgressResponse) {
  const change = progress.completedSemesterGpaChange;
  const semesters = (progress.semesters ?? []).map((row) =>
    `<div class="advisor-timeline-item" data-advisor-reveal>
      <span class="advisor-timeline-dot" aria-hidden="true"></span>
      <div><strong>${esc(row.semesterName || formatDate(row.startDate))}</strong>
        <small>${!row.ended ? "Đang học" : row.resultsComplete ? "Đã đủ điểm" : "Còn thiếu điểm"}
          · ${esc(row.gradedCourseCount)}/${esc(row.courseCount)} môn có điểm · ${esc(row.gradedCredits)}/${esc(row.registeredCredits)} TC</small></div>
      <span class="advisor-timeline-gpa">${formatAdvisorScore(row.semesterGpa)}<small>GPA kỳ</small></span>
    </div>`);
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
    <div class="result-body" data-advisor-reveal>
      <p data-advisor-reveal>Tín chỉ còn thiếu so với ngưỡng tốt nghiệp: <strong>${esc(progress.creditsToRequirement ?? "—")}</strong>
        · Số môn có nhiều lượt học ghi nhận được: <strong>${esc(progress.observedRetakenSubjectCount ?? "—")}</strong></p>
      <h4 data-advisor-reveal>Kết quả theo học kỳ · Mới nhất trước</h4>
      <div class="advisor-semester-timeline">${compactItems(semesters, "Xem các kỳ trước") || "<p>Chưa có kết quả học kỳ trong phạm vi dữ liệu.</p>"}</div>
      ${progress.scopeNotice ? `<p class="muted" data-advisor-reveal>${esc(progress.scopeNotice)}</p>` : ""}
      ${
        failed
          ? `<details class="live-result-details" data-advisor-reveal>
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
    <div class="result-body" data-advisor-reveal>
      ${goal.message ? `<p data-advisor-reveal>${esc(goal.message)}</p>` : ""}
      ${goal.remainingCredits == null ? "" : `<p>Tín chỉ trong kế hoạch còn lại: <strong>${esc(goal.remainingCredits)}</strong></p>`}
      ${selected.length ? `<p>Môn tự chọn đã đối chiếu: ${esc(selected.join(", "))}${goal.electiveSelectionConfirmed ? " · Đã xác nhận" : " · Chờ xác nhận"}</p>` : ""}
      ${pending.length ? `<p>Cần làm rõ lựa chọn: ${esc(pending.join(", "))}</p>` : ""}
      ${remaining ? `<details class="live-result-details" data-advisor-reveal><summary>Học phần còn lại trong kế hoạch · ${goal.remainingCourses.length}</summary>${remaining}</details>` : ""}
      ${electives ? `<details class="live-result-details" data-advisor-reveal${goal.status === "NEEDS_CLARIFICATION" ? " open" : ""}><summary>Danh mục học phần tự chọn</summary>${electives}</details>` : ""}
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

function academicArtifacts(payload: AdvisorAnswer["payload"], isLiveAnswer: boolean) {
  return payload
    ? [
        payload.gpaGoal && gpaCard(payload.gpaGoal),
        payload.prerequisiteImpact &&
          prerequisiteCard(payload.prerequisiteImpact),
        payload.examScore && examCard(payload.examScore, isLiveAnswer),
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

function inlineReferenceLabel(citation: CitationResponse, content: string) {
  if (!citation.referenceCode) return "";
  const label = `[${citation.referenceCode}]`;
  return content.includes(label) ? label : "";
}

function citationTitle(citation: CitationResponse, content: string) {
  return [
    inlineReferenceLabel(citation, content),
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

function historySources(citations: CitationResponse[], content: string) {
  if (!citations.length) return "";
  return `<div class="advisor-history-sources" role="group" aria-label="Nguồn">
    <span class="advisor-source-label">Nguồn:</span>
    ${citations.map((citation) => `<details class="source"><summary>${esc(citationTitle(citation, content))}</summary>
      ${citationSnippet(citation)}</details>`).join("")}
    </div>`;
}

function appendSourceWarning(container: HTMLElement, sourceWarning?: string | null) {
  if (typeof sourceWarning !== "string" || !sourceWarning.trim()) return;
  const warning = document.createElement("p");
  warning.className = "advisor-source-warning";
  const emphasis = document.createElement("em");
  emphasis.textContent = sourceWarning;
  warning.append(emphasis);
  container.append(warning);
  return warning;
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
  let loading: HTMLElement | undefined;
  let loadingDots: HTMLElement | undefined;
  let loadingSkeleton: HTMLElement | undefined;
  let isSettled = false;
  let completed = false;
  let revealing = false;
  let renderResults: (() => HTMLElement) | undefined;
  let confirmedAnswer: AdvisorAnswer | undefined;
  let results: HTMLElement | undefined;
  let cancelReveal: (() => void) | undefined;

  function showLoadingIndicators(status: HTMLElement) {
    loadingDots = createAdvisorStreamingDots();
    loadingSkeleton = document.createElement("span");
    loadingSkeleton.className = "advisor-source-skeleton";
    loadingSkeleton.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 2; index++) {
      const bar = document.createElement("span");
      bar.className = "advisor-skeleton-bar";
      loadingSkeleton.append(bar);
    }
    status.append(loadingDots, loadingSkeleton);
  }

  function stopLoading() {
    clearTimeout(timer);
    timer = undefined;
    loadingDots?.remove();
    loadingDots = undefined;
    loadingSkeleton?.remove();
    loadingSkeleton = undefined;
  }

  function settle() {
    if (isSettled) return;
    stopLoading();
    loading?.remove();
    container.setAttribute("aria-busy", "false");
    results?.setAttribute("aria-busy", "false");
    isSettled = true;
    onSettled();
  }

  function showSourcesIfReady() {
    // Both structured results and sources wait for the same gate, including SSE recovery.
    if (isSettled || revealing || !completed || startedAt === undefined || citations === undefined) return;
    const remainingMs = MINIMUM_SOURCE_LOADING_MS - (performance.now() - startedAt);
    if (remainingMs > 0) {
      timer ??= setTimeout(() => {
        timer = undefined;
        showSourcesIfReady();
      }, remainingMs);
      return;
    }

    revealing = true;
    loadingSkeleton?.remove();
    loadingSkeleton = undefined;
    results = renderResults?.();
    results?.setAttribute("aria-busy", "true");
    const roots = results ? Array.from(results.children) as HTMLElement[] : [];
    let sources: HTMLElement | undefined;
    if (citations === null) {
      const error = document.createElement("p");
      error.className = "advisor-stream-status";
      error.setAttribute("role", "status");
      error.textContent = "Không thể hiển thị nguồn tham chiếu.";
      sources = error;
    } else if (citations.length) {
      sources = document.createElement("div");
      sources.className = "advisor-source-list";
      sources.setAttribute("role", "group");
      sources.setAttribute("aria-label", "Nguồn");
      const content = confirmedAnswer?.content ?? "";
      sources.innerHTML = `<span class="advisor-source-label">Nguồn:</span>
        ${citations.map((citation) => {
          const label = [inlineReferenceLabel(citation, content), citation.sourceTitle].filter(Boolean).join(" ");
          return advisorQuickView(label, citationTitle(citation, content), citationSnippet(citation));
        }).join("")}`;
    }
    if (sources) {
      (results ?? container).append(sources);
      roots.push(sources);
    }
    const warning = appendSourceWarning(results ?? container, confirmedAnswer?.payload?.sourceWarning);
    if (warning) roots.push(warning);
    enableAdvisorQuickViews(results ?? container);
    cancelReveal = revealAdvisorResults(roots, onUpdate, () => {
      settle();
      onUpdate();
    });
  }

  function beginVerification() {
    if (isSettled || startedAt !== undefined) return;
    loading = document.createElement("p");
    loading.className = "advisor-stream-status";
    loading.setAttribute("role", "status");
    loading.textContent = "Đang tổng hợp các nguồn thông tin";
    showLoadingIndicators(loading);
    container.append(loading);
    container.setAttribute("aria-busy", "true");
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
    complete(
      confirmedCitations: unknown,
      prepareResults?: () => HTMLElement,
      answer?: AdvisorAnswer,
    ) {
      citations = readCitations(confirmedCitations) ?? citations ?? null;
      completed = true;
      renderResults = prepareResults;
      confirmedAnswer = answer;
      // Phản hồi đã lưu xác nhận Ollama sinh xong nếu SSE ngắt hoặc không gửi agent.verifying.
      if (startedAt === undefined) beginVerification();
      else {
        // A stop request can race with an already-saved result; resume its presentation.
        if (loading && !loadingDots && !isSettled && !revealing)
          showLoadingIndicators(loading);
        showSourcesIfReady();
      }
      return citations ?? [];
    },
    cancel() {
      cancelReveal?.();
      renderResults = undefined;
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
  extras.innerHTML = academicArtifacts(payload, isLiveAnswer)
    + (isLiveAnswer ? "" : historySources(row.citations ?? [], row.content));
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
  if (!isLiveAnswer) appendSourceWarning(extras, payload?.sourceWarning);
}
