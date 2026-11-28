import {
  AlertCircle,
  CheckCircle2,
  Info,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useUI } from "../../context/UIContext";
import {
  notificationDuration,
  type Notification,
} from "../../utils/notifications";
import "./toast.css";

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: TriangleAlert,
};

function ToastMessage({
  notice,
  onDismiss,
}: {
  notice: Notification & { id: number };
  onDismiss: (id: number) => void;
}) {
  const { id, message, tone, title } = notice;
  useEffect(() => {
    const duration = notificationDuration(tone);
    if (duration === null) return;
    const timer = window.setTimeout(() => onDismiss(id), duration);
    return () => window.clearTimeout(timer);
  }, [id, onDismiss, tone]);

  const Icon = icons[tone];
  return (
    <div className={`portal-toast portal-toast-${tone}`}>
      <Icon className="portal-toast-icon" size={20} aria-hidden="true" />
      <div role={tone === "error" ? "alert" : "status"} aria-atomic="true">
        {title && <strong>{title}</strong>}
        <div>{message}</div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(id)}
        aria-label="Đóng thông báo"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

export function Toast() {
  const { toasts, removeToast } = useUI();
  const [host, setHost] = useState<HTMLElement>();
  const stack = useRef<HTMLDivElement>(null);
  const hasToasts = toasts.length > 0;
  useLayoutEffect(() => {
    if (!hasToasts) return;
    function updateHost() {
      const modals =
        document.querySelectorAll<HTMLDialogElement>("dialog:modal");
      setHost(modals[modals.length - 1] ?? document.body);
    }
    updateHost();
    const observer = new MutationObserver(updateHost);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, [hasToasts]);
  useLayoutEffect(() => {
    const popover = stack.current;
    if (hasToasts && popover?.isConnected) popover.showPopover?.();
  }, [hasToasts, host]);

  if (!hasToasts || !host?.isConnected) return null;
  return createPortal(
    <div className="portal-toast-stack" popover="manual" ref={stack}>
      {toasts.map((notice) => (
        <ToastMessage key={notice.id} notice={notice} onDismiss={removeToast} />
      ))}
    </div>,
    host,
  );
}
