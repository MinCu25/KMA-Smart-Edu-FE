import { useCallback, useEffect, useState } from "react";
import type { SemesterResponse } from "../../services/api/backendContract";
import { readAllPages, useLiveRequest } from "./client";

export function useLiveData<T>(
  load: (() => Promise<T>) | undefined,
  revision = 0,
  keepWhenDisabled = false,
) {
  const [result, setResult] = useState<{
    load: typeof load;
    revision: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!load) return;
    let active = true;
    load()
      .then((data) => {
        if (active) setResult({ load, revision, data });
      })
      .catch((error) => {
        if (active) setResult({ load, revision, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [load, revision]);
  if (!load && keepWhenDisabled) return result;
  return result?.load === load && result?.revision === revision
    ? result
    : undefined;
}

export function DataStatus({ error }: { error?: string }) {
  return error ? (
    <p role="alert">{error}</p>
  ) : (
    <p className="portal-loading" role="status">
      Đang tải dữ liệu…
    </p>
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
}: {
  headers: string[];
  rows: { id: string | number; cells: React.ReactNode[] }[];
}) {
  if (!rows.length)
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
