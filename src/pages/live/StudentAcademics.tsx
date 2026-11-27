import { announce } from "../../utils/notifications";
import { RegistrationSummary } from "./SemesterSummaries";
import { TranscriptStatistics } from "./TranscriptStatistics";
import { useCallback, useState } from "react";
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
} from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";
import {
  DataStatus,
  DataTable,
  SemesterPicker,
  useSemesters,
  useLiveData,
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
            {summary.scopeNotice && (
              <p className="personal-academic-scope">{summary.scopeNotice}</p>
            )}
          </>
        ) : (
          <DataStatus error={overview?.error} />
        )}
      </section>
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
                      "TC",
                      "TP1",
                      "TP2",
                      "Quá trình",
                      "Thi",
                      "Thang 10",
                      "Thang 4",
                      "Điểm chữ",
                    ]}
                    rows={term.courses.map(({ enrollment: r }) => {
                      const courseBand =
                        r.courseScoreLetter ?? score10Band(r.courseScore10);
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
                            value={r.processScore}
                            band={score10Band(r.processScore)}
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
                            value={r.courseScore4}
                            band={courseBand}
                          />,
                          <TranscriptScore
                            value={r.courseScoreLetter}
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
  const [message, setMessage] = useState("");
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
  const data = result?.data;
  async function change(id: number, drop: boolean) {
    setBusy(true);

    setMessage("");
    try {
      const response = await (drop
        ? request<EnrollmentRegistrationResponse>("dropEnrollment", id)
        : request<EnrollmentRegistrationResponse>(
            "registerEnrollment",
            undefined,
            { moduleClassId: id },
          ));
      setMessage(
        [
          drop ? "Đã hủy đăng ký." : "Đã đăng ký học phần.",
          ...(response.warnings ?? []),
        ].join(" "),
      );
    } catch (e) {
      announce((e as Error).message, "error");
    } finally {
      reload((n) => n + 1);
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

                  setMessage("");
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
        {message && (
          <p className="registration-feedback" role="status">
            {message}
          </p>
        )}
        {semester && !data && (
          <>
            {result?.error ===
            "Dữ liệu đăng ký hoặc chương trình đào tạo chưa đầy đủ" ? (
              <div className="student-registration-notice" role="alert">
                <strong>Chưa thể tải các lớp được phép đăng ký</strong>
                <p>
                  Hồ sơ hoặc chương trình đào tạo của sinh viên chưa đủ dữ liệu
                  để xác định danh sách học phần. Vui lòng liên hệ phòng đào tạo
                  để kiểm tra ngành, khóa và chương trình đào tạo.
                </p>
              </div>
            ) : (
              <DataStatus error={result?.error} />
            )}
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
        {data && (
          <div className="registration-overview-notes">
            {data.scope.notice && <p>{data.scope.notice}</p>}
            {!!data.warnings?.length && (
              <ul>
                {data.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>
      <RegistrationSummary
        semesterId={semester}
        revision={revision}
        scopeNotice={data?.scope.notice}
      />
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
                      busy ||
                      !data.registrationAllowed ||
                      !prerequisitesMet ||
                      enrolled.has(r.id) ||
                      r.currentSize >= r.maxCapacity
                    }
                    onClick={() => void change(r.id, false)}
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
                    disabled={busy || !data.registrationAllowed}
                    onClick={() => {
                      if (
                        window.confirm(`Hủy đăng ký lớp ${r.moduleClassCode}?`)
                      )
                        void change(r.id, true);
                    }}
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
