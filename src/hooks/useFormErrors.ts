import { ApiError } from "../services/api/httpClient";
import { announce, type beginOperation } from "../utils/notifications";
import { notifyOperationFailure } from "../utils/operationFeedback";
import { useState, useRef, type FormEvent } from "react";

export type FieldErrors = Record<string, string[]>;

export function useFormErrors(validate: (data: FormData) => FieldErrors) {
  const fields = useRef<Set<string>>(new Set());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);

  function setFormError(message: string) {
    if (message) announce(message, "error");
  }

  function check(form: HTMLFormElement) {
    fields.current = new Set(
      Array.from(form.elements).map((field) => (field as HTMLInputElement).name).filter(Boolean),
    );
    const next = validate(new FormData(form));
    setSubmitted(true);
    setErrors(next);
    const first = Object.keys(next).find((key) => next[key].length);
    if (first) {
      announce(next[first][0], "warning", "Hãy kiểm tra thông tin đã nhập");
      const input = form.elements.namedItem(first);
      if (input instanceof HTMLElement) input.focus();
    }
    return !first;
  }

  function onChange(e: FormEvent<HTMLFormElement>) {
    if (submitted) setErrors(validate(new FormData(e.currentTarget)));
  }

  function applyError(error: unknown, action = "lưu thay đổi", operation?: ReturnType<typeof beginOperation>) {
    if (error instanceof ApiError && error.errors.length) {
      const next: FieldErrors = {};
      if (error.code === 4310 || error.code === 4311) {
        next._form = error.errors.map(({ message }) =>
          message.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3/$2/$1"),
        );
      } else {
        for (const detail of error.errors) {
          if (fields.current.has(detail.field))
            (next[detail.field] ??= []).push(detail.message);
        }
      }
      setErrors(next);
    }
    notifyOperationFailure(error, action, { operation });
  }

  function reset() {
    setErrors({});
    setSubmitted(false);
  }

  function props(name: string) {
    return {
      "aria-invalid": !!errors[name]?.length,
      "aria-describedby": errors[name]?.length ? `${name}-error` : undefined,
    };
  }
  return { applyError, setErrors, errors, setFormError, check, onChange, reset, props };
}
