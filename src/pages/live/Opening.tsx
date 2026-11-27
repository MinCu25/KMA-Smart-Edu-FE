import { CheckCircle2, ArrowRight } from "lucide-react";
import { DataTable } from "./LiveData";
import "./opening.css";
import { useEffect, useState } from "react";
import type {
  SemesterResponse,
  SubjectResponse,
  OpeningSubjectResponse,
  ModuleClassResponse,
  ModuleClassCapacityResponse,
} from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";
import { message, errorMap, show } from "./ActionForm";
import { useUI } from "../../context/UIContext";
type Group = { subjectId: string; capacities: string[]; confirmed: boolean };
const empty = (defaultCapacity: number): Group => ({
  subjectId: "",
  capacities: [String(defaultCapacity)],
  confirmed: false,
});
export function Opening({ back }: { back: () => void }) {
  const request = useLiveRequest(),
    { notify, notifyError } = useUI();
  const [terms, setTerms] = useState<SemesterResponse[]>([]),
    [subjects, setSubjects] = useState<SubjectResponse[]>([]),
    [term, setTerm] = useState(""),
    [groups, setGroups] = useState<Group[]>([]),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [suggest, setSuggest] = useState<OpeningSubjectResponse[]>(),
    [created, setCreated] = useState<ModuleClassResponse[]>(),
    [capacity, setCapacity] = useState<ModuleClassCapacityResponse>(),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([
      request<ModuleClassCapacityResponse>("moduleClassConfiguration"),
      readAllPages<SemesterResponse>(
        request,
        "semestersSearch",
        undefined,
        () => active,
      ),
      readAllPages<SubjectResponse>(
        request,
        "subjectsSearch",
        new URLSearchParams({ status: "ACTIVE" }),
        () => active,
      ),
    ])
      .then(([config, t, s]) => {
        if (active) {
          setTerms(t.filter((x) => !x.isLocked && x.status !== "ENDED"));
          setSubjects(s);
          setGroups([empty(config.defaultCapacity)]);
          setCapacity(config);
          setErrors({});
        }
      })
      .catch((e) => {
        if (active) {
          const error = message(e);
          setErrors({ general: error });
          notifyError(error);
        }
      });
    return () => {
      active = false;
    };
  }, [request, retry, notifyError]);
  function edit(i: number, patch: Partial<Group>) {
    setGroups(groups.map((g, j) => (i === j ? { ...g, ...patch } : g)));
  }
  return (
    <section className="card opening-form">
      <header className="opening-heading">
        <h2>Mở lớp học phần theo kỳ</h2>
        <button className="btn" disabled={busy} onClick={back}>
          ← Danh sách lớp
        </button>
      </header>
      {!capacity && (
        <p>
          {errors.general || "Đang tải kỳ học, học phần và cấu hình sức chứa…"}{" "}
          {errors.general && (
            <button className="btn" onClick={() => setRetry((n) => n + 1)}>
              Thử lại
            </button>
          )}
        </p>
      )}
      {created ? (
        <>
          <div className="opening-success" role="status">
            <CheckCircle2 size={25} aria-hidden="true" />
            <div>
              <h3>Đã tạo {created.length} lớp học phần</h3>
              <p>
                {show(
                  "semesterName",
                  terms.find((item) => String(item.id) === term)
                    ?.semesterName ?? "",
                )}
              </p>
            </div>
          </div>
          <DataTable
            headers={["Mã lớp học phần", "Học phần", "Sức chứa", "Trạng thái"]}
            rows={created.map((c) => ({
              id: c.id,
              cells: [
                <strong className="opening-class-code">
                  {c.moduleClassCode}
                </strong>,
                c.subjectName,
                <span>{c.maxCapacity} sinh viên</span>,
                <span className="opening-status">
                  {c.status === "UNSCHEDULED" ? "Chưa xếp lịch" : c.status}
                </span>,
              ],
            }))}
          />
          <div className="opening-footer">
            <p className="opening-next">
              Tiếp theo, vào tab Xếp lịch để phân công giảng viên và phòng học.
            </p>
            <button type="button" className="btn primary" onClick={back}>
              Xem danh sách lớp <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        capacity && (
          <fieldset disabled={busy}>
            <div className="opening-term-tools">
              <label>
                Kỳ học
                <select
                  value={term}
                  onChange={(e) => {
                    setTerm(e.target.value);
                    setSuggest(undefined);
                    setGroups([empty(capacity.defaultCapacity)]);
                    setErrors({});
                  }}
                >
                  <option value="">Chọn kỳ học</option>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {show("semesterName", t.semesterName)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn"
                disabled={!term}
                onClick={async () => {
                  setBusy(true);
                  setErrors({});
                  try {
                    setSuggest(
                      await request<OpeningSubjectResponse[]>(
                        "openingSubjects",
                        Number(term),
                      ),
                    );
                  } catch (e) {
                    setErrors({ suggest: message(e) });
                    notifyError(message(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Xem gợi ý học phần
              </button>
            </div>
            {errors.term && <p className="field-error">{errors.term}</p>}
            {errors.suggest && (
              <p role="alert">
                {errors.suggest} Bạn vẫn có thể chọn học phần bên dưới.
              </p>
            )}
            {suggest && (
              <section
                className="opening-suggestions"
                aria-labelledby="opening-suggestions-title"
              >
                <header>
                  <h3 id="opening-suggestions-title">Gợi ý mở lớp</h3>
                  <span>{suggest.length} học phần</span>
                </header>
                {suggest.length ? (
                  <DataTable
                    headers={[
                      "Học phần",
                      "Sinh viên dự kiến",
                      "Lớp hiện có",
                      "Lớp đề xuất",
                    ]}
                    rows={suggest.map((subject) => ({
                      id: subject.subjectId,
                      cells: [
                        <>
                          <strong>{subject.subjectName}</strong>
                          <small>{subject.subjectCode}</small>
                        </>,
                        <>
                          <strong>{subject.expectedStudentCount}</strong>
                          <small>
                            Đúng kỳ {subject.onTimeStudentCount} · Học lại{" "}
                            {subject.retakeStudentCount} · Học chậm{" "}
                            {subject.missedStudentCount}
                          </small>
                        </>,
                        subject.existingClassCount,
                        <strong className="opening-recommended">
                          {subject.recommendedClassCount}
                        </strong>,
                      ],
                    }))}
                  />
                ) : (
                  <p className="opening-suggestion-empty">
                    Kỳ này chưa có học phần được gợi ý.
                  </p>
                )}
              </section>
            )}
            <h3>Danh sách lớp cần mở</h3>
            {groups.map((g, i) => (
              <div key={i} className="opening-subject">
                <div className="opening-subject-heading">
                  <strong>Học phần {i + 1}</strong>
                  <span>{g.capacities.length} lớp dự kiến</span>
                </div>
                <div className="opening-subject-fields">
                  <label className="opening-subject-select">
                    Học phần
                    <select
                      value={g.subjectId}
                      onChange={(e) =>
                        edit(i, { subjectId: e.target.value, confirmed: false })
                      }
                    >
                      <option value="">Chọn học phần</option>
                      {subjects.map((s) => (
                        <option value={s.id} key={s.id}>
                          {s.subjectCode} · {s.subjectName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="opening-capacities">
                    {g.capacities.map((v, j) => (
                      <div key={j} className="opening-row">
                        <label>
                          Sức chứa lớp {j + 1}
                          <input
                            type="number"
                            min="1"
                            max={capacity.maximumCapacity}
                            value={v}
                            onChange={(e) =>
                              edit(i, {
                                capacities: g.capacities.map((n, k) =>
                                  k === j ? e.target.value : n,
                                ),
                              })
                            }
                          />
                        </label>
                        {g.capacities.length > 1 && (
                          <button
                            className="btn"
                            onClick={() =>
                              edit(i, {
                                capacities: g.capacities.filter(
                                  (_, k) => k !== j,
                                ),
                              })
                            }
                          >
                            Bỏ lớp {j + 1}
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      className="btn"
                      onClick={() =>
                        edit(i, {
                          capacities: [
                            ...g.capacities,
                            String(capacity.defaultCapacity),
                          ],
                        })
                      }
                    >
                      Thêm lớp cho học phần
                    </button>
                  </div>
                </div>
                <label className="opening-confirm">
                  <input
                    type="checkbox"
                    checked={g.confirmed}
                    onChange={(e) => edit(i, { confirmed: e.target.checked })}
                  />{" "}
                  Tôi đồng ý mở thêm nếu môn này đã có lớp
                </label>
                {Object.entries(errors)
                  .filter(([k]) => k.startsWith("subjects[" + i + "]"))
                  .map(([k, v]) => (
                    <p key={k} className="field-error">
                      {v}
                    </p>
                  ))}
                {groups.length > 1 && (
                  <button
                    className="btn"
                    onClick={() => setGroups(groups.filter((_, j) => i !== j))}
                  >
                    Bỏ học phần
                  </button>
                )}
              </div>
            ))}
            <div className="live-tools opening-footer">
              <button
                className="btn"
                onClick={() =>
                  setGroups([...groups, empty(capacity.defaultCapacity)])
                }
              >
                Thêm học phần
              </button>
              <button
                className="btn primary"
                onClick={async () => {
                  const err: Record<string, string> = {};
                  if (!term) err.term = "Vui lòng chọn kỳ.";
                  const body = {
                    subjects: groups.map((g, i) => {
                      const caps = g.capacities.map(Number);
                      if (
                        !g.subjectId ||
                        groups.some(
                          (other, j) =>
                            j < i && other.subjectId === g.subjectId,
                        )
                      )
                        err["subjects[" + i + "].subjectId"] =
                          "Chọn học phần khác với các dòng còn lại.";
                      if (
                        caps.some(
                          (n) =>
                            !Number.isInteger(n) ||
                            n < 1 ||
                            n > capacity.maximumCapacity,
                        )
                      )
                        err["subjects[" + i + "].classes"] =
                          `Mỗi sức chứa phải là số nguyên từ 1 đến ${capacity.maximumCapacity}.`;
                      return {
                        subjectId: Number(g.subjectId),
                        confirmAdditionalClasses: g.confirmed,
                        classes: caps.map((maxCapacity) => ({ maxCapacity })),
                      };
                    }),
                  };
                  setErrors(err);
                  const firstError = Object.values(err)[0];
                  if (firstError) return notifyError(firstError);
                  setBusy(true);
                  try {
                    setCreated(
                      await request<ModuleClassResponse[]>(
                        "moduleClassesCreateBatch",
                        Number(term),
                        body,
                      ),
                    );
                    notify("Đã mở các lớp học phần.");
                  } catch (e) {
                    setErrors({ ...errorMap(e), general: message(e) });
                    notifyError(message(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Xác nhận mở lớp
              </button>
            </div>
            {errors.general && <p role="alert">{errors.general}</p>}
          </fieldset>
        )
      )}
    </section>
  );
}
