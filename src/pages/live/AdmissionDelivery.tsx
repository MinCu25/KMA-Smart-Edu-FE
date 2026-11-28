import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  AdmissionNotificationDetailResponse,
  AdmissionNotificationProgressResponse,
  AdmissionPlanResponse,
  NotificationDeliveryState,
  PageResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataStatus, DataTable, useLiveData } from "./LiveData";

const deliveryStates: Record<NotificationDeliveryState, string> = {
  PENDING: "Chờ gửi",
  WAITING_RETRY: "Chờ gửi lại",
  SENT: "Đã gửi",
  PERMANENTLY_FAILED: "Gửi thất bại",
  SKIPPED: "Bỏ qua",
};

export function AdmissionDelivery({ plan }: { plan: AdmissionPlanResponse }) {
  const request = useLiveRequest();
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("");
  const [revision, refresh] = useState(0);
  const loadProgress = useCallback(
    () =>
      request<AdmissionNotificationProgressResponse>(
        "admissionProgress",
        plan.id,
      ),
    [request, plan.id],
  );
  const loadDetails = useCallback(async () => {
    const query = new URLSearchParams({ page: String(page), size: "20" });
    if (filter) query.set("deliveryState", filter);
    const rows = await request<
      PageResponse<AdmissionNotificationDetailResponse>
    >("admissionNotificationDetails", plan.id, undefined, query);
    return { page, filter, rows };
  }, [request, plan.id, page, filter]);

  const progress = useLiveData(loadProgress, revision, false, {
    keepPreviousData: true,
  });
  const details = useLiveData(loadDetails, revision, false, {
    keepPreviousData: true,
  });
  const status = progress?.data;
  const sample = details?.data;
  const rows =
    sample?.page === page && sample.filter === filter ? sample.rows : undefined;
  const refreshing = Boolean(progress?.pending || details?.pending);
  const canPoll = plan.canViewEmailProgress || plan.state === "CONFIRMING";
  useEffect(() => {
    if (
      !canPoll ||
      !status?.dispatchEnabled ||
      status.isComplete ||
      refreshing ||
      details?.error
    )
      return;
    const timer = window.setTimeout(() => refresh((n) => n + 1), 5000);
    return () => window.clearTimeout(timer);
  }, [canPoll, status, refreshing, details?.error]);

  return (
    <>
      {status ? (
        <>
          <p className="admission-note">
            {status.completedCount} / {status.totalNotifications} email đã xử lý
            {status.totalNotifications > 0 &&
              ` · ${status.completionPercentage}%`}
          </p>
          {status.totalNotifications > 0 && (
            <progress
              className="admission-progress"
              max={status.totalNotifications}
              value={status.completedCount}
              aria-label="Tiến độ xử lý email"
            />
          )}
          <dl className="admission-metrics">
            {[
              ["Đã gửi", status.sentCount],
              ["Chờ gửi", status.pendingCount],
              ["Chờ gửi lại", status.retryWaitingCount],
              ["Gửi thất bại", status.permanentlyFailedCount],
              ["Bỏ qua", status.skippedCount],
            ].map(([label, count]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          {!status.dispatchEnabled && (
            <p className="admission-note">
              Hệ thống đang tạm ngừng gửi email nhập học.
            </p>
          )}
        </>
      ) : (
        <DataStatus error={progress?.error} />
      )}

      <div className="admission-delivery-tools">
        <label>
          Trạng thái gửi
          <select
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(deliveryStates).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          disabled={refreshing}
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw size={15} aria-hidden="true" /> Làm mới
        </button>
      </div>
      {rows ? (
        <>
          <DataTable
            headers={[
              "Họ và tên",
              "MSSV",
              "Trạng thái",
              "Số lần thất bại",
              "Chi tiết",
            ]}
            rows={rows.content.map((item) => ({
              id: item.id,
              cells: [
                item.fullName,
                item.studentCode,
                <span
                  className="admission-status"
                  data-state={item.deliveryState}
                >
                  {deliveryStates[item.deliveryState]}
                </span>,
                item.failureCount,
                item.error,
              ],
            }))}
            emptyMessage={
              filter
                ? "Chưa có email ở trạng thái này."
                : "Chưa có email thông báo cho đợt nhập học này."
            }
          />
          {rows.totalPages > 1 && (
            <nav
              className="admission-pagination"
              aria-label="Phân trang thông báo"
            >
              <button
                type="button"
                className="btn"
                disabled={!page || refreshing}
                onClick={() => setPage((n) => n - 1)}
              >
                Trang trước
              </button>
              <span>
                Trang {page + 1} / {rows.totalPages}
              </span>
              <button
                type="button"
                className="btn"
                disabled={rows.last || refreshing}
                onClick={() => setPage((n) => n + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      ) : (
        <DataStatus error={details?.error} />
      )}
    </>
  );
}
