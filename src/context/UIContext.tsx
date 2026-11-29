import { useAuth } from "./AuthContext";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  type Notification,
  type NotificationTone,
} from "../utils/notifications";
import type { Dialog } from "../types/ui";

function useUIState() {
  const { session } = useAuth();
  const [scheduleTarget, setScheduleTarget] = useState<number | null>(null);
  const [planningSemesterId, setPlanningSemesterId] = useState<number | null>(null);
  const [dialog, setDialogState] = useState<Dialog | null>(null);
  const [toasts, setToasts] = useState<(Notification & { id: number })[]>([]);
  const nextToastId = useRef(0);
  useEffect(() => {
    setDialogState(null);
    setScheduleTarget(null);
    setPlanningSemesterId(null);
  }, [session]);
  const dismissToast = useCallback(() => setToasts([]), []);
  const removeToast = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);
  const notify = useCallback(
    (message: string, tone: NotificationTone = "success", title?: string) => {
      if (!message.trim()) return;
      const id = ++nextToastId.current;
      setToasts((current) =>
        [
          ...current.filter(
            (item) => item.message !== message || item.tone !== tone,
          ),
          { id, message, tone, title },
        ].slice(-3),
      );
    },
    [],
  );
  function setDialog(value: Dialog | null) {
    if (value) dismissToast();
    setDialogState(value);
  }
  const notifyError = useCallback(
    (message: string) => notify(message, "error"),
    [notify],
  );
  useEffect(() => {
    const receive = (event: Event) => {
      const { message, tone, title } = (event as CustomEvent<Notification>)
        .detail;
      notify(message, tone, title);
    };
    window.addEventListener("kma:notification", receive);
    return () => {
      window.removeEventListener("kma:notification", receive);
    };
  }, [notify]);
  return {
    scheduleTarget,
    setScheduleTarget,
    planningSemesterId,
    setPlanningSemesterId,
    dialog,
    setDialog,
    toasts,
    removeToast,
    dismissToast,
    notify,
    notifyError,
  };
}
const UIContext = createContext<ReturnType<typeof useUIState> | null>(null);
export function UIProvider({ children }: { children: ReactNode }) {
  const state = useUIState();
  return <UIContext.Provider value={state}>{children}</UIContext.Provider>;
}
export function useUI() {
  const context = useContext(UIContext);
  if (!context) throw new Error("useUI phải được dùng bên trong UIProvider.");
  return context;
}
