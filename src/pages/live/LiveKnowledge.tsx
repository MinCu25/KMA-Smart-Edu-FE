import { useCallback, useEffect, useState } from "react";
import { Card } from "../../components/common";
import { API_URLS } from "../../services/api/backendContract";
import type {
  KnowledgeSourceResponse,
  PageResponse,
} from "../../services/api/backendContract";
import { useLiveDownload, useLiveRequest } from "./client";
import { DataStatus, DataTable, useLiveData } from "./LiveData";
import "./knowledge.css";

function formatDate(value: string | null) {
  return value ? value.slice(0, 10).split("-").reverse().join("/") : "—";
}

export function LiveKnowledge() {
  const request = useLiveRequest();
  const download = useLiveDownload();
  const [detail, setDetail] = useState<KnowledgeSourceResponse>();
  const [page, setPage] = useState(0);
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const result = useLiveData(
    useCallback(() => {
      const query = new URLSearchParams({ page: String(page) });
      if (keyword.trim()) query.set("keyword", keyword.trim());
      if (status) query.set("status", status);
      return request<PageResponse<KnowledgeSourceResponse>>(
        "knowledgeSources",
        undefined,
        undefined,
        query,
      );
    }, [request, page, keyword, status]),
    revision,
  );
  const processing = result?.data?.content.some(
    (row) => row.status === "PROCESSING",
  );
  useEffect(() => {
    if (!processing || busy) return;
    const timer = setTimeout(() => reload((n) => n + 1), 5000);
    return () => clearTimeout(timer);
  }, [processing, busy, revision]);
  async function run(
    action: () => Promise<unknown>,
    done?: () => void,
    refresh = true,
  ) {
    setBusy(true);
    setError("");
    try {
      await action();
      done?.();
      if (refresh) reload((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="knowledge-page">
      <h1>Nguồn tri thức AI</h1>
      <Card title="Thêm tài liệu" className="knowledge-panel">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            for (const field of ["expiryDate", "prevSourceId"])
              if (!data.get(field)) data.delete(field);
            void run(
              () => request("uploadKnowledge", undefined, data),
              () => {
                form.reset();
                setPage(0);
                setStatus("");
                setKeyword("");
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
              Ngày hiệu lực <input name="effectiveDate" type="date" required />
            </label>
            <label>
              Ngày hết hạn <input name="expiryDate" type="date" />
            </label>
            <label>
              ID phiên bản trước{" "}
              <input name="prevSourceId" type="number" min={1} step={1} />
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
      </Card>
      {error && (
        <p className="knowledge-error" role="alert">
          {error}
        </p>
      )}
      <Card
        title="Danh sách tài liệu"
        className="knowledge-panel knowledge-list"
        action={
          <button className="btn" onClick={() => reload((n) => n + 1)}>
            Làm mới
          </button>
        }
      >
        <div className="knowledge-filters">
          <label>
            Tìm theo tiêu đề{" "}
            <input
              type="search"
              placeholder="Nhập tiêu đề tài liệu…"
              value={keyword}
              onChange={(e) => {
                setPage(0);
                setKeyword(e.target.value);
              }}
            />
          </label>
          <label>
            Trạng thái{" "}
            <select
              value={status}
              onChange={(e) => {
                setPage(0);
                setStatus(e.target.value);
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
          <section
            className="knowledge-detail"
            aria-labelledby="knowledge-detail-title"
          >
            <header>
              <h3 id="knowledge-detail-title">{detail.title}</h3>
              <button
                type="button"
                className="btn"
                onClick={() => setDetail(undefined)}
              >
                Đóng chi tiết
              </button>
            </header>
            <dl>
              {[
                ["ID tài liệu", detail.id],
                ["Tệp gốc", detail.originalFilename],
                ["Loại tài liệu", detail.documentType],
                ["Trạng thái", labels[detail.status] ?? detail.status],
                ["Hiệu lực", formatDate(detail.effectiveDate)],
                ["Hết hạn", formatDate(detail.expiryDate)],
                ["Ngày tải lên", formatDate(detail.uploadedAt)],
                ["ID người tải", detail.uploadedBy],
                ["ID phiên bản trước", detail.prevSourceId],
                [
                  "Mô hình embedding",
                  [detail.embeddingModel, detail.embeddingModelVersion]
                    .filter(Boolean)
                    .join(" · "),
                ],
                ["Số đoạn", detail.chunkCount],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value === "" || value == null ? "—" : value}</dd>
                </div>
              ))}
            </dl>
            {detail.errorMessage && (
              <p className="knowledge-error">{detail.errorMessage}</p>
            )}
          </section>
        )}
        {result?.data ? (
          <>
            <DataTable
              headers={["Tài liệu", "Hiệu lực", "Trạng thái", "Thao tác"]}
              rows={result.data.content.map((row) => {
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
                      <span
                        className="knowledge-status"
                        data-status={row.status}
                      >
                        {labels[row.status] ?? row.status}
                      </span>
                      {row.errorMessage && <small>{row.errorMessage}</small>}
                    </>,
                    <div className="knowledge-actions">
                      <button
                        className="btn"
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
                                setPage(0);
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
            {result.data.totalPages > 1 && (
              <nav
                className="knowledge-pagination"
                aria-label="Phân trang tài liệu"
              >
                <button
                  className="btn"
                  disabled={!page}
                  onClick={() => setPage((n) => n - 1)}
                >
                  Trang trước
                </button>
                <span>
                  Trang {page + 1} / {result.data.totalPages}
                </span>
                <button
                  className="btn"
                  disabled={result.data.last}
                  onClick={() => setPage((n) => n + 1)}
                >
                  Trang sau
                </button>
              </nav>
            )}
          </>
        ) : (
          <DataStatus error={result?.error} />
        )}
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
