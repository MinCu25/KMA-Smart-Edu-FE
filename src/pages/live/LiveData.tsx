import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { ApiError } from "../../services/api/httpClient";
import { failureNotice, notifyOperationFailure } from "../../utils/operationFeedback";
import { removeNotification } from "../../utils/notifications";
import type { SemesterResponse } from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";
import { ChatSkeleton, FormSkeleton, ListSkeleton, LoadingStatus, MetricsSkeleton, TableSkeleton } from "../../components/common/Skeleton";

type LiveDataResult<T> = { data?: T; error?: string; failure?: unknown; pending?: boolean };

export function useLiveData<T>(
  load: ((active: () => boolean) => Promise<T>) | undefined,
  revision = 0,
  keepWhenDisabled = false,
  { keepPreviousData = false, notifyFailure = true, action }: {
    keepPreviousData?: boolean;
    notifyFailure?: boolean;
    action?: string;
  } = {},
): LiveDataResult<T> | undefined {
  const scope = useId();
  const [result, setResult] = useState<
    LiveDataResult<T> & { load: typeof load; revision: number }
  >();
  useEffect(() => {
    if (!load) return;
    let active = true;
    let toastId: string | undefined;
    load(() => active)
      .then((data) => {
        if (active) setResult({ load, revision, data });
      })
      .catch((error) => {
        if (!active) return;
        const operation = action ?? (error instanceof ApiError ? error.action : undefined) ?? "tải dữ liệu";
        const notice = failureNotice(error, operation);
        setResult((previous) => ({
          load, revision,
          error: notice.title,
          failure: error,
          data: keepPreviousData && previous?.load === load ? previous.data : undefined,
        }));
        if (notifyFailure) toastId = notifyOperationFailure(error, operation, { key: `read:${scope}` });
      });
    return () => {
      active = false;
      if (toastId) removeNotification(toastId);
    };
  }, [load, revision, scope, notifyFailure, action, keepPreviousData]);
  if (!load && keepWhenDisabled) return result;
  if (result?.load === load && result?.revision === revision) return result;
  if (load && keepPreviousData) return { data: result?.load === load ? result.data : undefined, pending: true };
  return undefined;
}

export function DataStatus({
  error,
  variant = "lines",
  rows,
  columns,
}: {
  error?: string;
  variant?: "lines" | "table" | "list" | "form" | "metrics" | "chat";
  rows?: number;
  columns?: number;
}) {
  if (error) return <p role="alert">{error}</p>;
  if (variant === "table") return <TableSkeleton rows={rows} columns={columns} />;
  if (variant === "list") return <ListSkeleton rows={rows} />;
  if (variant === "form") return <FormSkeleton fields={rows} />;
  if (variant === "metrics") return <MetricsSkeleton cards={rows} />;
  if (variant === "chat") return <ChatSkeleton />;
  return <LoadingStatus />;
}

export function useSemesters() {
  const request = useLiveRequest();
  return useLiveData(
    useCallback(
      () => readAllPages<SemesterResponse>(request, "semestersSearch"),
      [request],
    ),
  );
}

export function SemesterPicker({
  semesters,
  value,
  onChange,
  showLabel = true,
  labelContent = "Kỳ học",
}: {
  semesters: SemesterResponse[];
  value: string;
  onChange: (value: string) => void;
  showLabel?: boolean;
  labelContent?: ReactNode;
}) {
  return (
    <label>
      {showLabel && labelContent}
      <select
        aria-label="Kỳ học"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Chọn kỳ học</option>
        {semesters.map((s) => (
          <option key={s.id} value={s.id}>
            {s.semesterName}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DataTable({
  headers,
  rows,
  emptyMessage,
}: {
  headers: string[];
  rows: { id: string | number; cells: ReactNode[] }[];
  emptyMessage?: ReactNode;
}) {
  if (!rows.length && emptyMessage === undefined)
    return <p className="empty-state portal-result-enter">Chưa có dữ liệu.</p>;
  return (
    <div className="table-scroll portal-result-enter">
      <table className="management-table">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!rows.length && (
            <tr>
              <td colSpan={headers.length}>
                <div className="empty-state">{emptyMessage}</div>
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr key={row.id}>
              {row.cells.map((cell, index) => (
                <td key={index}>{cell ?? "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
