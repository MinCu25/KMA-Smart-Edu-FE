import { announce } from "../../utils/notifications";
import {
  formatConfigDuration,
  parseConfigDuration,
} from "../../utils/configDuration";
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

function fieldValue({ dataType, value }: SystemConfigResponse) {
  return dataType === "DURATION" && value != null
    ? formatConfigDuration(value)
    : (value ?? "");
}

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
  const groups = new Map<string, SystemConfigResponse[]>();
  for (const row of rows) {
    const group = groups.get(row.group) ?? [];
    group.push(row);
    groups.set(row.group, group);
  }
  const changedRows = rows.filter(
    (row) => draft[row.key] !== undefined && draft[row.key] !== fieldValue(row),
  );
  const activeGroup =
    selectedGroup && groups.has(selectedGroup)
      ? selectedGroup
      : groups.keys().next().value;
  async function save() {
    if (!changedRows.length || busy) return;
    setBusy(true);

    try {
      const configurations = changedRows.map((row) => {
        const value =
          row.dataType === "DURATION"
            ? parseConfigDuration(draft[row.key])
            : draft[row.key];
        if (value === undefined) {
          onSelectGroup(row.group);
          throw Error(
            `Nhập “${row.label}” kèm đơn vị và theo thứ tự ngày, giờ, phút, giây. Ví dụ 1 giờ 30 phút. Thời hạn tối thiểu là 1 giây.`,
          );
        }
        return { key: row.key, value, expectedRevision: row.revision };
      });
      const body: UpdateSystemConfigsRequest = { configurations };
      await request<SystemConfigResponse[]>(
        "updateSystemConfigs",
        undefined,
        body,
      );
      onSaved();
    } catch (e) {
      announce((e as Error).message, "error");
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
                <section
                  className="system-config-group portal-result-enter"
                  key={group}
                >
                  <h2>{groupLabels[group] ?? group}</h2>
                  {entries.map((row) => {
                    const originalValue = fieldValue(row);
                    const value = draft[row.key] ?? originalValue;
                    const update = (next: string) =>
                      setDraft((old) => ({ ...old, [row.key]: next }));
                    const inputId = `system-config-${row.key}`;
                    const changed = value !== originalValue;
                    return (
                      <div
                        className="system-config-row"
                        data-config-key={row.key}
                        key={row.key}
                      >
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
                        ) : row.dataType === "DURATION" ? (
                          <input
                            id={inputId}
                            type="text"
                            value={value}
                            placeholder="Ví dụ 1 giờ 30 phút"
                            onChange={(e) => update(e.target.value)}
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
          <span aria-live="polite">
            {changedRows.length
              ? `${changedRows.length} thay đổi chưa lưu`
              : ""}
          </span>
          <button type="button" className="btn" onClick={onSaved}>
            Tải giá trị hiện tại
          </button>
          <button className="btn primary" disabled={!changedRows.length}>
            {busy ? "Đang lưu…" : "Lưu thay đổi"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
