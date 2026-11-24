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
  ) {
    super(message);
    this.name = "ApiError";
  }
}
/** Paths/methods must come from the backend Controller once implemented. */
async function requestResponse(
  path: string,
  init: RequestInit,
  accessToken?: string,
  accept = "application/json",
): Promise<Response> {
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
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/${path.replace(/^\//, "")}`, {
      ...init,
      headers,
    });
  } catch {
    throw new ApiError(
      "Không kết nối được backend. Kiểm tra địa chỉ API và CORS.",
      0,
    );
  }
  return response;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<T | undefined> {
  return responseData<T>(await requestResponse(path, init, accessToken));
}

const spreadsheetType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function apiDownload(path: string, accessToken: string, fallbackName: string) {
  const response = await requestResponse(path, {}, accessToken, "*/*");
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
  const response = await requestResponse(
    path,
    init,
    accessToken,
    `${spreadsheetType}, application/json`,
  );
  if (
    response.ok &&
    response.headers.get("Content-Type")?.includes(spreadsheetType)
  )
    return response.blob();
  await responseData(response);
  throw new ApiError("Backend chưa trả tệp Excel.", response.status);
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
    );
  if (body.success !== true)
    throw new ApiError(
      "Response không đúng cấu trúc ApiResponse.",
      response.status,
    );
  return body.data;
}
