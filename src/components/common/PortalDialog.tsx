import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { closePortalDialog } from "../../utils/closePortalDialog";
import "./portal-dialog.css";

export function PortalDialog({
  title,
  subtitle,
  children,
  onClose,
  busy = false,
  wide = false,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function close() {
    if (!busy) closePortalDialog(ref.current, onClose);
  }

  return (
    <dialog
      ref={ref}
      className={["dialog portal-dialog", wide && "portal-dialog-wide", className]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={titleId}
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <header className="portal-dialog-heading">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          className="btn portal-dialog-close"
          type="button"
          onClick={close}
          aria-label="Đóng"
          disabled={busy}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      <div className="portal-dialog-body">{children}</div>
    </dialog>
  );
}
