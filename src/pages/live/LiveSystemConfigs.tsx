import { RefreshCw } from "lucide-react";
import { StatusBadge } from "../../components/common/StatusBadge";
import { announce, beginOperation } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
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
import { ApiError } from "../../services/api/httpClient";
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
  const [saved, setSaved] = useState<SystemConfigResponse[]>();
  const rows = saved ?? result?.data;
  return (
    <section className="system-config-page">
      <h1>Tham số hệ thống</h1>
      {rows ? (
        <ConfigForm
          rows={rows}
          request={request}
          selectedGroup={selectedGroup}
          onSelectGroup={setSelectedGroup}
          onSaved={setSaved}
          onReload={async () => setSaved(await load())}
        />
      ) : (
        <>
          <DataStatus error={result?.error} variant="form" rows={5} />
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
  onReload,
}: {
  rows: SystemConfigResponse[];
  request: ReturnType<typeof useLiveRequest>;
  selectedGroup?: string;
  onSelectGroup: (group: string) => void;
  onSaved: (rows: SystemConfigResponse[]) => void;
  onReload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<"reload" | "save" | null>(null);
  const busy = busyAction !== null;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [stale, setStale] = useState(false);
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
  async function reloadValues() {
    if (busy) return;
    setBusyAction("reload");
    try {
      await onReload();
      setStale(false);
      setFieldErrors({});
      announce("Hãy đối chiếu các thay đổi chưa lưu với cấu hình vừa tải.", "info", "Đã tải lại cấu hình");
    } catch (error) {
      notifyOperationFailure(error, "tải lại cấu hình hệ thống");
    } finally {
      setBusyAction(null);
    }
  }
  async function save() {
    if (!changedRows.length || busy || stale) return;
    const configurations = [];
    for (const row of changedRows) {
      const value = row.dataType === "DURATION" ? parseConfigDuration(draft[row.key]) : draft[row.key];
      if (value === undefined) {
        const message = "Nhập thời hạn theo thứ tự ngày, giờ, phút, giây. Ví dụ 1 giờ 30 phút.";
        onSelectGroup(row.group);
        setFieldErrors({ [row.key]: message });
        announce(message, "warning", `Hãy kiểm tra ${row.label}`);
        return;
      }
      configurations.push({ key: row.key, value, expectedRevision: row.revision });
    }
    const operation = beginOperation("Đang lưu cấu hình hệ thống…");
    setBusyAction("save");
    setFieldErrors({});
    try {
      const body: UpdateSystemConfigsRequest = { configurations };
      const updated = await request<SystemConfigResponse[]>("updateSystemConfigs", undefined, body);
      setDraft({});
      onSaved(updated);
      operation.finish("Đã lưu cấu hình hệ thống.");
    } catch (error) {
      if (error instanceof ApiError) {
        setStale(error.code === 4701 || error.outcomeUnknown);
        const next: Record<string, string> = {};
        for (const detail of error.errors) {
          const match = /^configurations\[(\d+)\]/.exec(detail.field);
          const key = match ? configurations[Number(match[1])]?.key : detail.field;
          if (key) next[key] = detail.message;
        }
        setFieldErrors(next);
      }
      notifyOperationFailure(error, "lưu cấu hình hệ thống", { operation });
    } finally {
      setBusyAction(null);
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
        {stale && (
          <div className="system-config-recovery">
            <StatusBadge tone="warning" label="Cần đối chiếu cấu hình" />
            <button type="button" className="btn" onClick={() => void reloadValues()}>
              Tải lại cấu hình
            </button>
          </div>
        )}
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
                    const update = (next: string) => {
                      setDraft((old) => ({ ...old, [row.key]: next }));
                      if (fieldErrors[row.key]) setFieldErrors((old) => ({ ...old, [row.key]: "" }));
                    };
                    const inputId = `system-config-${row.key}`;
                    const changed = value !== originalValue;
                    const unset = row.value == null;
                    const fieldError = fieldErrors[row.key];
                    const fieldProps = {
                      id: inputId,
                      "aria-invalid": Boolean(fieldError),
                      "aria-describedby": fieldError ? `${inputId}-error` : undefined,
                    };
                    return (
                      <div
                        className="system-config-row"
                        data-config-key={row.key}
                        key={row.key}
                      >
                        <label htmlFor={inputId}>{row.label}</label>
                        {row.dataType === "BOOLEAN" ? (
                          <select
                            {...fieldProps}
                            value={value}
                            onChange={(e) => update(e.target.value)}
                          >
                            {!value && <option value="">Chưa thiết lập</option>}
                            <option value="true">Bật</option>
                            <option value="false">Tắt</option>
                          </select>
                        ) : row.dataType === "STRING_MAP" ? (
                          <textarea
                            {...fieldProps}
                            value={value}
                            onChange={(e) => update(e.target.value)}
                            spellCheck={false}
                            rows={3}
                          />
                        ) : row.dataType === "DURATION" ? (
                          <input
                            {...fieldProps}
                            type="text"
                            value={value}
                            placeholder="Ví dụ 1 giờ 30 phút"
                            onChange={(e) => update(e.target.value)}
                          />
                        ) : (
                          <input
                            {...fieldProps}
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
                        <StatusBadge
                          tone={changed || unset ? "warning" : row.configured ? "success" : "neutral"}
                          label={
                            changed ? "Chưa lưu"
                              : unset ? "Chưa thiết lập"
                                : row.configured ? "Đã cấu hình" : "Mặc định"
                          }
                        />
                        {fieldError && <p className="field-error" id={`${inputId}-error`}>{fieldError}</p>}
                      </div>
                    );
                  })}
                </section>
              ))}
          </div>
        )}
        <div className="system-config-actions">
          <span role="status">
            {changedRows.length > 0 && (
              <StatusBadge tone="warning" label={`${changedRows.length} thay đổi chưa lưu`} />
            )}
          </span>
          <button
            type="button"
            className="btn"
            aria-busy={busyAction === "reload"}
            onClick={() => void reloadValues()}
          >
            <RefreshCw
              size={16}
              aria-hidden="true"
              className={busyAction === "reload" ? "system-config-reload-icon is-loading" : "system-config-reload-icon"}
            />
            {busyAction === "reload" ? "Đang tải…" : "Tải lại"}
          </button>
          <button className="btn primary" disabled={!changedRows.length || stale}>
            {busyAction === "save" ? "Đang lưu…" : "Lưu thay đổi"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
