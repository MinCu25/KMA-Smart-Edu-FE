import {
  AlertCircle,
  CheckCircle2,
  Info,
  LoaderCircle,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  notificationDuration,
  removeNotification,
  subscribeNotifications,
  updateNotifications,
  visibleNotifications,
  type Notification,
} from "../../utils/notifications";
import "./toast.css";

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: TriangleAlert,
  loading: LoaderCircle,
};

function ToastMessage({
  notice,
  onDismiss,
}: {
  notice: Notification;
  onDismiss: (id: string) => void;
}) {
  const { id, message, tone, title, details, persistent } = notice;
  const detailId = useId();
  const card = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const remaining = useRef<number | null>(null);
  useEffect(() => {
    const syncFocus = () =>
      setFocused(card.current?.contains(document.activeElement) ?? false);
    document.addEventListener("focusin", syncFocus);
    return () => document.removeEventListener("focusin", syncFocus);
  }, []);
  useEffect(() => {
    remaining.current = notificationDuration(
      tone,
      persistent || !!details?.length,
    );
  }, [tone, persistent, details]);
  useEffect(() => {
    if (remaining.current === null || hovered || focused) return;
    let timer: number | undefined;
    let startedAt = 0;
    function pause() {
      if (timer === undefined) return;
      window.clearTimeout(timer);
      remaining.current = Math.max(
        0,
        (remaining.current ?? 0) - (performance.now() - startedAt),
      );
      timer = undefined;
    }
    function sync() {
      if (document.hidden) pause();
      else if (timer === undefined && remaining.current !== null) {
        startedAt = performance.now();
        timer = window.setTimeout(() => onDismiss(id), remaining.current);
      }
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      pause();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [id, onDismiss, tone, persistent, details, hovered, focused]);

  const Icon = icons[tone];
  return (
    <div
      ref={card}
      className={`portal-toast portal-toast-${tone}`}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
    >
      <Icon className="portal-toast-icon" size={20} aria-hidden="true" />
      <div className="portal-toast-content">
        <div aria-hidden="true">
          <strong>{title || message}</strong>
          {title && message && <p>{message}</p>}
        </div>
        {details && details.length > 0 && (
          <>
            <button
              className="portal-toast-details"
              type="button"
              aria-expanded={expanded}
              aria-controls={detailId}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Ẩn chi tiết" : "Xem chi tiết"}
            </button>
            <ul id={detailId} hidden={!expanded}>
              {details.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      <button
        className="portal-toast-close"
        type="button"
        onClick={() => onDismiss(id)}
        aria-label={`Đóng thông báo: ${title || message}`}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

export function Toast() {
  const [toasts, setToasts] = useState<Notification[]>([]);
  useLayoutEffect(
    () =>
      subscribeNotifications((event) =>
        setToasts((current) => updateNotifications(current, event)),
      ),
    [],
  );
  const [host] = useState(() => document.createElement("div"));
  const stack = useRef<HTMLDivElement>(null);
  const hasToasts = toasts.length > 0;

  useLayoutEffect(() => {
    function placeHost() {
      const modals =
        document.querySelectorAll<HTMLDialogElement>("dialog:modal");
      const parent = modals[modals.length - 1] ?? document.body;
      if (host.parentNode !== parent) {
        const popover = stack.current;
        if (popover?.matches(":popover-open")) popover.hidePopover();
        parent.append(host);
      }
      const popover = stack.current;
      if (hasToasts && !popover?.matches(":popover-open"))
        popover?.showPopover?.();
    }
    placeHost();
    const observer = new MutationObserver(placeHost);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, [host, hasToasts]);
  useLayoutEffect(() => () => host.remove(), [host]);

  const visible = visibleNotifications(toasts);
  return createPortal(
    <>
      <div
        className="portal-toast-announcer"
        role="status"
        aria-live="polite"
        aria-atomic="false"
        aria-relevant="additions text"
      >
        {visible
          .filter((item) => item.tone !== "error")
          .map((item) => (
            <div key={item.id} aria-atomic="true">
              {[item.title, item.message].filter(Boolean).join(" ")}
            </div>
          ))}
      </div>
      <div
        className="portal-toast-announcer"
        role="alert"
        aria-atomic="false"
        aria-relevant="additions text"
      >
        {visible
          .filter((item) => item.tone === "error")
          .map((item) => (
            <div key={item.id} aria-atomic="true">
              {[item.title, item.message].filter(Boolean).join(" ")}
            </div>
          ))}
      </div>
      {hasToasts && (
        <div className="portal-toast-stack" popover="manual" ref={stack}>
          {visible.map((notice) => (
            <ToastMessage
              key={notice.id}
              notice={notice}
              onDismiss={removeNotification}
            />
          ))}
        </div>
      )}
    </>,
    host,
  );
}
