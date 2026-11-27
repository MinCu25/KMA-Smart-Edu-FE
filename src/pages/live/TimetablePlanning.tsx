import { useErrorToast } from "../../hooks/useErrorToast";
import { ApiError } from "../../services/api/httpClient";
import { Megaphone, RotateCcw, Info, CheckCircle2 } from "lucide-react";
import { useUI } from "../../context/UIContext";
import { CalendarPlus, FolderOpen, Pin, ChevronDown } from "lucide-react";
import "./planning-actions.css";
import {
  DataTable,
  DataStatus,
  SemesterPicker,
  useSemesters,
} from "./LiveData";
import { useEffect, useState } from "react";
import { Card } from "../../components/common";
import type {
  ModuleClassPublicationResponse,
  TimetablePlanResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";

const activeStates = new Set(["QUEUED", "RUNNING", "STOP_REQUESTED"]);

export function ClassPlanningTab({
  mode,
  onChanged,
}: {
  mode: "planning" | "publication";
  onChanged: () => void;
}) {
  const terms = useSemesters();
  const [selected, setSelected] = useState("");
  return (
    <>
      <Card title="Chọn kỳ học">
        {terms?.data ? (
          <SemesterPicker
            semesters={terms.data}
            value={selected}
            onChange={setSelected}
          />
        ) : (
          <DataStatus error={terms?.error} />
        )}
      </Card>
      {selected && (
        <TimetablePlanning
          key={selected}
          mode={mode}
          semesterId={Number(selected)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}

export function TimetablePlanning({
  semesterId,
  onChanged,
  mode = "both",
}: {
  semesterId: number;
  mode?: "planning" | "publication" | "both";
  onChanged: () => void;
}) {
  const request = useLiveRequest();
  const { setDialog } = useUI();
  const [plan, setPlan] = useState<TimetablePlanResponse>();
  const [openExisting, setOpenExisting] = useState(false);
  const [planId, setPlanId] = useState("");
  const [pinned, setPinned] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useErrorToast(error);
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [changed, setChanged] = useState(false);
  const active = !!plan && activeStates.has(plan.state);
  useEffect(() => {
    if (!plan || !active || busy || error) return;
    let current = true;
    const timer = setTimeout(() => {
      request<TimetablePlanResponse>("readTimetablePlan", plan.id)
        .then((result) => {
          if (current) setPlan(result);
        })
        .catch((e) => {
          if (current) setError(e.message);
        });
    }, 2500);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [plan, active, busy, error, request]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setErrorDetails([]);
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError) {
        const labels = new Map<string, Promise<string>>();
        const details = await Promise.all(
          e.errors.map(async (detail) => {
            const subject = /^subjects\[(\d+)\]/.exec(detail.field);
            const moduleClass = /^moduleClasses\[(\d+)\]/.exec(detail.field);
            const id = subject?.[1] ?? moduleClass?.[1];
            if (!id) return detail.message;
            const key = (subject ? "subject:" : "class:") + id;
            if (!labels.has(key)) {
              labels.set(
                key,
                (subject
                  ? request<{ subjectCode: string; subjectName: string }>(
                      "subjectGet",
                      Number(id),
                    ).then(
                      (item) => `${item.subjectCode} — ${item.subjectName}`,
                    )
                  : request<{
                      moduleClassCode: string;
                      subjectName: string | null;
                    }>("moduleClassGet", Number(id)).then((item) =>
                      [item.moduleClassCode, item.subjectName]
                        .filter(Boolean)
                        .join(" — "),
                    )
                ).catch(() =>
                  subject ? `Học phần #${id}` : `Lớp học phần #${id}`,
                ),
              );
            }
            return `${await labels.get(key)} · ${detail.message}`;
          }),
        );
        setErrorDetails(details);
      }
    } finally {
      setBusy(false);
    }
  }
  function update(result: TimetablePlanResponse) {
    if (result.semesterId !== semesterId)
      throw Error("Phương án thuộc kỳ học khác.");
    setPlan(result);
    setPlanId(String(result.id));
  }
  function publication(withdraw: boolean) {
    setDialog({
      title: withdraw
        ? "Thu hồi công bố lớp học phần?"
        : "Công bố lớp học phần?",
      body: withdraw
        ? "Các lớp đang mở trong kỳ đã chọn sẽ được thu hồi công bố."
        : "Tất cả lớp đủ điều kiện trong kỳ đã chọn sẽ được công bố để sinh viên đăng ký.",
      confirm: withdraw ? "Thu hồi công bố" : "Công bố lớp",
      action: () =>
        run(async () => {
          const result = await request<ModuleClassPublicationResponse>(
            withdraw ? "withdrawClasses" : "publishClasses",
            semesterId,
            { selectAll: true },
          );
          setChanged(result.changedClassCount > 0);
          setNotice(
            result.changedClassCount > 0
              ? `Đã ${withdraw ? "thu hồi công bố" : "công bố"} ${result.changedClassCount} lớp học phần.`
              : withdraw
                ? "Kỳ này không có lớp đang mở để thu hồi công bố."
                : "Kỳ này không có lớp ở trạng thái đã xếp lịch để công bố.",
          );
          onChanged();
        }),
    });
  }
  return (
    <Card
      title={
        mode === "planning"
          ? "Xếp lịch học"
          : mode === "publication"
            ? "Công bố đăng ký"
            : "Xếp lịch và công bố lớp học phần"
      }
    >
      <fieldset disabled={busy}>
        {mode !== "publication" && (
          <>
            <div className="planning-actions">
              <div
                className="planning-switch"
                role="group"
                aria-label="Thao tác phương án"
              >
                <button
                  type="button"
                  aria-pressed={!openExisting}
                  onClick={() => setOpenExisting(false)}
                >
                  <CalendarPlus size={17} />
                  Tạo mới
                </button>
                <button
                  type="button"
                  aria-pressed={openExisting}
                  onClick={() => setOpenExisting(true)}
                >
                  <FolderOpen size={17} />
                  Mở phương án
                </button>
              </div>
              {!openExisting ? (
                <div className="planning-controls">
                  <details>
                    <summary>
                      <Pin size={15} />
                      Giữ lịch lớp đã xếp
                      <ChevronDown size={14} />
                    </summary>
                    <label>
                      ID lớp giữ nguyên (phân cách bằng dấu phẩy){" "}
                      <input
                        value={pinned}
                        onChange={(e) => setPinned(e.target.value)}
                      />
                    </label>
                  </details>
                  <button
                    className="btn primary"
                    disabled={active}
                    onClick={() =>
                      void run(async () => {
                        const ids = pinned.trim()
                          ? pinned.split(",").map((s) => Number(s.trim()))
                          : [];
                        if (
                          ids.some((id) => !Number.isSafeInteger(id) || id < 1)
                        )
                          throw Error("ID lớp phải là số nguyên dương.");
                        update(
                          await request<TimetablePlanResponse>(
                            "createTimetablePlan",
                            semesterId,
                            { pinnedModuleClassIds: [...new Set(ids)] },
                          ),
                        );
                      })
                    }
                  >
                    Tạo phương án
                  </button>
                </div>
              ) : (
                <div className="planning-controls">
                  <label>
                    ID phương án{" "}
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={planId}
                      onChange={(e) => setPlanId(e.target.value)}
                    />
                  </label>
                  <button
                    className="btn"
                    disabled={
                      !Number.isSafeInteger(Number(planId)) ||
                      Number(planId) < 1
                    }
                    onClick={() =>
                      void run(async () => {
                        update(
                          await request<TimetablePlanResponse>(
                            "readTimetablePlan",
                            Number(planId),
                          ),
                        );
                      })
                    }
                  >
                    Tải phương án
                  </button>
                </div>
              )}
            </div>
            {plan && (
              <>
                <div
                  className={`plan-outcome ${plan.canApply || plan.state === "APPLIED" ? "is-ready" : plan.violations.length ? "is-warning" : ""}`}
                >
                  <div className="plan-outcome-heading">
                    {plan.violations.length ? (
                      <Info size={23} aria-hidden="true" />
                    ) : (
                      <CalendarPlus size={23} aria-hidden="true" />
                    )}
                    <div>
                      <small>
                        Phương án #{plan.id} · Phiên bản {plan.revision}
                      </small>
                      <h3 role="status">
                        {
                          {
                            QUEUED: "Đang chờ xếp lịch",
                            RUNNING: "Đang tìm lịch phù hợp",
                            STOP_REQUESTED: "Đang dừng xếp lịch",
                            FEASIBLE: "Phương án sẵn sàng áp dụng",
                            NO_FEASIBLE_SOLUTION: "Chưa tìm được lịch hợp lệ",
                            STOPPED: "Đã dừng xếp lịch",
                            FAILED: "Xếp lịch thất bại",
                            INTERRUPTED: "Xếp lịch bị gián đoạn",
                            APPLIED: "Đã áp dụng thời khóa biểu",
                          }[plan.state]
                        }
                      </h3>
                    </div>
                  </div>
                  {!!plan.violations.length && (
                    <div className="plan-issues">
                      <strong>
                        Cần kiểm tra {plan.violations.length} điều kiện
                      </strong>
                      <ul>
                        {plan.violations.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="management-toolbar">
                  <button
                    className="btn"
                    disabled={!active || plan.state === "STOP_REQUESTED"}
                    onClick={() =>
                      void run(async () => {
                        update(
                          await request<TimetablePlanResponse>(
                            "stopTimetablePlan",
                            plan.id,
                          ),
                        );
                      })
                    }
                  >
                    Dừng xếp lịch
                  </button>
                  <button
                    className="btn primary"
                    disabled={!plan.canApply}
                    onClick={() => {
                      setDialog({
                        title: "Áp dụng thời khóa biểu?",
                        body: `Lịch học, giảng viên và phòng học trong phương án #${plan.id} sẽ được lưu thành thời khóa biểu chính thức của kỳ đã chọn.`,
                        confirm: "Áp dụng lịch",
                        action: () =>
                          run(async () => {
                            update(
                              await request<TimetablePlanResponse>(
                                "applyTimetablePlan",
                                plan.id,
                                { expectedRevision: plan.revision },
                              ),
                            );
                            onChanged();
                          }),
                      });
                    }}
                  >
                    Áp dụng
                  </button>
                </div>
                {plan.allocation && (
                  <DataTable
                    headers={["Mã lớp", "Ngày", "Ca", "Giảng viên", "Phòng"]}
                    rows={plan.allocation.sessions.map((row) => ({
                      id: `${row.moduleClassId}-${row.sessionIndex}`,
                      cells: [
                        row.moduleClassCode,
                        row.date,
                        row.shift,
                        row.lecturerName,
                        row.roomCode,
                      ],
                    }))}
                  />
                )}
              </>
            )}
          </>
        )}
        {mode !== "planning" && (
          <div className="publication-actions">
            <div className="publication-main">
              <span className="publication-icon">
                <Megaphone size={22} aria-hidden="true" />
              </span>
              <div>
                <strong>Lớp đã xếp lịch</strong>
                <p>
                  Công bố các lớp đủ điều kiện để sinh viên đăng ký trong kỳ đã
                  chọn.
                </p>
              </div>
              <button
                className="btn primary"
                onClick={() => publication(false)}
              >
                Công bố lớp
              </button>
            </div>
            <div className="publication-secondary">
              <span>Lớp đang mở đăng ký</span>
              <button className="btn" onClick={() => publication(true)}>
                <RotateCcw size={15} aria-hidden="true" /> Thu hồi công bố
              </button>
            </div>
          </div>
        )}
      </fieldset>
      {error && (
        <div className="planning-error" role="alert">
          <strong>{error}</strong>
          {!!errorDetails.length && (
            <ul>
              {Array.from(new Set(errorDetails)).map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {notice && (
        <p
          role="status"
          className={
            changed ? "publication-result success" : "publication-result"
          }
        >
          {changed ? <CheckCircle2 size={18} /> : <Info size={18} />} {notice}
        </p>
      )}
    </Card>
  );
}
