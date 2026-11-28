import { announce } from "../../utils/notifications";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Card } from "../../components/common";
import { PortalDialog } from "../../components/common/PortalDialog";
import type {
  ModuleClassRosterResponse,
  ModuleClassSimpleResponse,
  ModuleClassStatus,
  PageResponse,
  ProcessScoreRosterResponse,
  UpdateProcessScoreRequest,
} from "../../services/api/backendContract";
import type { PageProps } from "../../types/navigation";
import { exportCsv } from "../../utils/exportCsv";
import { API_URLS } from "../../services/api/backendContract";
import { useLiveRequest, useLiveSpreadsheet } from "./client";
import {
  DataStatus,
  DataTable,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";
import "./teaching-page.css";

const classStatuses: Record<ModuleClassStatus, string> = {
  UNSCHEDULED: "Chưa xếp lịch",
  SCHEDULED: "Đã xếp lịch",
  OPEN: "Đang mở",
  CLOSED: "Đã đóng",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
};

const headers = [
  "MSSV",
  "Họ và tên",
  "TP1",
  "TP2",
  "Điểm quá trình",
  "Ghi chú",
];
const rosterScoreFormat = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 3,
});

export function TeachingPage({
  grading,
  onNavigate,
}: { grading: boolean } & PageProps) {
  const request = useLiveRequest();
  const terms = useSemesters();
  const [selected, setSemester] = useState<string>();
  const [selectedClass, setClass] = useState<ModuleClassSimpleResponse>();
  const classId = selectedClass?.id;
  const [page, setPage] = useState(0);
  const semester =
    selected ??
    String(
      terms?.data?.find((term) => term.status === "ONGOING")?.id ??
        terms?.data?.[0]?.id ??
        "",
    );
  const load = useCallback(
    () =>
      request<PageResponse<ModuleClassSimpleResponse>>(
        "rosterOptions",
        Number(semester),
        undefined,
        new URLSearchParams({ page: String(page) }),
      ),
    [request, semester, page],
  );
  const classes = useLiveData(semester ? load : undefined);
  const loadRoster = useCallback(
    () => request<ModuleClassRosterResponse>("classRoster", classId),
    [request, classId],
  );
  const roster = useLiveData(!grading && classId ? loadRoster : undefined);
  const rosterHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!grading && classId != null) rosterHeading.current?.focus();
  }, [classId, grading]);
  return (
    <div className="teaching-workspace">
      <h1>{grading ? "Quản lý điểm quá trình" : "Lớp học phần của tôi"}</h1>
      <Card className="teaching-assignments">
        <div className="teaching-toolbar">
          <div>
            <h2>Lớp được phân công</h2>
            {classes?.data && (
              <p>{classes.data.totalElements} lớp trong học kỳ</p>
            )}
          </div>
          {terms?.data ? (
            <SemesterPicker
              semesters={terms.data}
              value={semester}
              onChange={(value) => {
                setSemester(value);
                setClass(undefined);
                setPage(0);
              }}
            />
          ) : (
            <DataStatus error={terms?.error} />
          )}
        </div>
        {semester &&
          (classes?.data ? (
            <>
              <DataTable
                headers={[
                  "Mã lớp",
                  "Học phần",
                  "Sĩ số",
                  "Trạng thái",
                  "Thao tác",
                ]}
                rows={classes.data.content.map((r) => ({
                  id: r.id,
                  cells: [
                    <span className="teaching-class-code">
                      {r.moduleClassCode}
                    </span>,
                    <strong>{r.subjectName}</strong>,
                    <span className="teaching-capacity">
                      {r.currentSize} / {r.maxCapacity}
                    </span>,
                    <span
                      className={`teaching-class-status teaching-status-${r.status.toLowerCase()}`}
                    >
                      {classStatuses[r.status] ?? r.status}
                    </span>,
                    <button
                      className="btn teaching-class-action"
                      disabled={
                        grading &&
                        r.status !== "CLOSED" &&
                        r.status !== "COMPLETED"
                      }
                      aria-haspopup={grading ? "dialog" : undefined}
                      onClick={() => setClass(r)}
                    >
                      {grading ? "Nhập điểm" : "Xem danh sách"}
                    </button>,
                  ],
                }))}
              />
              {classes.data.totalPages > 1 && (
                <nav
                  className="teaching-pagination"
                  aria-label="Phân trang lớp học phần"
                >
                  <button
                    className="btn"
                    disabled={!page}
                    onClick={() => setPage((n) => n - 1)}
                  >
                    Trang trước
                  </button>
                  <span>
                    Trang {page + 1} / {classes.data.totalPages}
                  </span>
                  <button
                    className="btn"
                    disabled={classes.data.last}
                    onClick={() => setPage((n) => n + 1)}
                  >
                    Trang sau
                  </button>
                </nav>
              )}
            </>
          ) : (
            <DataStatus error={classes?.error} />
          ))}
        {!grading && (
          <div className="teaching-footer">
            <button className="btn" onClick={() => onNavigate("grades")}>
              Quản lý điểm quá trình →
            </button>
          </div>
        )}
      </Card>
      {grading && selectedClass && (
        <ProcessScoreDialog
          key={selectedClass.id}
          moduleClass={selectedClass}
          onClose={() => setClass(undefined)}
        />
      )}
      {!grading && classId != null && (
        <Card className="teaching-roster teaching-student-roster">
          <h2 ref={rosterHeading} tabIndex={-1}>
            Danh sách sinh viên
            {roster?.data && (
              <span>{roster.data.moduleClass.moduleClassCode}</span>
            )}
          </h2>
          {roster?.data ? (
            <RosterTable
              key={classId}
              classId={classId}
              students={roster.data.students}
              subjectName={roster.data.moduleClass.subjectName}
            />
          ) : (
            <DataStatus error={roster?.error} />
          )}
        </Card>
      )}
    </div>
  );
}

function RosterTable({
  classId,
  students,
  subjectName,
}: {
  classId: number;
  students: ModuleClassRosterResponse["students"];
  subjectName: string | null;
}) {
  const download = useLiveSpreadsheet();
  const [busy, setBusy] = useState(false);
  async function exportRoster() {
    setBusy(true);

    try {
      await download(
        API_URLS.moduleClassRosters.exportStudents(classId),
        `danh-sach-lop-${classId}.xlsx`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
    } catch (e) {
      announce((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  const hasNotes = students.some((row) => !!row.note?.trim());
  return (
    <>
      <div className="teaching-roster-tools">
        <div>
          {subjectName && <strong>{subjectName}</strong>}
          <p>{students.length} sinh viên</p>
        </div>
        <button
          className="btn"
          type="button"
          disabled={busy}
          onClick={() => void exportRoster()}
        >
          {busy ? "Đang xuất…" : "Xuất Excel"}
        </button>
      </div>
      {students.length ? (
        <DataTable
          headers={hasNotes ? headers : headers.slice(0, -1)}
          rows={students.map((row) => ({
            id: row.enrollmentId,
            cells: [
              <span className="teaching-class-code">{row.studentCode}</span>,
              <strong>{row.fullName}</strong>,
              ...[
                row.componentScore1,
                row.componentScore2,
                row.processScore,
              ].map((score) =>
                score == null ? "—" : rosterScoreFormat.format(score),
              ),
              ...(hasNotes ? [row.note?.trim() || "—"] : []),
            ],
          }))}
        />
      ) : (
        <p className="empty-state">Lớp này chưa có sinh viên.</p>
      )}
    </>
  );
}

type Draft = {
  componentScore1?: string;
  componentScore2?: string;
  note?: string;
};

function ProcessScoreDialog({
  moduleClass,
  onClose,
}: {
  moduleClass: ModuleClassSimpleResponse;
  onClose: () => void;
}) {
  const classId = moduleClass.id;
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const excelFormId = useId();
  const [revision, reload] = useState(0);
  const load = useCallback(
    () => request<ProcessScoreRosterResponse>("scoreRoster", classId),
    [request, classId],
  );
  const result = useLiveData(load, revision);
  const [savedRoster, setSavedRoster] = useState<ProcessScoreRosterResponse>();
  const roster = savedRoster ?? result?.data;
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [showExcel, setShowExcel] = useState(false);
  const [busy, setBusy] = useState(false);
  const changedCount = Object.keys(drafts).length;
  function update(id: number, key: keyof Draft, value: string) {
    setDrafts((old) => ({ ...old, [id]: { ...old[id], [key]: value } }));
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);

    try {
      await action();
    } catch (e) {
      announce((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    await run(async () => {
      const students = Object.entries(drafts).map(([id, draft]) => {
        const row: UpdateProcessScoreRequest = { enrollmentId: Number(id) };
        for (const key of ["componentScore1", "componentScore2"] as const) {
          const value = draft[key];
          if (value !== undefined)
            row[key] = value === "" ? null : Number(value);
        }
        if (draft.note !== undefined) row.note = draft.note;
        return row;
      });
      setSavedRoster(
        await request<ProcessScoreRosterResponse>("updateScores", classId, {
          students,
        }),
      );
      setDrafts({});
    });
  }
  return (
    <PortalDialog
      title="Bảng điểm quá trình"
      subtitle={`${moduleClass.moduleClassCode} · ${moduleClass.subjectName}`}
      onClose={onClose}
      busy={busy}
      wide
    >
      {roster ? (
        <>
          <div className="teaching-score-tools">
            <button
              className="btn"
              type="button"
              aria-expanded={showExcel}
              aria-controls={showExcel ? excelFormId : undefined}
              disabled={busy || !!changedCount}
              onClick={() => setShowExcel((shown) => !shown)}
            >
              Nhập điểm từ Excel
            </button>
          </div>
          {showExcel && (
            <form
              id={excelFormId}
              className="teaching-score-import"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                void run(async () => {
                  setSavedRoster(
                    await request<ProcessScoreRosterResponse>(
                      "importScores",
                      classId,
                      data,
                    ),
                  );
                  form.reset();
                  setShowExcel(false);
                });
              }}
            >
              <fieldset
                className="teaching-score-file-tools"
                disabled={busy || !!changedCount}
              >
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void run(() =>
                      download(
                        API_URLS.processScores.template(classId),
                        `mau-diem-${classId}.xlsx`,
                      ),
                    )
                  }
                >
                  Tải mẫu điểm
                </button>
                <label>
                  Tệp điểm Excel
                  <input name="file" type="file" accept=".xlsx" required />
                </label>
                <button className="btn primary">Nhập điểm Excel</button>
              </fieldset>
            </form>
          )}
          {roster.students.length ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <fieldset className="teaching-score-fields" disabled={busy}>
                <DataTable
                  headers={headers}
                  rows={roster.students.map((row) => {
                    const draft = drafts[row.enrollmentId];
                    return {
                      id: row.enrollmentId,
                      cells: [
                        <span className="teaching-class-code">
                          {row.studentCode}
                        </span>,
                        <strong>{row.fullName}</strong>,
                        ...(
                          ["componentScore1", "componentScore2"] as const
                        ).map((key, i) => (
                          <input
                            aria-label={`TP${i + 1} · ${row.studentCode}`}
                            type="number"
                            min="0"
                            max="10"
                            step="0.001"
                            value={draft?.[key] ?? row[key] ?? ""}
                            onChange={(e) =>
                              update(row.enrollmentId, key, e.target.value)
                            }
                          />
                        )),
                        row.processScore == null
                          ? "—"
                          : rosterScoreFormat.format(row.processScore),
                        <input
                          aria-label={`Ghi chú · ${row.studentCode}`}
                          maxLength={500}
                          value={draft?.note ?? row.note}
                          onChange={(e) =>
                            update(row.enrollmentId, "note", e.target.value)
                          }
                        />,
                      ],
                    };
                  })}
                />
                <div className="teaching-score-actions">
                  <span role="status">
                    {changedCount
                      ? `${changedCount} sinh viên có thay đổi chưa lưu`
                      : `${roster.students.length} sinh viên`}
                  </span>
                  <button className="btn primary" disabled={!changedCount}>
                    Lưu điểm
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={!roster.students.length}
                    onClick={() =>
                      exportCsv(
                        `diem-${roster.moduleClass.moduleClassCode}.csv`,
                        [
                          headers,
                          ...roster.students.map((row) => [
                            row.studentCode,
                            row.fullName,
                            row.componentScore1 ?? "",
                            row.componentScore2 ?? "",
                            row.processScore ?? "",
                            row.note,
                          ]),
                        ],
                      )
                    }
                  >
                    Xuất CSV điểm đã lưu
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <p className="teaching-score-empty">
              Lớp này hiện chưa có sinh viên đủ điều kiện nhập điểm quá trình.
            </p>
          )}
        </>
      ) : (
        <>
          <DataStatus error={result?.error} />
          {result?.error && (
            <button
              className="btn"
              type="button"
              onClick={() => reload((n) => n + 1)}
            >
              Thử lại
            </button>
          )}
        </>
      )}
    </PortalDialog>
  );
}
