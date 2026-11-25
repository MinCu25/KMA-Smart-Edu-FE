import { useCallback, useState } from "react";
import type {
  SystemConfigResponse,
  UpdateSystemConfigsRequest,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";
import "./system-configs.css";

const groupLabels: Record<string, string> = {
  PEOPLE: "Sinh viên và giảng viên",
  CURRICULUM: "Chương trình đào tạo",
  ADMISSION: "Nhập học",
  ENROLLMENT: "Đăng ký học phần",
  SCHEDULING: "Lớp học phần",
  IDENTITY: "Tài khoản và phiên đăng nhập",
  NOTIFICATION: "Thông báo",
};

export function LiveSystemConfigs() {
  const request = useLiveRequest();
  const [revision, reload] = useState(0);
  const [selectedGroup, setSelectedGroup] = useState<string>();
  const load = useCallback(
    () => request<SystemConfigResponse[]>("systemConfigs"),
    [request],
  );
  const result = useLiveData(load, revision);
  return (
    <section className="system-config-page">
      <h1>Tham số hệ thống</h1>
      {result?.data ? (
        <ConfigForm
          rows={result.data}
          request={request}
          selectedGroup={selectedGroup}
          onSelectGroup={setSelectedGroup}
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
    </section>
  );
}

function ConfigForm({
  rows,
  request,
  selectedGroup,
  onSelectGroup,
  onSaved,
}: {
  rows: SystemConfigResponse[];
  request: ReturnType<typeof useLiveRequest>;
  selectedGroup?: string;
  onSelectGroup: (group: string) => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const groups = new Map<string, SystemConfigResponse[]>();
  for (const row of rows) {
    const group = groups.get(row.group) ?? [];
    group.push(row);
    groups.set(row.group, group);
  }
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
  const activeGroup =
    selectedGroup && groups.has(selectedGroup)
      ? selectedGroup
      : groups.keys().next().value;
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
      <fieldset className="system-config-fields" disabled={busy}>
        {!rows.length && <p>Chưa có tham số hệ thống.</p>}
        {!!rows.length && (
          <div className="system-config-layout">
            <nav className="system-config-navigation" aria-label="Nhóm tham số">
              {[...groups.keys()].map((group) => (
                <button
                  key={group}
                  type="button"
                  aria-pressed={group === activeGroup}
                  onClick={() => onSelectGroup(group)}
                >
                  {groupLabels[group] ?? group}
                </button>
              ))}
            </nav>
            {[...groups]
              .filter(([group]) => group === activeGroup)
              .map(([group, entries]) => (
                <section className="system-config-group portal-result-enter" key={group}>
                  <h2>{groupLabels[group] ?? group}</h2>
                  {entries.map((row) => {
                    const value = draft[row.key] ?? row.value ?? "";
                    const update = (next: string) =>
                      setDraft((old) => ({ ...old, [row.key]: next }));
                    const inputId = `system-config-${row.key}`;
                    const changed =
                      draft[row.key] !== undefined &&
                      draft[row.key] !== row.value;
                    return (
                      <div className="system-config-row" key={row.key}>
                        <label htmlFor={inputId}>{row.label}</label>
                        {row.dataType === "BOOLEAN" ? (
                          <select
                            id={inputId}
                            value={value}
                            onChange={(e) => update(e.target.value)}
                          >
                            {!value && <option value="">Chưa thiết lập</option>}
                            <option value="true">Bật</option>
                            <option value="false">Tắt</option>
                          </select>
                        ) : row.dataType === "STRING_MAP" ? (
                          <textarea
                            id={inputId}
                            value={value}
                            onChange={(e) => update(e.target.value)}
                            spellCheck={false}
                            rows={3}
                          />
                        ) : (
                          <input
                            id={inputId}
                            value={value}
                            placeholder={
                              row.value === null ? "Chưa thiết lập" : undefined
                            }
                            type={
                              row.dataType === "INTEGER" ? "number" : "text"
                            }
                            onChange={(e) => update(e.target.value)}
                          />
                        )}
                        <span
                          className="system-config-source"
                          data-changed={changed}
                          data-configured={row.configured}
                        >
                          {changed
                            ? "Chưa lưu"
                            : row.configured
                              ? "Đã cấu hình"
                              : "Mặc định"}
                        </span>
                      </div>
                    );
                  })}
                </section>
              ))}
          </div>
        )}
        <div className="system-config-actions">
          {error && (
            <p className="system-config-error" role="alert">
              {error}
            </p>
          )}
          <span aria-live="polite">
            {configurations.length
              ? `${configurations.length} thay đổi chưa lưu`
              : ""}
          </span>
          <button type="button" className="btn" onClick={onSaved}>
            Tải giá trị hiện tại
          </button>
          <button className="btn primary" disabled={!configurations.length}>
            {busy ? "Đang lưu…" : "Lưu thay đổi"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
