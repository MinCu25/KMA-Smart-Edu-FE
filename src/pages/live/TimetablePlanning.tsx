import { announce, beginOperation, removeNotification } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { logFrontendEvent } from "../../utils/logger";
import { timetablePlanNotice, activePlanStates } from "./timetableFeedback";
import { ApiError } from "../../services/api/httpClient";
import { Megaphone, RotateCcw, Info } from "lucide-react";
import { useUI } from "../../context/UIContext";
import { CalendarPlus, FolderOpen, Pin, ChevronDown } from "lucide-react";
import "./planning-actions.css";
import { DataTable } from "./LiveData";
import { useEffect, useRef, useState } from "react";
import { Card } from "../../components/common";
import type {
  ModuleClassPublicationResponse,
  TimetablePlanResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";

export function TimetablePlanning({
  semesterId,
  semesterName,
  onChanged,
  onContinue,
  onPlanReady,
  mode = "both",
}: {
  semesterId: number;
  semesterName?: string;
  mode?: "planning" | "publication" | "both";
  onChanged?: () => void;
  onContinue?: () => void;
  onPlanReady?: () => void;
}) {
  const request = useLiveRequest();
  const { setDialog } = useUI();
  const [plan, setPlan] = useState<TimetablePlanResponse>();
  const [openExisting, setOpenExisting] = useState(false);
  const [planId, setPlanId] = useState("");
  const [pinned, setPinned] = useState("");
  const [busy, setBusy] = useState(false);
  const [pollFailed, setPollFailed] = useState(false);
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const background = useRef<{ id: number; state: TimetablePlanResponse["state"]; operation: ReturnType<typeof beginOperation> }>(undefined);
  const pollNotice = useRef<string>(undefined);
  const mounted = useRef(false);
  const scope = semesterName ?? `kỳ #${semesterId}`;
  const active = !!plan && activePlanStates.has(plan.state);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      background.current?.operation.cancel();
      if (pollNotice.current) removeNotification(pollNotice.current);
    };
  }, []);
  useEffect(() => {
    if (!plan || !active || busy || pollFailed) return;
    let current = true;
    const timer = setTimeout(() => {
      request<TimetablePlanResponse>("readTimetablePlan", plan.id)
        .then((result) => {
          if (!current) return;
          setPlan(result);
          reportPlan(result);
        })
        .catch((e) => {
          if (!current) return;
          const previous = background.current;
          background.current = undefined;
          setPollFailed(true);
          pollNotice.current = notifyOperationFailure(e, `cập nhật trạng thái phương án #${plan.id} (${scope})`, {
            operation: previous?.operation, key: `timetable.poll:${plan.id}`,
          });
        });
    }, 2500);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [plan, active, busy, pollFailed, request, scope]);
  async function run(action: string, work: (operation: ReturnType<typeof beginOperation>) => Promise<void>) {
    if (busy) return;
    const operation = beginOperation(`Đang ${action} (${scope})…`);
    setBusy(true);
    setErrorDetails([]);
    try {
      await work(operation);
    } catch (e) {
      let details: string[] | undefined;
      if (e instanceof ApiError && e.errors.length) {
        const labels = new Map<string, Promise<string>>();
        details = await Promise.all(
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
        if (mounted.current) setErrorDetails(details);
      }
      notifyOperationFailure(e, `${action} (${scope})`, { operation, details });
    } finally {
      setBusy(false);
    }
  }
  function reportPlan(result: TimetablePlanResponse, fallback?: ReturnType<typeof beginOperation>) {
    const tracked = background.current?.id === result.id ? background.current : undefined;
    const operation = tracked?.operation ?? fallback;
    if (!operation) return;
    if (tracked && fallback && fallback !== operation) fallback.cancel();
    const notice = timetablePlanNotice(result);
    if (activePlanStates.has(result.state)) {
      if (!mounted.current) {
        operation.finish(notice.message, "info", notice.title);
        return;
      }
      if (tracked?.state === result.state) return;
      background.current = { id: result.id, state: result.state, operation };
      operation.pending(notice.title, notice.message);
    } else {
      background.current = undefined;
      operation.finish(notice.message, notice.tone, notice.title, { details: result.violations });
      if (result.state === "FAILED") logFrontendEvent("timetableFailure");
    }
  }

  function update(result: TimetablePlanResponse) {
    if (result.semesterId !== semesterId) return false;
    if (!mounted.current) return true;
    if (background.current && background.current.id !== result.id) {
      background.current.operation.cancel();
      background.current = undefined;
    }
    if (pollNotice.current) removeNotification(pollNotice.current);
    setPollFailed(false);
    setPlan(result);
    setPlanId(String(result.id));
    onPlanReady?.();
    return true;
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
        run(withdraw ? "thu hồi công bố lớp học phần" : "công bố lớp học phần", async (operation) => {
          const result = await request<ModuleClassPublicationResponse>(
            withdraw ? "withdrawClasses" : "publishClasses",
            semesterId,
            { selectAll: true },
          );
          const count = result.changedClassCount;
          operation.finish(
            count > 0
              ? `Đã ${withdraw ? "thu hồi công bố" : "công bố"} ${count} lớp học phần trong ${scope}.`
              : `Không có lớp học phần nào thay đổi trạng thái trong ${scope}.`,
            count > 0 ? "success" : "info",
          );
          if (mounted.current) onChanged?.();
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
                    onClick={() => {
                      const ids = pinned.trim() ? pinned.split(",").map((id) => Number(id.trim())) : [];
                      if (ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
                        announce("ID lớp phải là số nguyên dương.", "warning", "Hãy kiểm tra lớp cần giữ nguyên");
                        return;
                      }
                      void run("gửi yêu cầu xếp lịch", async (operation) => {
                        const result = await request<TimetablePlanResponse>(
                          "createTimetablePlan", semesterId, { pinnedModuleClassIds: [...new Set(ids)] },
                        );
                        update(result);
                        reportPlan(result, operation);
                      });
                    }}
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
                      void run("tải phương án", async (operation) => {
                        const result = await request<TimetablePlanResponse>("readTimetablePlan", Number(planId));
                        if (!mounted.current) {
                          operation.cancel();
                          return;
                        }
                        if (!update(result)) {
                          operation.finish("Phương án thuộc kỳ học khác. Hãy chọn đúng kỳ để xem.", "warning");
                          return;
                        }
                        if (activePlanStates.has(result.state)) reportPlan(result, operation);
                        else operation.cancel();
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
                        {pollFailed && " · Dữ liệu lần đọc trước"}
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
                      void run("gửi yêu cầu dừng xếp lịch", async (operation) => {
                        const result = await request<TimetablePlanResponse>("stopTimetablePlan", plan.id);
                        update(result);
                        reportPlan(result, operation);
                      })
                    }
                  >
                    Dừng xếp lịch
                  </button>
                  <button
                    className="btn primary"
                    disabled={!plan.canApply || pollFailed}
                    onClick={() => {
                      setDialog({
                        title: "Áp dụng thời khóa biểu?",
                        body: `Lịch học, giảng viên và phòng học trong phương án #${plan.id} sẽ được lưu thành thời khóa biểu chính thức của kỳ đã chọn.`,
                        confirm: "Áp dụng lịch",
                        action: () =>
                          run("áp dụng lịch chính thức", async (operation) => {
                            const result = await request<TimetablePlanResponse>(
                              "applyTimetablePlan", plan.id, { expectedRevision: plan.revision },
                            );
                            update(result);
                            if (result.state === "APPLIED") {
                              reportPlan(result, operation);
                              if (mounted.current) onChanged?.();
                            } else {
                              operation.finish("Chưa có xác nhận lịch chính thức đã được áp dụng.", "warning");
                            }
                          }),
                      });
                    }}
                  >
                    Áp dụng
                  </button>
                  {plan.state === "APPLIED" && onContinue && (
                    <button
                      className="btn primary"
                      type="button"
                      onClick={onContinue}
                    >
                      Tiếp tục công bố đăng ký →
                    </button>
                  )}
                </div>
                {pollFailed && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void run("cập nhật trạng thái xếp lịch", async (operation) => {
                      const result = await request<TimetablePlanResponse>("readTimetablePlan", plan.id);
                      if (!mounted.current) operation.cancel();
                      else {
                        update(result);
                        reportPlan(result, operation);
                      }
                    })}
                  >
                    Cập nhật trạng thái phương án
                  </button>
                )}
                {plan.allocation && (
                  <details className="plan-allocation">
                    <summary>
                      Xem {plan.allocation.sessions.length} buổi trong phương án
                      để duyệt
                    </summary>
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
                  </details>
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
      {!!errorDetails.length && (
        <details className="plan-issues">
          <summary>Chi tiết lớp và học phần cần kiểm tra</summary>
          <ul>
            {Array.from(new Set(errorDetails)).map((detail) => <li key={detail}>{detail}</li>)}
          </ul>
        </details>
      )}
    </Card>
  );
}
