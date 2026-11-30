import type { LoginResponse } from "../types/dto";

export function createSessionStore() {
  let session: LoginResponse | null = null;
  let expiryRevision = 0;
  const listeners = new Set<() => void>();
  return {
    getSession: () => session,
    getExpiryRevision: () => expiryRevision,
    setSession(next: LoginResponse | null, expired = false) {
      if (expired) expiryRevision++;
      session = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void, tab: Window) {
      listeners.add(listener);
      function onPageHide(event: PageTransitionEvent) {
        if (!event.persisted) unsubscribe();
      }
      function unsubscribe() {
        listeners.delete(listener);
        tab.removeEventListener("pagehide", onPageHide);
      }
      tab.addEventListener("pagehide", onPageHide);
      return unsubscribe;
    },
    pendingRefresh: null as {
      session: LoginResponse;
      promise: Promise<LoginResponse>;
    } | null,
  };
}

type SessionStore = ReturnType<typeof createSessionStore>;
type SessionRequest = { tab: Window; store?: SessionStore };
const sessionRequest = "eduhub:advisor-tab-session";
// Only tabs launched by the portal may join its in-memory session.
const advisorTabs = new WeakSet<Window>();

export function openAdvisorTab() {
  const tab = window.open("#chat", "_blank");
  if (tab) advisorTabs.add(tab);
  return Boolean(tab);
}

export function connectAdvisorSession(store: SessionStore) {
  function connect(event: Event) {
    const request = (event as CustomEvent<SessionRequest>).detail;
    const session = store.getSession();
    if (
      request && advisorTabs.has(request.tab) &&
      session?.user.role === "STUDENT" && !session.requirePasswordChange
    ) {
      request.store = store;
    }
  }
  window.addEventListener(sessionRequest, connect);
  return () => window.removeEventListener(sessionRequest, connect);
}

export function getOpenerSession() {
  if (typeof window === "undefined") return undefined;
  const opener = window.opener as Window | null;
  if (!opener) return undefined;
  const request: SessionRequest = { tab: window };
  try {
    // Dispatching on the opener is only possible within the same origin.
    opener.dispatchEvent(new CustomEvent(sessionRequest, { detail: request }));
    return request.store;
  } catch {
    return undefined;
  }
}
