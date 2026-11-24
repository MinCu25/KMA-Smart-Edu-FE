import { useCallback, useEffect, useState } from "react";
import { Card } from "../../components/common";
import type {
  KnowledgeSourceResponse,
  PageResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataStatus, DataTable, useLiveData } from "./LiveData";

export function LiveKnowledge() {
  const request = useLiveRequest();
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
  async function run(action: () => Promise<unknown>, done?: () => void) {
    setBusy(true);
    setError("");
    try {
      await action();
      done?.();
      reload((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {detail && <section><button onClick={() => setDetail(undefined)}>Đóng chi tiết</button><dl>{Object.entries(detail).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{typeof value === "object" ? JSON.stringify(value) : String(value ?? "")}</dd></div>)}</dl></section>}
      <h1>Nguồn tri thức AI</h1>
      <Card title="Thêm tài liệu">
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
          <fieldset className="management-toolbar" disabled={busy}>
            <label>
              Tệp PDF, DOCX hoặc TXT{" "}
              <input
                type="file"
                name="file"
                accept=".pdf,.docx,.txt"
                required
              />
            </label>
            <label>
              Tiêu đề <input name="title" maxLength={255} required />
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
            <button className="btn primary">Tải lên</button>
          </fieldset>
        </form>
        {error && <p role="alert">{error}</p>}
      </Card>
      <Card
        title="Danh sách tài liệu"
        action={
          <button className="btn" onClick={() => reload((n) => n + 1)}>
            Làm mới
          </button>
        }
      >
        <div className="management-toolbar">
          <label>
            Tiêu đề{" "}
            <input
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
        {result?.data ? (
          <>
            <DataTable
              headers={["ID", "Tiêu đề", "Hiệu lực", "Trạng thái", "Thao tác"]}
              rows={result.data.content.map((row) => {
                const action = transitions[row.status];
                return {
                  id: row.id,
                  cells: [
                    row.id,
                    row.title,
                    row.effectiveDate,
                    [labels[row.status] ?? row.status, row.errorMessage]
                      .filter(Boolean)
                      .join(" · "),
                    <>
                      <button className="btn" disabled={busy} onClick={() => void run(async () => setDetail(await request<KnowledgeSourceResponse>("knowledgeGet", row.id)))}>Chi tiết</button>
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
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Xóa tài liệu “${row.title}”?`))
                            void run(
                              () => request("deleteKnowledge", row.id),
                              () => setPage(0),
                            );
                        }}
                      >
                        Xóa
                      </button>
                    </>,
                  ],
                };
              })}
            />
            <button
              className="btn"
              disabled={!page}
              onClick={() => setPage((n) => n - 1)}
            >
              Trang trước
            </button>
            <button
              className="btn"
              disabled={result.data.last}
              onClick={() => setPage((n) => n + 1)}
            >
              Trang sau
            </button>
          </>
        ) : (
          <DataStatus error={result?.error} />
        )}
      </Card>
    </>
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
