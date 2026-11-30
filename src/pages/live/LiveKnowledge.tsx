import { announce, beginOperation, removeNotification } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { logFrontendEvent } from "../../utils/logger";
import { useUI } from "../../context/UIContext";
import { operationActions } from "./operationActions";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, CircleAlert, FileText } from "lucide-react";
import { Card } from "../../components/common";
import { PortalDialog } from "../../components/common/PortalDialog";
import { API_URLS } from "../../services/api/backendContract";
import type {
  KnowledgeSourceResponse,
  PageResponse,
} from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import { useLiveDownload, useLiveRequest } from "./client";
import { DataStatus, DataTable, useLiveData } from "./LiveData";
import "./knowledge.css";

const initialSearch = { page: 0, keyword: "", status: "" };

function formatDate(value: string | null) {
  return value ? value.slice(0, 10).split("-").reverse().join("/") : "—";
}

export function LiveKnowledge() {
  const request = useLiveRequest();
  const download = useLiveDownload();
  const { setDialog } = useUI();
  const mounted = useRef(false);
  const tracked = useRef(new Map<number, {
    operation: ReturnType<typeof beginOperation>;
    pollNotice?: string;
  }>());
  const [trackingRevision, tickTracked] = useState(0);
  useEffect(() => {
    mounted.current = true;
    const jobs = tracked.current;
    return () => {
      mounted.current = false;
      for (const { operation, pollNotice } of jobs.values()) {
        operation.cancel();
        if (pollNotice) removeNotification(pollNotice);
      }
      jobs.clear();
    };
  }, []);
  const [detail, setDetail] = useState<KnowledgeSourceResponse>();
  const [search, setSearch] = useState(initialSearch);
  const [revision, reload] = useState(0);
  const [observed, setObserved] = useState<{
    search: typeof initialSearch;
    revision: number;
    data?: PageResponse<KnowledgeSourceResponse>;
    error?: string;
  }>();
  const activeSearch = useRef(search);
  activeSearch.current = search;
  const [busy, setBusy] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const uploadToggle = useRef<HTMLButtonElement>(null);
  const tableViewport = useRef<HTMLDivElement>(null);
  const { page, keyword: appliedKeyword, status } = search;
  const searchPending = keyword.trim() !== appliedKeyword;

  useEffect(() => {
    const value = keyword.trim();
    if (value === appliedKeyword) return;
    const timer = setTimeout(() => {
      setSearch((current) => ({ ...current, page: 0, keyword: value }));
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword, appliedKeyword]);

  useEffect(() => {
    if (tableViewport.current) tableViewport.current.scrollTop = 0;
  }, [search]);

  const fetchDocuments = useCallback((filter: typeof initialSearch) => {
    const query = new URLSearchParams({ page: String(filter.page) });
    if (filter.keyword) query.set("keyword", filter.keyword);
    if (filter.status) query.set("status", filter.status);
    return request<PageResponse<KnowledgeSourceResponse>>("knowledgeSources", undefined, undefined, query);
  }, [request]);
  const load = useCallback(() => fetchDocuments(search), [fetchDocuments, search]);
  const snapshot = observed?.search === search && observed.revision === revision ? observed : undefined;
  const result = useLiveData(snapshot ? undefined : load, revision, false, { keepPreviousData: true });
  const documents = snapshot?.data ?? result?.data;
  const readError = snapshot?.error ?? result?.error;
  const loading = result?.pending ?? false;

  async function refreshAfterWrite(nextSearch = search) {
    if (!mounted.current || activeSearch.current !== search) return true;
    try {
      const data = await fetchDocuments(nextSearch);
      if (mounted.current && activeSearch.current === search) {
        setObserved({ search: nextSearch, revision, data });
        setSearch(nextSearch);
      }
      return true;
    } catch {
      if (mounted.current && activeSearch.current === search)
        setObserved({ search, revision, data: documents, error: "Dữ liệu danh sách nguồn chưa được cập nhật." });
      return false;
    }
  }
  const processing = documents?.content.some(
    (row) => row.status === "PROCESSING",
  );
  useEffect(() => {
    if (!processing || busy || loading || searchPending || readError) return;
    const timer = setTimeout(() => reload((n) => n + 1), 5000);
    return () => clearTimeout(timer);
  }, [processing, busy, loading, searchPending, revision, readError]);

  function reportSource(
    row: KnowledgeSourceResponse, operation: ReturnType<typeof beginOperation>, receivedTitle: string,
    refreshed = true,
  ) {
    const listStatus = refreshed ? "" : " Chưa tải lại được danh sách tài liệu.";
    if (row.status === "PROCESSING") {
      if (mounted.current) {
        const previous = tracked.current.get(row.id);
        previous?.operation.cancel();
        if (previous?.pollNotice) removeNotification(previous.pollNotice);
        tracked.current.set(row.id, { operation });
        operation.pending(receivedTitle, `Tài liệu #${row.id} đang được xử lý.${listStatus}`);
        tickTracked((n) => n + 1);
      } else {
        operation.finish(`Tài liệu #${row.id} đang được xử lý.${listStatus}`, "info", receivedTitle);
      }
    } else if (row.status === "ACTIVE") {
      operation.finish(`Tài liệu #${row.id} đã sẵn sàng sử dụng.${listStatus}`, refreshed ? "success" : "warning");
    } else if (row.status === "FAILED") {
      logFrontendEvent("knowledgeFailure");
      operation.finish(`Xem chi tiết xử lý của tài liệu #${row.id} trong danh sách nguồn tri thức.`, "error", "Xử lý tài liệu thất bại");
    } else {
      operation.finish(`Hãy kiểm tra trạng thái tài liệu #${row.id} trong danh sách nguồn tri thức.`, "info", receivedTitle);
    }
  }

  useEffect(() => {
    if (!tracked.current.size) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      let changed = false;
      await Promise.all(Array.from(tracked.current, async ([id, job]) => {
        try {
          const row = await request<KnowledgeSourceResponse>("knowledgeGet", id);
          if (!active || tracked.current.get(id) !== job) return;
          if (job.pollNotice) {
            removeNotification(job.pollNotice);
            job.pollNotice = undefined;
          }
          if (row.status !== "PROCESSING") {
            tracked.current.delete(id);
            reportSource(row, job.operation, "Đã cập nhật trạng thái tài liệu");
            changed = true;
          }
        } catch (error) {
          if (!active || tracked.current.get(id) !== job || job.pollNotice) return;
          if (error instanceof ApiError && error.code === 4601) {
            tracked.current.delete(id);
            notifyOperationFailure(error, `cập nhật trạng thái tài liệu #${id}`, { operation: job.operation });
            changed = true;
            return;
          }
          job.pollNotice = notifyOperationFailure(error, `cập nhật trạng thái tài liệu #${id}`, {
            key: `knowledge.poll:${id}`,
          });
        }
      }));
      if (active) {
        if (changed) reload((n) => n + 1);
        tickTracked((n) => n + 1);
      }
    }, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [request, trackingRevision]);

  async function run(
    action: string,
    work: (operation: ReturnType<typeof beginOperation>) => Promise<void>,
  ) {
    if (busy) return;
    const operation = beginOperation(`Đang ${action}…`);
    setBusy(true);
    try {
      await work(operation);

    } catch (error) {
      notifyOperationFailure(error, action, { operation });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="knowledge-page">
      <h1>Nguồn tri thức AI</h1>
      <Card
        title="Danh sách tài liệu"
        className="knowledge-panel knowledge-list"
        action={
          <div className="knowledge-list-actions">
            <button
              type="button"
              className="btn"
              disabled={loading || searchPending}
              onClick={() => reload((n) => n + 1)}
            >
              Làm mới
            </button>
            <button
              type="button"
              className="btn primary knowledge-upload-toggle"
              ref={uploadToggle}
              aria-expanded={uploadOpen}
              aria-controls="knowledge-upload-form"
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => setUploadOpen((open) => !open)}
            >
              Thêm tài liệu <ChevronDown size={16} aria-hidden="true" />
            </button>
          </div>
        }
      >
        {uploadOpen && (
          <PortalDialog
            title="Thêm tài liệu"
            subtitle="Tải nguồn tri thức mới lên hệ thống"
            onClose={() => setUploadOpen(false)}
            busy={busy}
            wide
          >
            <form
              id="knowledge-upload-form"
              className="knowledge-upload-panel"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const data = new FormData(form);
                for (const field of ["expiryDate", "prevSourceId"])
                  if (!data.get(field)) data.delete(field);
                const file = data.get("file");
                if (!(file instanceof File) || !file.size || !/\.(pdf|docx|txt)$/i.test(file.name)) {
                  announce("Hãy chọn tệp PDF, DOCX hoặc TXT có nội dung.", "warning", "Tệp tài liệu chưa hợp lệ");
                  return;
                }
                void run("tải tài liệu lên", async (operation) => {
                  const row = await request<KnowledgeSourceResponse>("uploadKnowledge", undefined, data);
                  if (mounted.current) {
                    form.reset();
                    setUploadOpen(false);
                    if (form.contains(document.activeElement)) uploadToggle.current?.focus();
                  }
                  const refreshed = await refreshAfterWrite(initialSearch);
                  if (mounted.current && refreshed && activeSearch.current === search) setKeyword("");
                  reportSource(row, operation, "Đã tiếp nhận tài liệu", refreshed);
                });
              }}
            >
              <fieldset className="knowledge-upload" disabled={busy}>
                <label className="knowledge-title-field">
                  Tiêu đề{" "}
                  <input
                    name="title"
                    maxLength={255}
                    placeholder="Nhập tiêu đề tài liệu"
                    required
                  />
                </label>
                <label>
                  Loại tài liệu{" "}
                  <input name="documentType" maxLength={50} required />
                </label>
                <label>
                  Ngày hiệu lực{" "}
                  <input name="effectiveDate" type="date" required />
                </label>
                <label>
                  Ngày hết hạn <input name="expiryDate" type="date" />
                </label>
                <label>
                  ID phiên bản trước (tùy chọn){" "}
                  <input
                    name="prevSourceId"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Để trống nếu tải tài liệu mới"
                  />
                </label>
                <div className="knowledge-upload-footer">
                  <label>
                    Tệp tài liệu <span>PDF, DOCX hoặc TXT</span>
                    <input
                      type="file"
                      name="file"
                      accept=".pdf,.docx,.txt"
                      required
                    />
                  </label>
                  <button className="btn primary">Tải tài liệu lên</button>
                </div>
              </fieldset>
            </form>
          </PortalDialog>
        )}
        <div className="knowledge-filters">
          <label>
            Tìm theo tiêu đề{" "}
            <input
              type="search"
              placeholder="Nhập tiêu đề tài liệu…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </label>
          <label>
            Trạng thái{" "}
            <select
              value={status}
              onChange={(e) => {
                setSearch({
                  page: 0,
                  keyword: keyword.trim(),
                  status: e.target.value,
                });
              }}
            >
              <option value="">Tất cả</option>
              {Object.entries(labels).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        {detail && (
          <PortalDialog
            title={detail.title}
            subtitle={`Chi tiết tài liệu #${detail.id}`}
            onClose={() => setDetail(undefined)}
            className="knowledge-detail-dialog"
          >
            <div className="knowledge-detail-file">
              <span className="knowledge-detail-file-icon">
                <FileText size={21} aria-hidden="true" />
              </span>
              <div className="knowledge-detail-filename">
                <span>Tệp gốc</span>
                <strong>{detail.originalFilename || "—"}</strong>
              </div>
              <span className="knowledge-status" data-status={detail.status}>
                {labels[detail.status] ?? detail.status}
              </span>
            </div>
            {detail.errorMessage && (
              <div className="knowledge-error">
                <CircleAlert size={18} aria-hidden="true" />
                <div>
                  <strong>Chi tiết lỗi xử lý</strong>
                  <p>{detail.errorMessage}</p>
                </div>
              </div>
            )}
            <div className="knowledge-detail-sections">
              {[
                {
                  title: "Thông tin tài liệu",
                  fields: [
                    ["Loại tài liệu", detail.documentType],
                    ["Ngày tải lên", formatDate(detail.uploadedAt)],
                    ["Hiệu lực", formatDate(detail.effectiveDate)],
                    ["Hết hạn", formatDate(detail.expiryDate)],
                    ["ID người tải", detail.uploadedBy],
                    ["ID phiên bản trước", detail.prevSourceId],
                  ],
                },
                {
                  title: "Thông tin lập chỉ mục",
                  fields: [
                    ["Số đoạn", detail.chunkCount],
                    [
                      "Mô hình embedding",
                      [detail.embeddingModel, detail.embeddingModelVersion]
                        .filter(Boolean)
                        .join(" · "),
                    ],
                  ],
                },
              ].map(({ title, fields }) => (
                <section key={title} className="knowledge-detail-section">
                  <h3>{title}</h3>
                  <dl>
                    {fields.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value === "" || value == null ? "—" : value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          </PortalDialog>
        )}
        <div
          ref={tableViewport}
          className="knowledge-table-viewport"
          role="region"
          aria-label="Danh sách tài liệu"
          aria-busy={loading || searchPending}
          tabIndex={0}
        >
          <DataTable
            headers={["Tài liệu", "Hiệu lực", "Trạng thái", "Thao tác"]}
            emptyMessage={
              !documents ? (
                <DataStatus error={readError} />
              ) : appliedKeyword || status ? (
                "Không tìm thấy tài liệu phù hợp."
              ) : (
                "Chưa có tài liệu."
              )
            }
            rows={(documents?.content ?? []).map((row) => {
              const action = transitions[row.status];
              return {
                id: row.id,
                cells: [
                  <>
                    <strong>{row.title}</strong>
                    <small>
                      #{row.id}
                      {row.documentType ? ` · ${row.documentType}` : ""}
                    </small>
                  </>,
                  <time dateTime={row.effectiveDate ?? undefined}>
                    {formatDate(row.effectiveDate)}
                  </time>,
                  <>
                    <span className="knowledge-status" data-status={row.status}>
                      {labels[row.status] ?? row.status}
                    </span>
                    {row.errorMessage && <small>{row.errorMessage}</small>}
                  </>,
                  <div className="knowledge-actions">
                    <button
                      className="btn"
                      aria-haspopup="dialog"
                      disabled={busy}
                      onClick={() =>
                        void run(`tải chi tiết nguồn #${row.id}`, async (operation) => {
                          const source = await request<KnowledgeSourceResponse>("knowledgeGet", row.id);
                          if (mounted.current) setDetail(source);
                          operation.cancel();
                        })
                      }
                    >
                      Chi tiết
                    </button>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        void run(`tải tệp gốc của nguồn #${row.id}`, (operation) =>
                          download(API_URLS.ai.downloadSource(row.id), row.originalFilename || `tai-lieu-${row.id}`, operation),
                        )
                      }
                    >
                      Tải tệp gốc
                    </button>
                    {action && (
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() =>
                          void run(`${operationActions[action.op]} #${row.id}`, async (operation) => {
                            const updated = await request<KnowledgeSourceResponse>(action.op, row.id);
                            const refreshed = await refreshAfterWrite();
                            if (action.op === "reprocessKnowledge") {
                              reportSource(updated, operation, "Đã tiếp nhận yêu cầu xử lý lại", refreshed);
                            } else {
                              operation.finish(refreshed ? "" : "Chưa tải lại được danh sách tài liệu.",
                                refreshed ? "success" : "warning",
                                `Đã ${action.label.toLowerCase()} nguồn tri thức #${row.id}`);
                            }
                          })
                        }
                      >
                        {action.label}
                      </button>
                    )}
                    <button
                      className="btn knowledge-delete"
                      disabled={busy}
                      onClick={() => setDialog({
                        title: `Xóa tài liệu “${row.title}”?`,
                        body: "Nguồn tri thức và tệp gốc sẽ không còn khả dụng.",
                        confirm: "Xóa tài liệu",
                        action: () => run(`xóa nguồn tri thức #${row.id}`, async (operation) => {
                          await request("deleteKnowledge", row.id);
                          const job = tracked.current.get(row.id);
                          if (job) {
                            job.operation.cancel();
                            if (job.pollNotice) removeNotification(job.pollNotice);
                            tracked.current.delete(row.id);
                          }
                          if (mounted.current && detail?.id === row.id) setDetail(undefined);
                          const refreshed = await refreshAfterWrite(search.page === 0 ? search : { ...search, page: 0 });
                          operation.finish(refreshed ? "" : "Chưa tải lại được danh sách tài liệu.",
                            refreshed ? "success" : "warning", `Đã xóa nguồn tri thức #${row.id}`);
                        }),
                      })}
                    >
                      Xóa
                    </button>
                  </div>,
                ],
              };
            })}
          />
        </div>
        {documents && readError && <small>Dữ liệu lần đọc trước</small>}
        <nav className="knowledge-pagination" aria-label="Phân trang tài liệu">
          <button
            className="btn"
            disabled={loading || searchPending || !documents?.pageNumber}
            onClick={() =>
              setSearch((current) => ({ ...current, page: current.page - 1 }))
            }
          >
            Trang trước
          </button>
          <span>
            {documents &&
              (documents.totalPages > 0
                ? `Trang ${documents.pageNumber + 1} / ${documents.totalPages}`
                : "0 tài liệu")}
          </span>
          <button
            className="btn"
            disabled={loading || searchPending || !documents || documents.last}
            onClick={() =>
              setSearch((current) => ({ ...current, page: current.page + 1 }))
            }
          >
            Trang sau
          </button>
        </nav>
      </Card>
    </section>
  );
}
const labels: Partial<Record<KnowledgeSourceResponse["status"], string>> = {
  PROCESSING: "Đang xử lý",
  ACTIVE: "Đang sử dụng",
  INACTIVE: "Đã tắt",
  FAILED: "Xử lý lỗi",
};
const transitions = {
  ACTIVE: { op: "deactivateKnowledge", label: "Tắt" },
  INACTIVE: { op: "activateKnowledge", label: "Bật" },
  FAILED: { op: "reprocessKnowledge", label: "Xử lý lại" },
  PROCESSING: undefined,
  DELETED: undefined,
} as const;
