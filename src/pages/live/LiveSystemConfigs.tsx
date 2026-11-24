import { useCallback, useState } from "react";
import { Card } from "../../components/common";
import type {
  SystemConfigResponse,
  UpdateSystemConfigsRequest,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataStatus, DataTable, useLiveData } from "./LiveData";

export function LiveSystemConfigs() {
  const request = useLiveRequest();
  const [revision, reload] = useState(0);
  const load = useCallback(
    () => request<SystemConfigResponse[]>("systemConfigs"),
    [request],
  );
  const result = useLiveData(load, revision);
  return (
    <Card title="Tham số hệ thống">
      {result?.data ? (
        <ConfigForm
          rows={result.data}
          request={request}
          onSaved={() => reload((n) => n + 1)}
        />
      ) : (
        <>
          <DataStatus error={result?.error} />
          {result?.error && (
            <button className="btn" onClick={() => reload((n) => n + 1)}>
              Tải lại
            </button>
          )}
        </>
      )}
    </Card>
  );
}

function ConfigForm({
  rows,
  request,
  onSaved,
}: {
  rows: SystemConfigResponse[];
  request: ReturnType<typeof useLiveRequest>;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const configurations = rows.flatMap((row) =>
    draft[row.key] !== undefined && draft[row.key] !== row.value
      ? [
          {
            key: row.key,
            value: draft[row.key],
            expectedRevision: row.revision,
          },
        ]
      : [],
  );
  async function save() {
    if (!configurations.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const body: UpdateSystemConfigsRequest = { configurations };
      await request<SystemConfigResponse[]>(
        "updateSystemConfigs",
        undefined,
        body,
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={busy}>
        <DataTable
          headers={["Nhóm", "Tham số", "Giá trị", "Nguồn"]}
          rows={rows.map((row) => {
            const value = draft[row.key] ?? row.value ?? "";
            const update = (next: string) =>
              setDraft((old) => ({ ...old, [row.key]: next }));
            return {
              id: row.key,
              cells: [
                row.group,
                row.label,
                row.dataType === "BOOLEAN" ? (
                  <select
                    aria-label={row.label}
                    value={value}
                    onChange={(e) => update(e.target.value)}
                  >
                    {!value && <option value="">Chưa thiết lập</option>}
                    <option value="true">Bật</option>
                    <option value="false">Tắt</option>
                  </select>
                ) : (
                  <input
                    aria-label={row.label}
                    value={value}
                    placeholder={
                      row.value === null ? "Chưa thiết lập" : undefined
                    }
                    type={row.dataType === "INTEGER" ? "number" : "text"}
                    onChange={(e) => update(e.target.value)}
                  />
                ),
                row.configured ? "Đã cấu hình" : "Mặc định",
              ],
            };
          })}
        />
        <div className="management-toolbar">
          <button className="btn primary" disabled={!configurations.length}>
            Lưu thay đổi
          </button>
          <button type="button" className="btn" onClick={onSaved}>
            Tải giá trị hiện tại
          </button>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
