import { useEffect, useId } from "react";
import { announce, removeNotification } from "../utils/notifications";

export function useErrorToast(message?: string | null) {
  const scope = useId();
  useEffect(() => {
    if (!message) return;
    const id = announce(message, "error", undefined, { key: `read:${scope}` });
    return () => { if (id) removeNotification(id); };
  }, [message, scope]);
}
