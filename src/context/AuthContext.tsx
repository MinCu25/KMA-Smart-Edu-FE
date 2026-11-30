import {
  prepareAccounts,
  authenticateAccount,
} from "../services/mock/accountProvisioning";
import { usePersistentState } from "../hooks/usePersistentState";
import { userResponses } from "../data/mock/dtoFixtures";
import { readStorage } from "../services/mock/storage";
import { verifyPassword, storePassword } from "../services/mock/passwordStore";
import { requestPasswordReset } from "../services/api/passwordReset";
import type {
  ChangePasswordRequest,
  ResetPasswordRequest,
  UserInfoResponse,
} from "../types/dto";
import type { Role } from "../types/navigation";
import { accountRole, passwordPage, roleHome } from "../config/navigation";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createEduApi } from "../services/api/eduApi";
import { ApiError, apiRequest, backendEnabled } from "../services/api/httpClient";
import { API_URLS, type RefreshTokenResponse } from "../services/api/apiContract";
import type { LoginResponse } from "../types/dto";
import { connectAdvisorSession, createSessionStore, getOpenerSession } from "./sessionStore";

import { announce, removeNotification } from "../utils/notifications";
import { failureNotice } from "../utils/operationFeedback";
import { logFrontendEvent, logOperationFailure } from "../utils/logger";

function isBearerFailure(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 401 && (error.code === 4000 || error.code === 4009);
}

function staleSession() {
  return new ApiError("Phiên đăng nhập không còn hiệu lực.", undefined, undefined, [], undefined, "session");
}

function useAuthState() {
  // Phiên đăng nhập mô phỏng; backend phải xác thực và phân quyền khi tích hợp thật.
  const [users, setUsers] = usePersistentState<UserInfoResponse[]>(
    "kma-users-v1",
    readStorage<{ accounts: UserInfoResponse[] }>("kma-dto-management-v3", {
      accounts: userResponses,
    }).accounts,
  );
  const [store] = useState(() => getOpenerSession() ?? createSessionStore());
  const { getSession, setSession } = store;
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener, window), [store]);
  const session = useSyncExternalStore(subscribe, getSession, getSession);
  const sessionUser = session?.user;
  useEffect(() => connectAdvisorSession(store), [store]);
  const seenExpiry = useRef(store.getExpiryRevision());
  useEffect(() => {
    const revision = store.getExpiryRevision();
    if (revision === seenExpiry.current) return;
    seenExpiry.current = revision;
    if (!session) announce("Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại.", "warning", undefined, {
      key: "auth.sessionExpired",
      persistent: true,
    });
  }, [session, store]);

  const expireSession = useCallback((previous: LoginResponse, cause?: unknown) => {
    if (getSession() !== previous) return;
    setSession(null, true);
    if (cause instanceof ApiError && cause.kind !== "business-rule") logOperationFailure(cause);
    else logFrontendEvent("sessionExpired", "warn");
  }, [getSession, setSession]);

  const refreshSession = useCallback(async (previous: LoginResponse) => {
    const current = getSession();
    if (!current || current.user !== previous.user)
      throw staleSession();
    if (store.pendingRefresh?.session === current)
      return store.pendingRefresh.promise;
    if (current !== previous) return current;

    const promise = (async () => {
      try {
        const tokens = await apiRequest<RefreshTokenResponse>(API_URLS.auth.refresh, {
          method: "POST",
          body: JSON.stringify({ refreshToken: previous.refreshToken }),
        }, undefined, true);
        if (!tokens?.accessToken || !tokens.refreshToken || !Number.isFinite(tokens.expiresIn))
          throw new ApiError("Máy chủ không trả về phiên hợp lệ.", undefined, undefined, [], undefined, "response");
        if (getSession() !== previous)
          throw staleSession();
        const next = { ...previous, ...tokens, user: previous.user };
        setSession(next);
        return next;
      } catch (error) {
        // A lost response may already have rotated the token.
        expireSession(previous, error);
        throw staleSession();
      } finally {
        if (store.pendingRefresh?.session === previous) store.pendingRefresh = null;
      }
    })();
    store.pendingRefresh = { session: previous, promise };
    return promise;
  }, [getSession, setSession, store, expireSession]);

  const withSession = useCallback(async <T,>(
    request: (active: LoginResponse) => Promise<T>,
  ): Promise<T> => {
    let active = getSession();
    if (!active || active.user !== sessionUser)
      throw staleSession();
    if (store.pendingRefresh?.session === active) active = await store.pendingRefresh.promise;
    if (getSession() !== active)
      throw staleSession();
    try {
      return await request(active);
    } catch (error) {
      if (!backendEnabled || !isBearerFailure(error)) throw error;
      const latest = getSession();
      if (!latest || latest.user !== active.user) throw staleSession();
      if (latest === active && error.code !== 4009) {
        expireSession(active, error);
        throw staleSession();
      }
      const renewed = latest !== active ? latest : await refreshSession(active);
      try {
        if (getSession() !== renewed)
          throw staleSession();
        return await request(renewed);
      } catch (retryError) {
        if (!isBearerFailure(retryError)) throw retryError;
        expireSession(renewed, retryError);
        throw staleSession();
      }
    }
  }, [getSession, refreshSession, sessionUser, expireSession, store]);

  const withAccessToken = useCallback(<T,>(request: (token: string) => Promise<T>) =>
    withSession(active => request(active.accessToken)), [withSession]);
  const logged = session !== null;
  const role: Role = sessionUser ? accountRole(sessionUser.role) : "student";
  async function login(username: string, password: string) {
    try {
      const data = backendEnabled
        ? await api.auth.login({ username, password })
        : await authenticateAccount(users, username, password);
      const role = accountRole(data.user.role);
      setSession(data);
      removeNotification("notice:auth.sessionExpired");
      return {
        ok: true,
        page: data.requirePasswordChange ? passwordPage[role] : roleHome[role],
        requirePasswordChange: data.requirePasswordChange,
      } as const;
    } catch (error) {
      if (backendEnabled && !(error instanceof ApiError)) logFrontendEvent("runtime");
      const notice = backendEnabled ? failureNotice(error, "đăng nhập") : {
        message: error instanceof Error ? error.message : "Không thể đăng nhập.",
        title: "Chưa thể đăng nhập",
        tone: "warning" as const,
      };
      return { ok: false, ...notice } as const;
    }
  }
  const clearSession = useCallback(() => {
    if (session && getSession()?.user === session.user) setSession(null);
  }, [getSession, session, setSession]);
  const api = useMemo(
    () =>
      createEduApi({
        getAccessToken: () => getSession()?.accessToken,
        withAccessToken,
      }),
    [getSession, withAccessToken],
  );
  async function logout() {
    try {
      if (backendEnabled && session)
        await withSession(active =>
          apiRequest<void>(API_URLS.auth.logout, {
            method: "POST",
            body: JSON.stringify({ refreshToken: active.refreshToken }),
          }, active.accessToken),
        );
      return { confirmed: backendEnabled, error: undefined };
    } catch (error) {
      return { confirmed: false, error };
    } finally {
      clearSession();
    }
  }
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      if (backendEnabled) {
        if (getSession() === session) void refreshSession(session).catch(() => {});
      } else {
        expireSession(session);
      }
    }, Math.max(1, session.expiresIn) * 1000);
    if (backendEnabled) return () => clearTimeout(timer);
    const invalidate = (event: StorageEvent) => {
      if (
        !["kma-password-verifiers-v1", "kma-users-v1"].includes(event.key ?? "")
      )
        return;
      try {
        const before = JSON.parse(event.oldValue ?? "null"),
          after = JSON.parse(event.newValue ?? "null");
        if (event.key === "kma-password-verifiers-v1") {
          if (
            JSON.stringify(before?.[session.user.username]) !==
            JSON.stringify(after?.[session.user.username])
          )
            clearSession();
        } else {
          const current = (after as UserInfoResponse[] | null)?.find(
            (u) => u.id === session.user.id,
          );
          if (
            !current ||
            current.status !== "ACTIVE" ||
            current.firstLogin !== session.user.firstLogin
          )
            clearSession();
        }
      } catch {
        clearSession();
      }
    };
    window.addEventListener("storage", invalidate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("storage", invalidate);
    };
  }, [session, clearSession, getSession, refreshSession, expireSession]);
  useEffect(() => {
    if (
      !backendEnabled &&
      session &&
      users.find((u) => u.id === session.user.id)?.status !== "ACTIVE"
    )
      logout();
  }, [users]);
  async function changePassword(request: ChangePasswordRequest) {
    if (!session) throw Error("Phiên đăng nhập đã hết hạn.");
    if (backendEnabled) {
      try {
        await api.auth.changePassword(request);
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          error.code === 4003
        )
          return false;
        throw error;
      }
      clearSession();
      return true;
    }
    if (!request.newPassword.trim() || request.newPassword.length < 8)
      throw Error("Mật khẩu mới phải có ít nhất 8 ký tự.");
    if (request.newPassword !== request.confirmPassword)
      throw Error("Mật khẩu xác nhận chưa khớp.");
    if (
      !session.requirePasswordChange &&
      !(await verifyPassword(
        session.user.username,
        request.currentPassword ?? "",
      ))
    )
      return false;
    if (await verifyPassword(session.user.username, request.newPassword))
      throw Error("Mật khẩu mới phải khác mật khẩu hiện tại.");
    await storePassword(session.user.username, request.newPassword);
    setUsers((old) =>
      old.map((u) =>
        u.id === session.user.id ? { ...u, firstLogin: false } : u,
      ),
    );
    logout();
    return true;
  }
  async function resetPassword(request: ResetPasswordRequest) {
    if (role !== "system-admin" || !logged)
      throw Error("Bạn không có quyền đặt lại mật khẩu.");
    if (!users.some((u) => u.id === request.userId))
      throw Error("Không tìm thấy tài khoản.");
    // Backend owns generation, email delivery and the first-login flag.
    // Never replace browser credentials when no email can be delivered.
    await requestPasswordReset(request);
  }

  async function provisionAccounts(
    entries: {
      username: string;
      fullName: string;
      role: string;
      email?: string | null;
    }[],
  ) {
    const created = await prepareAccounts(users, entries);
    setUsers((old) => [...old, ...created]);
  }
  return {
    api,
    clearSession,
    withAccessToken,
    provisionAccounts,
    session,
    role,
    logged,
    login,
    logout,
    users,
    setUsers,
    changePassword,
    resetPassword,
  };
}
const AuthContext = createContext<ReturnType<typeof useAuthState> | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const state = useAuthState();
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context)
    throw new Error("useAuth phải được dùng bên trong AuthProvider.");
  return context;
}
