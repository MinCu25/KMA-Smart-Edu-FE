import type { ApiResponse, FieldErrorDetail } from "../../types/dto";
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim().replace(
  /\/+$/,
  "",
);
export const backendEnabled = import.meta.env?.VITE_AUTH_MODE === "api";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: number,
    public errors: FieldErrorDetail[] = [],
    public retryAfter?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
/** Paths/methods must come from the backend Controller once implemented. */
async function request<T>(
  path: string,
  init: RequestInit,
  accessToken: string | undefined,
  readResponse: (response: Response) => T | Promise<T>,
  accept = "application/json",
): Promise<T> {
  const startedAt = performance.now();
  let response: Response | undefined;
  try {
    if (API_BASE_URL === undefined)
      throw new Error("Chưa cấu hình VITE_API_BASE_URL.");
    const headers = new Headers(init.headers);
    if (
      init.body &&
      !(init.body instanceof FormData) &&
      !headers.has("Content-Type")
    )
      headers.set("Content-Type", "application/json");
    headers.set("Accept", accept);
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    try {
      response = await fetch(`${API_BASE_URL}/${path.replace(/^\//, "")}`, {
        ...init,
        headers,
      });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new ApiError(
        "Không kết nối được backend. Kiểm tra địa chỉ API và CORS.",
        0,
      );
    }
    return await readResponse(response);
  } catch (error) {
    if (!init.signal?.aborted) {
      const apiError = error instanceof ApiError ? error : undefined;
      const requestId =
        response?.headers.get("X-Request-ID") ??
        response?.headers.get("X-Correlation-ID") ??
        response?.headers.get("traceparent");
      // Keep diagnostics independent of tokens, form data and backend error messages.
      console.error("[API] Request failed", {
        method: (init.method ?? "GET").toUpperCase(),
        path: path.split(/[?#]/, 1)[0],
        status: response?.status ?? apiError?.status,
        code: typeof apiError?.code === "number" ? apiError.code : undefined,
        kind: response
          ? response.ok ? "response" : "http"
          : apiError?.status === 0 ? "network" : "request",
        durationMs: Math.round(performance.now() - startedAt),
        timestamp: new Date().toISOString(),
        requestId:
          requestId && /^[\w.:-]{1,128}$/.test(requestId) ? requestId : undefined,
      });
    }
    throw error;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<T | undefined> {
  return request(path, init, accessToken, responseData<T>);
}

export async function apiEventStream(
  path: string,
  init: RequestInit,
  accessToken: string,
) {
  return request(
    path,
    init,
    accessToken,
    async (response) => {
      if (!response.ok) await responseData(response);
      if (!response.body || !response.headers.get("Content-Type")?.includes("text/event-stream")) {
        throw new ApiError("Backend chưa trả luồng SSE.", response.status);
      }
      return response.body;
    },
    "text/event-stream, application/json",
  );
}

const spreadsheetType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function apiDownload(path: string, accessToken: string, fallbackName: string) {
  return request(
    path,
    {},
    accessToken,
    (response) => downloadData(response, fallbackName),
    "*/*",
  );
}

async function downloadData(response: Response, fallbackName: string) {
  if (!response.ok || response.headers.get("Content-Type")?.includes("application/json")) {
    await responseData(response);
    throw new ApiError("Backend chưa trả tệp tải xuống.", response.status);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const encodedName = /(?:^|;)\s*filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i.exec(disposition)?.[1];
  const plainName = /(?:^|;)\s*filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition);
  let filename = plainName?.[1]?.replace(/\\(["\\])/g, "$1") ?? plainName?.[2]?.trim() ?? fallbackName;
  if (encodedName) {
    try {
      filename = decodeURIComponent(encodedName.trim());
    } catch {
      // Fall back to filename when filename* is malformed.
    }
  }
  return { blob: await response.blob(), filename };
}

export async function apiSpreadsheet(
  path: string,
  init: RequestInit,
  accessToken: string,
) {
  return request(
    path,
    init,
    accessToken,
    async (response) => {
      if (response.ok && response.headers.get("Content-Type")?.includes(spreadsheetType))
        return response.blob();
      await responseData(response);
      throw new ApiError("Backend chưa trả tệp Excel.", response.status);
    },
    `${spreadsheetType}, application/json`,
  );
}

async function responseData<T>(response: Response): Promise<T | undefined> {
  if (response.status === 204) return undefined;
  let body: ApiResponse<T>;
  try {
    body = await response.json();
  } catch {
    throw new ApiError("Backend không trả về JSON hợp lệ.", response.status);
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(
      "Backend trả dữ liệu không đúng định dạng.",
      response.status,
    );
  if (!response.ok || body.success === false)
    throw new ApiError(
      typeof body.message === "string" && body.message
        ? body.message
        : `Lỗi HTTP ${response.status}`,
      response.status,
      body.code ?? undefined,
      Array.isArray(body.errors)
        ? body.errors.filter(
            (item) =>
              item &&
              typeof item.field === "string" &&
              typeof item.message === "string",
          )
        : [],
      response.headers.get("Retry-After") ?? undefined,
    );
  if (body.success !== true)
    throw new ApiError(
      "Response không đúng cấu trúc ApiResponse.",
      response.status,
    );
  return body.data;
}
