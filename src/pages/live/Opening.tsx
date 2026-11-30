import { ArrowRight } from "lucide-react";
import { PortalDialog } from "../../components/common/PortalDialog";
import { DataTable } from "./LiveData";
import { FormSkeleton } from "../../components/common/Skeleton";
import "./opening.css";
import { useEffect, useRef, useState } from "react";
import type {
  SubjectResponse,
  OpeningSubjectResponse,
  ModuleClassResponse,
  ModuleClassCapacityResponse,
} from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";
import { errorMap } from "./ActionForm";
import { beginOperation, removeNotification } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useUI } from "../../context/UIContext";
type Group = { subjectId: string; capacities: string[]; confirmed: boolean };
const empty = (defaultCapacity: number): Group => ({
  subjectId: "",
  capacities: [String(defaultCapacity)],
  confirmed: false,
});
export function Opening({
  semesterId,
  semesterName,
  onPlan,
  onStageChange,
}: {
  semesterId: number;
  semesterName: string;
  onPlan: () => void;
  onStageChange: (step: 1 | 2) => void;
}) {
  const request = useLiveRequest();
  const { notify } = useUI();
  const mounted = useRef(false);
  const [subjects, setSubjects] = useState<SubjectResponse[]>([]),
    [groups, setGroups] = useState<Group[]>([]),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [suggest, setSuggest] = useState<OpeningSubjectResponse[]>(),
    [created, setCreated] = useState<ModuleClassResponse[]>(),
    [editing, setEditing] = useState(false),
    [capacity, setCapacity] = useState<ModuleClassCapacityResponse>(),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    let toastId: string | undefined;
    Promise.all([
      request<ModuleClassCapacityResponse>("moduleClassConfiguration"),
      readAllPages<SubjectResponse>(
        request,
        "subjectsSearch",
        new URLSearchParams({ status: "ACTIVE" }),
        () => active,
      ),
    ])
      .then(([config, s]) => {
        if (active) {
          setSubjects(s);
          setCapacity(config);
          setErrors({});
        }
      })
      .catch((e) => {
        if (active) {
          setErrors({ general: "Chưa tải được dữ liệu mở lớp." });
          toastId = notifyOperationFailure(e, `tải danh mục học phần và cấu hình sức chứa (${semesterName})`);
        }
      });
    return () => {
      active = false;
      if (toastId) removeNotification(toastId);
    };
  }, [request, retry, semesterName]);
  function edit(i: number, patch: Partial<Group>) {
    setGroups(groups.map((g, j) => (i === j ? { ...g, ...patch } : g)));
  }
  function useSuggestions() {
    if (!capacity || !suggest) return;
    const recommended = suggest.flatMap((subject) => {
      const needed = Math.max(
        0,
        subject.recommendedClassCount - subject.existingClassCount,
      );
      return needed
        ? [
            {
              subjectId: String(subject.subjectId),
              capacities: Array.from({ length: needed }, () =>
                String(capacity.defaultCapacity),
              ),
              confirmed: false,
            },
          ]
        : [];
    });
    setGroups(recommended);
    setEditing(true);
  }
  return (
    <section className="card opening-form">
      <header className="opening-heading">
        <div>
          <h2>Gợi ý môn và chốt lớp cần mở</h2>
          <p>
            Xem nhu cầu của kỳ đã chọn, sau đó quyết định số lớp và sức chứa.
          </p>
        </div>
      </header>
      {!capacity && (
        errors.general ? (
          <p role="alert">
            {errors.general}{" "}
            <button className="btn" onClick={() => setRetry((n) => n + 1)}>
              Thử lại
            </button>
          </p>
        ) : <FormSkeleton fields={3} />
      )}
      {created ? (
        <>
          <details className="opening-created">
            <summary>Xem {created.length} lớp vừa tạo</summary>
            <DataTable
              headers={[
                "Mã lớp học phần",
                "Học phần",
                "Sức chứa",
                "Trạng thái",
              ]}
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
          </details>
          <div className="opening-footer">
            <p className="opening-next">
              Tiếp theo, tạo phương án xếp lịch cho kỳ học vừa mở lớp.
            </p>
            <button type="button" className="btn primary" onClick={onPlan}>
              Tiếp tục xếp lịch <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        capacity && (
          <fieldset disabled={busy}>
            <div className="opening-term-tools">
              <button
                className="btn primary"
                onClick={async () => {
                  const operation = beginOperation(`Đang tải gợi ý mở lớp của ${semesterName}…`);
                  setBusy(true);
                  setErrors({});
                  try {
                    const suggestions = await request<OpeningSubjectResponse[]>("openingSubjects", semesterId);
                    if (!mounted.current) return;
                    setSuggest(suggestions);
                    if (!suggestions.length) operation.finish("Kỳ đã chọn chưa có học phần được đề xuất mở lớp.", "info");
                    onStageChange(2);
                  } catch (e) {
                    if (!mounted.current) return;
                    notifyOperationFailure(e, `tải gợi ý mở lớp của ${semesterName}`, { operation });
                    onStageChange(2);
                  } finally {
                    operation.cancel();
                    setBusy(false);
                  }
                }}
              >
                {suggest ? "Cập nhật gợi ý môn" : "Lấy gợi ý môn cần mở"}
              </button>
              {!suggest && (
                <span>
                  Sau khi xem gợi ý, bạn có thể chốt theo nhu cầu thực tế.
                </span>
              )}
            </div>
            {suggest && (
              <details className="opening-suggestions" open={!groups.length}>
                <summary>Gợi ý môn cần mở · {suggest.length} học phần</summary>
                {suggest.length ? (
                  <DataTable
                    headers={[
                      "Học phần",
                      "Sinh viên dự kiến",
                      "Lớp hiện có",
                      "Lớp đề xuất (tổng)",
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
              </details>
            )}
            {!groups.length && (suggest || errors.suggest) && (
              <div className="opening-choice">
                {!!suggest?.some(
                  (subject) =>
                    subject.recommendedClassCount > subject.existingClassCount,
                ) && (
                  <button
                    className="btn primary"
                    type="button"
                    onClick={useSuggestions}
                  >
                    Dùng số lớp gợi ý
                  </button>
                )}
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setGroups([empty(capacity.defaultCapacity)]);
                    setEditing(true);
                  }}
                >
                  Tự chọn học phần và số lớp
                </button>
              </div>
            )}
            {!!groups.length && !editing && (
              <button
                type="button"
                className="btn primary"
                onClick={() => setEditing(true)}
              >
                Tiếp tục chốt {groups.length} học phần
              </button>
            )}
            {editing && (
              <PortalDialog
                title="Chốt số lớp và sức chứa"
                subtitle={`Kỳ ${semesterName} · kiểm tra số lớp trước khi tạo`}
                wide
                busy={busy}
                onClose={() => setEditing(false)}
              >
                <div className="opening-subject-list">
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
                              edit(i, {
                                subjectId: e.target.value,
                                confirmed: false,
                              })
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
                          <label>
                            Số lớp cần mở
                            <input
                              type="number"
                              min="1"
                              max="50"
                              value={g.capacities.length}
                              onChange={(e) => {
                                const count = Number(e.target.value);
                                if (
                                  !Number.isInteger(count) ||
                                  count < 1 ||
                                  count > 50
                                )
                                  return;
                                edit(i, {
                                  capacities: Array.from(
                                    { length: count },
                                    (_, index) =>
                                      g.capacities[index] ??
                                      String(capacity.defaultCapacity),
                                  ),
                                });
                              }}
                            />
                          </label>
                          <label>
                            Sức chứa mỗi lớp
                            <input
                              type="number"
                              min="1"
                              max={capacity.maximumCapacity}
                              value={
                                g.capacities.every(
                                  (value) => value === g.capacities[0],
                                )
                                  ? g.capacities[0]
                                  : ""
                              }
                              placeholder="Đang tùy chỉnh"
                              onChange={(e) =>
                                edit(i, {
                                  capacities: g.capacities.map(
                                    () => e.target.value,
                                  ),
                                })
                              }
                            />
                          </label>
                          {g.capacities.length > 1 && (
                            <details className="opening-capacity-details">
                              <summary>Điều chỉnh sức chứa từng lớp</summary>
                              <div className="opening-capacity-grid">
                                {g.capacities.map((value, index) => (
                                  <label key={index}>
                                    Lớp {index + 1}
                                    <input
                                      type="number"
                                      min="1"
                                      max={capacity.maximumCapacity}
                                      value={value}
                                      onChange={(e) =>
                                        edit(i, {
                                          capacities: g.capacities.map(
                                            (item, number) =>
                                              number === index
                                                ? e.target.value
                                                : item,
                                          ),
                                        })
                                      }
                                    />
                                  </label>
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      </div>
                      <label className="opening-confirm">
                        <input
                          type="checkbox"
                          checked={g.confirmed}
                          onChange={(e) =>
                            edit(i, { confirmed: e.target.checked })
                          }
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
                          onClick={() =>
                            setGroups(groups.filter((_, j) => i !== j))
                          }
                        >
                          Bỏ học phần
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {!!groups.length && (
                  <div className="live-tools opening-footer">
                    <p className="opening-batch-summary">
                      Sắp mở{" "}
                      <strong>
                        {groups.reduce(
                          (total, group) => total + group.capacities.length,
                          0,
                        )}{" "}
                        lớp
                      </strong>{" "}
                      cho <strong>{groups.length} học phần</strong>.
                    </p>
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
                              classes: caps.map((maxCapacity) => ({
                                maxCapacity,
                              })),
                            };
                          }),
                        };
                        setErrors(err);
                        const firstError = Object.values(err)[0];
                        if (firstError) return notify(firstError, "warning", "Hãy kiểm tra thông tin mở lớp");
                        if (busy) return;
                        const operation = beginOperation(`Đang mở lớp học phần cho ${semesterName}…`);
                        setBusy(true);
                        try {
                          const added = await request<ModuleClassResponse[]>("moduleClassesCreateBatch", semesterId, body);
                          if (mounted.current) setCreated(added);
                          operation.finish(added.length
                            ? `Đã mở ${added.length} lớp học phần cho ${semesterName}.`
                            : `Không có lớp học phần nào được mở cho ${semesterName}.`, added.length ? "success" : "info");
                        } catch (e) {
                          if (mounted.current) setErrors(errorMap(e));
                          notifyOperationFailure(e, `mở lớp học phần cho ${semesterName}`, { operation });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Xác nhận mở lớp
                    </button>
                  </div>
                )}

              </PortalDialog>
            )}
          </fieldset>
        )
      )}
    </section>
  );
}
