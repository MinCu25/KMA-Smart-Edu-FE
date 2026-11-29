import { useCallback, useEffect, useState, type ReactNode } from "react";
import { announce } from "../../utils/notifications";
import type { SemesterResponse } from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";
import { LoadingStatus } from "../../components/common/Skeleton";

type LiveDataResult<T> = { data?: T; error?: string; pending?: boolean };

export function useLiveData<T>(
  load: (() => Promise<T>) | undefined,
  revision = 0,
  keepWhenDisabled = false,
  { keepPreviousData = false } = {},
): LiveDataResult<T> | undefined {
  const [result, setResult] = useState<
    LiveDataResult<T> & { load: typeof load; revision: number }
  >();
  useEffect(() => {
    if (!load) return;
    let active = true;
    load()
      .then((data) => {
        if (active) setResult({ load, revision, data });
      })
      .catch((error) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Không thể tải dữ liệu.";
        setResult({ load, revision, error: message });
        announce(message, "error");
      });
    return () => {
      active = false;
    };
  }, [load, revision]);
  if (!load && keepWhenDisabled) return result;
  if (result?.load === load && result?.revision === revision) return result;
  if (load && keepPreviousData) return { data: result?.data, pending: true, error: undefined };
  return undefined;
}

export function DataStatus({ error }: { error?: string }) {
  return error ? (
    <p>{error}</p>
  ) : (
    <LoadingStatus />
  );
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
}: {
  semesters: SemesterResponse[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      Kỳ học
      <select value={value} onChange={(e) => onChange(e.target.value)}>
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
