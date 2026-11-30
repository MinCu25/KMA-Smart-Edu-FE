import { beginOperation } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useUI } from "../../context/UIContext";
import { RegistrationSummary } from "./SemesterSummaries";
import { TranscriptStatistics } from "./TranscriptStatistics";
import { useCallback, useState } from "react";
import { Info } from "lucide-react";
import { useTabIndicator } from "../../hooks/useTabIndicator";
import { Card } from "../../components/common";
import {
  score10Band,
  TranscriptScore,
} from "../../components/common/TranscriptScore";
import type {
  ModuleClassResponse,
  StudentAcademicOverviewResponse,
  StudentTranscriptResponse,
  StudentCurriculumResponse,
  EnrollmentRegistrationOptionsResponse,
  EnrollmentRegistrationResponse,
  StudentSemesterRegistrationResponse,
} from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";
import {
  DataStatus,
  DataTable,
  SemesterPicker,
  useSemesters,
  useLiveData,
  useScopeNotice,
} from "./LiveData";
import "./student-academics.css";
import "./student-registration.css";

export function StudentAcademics() {
  const request = useLiveRequest();
  const [semester, setSemester] = useState("");
  const [curriculumSemester, setCurriculumSemester] = useState<number>();
  const [view, setView] = useState<"results" | "curriculum">("results");
  const academicTabs = useTabIndicator(view);
  const overview = useLiveData(
    useCallback(
      () => request<StudentAcademicOverviewResponse>("academicOverview"),
      [request],
    ),
  );
  const transcript = useLiveData(
    useCallback(
      () =>
        request<StudentTranscriptResponse>(
          "academicTranscript",
          undefined,
          undefined,
          new URLSearchParams(semester ? { semesterId: semester } : {}),
        ),
      [request, semester],
    ),
  );
  const curriculum = useLiveData(
    useCallback(
      () => request<StudentCurriculumResponse>("studentCurriculum"),
      [request],
    ),
  );
  const summary = overview?.data;
  const transcriptNotice = transcript?.data?.scopeNotice;
  useScopeNotice(view === "results" ? transcriptNotice ?? summary?.scopeNotice : undefined, `transcript:${semester || "all"}`);
  const plannedSemesters = curriculum?.data?.semesters ?? [];
  const plannedSemester =
    plannedSemesters.find(
      (term) => term.semesterNumber === curriculumSemester,
    ) ?? plannedSemesters[0];
  const earned = summary?.accumulatedCredits;
  const required = summary?.requiredGraduationCredits;
  const progress =
    earned != null && required != null && required > 0
      ? Math.min(100, Math.round((100 * earned) / required))
      : null;

  return (
    <div className="student-academics">
      <h1>Học vụ cá nhân</h1>
      <section
        className="personal-academic-overview"
        aria-label="Tổng quan học vụ"
      >
        {summary ? (
          <>
            <div className="personal-academic-identity">
              <span>Mã sinh viên · {summary.student.studentCode}</span>
              <h2>{summary.student.fullName}</h2>
              <p>
                {[summary.student.className, summary.student.majorName]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <dl className="personal-academic-metrics">
              <div>
                <dt>GPA tích lũy</dt>
                <dd>
                  {summary.cumulativeGpa?.toFixed(2) ?? "—"}{" "}
                  <small>/ 4.00</small>
                </dd>
              </div>
              <div>
                <dt>Tín chỉ tích lũy</dt>
                <dd>
                  <span>{earned ?? "—"}</span>
                  {required != null && <small> / {required}</small>}
                  {progress != null && (
                    <span className="personal-academic-credit-progress">
                      <progress
                        aria-label="Tiến độ tích lũy tín chỉ"
                        value={progress}
                        max={100}
                      />
                      <span aria-hidden="true">{progress}%</span>
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <DataStatus error={overview?.error} />
        )}
      </section>
      <p className="personal-academic-gpa-note">
        <Info size={21} aria-hidden="true" />
        <strong>GDTC và GDQPAN không tính vào GPA</strong>
      </p>
      <section
        className="personal-academic-records"
        aria-label="Kết quả và chương trình đào tạo"
      >
        <div className="personal-academic-toolbar">
          <div
            className="personal-academic-view-switch"
            ref={academicTabs}
            data-slide-tabs
            role="group"
            aria-label="Nội dung học vụ"
          >
            <button
              type="button"
              aria-pressed={view === "results"}
              onClick={() => setView("results")}
            >
              Kết quả học tập
            </button>
            <button
              type="button"
              aria-pressed={view === "curriculum"}
              onClick={() => setView("curriculum")}
            >
              Chương trình đào tạo
            </button>
            <span className="portal-tab-indicator" aria-hidden="true" />
          </div>
          {view === "results" && (
            <div className="personal-academic-result-actions">
              <TranscriptStatistics
                transcript={transcript?.data}
                studentName={summary?.student.fullName}
                semesterId={semester}
                cumulativeGpa={summary?.cumulativeGpa}
              />
              <label className="personal-academic-semester-filter">
                Kỳ học{" "}
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                >
                  <option value="">Tất cả kỳ học</option>
                  {summary?.semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.semesterName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
        {view === "results" &&
          (transcript?.data ? (
            <>
              {!transcript.data.semesters.length && (
                <p className="student-empty">Chưa có kết quả học tập.</p>
              )}
              {transcript.data.semesters.map((term) => (
                <section
                  className="personal-academic-term personal-academic-transcript"
                  key={term.semester.id}
                >
                  <header className="personal-academic-term-heading">
                    <h2>{term.semester.semesterName}</h2>
                    <p>
                      <span>
                        GPA học kỳ <b>{term.semesterGpa?.toFixed(2) ?? "—"}</b>
                      </span>
                      <span>
                        Tín chỉ đăng ký <b>{term.registeredCredits}</b>
                      </span>
                    </p>
                  </header>
                  <DataTable
                    headers={[
                      "Mã môn",
                      "Học phần",
                      "Tín chỉ",
                      "GK (TP1)",
                      "CC (TP2)",
                      "Điểm CK",
                      "Điểm TK",
                      "Chữ",
                      "Quá trình",
                      "Thang 4",
                    ]}
                    rows={term.courses.map(({ enrollment: r }) => {
                      const courseBand = r.courseScoreLetter;
                      return {
                        id: r.enrollmentId,
                        cells: [
                          r.subjectCode,
                          r.subjectName,
                          r.credits,
                          <TranscriptScore
                            value={r.componentScore1}
                            band={score10Band(r.componentScore1)}
                          />,
                          <TranscriptScore
                            value={r.componentScore2}
                            band={score10Band(r.componentScore2)}
                          />,
                          <TranscriptScore
                            value={r.finalExamScore}
                            band={score10Band(r.finalExamScore)}
                          />,
                          <TranscriptScore
                            value={r.courseScore10}
                            band={courseBand}
                          />,
                          <TranscriptScore
                            value={r.courseScoreLetter}
                            band={courseBand}
                          />,
                          <TranscriptScore
                            value={r.processScore}
                            band={score10Band(r.processScore)}
                          />,
                          <TranscriptScore
                            value={r.courseScore4}
                            band={courseBand}
                          />,
                        ],
                      };
                    })}
                  />
                </section>
              ))}
            </>
          ) : (
            <DataStatus error={transcript?.error} />
          ))}
        {view === "curriculum" &&
          (curriculum?.data ? (
            <>
              <header className="personal-academic-curriculum-heading">
                <h2>{curriculum.data.curriculumName}</h2>
                <p>
                  <strong>{curriculum.data.requiredGraduationCredits}</strong>{" "}
                  tín chỉ tốt nghiệp
                </p>
              </header>
              {plannedSemester ? (
                <>
                  <div
                    className="personal-academic-semester-list"
                    role="group"
                    aria-label="Chọn học kỳ trong chương trình đào tạo"
                  >
                    {plannedSemesters.map((term) => (
                      <button
                        key={term.semesterNumber}
                        type="button"
                        aria-pressed={
                          term.semesterNumber === plannedSemester.semesterNumber
                        }
                        onClick={() =>
                          setCurriculumSemester(term.semesterNumber)
                        }
                      >
                        Học kỳ {term.semesterNumber}
                      </button>
                    ))}
                  </div>
                  <section
                    key={plannedSemester.semesterNumber}
                    className="personal-academic-term personal-academic-curriculum"
                  >
                    <header className="personal-academic-term-heading">
                      <h2>Học kỳ {plannedSemester.semesterNumber}</h2>
                      <p>{plannedSemester.subjects.length} học phần</p>
                    </header>
                    <DataTable
                      headers={[
                        "Mã môn",
                        "Học phần",
                        "Tín chỉ",
                        "Loại học phần",
                      ]}
                      rows={plannedSemester.subjects.map((r) => ({
                        id: r.subjectId,
                        cells: [
                          r.subjectCode,
                          r.subjectName,
                          r.credits,
                          r.subjectType === "REQUIRED" ? "Bắt buộc" : "Tự chọn",
                        ],
                      }))}
                    />
                  </section>
                </>
              ) : (
                <p className="student-empty">
                  Chưa có học kỳ trong chương trình đào tạo.
                </p>
              )}
            </>
          ) : (
            <DataStatus error={curriculum?.error} />
          ))}
      </section>
    </div>
  );
}

export function StudentRegistration() {
  const request = useLiveRequest();
  const calendar = useSemesters();
  const [selection, setSelection] = useState<string>();
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const { setDialog } = useUI();
  const [refreshed, setRefreshed] = useState<{
    semester: string;
    data: EnrollmentRegistrationOptionsResponse;
    summary?: StudentSemesterRegistrationResponse;
    stale: boolean;
  }>();
  const overview = useLiveData(
    useCallback(
      () => request<StudentAcademicOverviewResponse>("academicOverview"),
      [request],
    ),
  );
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const upcoming = calendar?.data
    ?.filter((term) => !term.isLocked && term.registrationStart > today)
    .sort((a, b) => a.registrationStart.localeCompare(b.registrationStart))[0];
  const available =
    calendar?.data?.filter(
      (term) =>
        !term.isLocked &&
        term.registrationStart <= today &&
        term.registrationEnd >= today,
    ) ?? [];
  const registrationTerms = Array.from(
    new Map(
      [
        ...(overview?.data?.semesters ?? []),
        ...available,
        ...(upcoming ? [upcoming] : []),
      ].map((term) => [term.id, term]),
    ).values(),
  );
  const semester =
    selection ??
    String(
      available[0]?.id ??
        overview?.data?.currentSemester?.id ??
        upcoming?.id ??
        "",
    );
  const load = useCallback(
    () =>
      request<EnrollmentRegistrationOptionsResponse>(
        "registrationOptions",
        Number(semester),
      ),
    [request, semester],
  );
  const result = useLiveData(semester ? load : undefined, revision);
  const loadSummary = useCallback(
    () => request<StudentSemesterRegistrationResponse>(
      "academicRegistration", undefined, undefined, new URLSearchParams({ semesterId: semester }),
    ),
    [request, semester],
  );
  const academic = useLiveData(semester ? loadSummary : undefined, revision);
  const loadPublished = useCallback(
    () =>
      readAllPages<ModuleClassResponse>(
        request,
        "moduleClassesSearch",
        new URLSearchParams({ semesterId: semester, status: "OPEN" }),
      ),
    [request, semester],
  );
  const published = useLiveData(
    semester && result?.error ? loadPublished : undefined,
    revision,
  );
  const latest = refreshed?.semester === semester ? refreshed : undefined;
  const data = latest?.data ?? result?.data;
  const scopeNotice = data?.scope?.notice ?? latest?.summary?.scopeNotice ?? academic?.data?.scopeNotice;
  useScopeNotice(scopeNotice, `registration:${semester}`);

  async function change(id: number, drop: boolean, classCode: string) {
    if (busy || !data) return;
    const action = `${drop ? "hủy đăng ký" : "đăng ký"} lớp ${classCode}`;
    const operation = beginOperation(`Đang ${action}…`);
    setBusy(true);
    try {
      const response = await (drop
        ? request<EnrollmentRegistrationResponse>("dropEnrollment", id)
        : request<EnrollmentRegistrationResponse>("registerEnrollment", undefined, { moduleClassId: id }));
      const enrollment = response.enrollment;
      const stored = { ...data,
        scope: response.scope,
        registeredCredits: response.registeredCredits,
        minimumCredits: response.minimumCredits,
        maximumCredits: response.maximumCredits,
        warnings: response.warnings,
        enrollments: [...data.enrollments.filter((row) => row.id !== enrollment.id), enrollment],
      };
      const [options, term] = await Promise.allSettled([load(), loadSummary()]);
      const stale = options.status === "rejected" || term.status === "rejected";
      setRefreshed({
        semester,
        data: options.status === "fulfilled" ? options.value : stored,
        summary: term.status === "fulfilled" ? term.value : latest?.summary ?? academic?.data,
        stale,
      });
      const warnings = response.warnings ?? [];
      operation.finish(stale ? "Thao tác đã được lưu. Hãy tải lại để xem dữ liệu mới nhất." : "",
        stale || warnings.length ? "warning" : "success",
        `Đã ${action}`,
        { details: warnings },
      );
    } catch (error) {
      notifyOperationFailure(error, action, { operation });
    } finally {
      setBusy(false);
    }
  }
  const enrolled = new Set(
    data?.enrollments
      .filter((r) => r.status === "REGISTERED")
      .map((r) => r.moduleClassId),
  );
  return (
    <div className="student-registration">
      <h1>Đăng ký học phần</h1>
      <Card className="registration-overview">
        <div className="registration-overview-top">
          {overview?.data ? (
            <fieldset disabled={busy}>
              <SemesterPicker
                semesters={registrationTerms}
                value={semester}
                onChange={(value) => {
                  setSelection(value);
                  setRefreshed(undefined);
                }}
              />
            </fieldset>
          ) : (
            <DataStatus error={overview?.error} />
          )}
          {data && (
            <dl className="registration-metrics">
              <div>
                <dt>Đã đăng ký</dt>
                <dd>{data.registeredCredits} tín chỉ</dd>
              </div>
              <div>
                <dt>Giới hạn tín chỉ</dt>
                <dd>
                  {data.minimumCredits}–{data.maximumCredits}
                </dd>
              </div>
              <div>
                <dt>Trạng thái</dt>
                <dd>{data.registrationAllowed ? "Đang mở" : "Đã đóng"}</dd>
              </div>
            </dl>
          )}
        </div>
        {latest?.stale && (
          <button type="button" className="btn" disabled={busy} onClick={() => {
            setRefreshed(undefined);
            reload((n) => n + 1);
          }}>Tải lại dữ liệu đăng ký</button>
        )}
        {semester && !data && (
          <>
            <DataStatus error={result?.error} />
            {result?.error && (
              <button
                type="button"
                className="btn"
                onClick={() => reload((n) => n + 1)}
              >
                Tải lại danh sách lớp
              </button>
            )}
          </>
        )}
        {data?.scope?.notice && <p className="registration-scope">{data.scope.notice}</p>}
        {!!data?.warnings?.length && (
          <div className="registration-overview-notes">
            <ul>
              {data.warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      {semester && <RegistrationSummary
        data={latest?.summary ?? academic?.data}
        error={academic?.error}
        scopeNotice={data?.scope?.notice}
      />}
      {data && (
        <Card title="Lớp học phần mở đăng ký" className="registration-classes">
          <DataTable
            headers={[
              "Mã lớp",
              "Học phần",
              "TC",
              "Giảng viên",
              "Sĩ số",
              "Tiên quyết",
              "Thao tác",
            ]}
            rows={(data.moduleClasses ?? []).map(
              ({ moduleClass: r, prerequisitesMet, missingPrerequisites }) => ({
                id: r.id,
                cells: [
                  r.moduleClassCode,
                  r.subjectName,
                  r.credits,
                  r.lecturerName,
                  `${r.currentSize}/${r.maxCapacity}`,
                  prerequisitesMet ? (
                    <span className="registration-prerequisite">Đạt</span>
                  ) : (
                    missingPrerequisites.map((s) => s.subjectName).join(", ")
                  ),
                  <button
                    className="btn registration-enroll-button"
                    disabled={
                      busy || latest?.stale ||
                      !data.registrationAllowed ||
                      !prerequisitesMet ||
                      enrolled.has(r.id) ||
                      r.currentSize >= r.maxCapacity
                    }
                    onClick={() => void change(r.id, false, r.moduleClassCode)}
                  >
                    Đăng ký
                  </button>,
                ],
              }),
            )}
          />
        </Card>
      )}
      {!!semester && !!result?.error && (
        <Card title="Các lớp đã công bố trong kỳ">
          <p className="student-scope">
            Danh sách tham khảo toàn kỳ. Điều kiện đăng ký của bạn sẽ hiển thị
            khi hồ sơ học vụ được kiểm tra thành công.
          </p>
          {published?.data ? (
            <DataTable
              headers={[
                "Mã lớp",
                "Học phần",
                "TC",
                "Giảng viên",
                "Sĩ số",
                "Lịch học",
              ]}
              rows={published.data.map((item) => ({
                id: item.id,
                cells: [
                  item.moduleClassCode,
                  item.subjectName,
                  item.credits,
                  item.lecturerName,
                  `${item.currentSize}/${item.maxCapacity}`,
                  (item.schedules ?? []).length
                    ? (item.schedules ?? []).map((slot, index) => (
                        <div key={index}>
                          Thứ {slot.dayOfWeek} · Tiết {slot.lessonOrderStart}–
                          {slot.lessonOrderEnd}
                        </div>
                      ))
                    : "Chưa có lịch",
                ],
              }))}
            />
          ) : (
            <DataStatus error={published?.error} />
          )}
        </Card>
      )}
      {data && (
        <Card title="Lịch sử đăng ký">
          <DataTable
            headers={["Mã lớp", "Học phần", "TC", "Trạng thái", "Thao tác"]}
            rows={(data.enrollments ?? []).map((r) => ({
              id: r.id,
              cells: [
                r.moduleClassCode,
                r.subjectName,
                r.credits,
                {
                  REGISTERED: "Đã đăng ký",
                  DROPPED: "Đã hủy",
                  COMPLETED: "Hoàn thành",
                  FAILED: "Không đạt",
                }[r.status],
                r.status === "REGISTERED" && (
                  <button
                    className="btn"
                    disabled={busy || latest?.stale || !data.registrationAllowed}
                    onClick={() => setDialog({
                      title: `Hủy đăng ký lớp ${r.moduleClassCode}?`,
                      body: "Lượt học sẽ chuyển sang trạng thái đã hủy.",
                      confirm: "Hủy đăng ký",
                      action: () => change(r.id, true, r.moduleClassCode),
                    })}
                  >
                    Hủy đăng ký
                  </button>
                ),
              ],
            }))}
          />
        </Card>
      )}
    </div>
  );
}
