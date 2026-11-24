import { RegistrationSummary } from "./SemesterSummaries";
import { useCallback, useState } from "react";
import { Card } from "../../components/common";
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

export function StudentAcademics() {
  const request = useLiveRequest();
  const [semester, setSemester] = useState("");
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
  return (
    <>
      <h1>Học vụ cá nhân</h1>
      <Card title="Tổng quan">
        {overview?.data ? (
          <>
            <div className="student-summary">
              <div>
                <strong>{overview.data.student.fullName}</strong>
                <small>{overview.data.student.studentCode}</small>
              </div>
              <dl>
                <div>
                  <dt>GPA tích lũy</dt>
                  <dd>{overview.data.cumulativeGpa ?? "—"}</dd>
                </div>
                <div>
                  <dt>Tín chỉ tích lũy</dt>
                  <dd>
                    {overview.data.accumulatedCredits ?? "—"}
                    {overview.data.requiredGraduationCredits != null && (
                      <small>
                        {" "}
                        / {overview.data.requiredGraduationCredits}
                      </small>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
            <p className="student-scope">{overview.data.scopeNotice}</p>
          </>
        ) : (
          <DataStatus error={overview?.error} />
        )}
      </Card>
      <Card title="Kết quả học tập">
        <label>
          Kỳ học{" "}
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
          >
            <option value="">Tất cả kỳ học</option>
            {overview?.data?.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.semesterName}
              </option>
            ))}
          </select>
        </label>
        {transcript?.data ? (
          <>
            {!transcript.data.semesters.length && (
              <p className="student-empty">Chưa có kết quả học tập.</p>
            )}
            {transcript.data.semesters.map((term) => (
              <section key={term.semester.id}>
                <h3>{term.semester.semesterName}</h3>
                <p>
                  GPA học kỳ {term.semesterGpa ?? "—"} · Tín chỉ đăng ký{" "}
                  {term.registeredCredits}
                </p>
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
                  rows={term.courses.map(({ enrollment: r }) => ({
                    id: r.enrollmentId,
                    cells: [
                      r.subjectCode,
                      r.subjectName,
                      r.credits,
                      r.componentScore1,
                      r.componentScore2,
                      r.processScore,
                      r.finalExamScore,
                      r.courseScore10,
                      r.courseScore4,
                      r.courseScoreLetter,
                    ],
                  }))}
                />
              </section>
            ))}
          </>
        ) : (
          <DataStatus error={transcript?.error} />
        )}
      </Card>
      <Card title="Chương trình đào tạo">
        {curriculum?.data ? (
          <>
            <p>
              {curriculum.data.curriculumName} ·{" "}
              {curriculum.data.requiredGraduationCredits} tín chỉ tốt nghiệp
            </p>
            {curriculum.data.semesters.map((term) => (
              <details key={term.semesterNumber}>
                <summary>Kỳ lộ trình {term.semesterNumber}</summary>
                <DataTable
                  headers={["Mã môn", "Học phần", "TC", "Loại"]}
                  rows={term.subjects.map((r) => ({
                    id: r.subjectId,
                    cells: [
                      r.subjectCode,
                      r.subjectName,
                      r.credits,
                      r.subjectType === "REQUIRED" ? "Bắt buộc" : "Tự chọn",
                    ],
                  }))}
                />
              </details>
            ))}
          </>
        ) : (
          <DataStatus error={curriculum?.error} />
        )}
      </Card>
    </>
  );
}

export function StudentRegistration() {
  const request = useLiveRequest();
  const calendar = useSemesters();
  const [selection, setSelection] = useState<string>();
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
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
    setError("");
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
      setError((e as Error).message);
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
    <>
      <h1>Đăng ký học phần</h1>
      <RegistrationSummary semesterId={semester} revision={revision} />
      <Card title="Kỳ đăng ký">
        {overview?.data ? (
          <fieldset disabled={busy}>
            <SemesterPicker
              semesters={registrationTerms}
              value={semester}
              onChange={(value) => {
                setSelection(value);
                setError("");
                setMessage("");
              }}
            />
          </fieldset>
        ) : (
          <DataStatus error={overview?.error} />
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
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
          <>
            <p>
              Đã đăng ký {data.registeredCredits} tín chỉ · Giới hạn{" "}
              {data.minimumCredits}–{data.maximumCredits} tín chỉ
            </p>
            <p>{data.scope.notice}</p>
            {!data.registrationAllowed && <p>Kỳ học hiện đóng đăng ký.</p>}
            {(data.warnings ?? []).map((w) => (
              <p key={w}>{w}</p>
            ))}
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
                ({
                  moduleClass: r,
                  prerequisitesMet,
                  missingPrerequisites,
                }) => ({
                  id: r.id,
                  cells: [
                    r.moduleClassCode,
                    r.subjectName,
                    r.credits,
                    r.lecturerName,
                    `${r.currentSize}/${r.maxCapacity}`,
                    prerequisitesMet
                      ? "Đạt"
                      : missingPrerequisites
                          .map((s) => s.subjectName)
                          .join(", "),
                    <button
                      className="btn"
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
          </>
        )}
      </Card>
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
    </>
  );
}
