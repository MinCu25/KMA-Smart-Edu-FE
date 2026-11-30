import { X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useUI } from "../../context/UIContext";
import { useAuth } from "../../context/AuthContext";
import { closePortalDialog } from "../../utils/closePortalDialog";
import "./admin-dialog.css";
export function AppDialog() {
  const { dialog, setDialog } = useUI();
  const [busy, setBusy] = useState(false);
  const { role } = useAuth();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const activeDialog = useRef(dialog);
  useLayoutEffect(() => {
    activeDialog.current = dialog;
    setBusy(false);
    if (!dialog) return;

    const trigger = document.activeElement;
    if (panel.current) {
      panel.current.removeAttribute("data-closing");
      panel.current.inert = false;
    }
    closeButton.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, [dialog]);
  const admin =
    role === "academic-admin" ||
    role === "system-admin" ||
    role === "student" ||
    role === "lecturer";
  if (!dialog) return null;
  function close() {
    if (busy) return;
    closePortalDialog(panel.current, () => {
      if (activeDialog.current === dialog) setDialog(null);
    });
  }
  return (
    <div
      className={"dialog-backdrop" + (admin ? " admin-dialog-backdrop" : "")}
      onClick={close}
    >
      <section
        ref={panel}
        className={["dialog", dialog.className].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      >
        <button
          ref={closeButton}
          className="close-dialog"
          aria-label="Đóng"
          onClick={close}
        >
          <X size={18} />
        </button>
        <h2 id="dialog-title">{dialog.title}</h2>
        {dialog.content || (
          <>
            <p>{dialog.body}</p>
            <div className="dialog-actions">
              <button className="btn" onClick={close}>
                {dialog.action ? "Hủy" : "Đóng"}
              </button>
              {dialog.action && (
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={async () => {
                    if (busy) return;
                    setBusy(true);
                    try {
                      await dialog.action?.();
                      if (activeDialog.current === dialog) close();
                    } catch (error) {
                      notifyOperationFailure(error, "hoàn tất thao tác đã xác nhận");
                    } finally {
                      if (activeDialog.current === dialog) setBusy(false);
                    }
                  }}
                >
                  {busy ? "Đang xử lý…" : dialog.confirm || "Xác nhận"}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
