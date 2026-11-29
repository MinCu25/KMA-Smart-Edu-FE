import { announce } from "../../utils/notifications";
import { useCallback, useState } from "react";
import {
  API_URLS,
  type CourseGradeResponse,
  type ModuleClassResponse,
  type PageResponse,
} from "../../services/api/backendContract";
import { readAllPages, useLiveRequest, useLiveSpreadsheet } from "./client";
import {
  DataStatus,
  DataTable,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";
import "./course-grades.css";

const formatCount = new Intl.NumberFormat("vi-VN");
const formatScore = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

export function CourseGrades() {
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const semesters = useSemesters();
  const [semesterId, setSemesterId] = useState("");
  const [classId, setClassId] = useState("");
  const [page, setPage] = useState(0);
  const [revision, reload] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const loadClasses = useCallback(
    () =>
      readAllPages<ModuleClassResponse>(
        request,
        "moduleClassesSearch",
        new URLSearchParams({ semesterId }),
      ),
    [request, semesterId],
  );
  const classes = useLiveData(semesterId ? loadClasses : undefined);
  const selectedClass = classes?.data?.find(
    (item) => String(item.id) === classId,
  );
  const loadGrades = useCallback(
    () =>
      request<PageResponse<CourseGradeResponse>>(
        "courseGrades",
        undefined,
        undefined,
        new URLSearchParams({
          moduleClassId: classId,
          page: String(page),
          size: "20",
        }),
      ),
    [request, classId, page],
  );
  const result = useLiveData(selectedClass ? loadGrades : undefined, revision);
  const grades = result?.data;

  function selectClass(nextId: string) {
    setClassId(nextId);
    setPage(0);

    setMessage("");
  }

  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true);

    setMessage("");
    try {
      await action();
      if (success) {
        setMessage(success);
        reload((value) => value + 1);
      }
    } catch (failure) {
      announce(
        failure instanceof Error ? failure.message : "Thao tác chưa hoàn tất.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="course-grades">
      <header className="course-grade-heading">
        <h1>Điểm thi học phần</h1>
      </header>

      <fieldset className="course-grade-filters" disabled={busy}>
        <SemesterPicker
          semesters={semesters?.data ?? []}
          value={semesterId}
          onChange={(value) => {
            setSemesterId(value);
            selectClass("");
          }}
        />
        <label>
          Lớp học phần
          <select
            value={classId}
            disabled={!classes?.data?.length}
            onChange={(event) => selectClass(event.target.value)}
          >
            <option value="">
              {semesterId && !classes ? "Đang tải lớp…" : "Chọn lớp học phần"}
            </option>
            {classes?.data?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.moduleClassCode} ·{" "}
                {item.subjectName || item.subjectCode || "Học phần"}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {(!semesters || semesters.error) && (
        <DataStatus error={semesters?.error} />
      )}
      {semesters?.data?.length === 0 && (
        <p className="course-grade-state">Chưa có kỳ học.</p>
      )}
      {classes?.error && <DataStatus error={classes.error} />}
      {classes?.data?.length === 0 && (
        <p className="course-grade-state">Kỳ này chưa có lớp học phần.</p>
      )}

      {message && (
        <p className="course-grade-message" role="status">
          {message}
        </p>
      )}

      {selectedClass ? (
        <section
          className="course-grade-results"
          aria-labelledby="course-grade-list-heading"
        >
          <header className="course-grade-results-heading">
            <div>
              <h2 id="course-grade-list-heading">
                {selectedClass.subjectName ||
                  selectedClass.subjectCode ||
                  "Bảng điểm thi"}
              </h2>
              <p>Mã lớp · {selectedClass.moduleClassCode}</p>
              <p>Lưu hoặc nhập lại điểm thi sẽ tính lại tổng kết theo thang điểm hiện hành.</p>
            </div>
            {grades && (
              <span className="course-grade-count">
                {formatCount.format(grades.totalElements)} sinh viên
              </span>
            )}
          </header>

          <fieldset className="course-grade-excel" disabled={busy}>
            <legend>Nhập điểm hàng loạt</legend>
            <form
              key={selectedClass.id}
              className="course-grade-upload"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                void run(async () => {
                  await request("courseGradeImport", selectedClass.id, data);
                  form.reset();
                }, "Đã nhập điểm từ Excel.");
              }}
            >
              <input
                aria-label="Tệp điểm thi Excel"
                name="file"
                type="file"
                accept=".xlsx"
                required
              />
              <button className="btn primary">Nhập điểm Excel</button>
            </form>
            <button
              className="btn"
              type="button"
              onClick={() =>
                void run(() =>
                  download(
                    API_URLS.courseGrades.template(selectedClass.id),
                    `${selectedClass.moduleClassCode}-diem-thi.xlsx`,
                  ),
                )
              }
            >
              Tải mẫu Excel
            </button>
          </fieldset>

          {grades ? (
            <>
              {grades.content.length ? (
                <DataTable
                  headers={[
                    "MSSV",
                    "Họ và tên",
                    "Điểm thi",
                    "Tổng kết hệ 10",
                    "Điểm chữ",
                    "Hệ 4",
                    "Cập nhật điểm",
                  ]}
                  rows={grades.content.map((row) => ({
                    id: row.enrollmentId,
                    cells: [
                      <span className="course-grade-student-code">
                        {row.studentCode}
                      </span>,
                      row.fullName,
                      <span className="course-grade-score">
                        {row.finalExamScore == null
                          ? "—"
                          : formatScore.format(row.finalExamScore)}
                      </span>,
                      row.courseScore10 == null
                        ? "—"
                        : formatScore.format(row.courseScore10),
                      row.courseScoreLetter,
                      row.courseScore4 == null
                        ? "—"
                        : row.courseScore4.toFixed(1),
                      row.gradeLocked ? (
                        <span className="course-grade-locked">
                          Đã khóa điểm
                        </span>
                      ) : (
                        <form
                          className="course-grade-edit"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const score = Number(
                              new FormData(event.currentTarget).get("score"),
                            );
                            if (
                              !Number.isFinite(score) ||
                              score < 0 ||
                              score > 10
                            ) {
                              announce("Điểm thi phải từ 0 đến 10.", "error");
                              return;
                            }
                            void run(
                              () =>
                                request("courseGradeUpdate", row.enrollmentId, {
                                  finalExamScore: score,
                                }),
                              `Đã lưu điểm cho ${row.studentCode}.`,
                            );
                          }}
                        >
                          <input
                            aria-label={`Điểm thi của ${row.studentCode}`}
                            name="score"
                            type="text"
                            inputMode="decimal"
                            pattern={String.raw`(?:[0-9]+(?:\.[0-9]{0,3}0*)?|\.[0-9]{1,3}0*)`}
                            placeholder="Ví dụ 7.5"
                            title="Nhập điểm từ 0 đến 10 với tối đa 3 chữ số thập phân, ví dụ 7.5."
                            onChange={({ currentTarget }) => {
                              if (currentTarget.value.includes(",")) {
                                const caret = currentTarget.selectionStart;
                                currentTarget.value =
                                  currentTarget.value.replaceAll(",", ".");
                                currentTarget.setSelectionRange(caret, caret);
                              }
                            }}
                            required
                            disabled={busy}
                            defaultValue={
                              row.finalExamScore == null
                                ? ""
                                : formatScore.format(row.finalExamScore)
                            }
                          />
                          <button className="btn" disabled={busy}>
                            Lưu
                          </button>
                        </form>
                      ),
                    ],
                  }))}
                />
              ) : (
                <p className="course-grade-state">
                  Lớp này chưa có sinh viên trong bảng điểm.
                </p>
              )}
              {grades.totalPages > 1 && (
                <nav
                  className="course-grade-pagination"
                  aria-label="Phân trang bảng điểm"
                >
                  <button
                    className="btn"
                    disabled={busy || !page}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    Trang trước
                  </button>
                  <span>
                    Trang {page + 1} / {grades.totalPages}
                  </span>
                  <button
                    className="btn"
                    disabled={busy || grades.last}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Trang sau
                  </button>
                </nav>
              )}
            </>
          ) : (
            <DataStatus error={result?.error} />
          )}
        </section>
      ) : (
        <p className="course-grade-state">
          Chọn kỳ học và lớp học phần để xem bảng điểm.
        </p>
      )}
    </section>
  );
}
