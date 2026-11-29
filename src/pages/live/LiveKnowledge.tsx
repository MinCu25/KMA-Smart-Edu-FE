import { announce } from "../../utils/notifications";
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
  const [detail, setDetail] = useState<KnowledgeSourceResponse>();
  const [search, setSearch] = useState(initialSearch);
  const [revision, reload] = useState(0);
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

  const result = useLiveData(
    useCallback(() => {
      const query = new URLSearchParams({ page: String(page) });
      if (appliedKeyword) query.set("keyword", appliedKeyword);
      if (status) query.set("status", status);
      return request<PageResponse<KnowledgeSourceResponse>>(
        "knowledgeSources",
        undefined,
        undefined,
        query,
      );
    }, [request, page, appliedKeyword, status]),
    revision,
    false,
    { keepPreviousData: true },
  );
  const documents = result?.data;
  const loading = result?.pending ?? false;
  const processing = documents?.content.some(
    (row) => row.status === "PROCESSING",
  );
  useEffect(() => {
    if (!processing || busy || loading || searchPending) return;
    const timer = setTimeout(() => reload((n) => n + 1), 5000);
    return () => clearTimeout(timer);
  }, [processing, busy, loading, searchPending, revision]);
  async function run(
    action: () => Promise<unknown>,
    done?: () => void,
    refresh = true,
  ) {
    setBusy(true);

    try {
      await action();
      done?.();
      if (refresh) reload((n) => n + 1);
    } catch (e) {
      announce((e as Error).message, "error");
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
                void run(
                  async () => {
                    try {
                      return await request("uploadKnowledge", undefined, data);
                    } catch (error) {
                      const previousId = data.get("prevSourceId");
                      if (
                        previousId &&
                        error instanceof ApiError &&
                        error.code === 4608
                      ) {
                        throw new Error(
                          `Nguồn #${previousId} đang xử lý, đã xử lý lỗi hoặc đã có bản thay thế. Để tải tài liệu mới, hãy để trống ô ID phiên bản trước.`,
                        );
                      }
                      if (
                        previousId &&
                        error instanceof ApiError &&
                        error.code === 4601
                      ) {
                        throw new Error(
                          `Không tìm thấy nguồn #${previousId}. Kiểm tra ID hoặc để trống nếu tải tài liệu mới.`,
                        );
                      }
                      throw error;
                    }
                  },
                  () => {
                    form.reset();
                    setUploadOpen(false);
                    if (form.contains(document.activeElement))
                      uploadToggle.current?.focus();
                    setKeyword("");
                    setSearch(initialSearch);
                    announce("Đã tải tài liệu lên.", "success");
                  },
                );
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
                <DataStatus error={result?.error} />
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
                        void run(
                          async () =>
                            setDetail(
                              await request<KnowledgeSourceResponse>(
                                "knowledgeGet",
                                row.id,
                              ),
                            ),
                          undefined,
                          false,
                        )
                      }
                    >
                      Chi tiết
                    </button>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            download(
                              API_URLS.ai.downloadSource(row.id),
                              row.originalFilename || `tai-lieu-${row.id}`,
                            ),
                          undefined,
                          false,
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
                          void run(() => request(action.op, row.id))
                        }
                      >
                        {action.label}
                      </button>
                    )}
                    <button
                      className="btn knowledge-delete"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Xóa tài liệu “${row.title}”?`))
                          void run(
                            () => request("deleteKnowledge", row.id),
                            () => {
                              setSearch((current) =>
                                current.page === 0
                                  ? current
                                  : { ...current, page: 0 },
                              );
                              if (detail?.id === row.id) setDetail(undefined);
                            },
                          );
                      }}
                    >
                      Xóa
                    </button>
                  </div>,
                ],
              };
            })}
          />
        </div>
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
