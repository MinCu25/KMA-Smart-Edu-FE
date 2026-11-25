import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useUI } from "../../context/UIContext";
import { useAuth } from "../../context/AuthContext";
import { closePortalDialog } from "../../utils/closePortalDialog";
import "./admin-dialog.css";
export function AppDialog() {
  const { dialog, setDialog, notifyError } = useUI();
  const { role } = useAuth();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const activeDialog = useRef(dialog);
  useLayoutEffect(() => {
    activeDialog.current = dialog;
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
        className="dialog"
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
                  onClick={() => {
                    try {
                      dialog.action?.();
                      close();
                    } catch (error) {
                      notifyError(
                        error instanceof Error
                          ? error.message
                          : "Thao tác thất bại. Vui lòng thử lại.",
                      );
                    }
                  }}
                >
                  {dialog.confirm || "Xác nhận"}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
