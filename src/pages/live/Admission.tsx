import { useErrorToast } from "../../hooks/useErrorToast";
import { useLiveData } from "./LiveData";
import type { CohortResponse, MajorResponse, CreateCohortRequest } from "../../services/api/backendContract";
import { AdmissionDelivery } from "./AdmissionDelivery";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  RefreshCw,
  FileSpreadsheet,
  CheckCircle2,
  Mail,
  Clock3,
  AlertCircle,
} from "lucide-react";
import { useLiveRequest, useLiveSpreadsheet } from "./client";
import { API_URLS } from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import type {
  AdmissionPlan,
  AdmissionConfirmation,
  AdmissionNotification,
  Capacity,
} from "../../services/api/admissionTypes";
import { message } from "./ActionForm";
import "./admission.css";

const states: Record<string, string> = {
  DRAFT: "Bản nháp",
  CLASSES_READY: "Đã chuẩn bị lớp",
  PREVIEWED: "Đã phân bổ",
  CONFIRMING: "Đang xác nhận",
  PARTIALLY_CONFIRMED: "Hoàn tất một phần",
  CONFIRMED: "Đã nhập học",
  VALID: "Hợp lệ",
  INVALID: "Không hợp lệ",
  CONFLICT: "Mâu thuẫn",
  EXISTING: "Đã tồn tại",
  ENROLLED: "Đã nhập học",
  FAILED: "Thất bại",
  PENDING: "Chờ gửi",
  SENT: "Đã gửi",
  PROCESSING: "Đang gửi",
};

function AdmissionCapacityGuide({
  capacity,
}: {
  capacity?: Record<keyof Capacity, string | number>;
}) {
  return (
    <section
      className="admission-capacity-guide"
      aria-labelledby="admission-capacity-heading"
    >
      <h3 id="admission-capacity-heading">Sĩ số phân lớp</h3>
      <dl>
        <div>
          <dt>Sĩ số tối thiểu</dt>
          <dd>
            {capacity && (
              <strong>
                {capacity.minimum} <span>sinh viên/lớp</span>
              </strong>
            )}
            Ngưỡng để tổ chức lớp theo phương án thông thường. Lớp dưới
            ngưỡng này cần được chấp nhận và ghi rõ lý do.
          </dd>
        </div>
        <div>
          <dt>Sĩ số tối đa</dt>
          <dd>
            {capacity && (
              <strong>
                {capacity.maximum} <span>sinh viên/lớp</span>
              </strong>
            )}
            Giới hạn sĩ số mỗi lớp theo phương án thông thường. Hệ thống ưu
            tiên chia lớp trong khoảng tối thiểu đến tối đa.
          </dd>
        </div>
        <div>
          <dt>Suất dự bị</dt>
          <dd>
            {capacity && (
              <strong>
                {capacity.reserve} <span>suất/lớp</span>
              </strong>
            )}
            Số chỗ có thể bổ sung vào mỗi lớp khi vượt sĩ số tối đa. Việc sử
            dụng cần được xác nhận. Tổng sĩ số mỗi lớp không được vượt sĩ số
            tối đa cộng số suất dự bị.
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function Admission() {
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const [plan, setPlan] = useState<AdmissionPlan>();
  const [result, setResult] = useState<AdmissionConfirmation>();
  const [notifications, setNotifications] = useState<AdmissionNotification[]>();
  const [notificationError, setNotificationError] = useState("");
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [capacity, setCapacity] = useState<Record<keyof Capacity, string>>();
  const [majorId, setMajor] = useState("");
  const [cohortId, setCohort] = useState("");
  const [showCohortForm, setShowCohortForm] = useState(false);
  const cohortForm = useRef<HTMLElement>(null);
  const cohortFormToggle = useRef<HTMLButtonElement>(null);
  const [createdCohort, setCreatedCohort] = useState<CohortResponse>();
  const [catalogRevision, refreshCatalog] = useState(0);
  const majors = useLiveData(useCallback(() => request<MajorResponse[]>("majorOptions"), [request]));
  const cohorts = useLiveData(useCallback(() => request<CohortResponse[]>("cohortOptions"), [request]), catalogRevision);
  const cohortOptions = cohorts?.data ?? [];
  const visibleCohorts = createdCohort && !cohortOptions.some((item) => item.id === createdCohort.id)
    ? [createdCohort, ...cohortOptions]
    : cohortOptions;
  const hasScope = Boolean(majorId && cohortId);
  const [planId, setPlanId] = useState(
    () => sessionStorage.getItem("admission-plan-id") || "",
  );
  const [file, setFile] = useState<File>();
  const [showUpload, setShowUpload] = useState(false);
  const [count, setCount] = useState(0);
  const [reserve, setReserve] = useState(false);
  const [below, setBelow] = useState(false);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useErrorToast(error);
  useErrorToast(notificationError);
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("");
  useEffect(() => {
    if (!showCohortForm || busy) return;

    function dismissOutside(event: Event) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        cohortForm.current?.contains(target) ||
        cohortFormToggle.current?.contains(target)
      ) return;
      setShowCohortForm(false);
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setShowCohortForm(false);
      cohortFormToggle.current?.focus();
    }

    document.addEventListener("click", dismissOutside, true);
    document.addEventListener("change", dismissOutside, true);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("click", dismissOutside, true);
      document.removeEventListener("change", dismissOutside, true);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [showCohortForm, busy]);

  useEffect(() => {
    let active = true;
    request<Capacity>("admissionConfiguration")
      .then((c) => {
        if (active)
          setCapacity({
            minimum: String(c.minimum),
            maximum: String(c.maximum),
            reserve: String(c.reserve),
          });
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [request]);
  function update(p: AdmissionPlan) {
    setShowCohortForm(false);
    setShowUpload(false);
    setFile(undefined);
    setPlan(p);
    setPlanId(String(p.id));
    sessionStorage.setItem("admission-plan-id", String(p.id));
    setCount(
      p.selectedClassCount ??
        p.scenarios.find((s) => s.recommended)?.classCount ??
        p.scenarios[0]?.classCount ??
        0,
    );
    setReview(false);
    // Keep the accepted exceptions while working on the same plan.
    // Opening a different plan starts a separate confirmation.
    if (p.id !== plan?.id) {
      setReserve(false);
      setBelow(false);
      setReason("");
    }
    setResult(undefined);
    setNotifications(undefined);
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(
        message(e) +
          (e instanceof ApiError && e.status === 409
            ? " Hãy tải lại phương án trước khi tiếp tục."
            : ""),
      );
    } finally {
      setBusy(false);
    }
  }
  function upload() {
    if (!file || !file.size || !/\.xlsx$/i.test(file.name))
      throw Error("Chọn tệp Excel .xlsx có dữ liệu.");
    if (file.size > 10 * 1024 * 1024) throw Error("Tệp tối đa 10 MB.");
    const form = new FormData();
    form.set("file", file);
    return form;
  }
  function selectedScope() {
    if (
      ![majorId, cohortId].every(
        (v) => Number.isSafeInteger(Number(v)) && Number(v) > 0,
      )
    )
      throw Error("Chọn ngành đào tạo và khóa tuyển sinh.");
    return {
      majorId: Number(majorId),
      cohortId: Number(cohortId),
    };
  }
  function scope() {
    const selection = selectedScope();
    if (
      !capacity ||
      Number(capacity.minimum) < 1 ||
      Number(capacity.maximum) > 99 ||
      Number(capacity.minimum) > Number(capacity.maximum) ||
      Number(capacity.reserve) < 0 ||
      Number(capacity.reserve) > 98 ||
      !Object.values(capacity).every(
        (value) => value.trim() !== "" && Number.isInteger(Number(value)),
      )
    )
      throw Error(
        "Kiểm tra cấu hình sĩ số: tối thiểu ≤ tối đa (1–99), dự bị 0–98.",
      );
    return selection;
  }
  const editable = plan && !["CONFIRMED", "CONFIRMING"].includes(plan.state);
  const scenario = plan?.scenarios.find((s) => s.classCount === count);
  const hasEnrolled = plan?.applicants.some((a) => a.state === "ENROLLED");
  const notificationPlanId =
    plan && (hasEnrolled || plan.state === "CONFIRMED") ? plan.id : undefined;
  useEffect(() => {
    if (!notificationPlanId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoadingNotifications(true);
    setNotificationError("");
    async function refresh() {
      try {
        const items = await request<AdmissionNotification[]>(
          "admissionNotifications",
          notificationPlanId,
        );
        if (!active) return;
        setNotifications(items);
        setNotificationError("");
        // Failed deliveries may still be retried by the mail worker.
        if (
          !items.length ||
          items.some(
            (item) =>
              ["PENDING", "PROCESSING"].includes(item.state) ||
              (item.state === "FAILED" && item.failureCount < 4),
          )
        ) {
          timer = setTimeout(() => void refresh(), 5000);
        }
      } catch (e) {
        if (active) setNotificationError(message(e));
      } finally {
        if (active) setLoadingNotifications(false);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [notificationPlanId, request]);
  const eligible =
    plan?.applicants.filter((a) => ["VALID", "FAILED"].includes(a.state)) ?? [];
  const rows =
    plan?.applicants.filter(
      (a) =>
        (!classFilter || String(a.assignedClassId) === classFilter) &&
        `${a.fullName} ${a.applicationCode} ${a.email}`
          .toLocaleLowerCase("vi")
          .includes(query.trim().toLocaleLowerCase("vi")),
    ) ?? [];
  // Confirmation uses the actual assignments, including already enrolled applicants.
  const projectedSizes =
    plan?.classes.map(
      (c) =>
        plan.applicants.filter(
          (a) =>
            ["VALID", "FAILED", "ENROLLED"].includes(a.state) &&
            a.assignedClassId === c.id,
        ).length,
    ) ?? [];
  const needsReserve = review
    ? projectedSizes.some((size) => size > plan!.capacity.maximum)
    : (scenario?.reserveUsed ?? 0) > 0;
  const needsBelowMinimum = review
    ? projectedSizes.some((size) => size < plan!.capacity.minimum)
    : scenario?.belowMinimum === true;
  const needsException = needsReserve || needsBelowMinimum;
  const emailSent =
    notifications?.filter((n) => n.state === "SENT").length ?? 0;
  const emailFailed =
    notifications?.filter((n) => n.state === "FAILED").length ?? 0;
  const emailWaiting =
    notifications?.filter((n) => ["PENDING", "PROCESSING"].includes(n.state))
      .length ?? 0;
  const emailSkipped =
    notifications?.filter((n) => n.state === "SKIPPED").length ?? 0;
  const allEmailsSent =
    !!notifications?.length && emailSent === notifications.length;
  const acceptance = needsException ? (
    <div className="admission-acceptance">
      <div className="admission-acceptance-title">
        Ngoại lệ sĩ số{" "}
        <small>Chỉ chọn khi phương án cần sử dụng ngoại lệ.</small>
      </div>
      {needsReserve && (
        <label className="check-line">
          <input
            type="checkbox"
            checked={reserve}
            onChange={(e) => setReserve(e.target.checked)}
          />
          Chấp nhận sử dụng suất dự bị
        </label>
      )}
      {needsBelowMinimum && (
        <label className="check-line">
          <input
            type="checkbox"
            checked={below}
            onChange={(e) => setBelow(e.target.checked)}
          />
          Chấp nhận lớp dưới sĩ số tối thiểu
        </label>
      )}
      {((needsReserve && reserve) || (needsBelowMinimum && below)) && (
        <label>
          Lý do ngoại lệ
          <input
            maxLength={500}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Bắt buộc khi chấp nhận ngoại lệ"
          />
        </label>
      )}
    </div>
  ) : null;
  return (
    <>
      <div className="page-title admission-heading">
        <div>
          <h1>Phân luồng nhập học</h1>
          <p>Lập phương án, tổ chức lớp và xác nhận nhập học đầu khóa.</p>
        </div>
      </div>
      <section className="admission-workspace" aria-busy={busy}>
        <ol className="admission-steps">
          {["Lập phương án", "Kiểm tra & phân lớp", "Xác nhận & kết quả"].map(
            (s, i) => (
              <li
                key={s}
                className={
                  i ===
                  (!plan
                    ? 0
                    : review || result || plan.state === "CONFIRMED"
                      ? 2
                      : 1)
                    ? "active"
                    : ""
                }
              >
                <span>0{i + 1}</span>
                {s}
              </li>
            ),
          )}
        </ol>
        <fieldset disabled={busy} className="admission-plan-content">
          <div className="admission-resume">
            <label>
              Mã phương án
              <input
                type="number"
                min="1"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              />
            </label>
            <button
              className="btn"
              disabled={!Number.isSafeInteger(+planId) || +planId < 1}
              onClick={() =>
                void run(async () =>
                  update(
                    await request<AdmissionPlan>("admissionPlanGet", +planId),
                  ),
                )
              }
            >
              <RefreshCw size={16} />
              Tải phương án
            </button>
            {plan && (
              <button
                className="btn"
                onClick={() => {
                  setPlan(undefined);
                  setResult(undefined);
                  setReview(false);
                  setFile(undefined);
                  setNotifications(undefined);
                }}
              >
                Lập phương án khác
              </button>
            )}
          </div>
          {!plan ? (
            <>
              <h2>1. Thông tin đợt nhập học</h2>
              <div className="academic-fields admission-scope-fields">
                <div className="admission-cohort-picker">
                  <label>
                    Khóa tuyển sinh
                    <select
                      disabled={busy || !visibleCohorts.length}
                      value={cohortId}
                      aria-describedby="admission-cohort-note"
                      onChange={(e) => {
                        setCohort(e.target.value);
                        setFile(undefined);
                      }}
                    >
                      <option value="">{cohorts?.error ?? (!cohorts ? "Đang tải khóa…" : visibleCohorts.length ? "Chọn khóa" : "Chưa có khóa tuyển sinh")}</option>
                      {visibleCohorts.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.startYear && item.endYear
                            ? `${item.cohortCode} · ${item.startYear}–${item.endYear}`
                            : item.cohortCode}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    ref={cohortFormToggle}
                    type="button"
                    className="btn"
                    disabled={busy}
                    aria-expanded={showCohortForm}
                    aria-controls={showCohortForm ? "admission-cohort-form" : undefined}
                    onClick={() => setShowCohortForm((visible) => !visible)}
                  >
                    {showCohortForm ? "Đóng" : "Tạo niên khóa mới"}
                  </button>
                  <p className="admission-cohort-note" id="admission-cohort-note">
                    Mỗi năm tuyển sinh chỉ tạo một niên khóa, dùng chung cho các ngành.
                  </p>
                </div>
                <label>
                  Ngành đào tạo
                  <select
                    disabled={busy || !majors?.data?.length}
                    value={majorId}
                    onChange={(e) => {
                      setMajor(e.target.value);
                      setFile(undefined);
                    }}
                  >
                    <option value="">{majors?.error ?? (!majors ? "Đang tải ngành…" : majors.data?.length ? "Chọn ngành" : "Chưa có ngành đào tạo")}</option>
                    {majors?.data?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.majorCode} · {item.majorName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {showCohortForm && (
                <section
                  ref={cohortForm}
                  id="admission-cohort-form"
                  className="admission-entry-panel admission-cohort-panel portal-result-enter"
                >
                  <h3>Tạo niên khóa mới</h3>
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    const body: CreateCohortRequest = {
                      startYear: Number(data.get("startYear")),
                      endYear: Number(data.get("endYear")),
                    };
                    void run(async () => {
                      if (body.endYear <= body.startYear)
                        throw Error("Năm kết thúc phải sau năm bắt đầu.");
                      const created = await request<CohortResponse>("cohortCreate", undefined, body);
                      setCreatedCohort(created);
                      setCohort(String(created.id));
                      setFile(undefined);
                      setShowCohortForm(false);
                      refreshCatalog(value => value + 1);
                    });
                  }}>
                    <div className="admission-cohort-form-fields">
                      <label>
                        Năm bắt đầu
                        <input
                          name="startYear"
                          type="number"
                          min="1"
                          max="9998"
                          step="1"
                          defaultValue={new Date().getFullYear()}
                          aria-describedby="admission-cohort-note"
                          autoFocus
                          required
                        />
                      </label>
                      <label>Năm kết thúc<input name="endYear" type="number" min="2" max="9999" step="1" required /></label>
                      <button className="btn primary" disabled={busy}>Tạo niên khóa</button>
                    </div>
                  </form>
                </section>
              )}
              <button className="btn" disabled={busy || !hasScope} onClick={() => void run(async () => {
                selectedScope();
                const found = await request<{plan: AdmissionPlan | null}>("admissionByScope", undefined, undefined, new URLSearchParams({majorId, cohortId}));
                if (found.plan) update(found.plan);
                else setError("Chưa có phương án cho ngành và khóa này. Hãy nhập Excel.");
              })}>Tìm phương án theo ngành và khóa</button>
              <AdmissionCapacityGuide capacity={capacity} />
              {hasScope ? <section
                className="admission-entry-panel"
                aria-label="Nhập danh sách Excel"
              >
                <div className="admission-section-head">
                  <div>
                    <h3>Danh sách trúng tuyển</h3>
                    <p>Tải mẫu theo ngành và khóa trước khi nhập dữ liệu.</p>
                  </div>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const selection = selectedScope();
                        const query = new URLSearchParams({
                          majorId: String(selection.majorId),
                          cohortId: String(selection.cohortId),
                        });
                        await download(
                          `${API_URLS.admissions.template}?${query}`,
                          "admission-template.xlsx",
                        );
                      })
                    }
                  >
                    <Download size={16} />
                    Tải mẫu Excel
                  </button>
                </div>
                <label className="admission-file-row">
                  <FileSpreadsheet size={22} />
                  <input
                    key={`${cohortId}:${majorId}`}
                    type="file"
                    accept=".xlsx"
                    disabled={busy}
                    onChange={(e) => setFile(e.target.files?.[0])}
                  />
                </label>
                <p className="admission-helper">
                  Tệp .xlsx tối đa 10 MB. Giữ nguyên tên cột và mã ngành, mã
                  khóa trong mẫu.
                </p>
                <div className="admission-actions">
                  <button
                    className="btn primary"
                    disabled={busy || !file || !capacity}
                    onClick={() =>
                      void run(async () => {
                        const values = scope();
                        const form = upload();
                        Object.entries(values).forEach(([k, v]) =>
                          form.set(k, String(v)),
                        );
                        update(
                          await request<AdmissionPlan>(
                            "admissionPlanImport",
                            undefined,
                            form,
                          ),
                        );
                      })
                    }
                  >
                    Lập phương án từ danh sách
                  </button>
                </div>
              </section> : (
                <p className="admission-helper">
                  Chọn khóa tuyển sinh và ngành đào tạo để tải mẫu hoặc lập phương án từ Excel.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="admission-section-head">
                <div>
                  <h2>Phương án #{plan.id}</h2>
                  <p>
                    Ngành #{plan.majorId} · Khóa #{plan.cohortId} ·{" "}
                    {plan.totalStudents} sinh viên ·{" "}
                    {states[plan.state] ?? plan.state}
                  </p>
                </div>
                <span>Phiên bản {plan.revision}</span>
              </div>
              <AdmissionCapacityGuide capacity={plan.capacity} />
              <AdmissionDelivery planId={plan.id} />
              {plan.warnings.map((w, i) => (
                <p className="admission-warning" key={i}>
                  {w}
                </p>
              ))}
              {!!plan.classes.length && (
                <div className="admission-stats">
                  {plan.classes.map((c) => (
                    <div key={c.id}>
                      <b>{c.className}</b>
                      <span>
                        Phân bổ {c.assignedSize} / {c.maximum} · Dự bị{" "}
                        {c.reserveUsed}/{c.reserve}
                      </span>
                      <small>
                        Hiện có {c.currentSize} · Điểm TB{" "}
                        {c.averageScore ?? "—"}
                      </small>
                    </div>
                  ))}
                </div>
              )}
              {editable &&
                !review &&
                (showUpload || !plan.applicants.length) && (
                  <div className="admission-estimate portal-result-enter">
                    <h3>
                      {plan.applicants.length
                        ? "Cập nhật danh sách Excel"
                        : "Nhập danh sách sinh viên"}
                    </h3>
                    <p className="admission-helper">
                      Hồ sơ đã nhập học được giữ nguyên khi nhập lại.
                    </p>
                    <input
                      id="admission-plan-upload"
                      aria-label="Danh sách nhập lại"
                      type="file"
                      accept=".xlsx"
                      onChange={(e) => setFile(e.target.files?.[0])}
                    />
                    <div className="admission-actions">
                      <button
                        className="btn"
                        disabled={!file}
                        onClick={() =>
                          void run(async () => {
                            const form = upload();
                            form.set("expectedRevision", String(plan.revision));
                            update(
                              await request<AdmissionPlan>(
                                "admissionApplicants",
                                plan.id,
                                form,
                              ),
                            );
                          })
                        }
                      >
                        Nhập danh sách vào phương án
                      </button>
                      {!!plan.applicants.length && (
                        <button
                          className="btn"
                          onClick={() => {
                            setShowUpload(false);
                            setFile(undefined);
                          }}
                        >
                          Hủy cập nhật
                        </button>
                      )}
                    </div>
                  </div>
                )}
              <div className="admission-section-head">
                <div>
                  <h3>
                    {review
                      ? "3. Kiểm tra trước khi xác nhận"
                      : "Danh sách hồ sơ"}
                  </h3>
                  <p>
                    {plan.applicants.length} hồ sơ · {eligible.length} hồ sơ chờ
                    xử lý
                  </p>
                </div>
                {editable && !review && !!plan.applicants.length && (
                  <div className="admission-roster-actions">
                    <button
                      className="btn"
                      aria-expanded={showUpload}
                      aria-controls="admission-plan-upload"
                      onClick={() => {
                        setShowUpload(!showUpload);
                        setFile(undefined);
                      }}
                    >
                      {" "}
                      {showUpload
                        ? "Đóng cập nhật Excel"
                        : "Cập nhật danh sách Excel"}
                    </button>

                  </div>
                )}
              </div>
              <div className="academic-fields">
                <label>
                  Tìm tên, mã hồ sơ, email
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label>
                  Lọc lớp
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                  >
                    <option value="">Tất cả</option>
                    {plan.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.className}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="table-scroll admission-table-wrap">
                <table className="management-table">
                  <thead>
                    <tr>
                      {[
                        "Dòng / mã hồ sơ",
                        "Họ tên / email",
                        "Điểm",
                        "Trạng thái",
                        "Lớp",
                        "Kết quả / lưu ý",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((a) => (
                      <tr key={a.id}>
                        <td>
                          {a.rowNumber} · {a.applicationCode}
                        </td>
                        <td>
                          {a.fullName}
                          <small>{a.email}</small>
                        </td>
                        <td>{a.entranceScore ?? "—"}</td>
                        <td>
                          <span
                            className={`admission-status admission-status-${a.state.toLowerCase()}`}
                          >
                            {states[a.state] ?? a.state}
                          </span>
                        </td>
                        <td>
                          {!review &&
                          plan.state === "PREVIEWED" &&
                          a.state === "VALID" ? (
                            <select
                              aria-label={`Lớp của ${a.fullName}`}
                              value={a.assignedClassId ?? ""}
                              onChange={(e) => {
                                const classId = +e.target.value;
                                void run(async () =>
                                  update(
                                    await request<AdmissionPlan>(
                                      "admissionAllocationAdjust",
                                      plan.id,
                                      {
                                        expectedRevision: plan.revision,
                                        assignments: [
                                          { applicantId: a.id, classId },
                                        ],
                                      },
                                    ),
                                  ),
                                );
                              }}
                            >
                              <option disabled value="">
                                Chưa phân lớp
                              </option>
                              {plan.classes.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.className}
                                </option>
                              ))}
                            </select>
                          ) : (
                            (plan.classes.find(
                              (c) => c.id === a.assignedClassId,
                            )?.className ?? "Chưa phân lớp")
                          )}
                        </td>
                        <td>
                          {editable && !review && a.state !== "ENROLLED" && <details>
                            <summary>Sửa / xóa hồ sơ</summary>
                            <form onSubmit={(e) => {
                              e.preventDefault();
                              const data = new FormData(e.currentTarget);
                              const patch: Record<string, unknown> = {expectedRevision: plan.revision};
                              for (const [key, value] of data) if (String(value).trim()) patch[key] = key === "entranceScore" ? Number(value) : String(value).trim();
                              void run(async () => update(await request<AdmissionPlan>("admissionApplicantUpdate", `${plan.id}/applicants/${a.id}`, patch)));
                            }}>
                              {["applicationCode", "fullName", "citizenId", "dateOfBirth", "gender", "email", "phone", "entranceScore"].map(key => <label key={key}>{key}<input name={key} type={key === "dateOfBirth" ? "date" : key === "entranceScore" ? "number" : "text"} step={key === "entranceScore" ? "any" : undefined} /></label>)}
                              <button className="btn" disabled={busy}>Lưu thay đổi</button>
                            </form>
                            <button className="btn" disabled={busy} onClick={() => {
                              if (window.confirm(`Xóa hồ sơ ${a.fullName}?`)) void run(async () => update(await request<AdmissionPlan>("admissionApplicantDelete", `${plan.id}/applicants/${a.id}`, undefined, new URLSearchParams({expectedRevision: String(plan.revision)}))));
                            }}>Xóa hồ sơ</button>
                          </details>}
                          <span className="field-error">{a.error}</span>
                          {a.studentCode && <span>MSSV: {a.studentCode}</span>}
                          {a.reusingAccount && (
                            <small>Dùng lại tài khoản</small>
                          )}
                          {a.warnings.map((w, i) => (
                            <small key={i}>{w}</small>
                          ))}
                        </td>
                      </tr>
                    ))}
                    {!rows.length && (
                      <tr>
                        <td colSpan={6}>Chưa có hồ sơ phù hợp.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {plan.averageScoreDifference != null && (
                <p className="admission-helper">
                  Chênh lệch điểm trung bình giữa các lớp:{" "}
                  {plan.averageScoreDifference}
                </p>
              )}
              {editable &&
                ["PREVIEWED", "PARTIALLY_CONFIRMED"].includes(plan.state) &&
                !review && (
                  <div className="admission-actions">
                    <button
                      className="btn primary"
                      disabled={!eligible.some((a) => a.assignedClassId)}
                      onClick={() => {
                        setReview(true);
                        // Retain only acceptances that still apply to the final allocation.
                        setReserve(
                          reserve &&
                            projectedSizes.some(
                              (size) => size > plan.capacity.maximum,
                            ),
                        );
                        setBelow(
                          below &&
                            projectedSizes.some(
                              (size) => size < plan.capacity.minimum,
                            ),
                        );
                      }}
                    >
                      Tiếp tục xác nhận nhập học
                    </button>
                  </div>
                )}
              {review && (
                <div className="admission-estimate">
                  <h3>Xác nhận tạo hồ sơ và tài khoản</h3>
                  <p>
                    Hệ thống xử lý các hồ sơ hợp lệ đã phân lớp.
                    {needsException
                      ? " Kiểm tra ngoại lệ sĩ số trước khi xác nhận."
                      : " Sĩ số các lớp nằm trong giới hạn cho phép."}
                  </p>
                  {acceptance}
                  <div className="admission-actions">
                    <button className="btn" onClick={() => setReview(false)}>
                      Quay lại kiểm tra
                    </button>
                    <button
                      className="btn primary"
                      disabled={
                        (needsReserve && !reserve) ||
                        (needsBelowMinimum && !below) ||
                        (needsException && !reason.trim())
                      }
                      onClick={() =>
                        void run(async () => {
                          const r = await request<AdmissionConfirmation>(
                            "admissionPlanConfirm",
                            plan.id,
                            {
                              expectedRevision: plan.revision,
                              acceptReserve: needsReserve && reserve,
                              acceptBelowMinimum: needsBelowMinimum && below,
                              reason: needsException
                                ? reason.trim() || null
                                : null,
                            },
                          );
                          setResult(r);
                          setPlan({
                            ...plan,
                            revision: r.revision,
                            state: r.state,
                            applicants: r.applicants,
                          });
                          setReview(false);
                        })
                      }
                    >
                      Xác nhận nhập học
                    </button>
                  </div>
                </div>
              )}
              {result && (
                <div className="admission-guide" role="status">
                  Kết quả: {result.enrolled} nhập học · {result.failed} thất bại
                  · {result.skipped} bỏ qua.{" "}
                  {result.failed > 0 &&
                    "Kiểm tra lỗi, tải lại phương án và xử lý hồ sơ còn lại."}
                </div>
              )}
              {(hasEnrolled || result || plan.state === "CONFIRMED") && (
                <div className="admission-estimate">
                  <div className="admission-section-head admission-notification-heading">
                    <div>
                      <h3>Email thông báo nhập học</h3>
                      <p className="admission-helper">
                        Theo dõi kết quả gửi email cho sinh viên đã nhập học.
                      </p>
                    </div>
                    <button
                      className="btn"
                      onClick={() =>
                        void run(async () =>
                          setNotifications(
                            await request<AdmissionNotification[]>(
                              "admissionNotifications",
                              plan.id,
                            ),
                          ),
                        )
                      }
                    >
                      <RefreshCw size={15} aria-hidden="true" /> Làm mới
                    </button>
                  </div>
                  {loadingNotifications && (
                    <p role="status" className="admission-helper">
                      Đang tải trạng thái email…
                    </p>
                  )}
                  {notificationError && (
                    <p role="alert" className="field-error">
                      {notificationError}
                    </p>
                  )}
                  {notifications && (
                    <>
                      {!!notifications.length && (
                        <div
                          className={`admission-mail-result ${allEmailsSent ? "success" : emailFailed ? "warning" : "pending"}`}
                          role="status"
                          aria-live="polite"
                        >
                          <span className="admission-mail-result-icon">
                            {allEmailsSent ? (
                              <CheckCircle2 size={25} aria-hidden="true" />
                            ) : emailFailed ? (
                              <AlertCircle size={25} aria-hidden="true" />
                            ) : (
                              <Mail size={25} aria-hidden="true" />
                            )}
                          </span>
                          <div>
                            <strong>
                              {allEmailsSent
                                ? "Đã gửi email thông báo thành công"
                                : emailFailed
                                  ? "Một số email chưa gửi thành công"
                                  : "Đang xử lý email thông báo"}
                            </strong>
                            <p>
                              {allEmailsSent
                                ? `Đã gửi ${emailSent}/${notifications.length} email thông báo nhập học đến địa chỉ email của sinh viên.`
                                : `${emailSent}/${notifications.length} email đã gửi. ${emailWaiting > 0 ? `${emailWaiting} email đang chờ xử lý. ` : ""}${emailFailed > 0 ? `${emailFailed} email gửi thất bại, xem chi tiết bên dưới. ` : ""}${emailSkipped > 0 ? `${emailSkipped} email được bỏ qua.` : ""}`}
                            </p>
                          </div>
                        </div>
                      )}
                      {!!notifications.length && (
                        <div className="admission-mail-counts">
                          <span>
                            <CheckCircle2 size={15} aria-hidden="true" />
                            Đã gửi <b>{emailSent}</b>
                          </span>
                          <span>
                            <Clock3 size={15} aria-hidden="true" />
                            Chờ xử lý <b>{emailWaiting}</b>
                          </span>
                          <span>
                            <AlertCircle size={15} aria-hidden="true" />
                            Thất bại <b>{emailFailed}</b>
                          </span>
                        </div>
                      )}
                      <details className="admission-mail-details">
                        <summary>
                          Xem chi tiết gửi email ({notifications.length})
                        </summary>
                        <div className="table-scroll admission-table-wrap">
                          <table className="management-table">
                            <thead>
                              <tr>
                                <th>Mã nhập học</th>
                                <th>Trạng thái</th>
                                <th>Số lần thất bại</th>
                                <th>Chi tiết</th>
                              </tr>
                            </thead>
                            <tbody>
                              {notifications.map((n) => (
                                <tr key={n.id}>
                                  <td>{n.admissionId}</td>
                                  <td>
                                    <span
                                      className={`admission-status admission-status-${n.state === "SENT" ? "enrolled" : n.state === "FAILED" ? "failed" : "pending"}`}
                                    >
                                      {states[n.state] ?? n.state}
                                    </span>
                                  </td>
                                  <td>{n.failureCount}</td>
                                  <td>{n.error || "—"}</td>
                                </tr>
                              ))}
                              {!notifications.length && (
                                <tr>
                                  <td colSpan={4}>
                                    Chưa có email được ghi nhận cho đợt nhập học
                                    này.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    </>
                  )}
                </div>
              )}
            </>
          )}
          {busy && <p role="status">Đang xử lý…</p>}
          {error && (
            <p role="alert" className="field-error admission-error">
              {error}
            </p>
          )}
        </fieldset>
      </section>
    </>
  );
}
