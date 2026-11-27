import { useEffect } from "react";
import { announce } from "../utils/notifications";

export function useErrorToast(message?: string | null) {
  useEffect(() => {
    if (message) announce(message, "error");
  }, [message]);
}
