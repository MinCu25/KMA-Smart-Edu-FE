import { useCallback, useState } from "react";
import { Card } from "../../components/common";
import type {
  ModuleClassRosterResponse,
  ModuleClassSimpleResponse,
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

const headers = [
  "MSSV",
  "Họ và tên",
  "TP1",
  "TP2",
  "Điểm quá trình",
  "Ghi chú",
];

export function TeachingPage({
  grading,
  onNavigate,
}: { grading: boolean } & PageProps) {
  const request = useLiveRequest();
  const terms = useSemesters();
  const [selected, setSemester] = useState<string>();
  const [classId, setClassId] = useState<number>();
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
  const op = grading ? "scoreRoster" : "classRoster";
  const [revision, reload] = useState(0);
  const loadRoster = useCallback(
    () =>
      request<ProcessScoreRosterResponse | ModuleClassRosterResponse>(
        op,
        classId,
      ),
    [request, classId, op],
  );
  const roster = useLiveData(classId ? loadRoster : undefined, revision);
  return (
    <>

      <h1>{grading ? "Quản lý điểm quá trình" : "Lớp học phần của tôi"}</h1>
      <Card title="Lớp được phân công">
        {terms?.data ? (
          <SemesterPicker
            semesters={terms.data}
            value={semester}
            onChange={(value) => {
              setSemester(value);
              setClassId(undefined);
              setPage(0);
            }}
          />
        ) : (
          <DataStatus error={terms?.error} />
        )}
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
                    r.moduleClassCode,
                    r.subjectName,
                    `${r.currentSize}/${r.maxCapacity}`,
                    r.status,
                    <button
                      className="btn"
                      disabled={
                        grading &&
                        r.status !== "CLOSED" &&
                        r.status !== "COMPLETED"
                      }
                      onClick={() => setClassId(r.id)}
                    >
                      {grading ? "Nhập điểm" : "Xem danh sách"}
                    </button>,
                  ],
                }))}
              />
              <button
                className="btn"
                disabled={!page}
                onClick={() => setPage((n) => n - 1)}
              >
                Trang trước
              </button>
              <button
                className="btn"
                disabled={classes.data.last}
                onClick={() => setPage((n) => n + 1)}
              >
                Trang sau
              </button>
            </>
          ) : (
            <DataStatus error={classes?.error} />
          ))}
        {!grading && (
          <button className="btn" onClick={() => onNavigate("grades")}>
            Quản lý điểm
          </button>
        )}
      </Card>
      {classId != null && (
        <Card
          title={
            roster?.data?.moduleClass.moduleClassCode ?? "Danh sách sinh viên"
          }
        >
          {roster?.data ? (
            grading ? (
              <ScoreForm
                roster={roster.data as ProcessScoreRosterResponse}
                classId={classId}
                onSaved={() => reload((n) => n + 1)}
              />
            ) : (
              <RosterTable
                key={classId}
                classId={classId}
                students={roster.data.students}
              />
            )
          ) : (
            <DataStatus error={roster?.error} />
          )}
        </Card>
      )}
    </>
  );
}

function RosterTable({
  classId,
  students,
}: {
  classId: number;
  students: ModuleClassRosterResponse["students"];
}) {
  const download = useLiveSpreadsheet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function exportRoster() {
    setBusy(true);
    setError("");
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
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DataTable
        headers={headers}
        rows={students.map((row) => ({
          id: row.enrollmentId,
          cells: [
            row.studentCode,
            row.fullName,
            row.componentScore1,
            row.componentScore2,
            row.processScore,
            row.note,
          ],
        }))}
      />
      <button
        className="btn"
        disabled={busy}
        onClick={() => void exportRoster()}
      >
        Xuất danh sách Excel
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

type Draft = {
  componentScore1?: string;
  componentScore2?: string;
  note?: string;
};

function ScoreForm({
  roster,
  classId,
  onSaved,
}: {
  roster: ProcessScoreRosterResponse;
  classId: number;
  onSaved: () => void;
}) {
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function update(id: number, key: keyof Draft, value: string) {
    setDrafts((old) => ({ ...old, [id]: { ...old[id], [key]: value } }));
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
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
      await request<ProcessScoreRosterResponse>("updateScores", classId, {
        students,
      });
      onSaved();
    });
  }
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy}>
          <DataTable
            headers={headers}
            rows={roster.students.map((row) => {
              const draft = drafts[row.enrollmentId];
              return {
                id: row.enrollmentId,
                cells: [
                  row.studentCode,
                  row.fullName,
                  ...(["componentScore1", "componentScore2"] as const).map(
                    (key, i) => (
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
                    ),
                  ),
                  row.processScore,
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
          <button
            className="btn primary"
            disabled={!Object.keys(drafts).length}
          >
            Lưu điểm
          </button>
          <button
            type="button"
            className="btn"
            disabled={!roster.students.length}
            onClick={() =>
              exportCsv(`diem-${roster.moduleClass.moduleClassCode}.csv`, [
                headers,
                ...roster.students.map((row) => [
                  row.studentCode,
                  row.fullName,
                  row.componentScore1 ?? "",
                  row.componentScore2 ?? "",
                  row.processScore ?? "",
                  row.note,
                ]),
              ])
            }
          >
            Xuất CSV điểm đã lưu
          </button>
        </fieldset>
      </form>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void run(async () => {
            await request<ProcessScoreRosterResponse>(
              "importScores",
              classId,
              data,
            );
            onSaved();
          });
        }}
      >
        <fieldset
          className="management-toolbar"
          disabled={busy || !!Object.keys(drafts).length}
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
            Tệp điểm Excel{" "}
            <input name="file" type="file" accept=".xlsx" required />
          </label>
          <button className="btn">Nhập điểm Excel</button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
