import { ApiError } from "../services/api/httpClient";
import { announce } from "../utils/notifications";
import { useState, useRef, type FormEvent } from "react";
export type FieldErrors = Record<string, string[]>;
export function useFormErrors(validate: (data: FormData) => FieldErrors) {
  const fields = useRef<Set<string>>(new Set());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [formError, updateFormError] = useState("");
  function setFormError(message: string) {
    updateFormError(message);
    if (message) announce(message, "error");
  }
  function check(form: HTMLFormElement) {
    fields.current = new Set(
      Array.from(form.elements)
        .map((e) => (e as HTMLInputElement).name)
        .filter(Boolean),
    );
    const next = validate(new FormData(form));
    setSubmitted(true);
    setErrors(next);
    setFormError("");
    const first = Object.keys(next).find((key) => next[key].length);
    if (first) {
      announce(next[first][0], "error");
      (form.elements.namedItem(first) as HTMLElement)?.focus();
    }
    return !first;
  }
  function onChange(e: FormEvent<HTMLFormElement>) {
    setFormError("");
    if (submitted) setErrors(validate(new FormData(e.currentTarget)));
  }
  function applyError(error: unknown) {
    if (error instanceof ApiError && error.errors.length) {
      if (error.code === 4310 || error.code === 4311) {
        const registration = error.code === 4311;
        const heading = registration
          ? "Khoảng đăng ký đã chọn trùng với kỳ khác."
          : "Khoảng thời gian học đã chọn trùng với kỳ khác.";
        const details = error.errors.map(({ message }) =>
          message.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3/$2/$1"),
        );
        setErrors({ _form: [heading, ...details] });
        setFormError("");
        announce(heading, "error");
        return;
      }
      const next: FieldErrors = {};
      const general: string[] = [];
      for (const detail of error.errors) {
        if (fields.current.has(detail.field))
          (next[detail.field] ??= []).push(detail.message);
        else general.push(detail.message);
      }
      setErrors(next);
      setFormError(general.join(" "));
      if (!general.length) {
        const first = Object.values(next).find((messages) => messages.length);
        if (first) announce(first[0], "error");
      }
    } else
      setFormError(
        error instanceof Error ? error.message : "Không thể lưu dữ liệu.",
      );
  }
  function reset() {
    setErrors({});
    setSubmitted(false);
    setFormError("");
  }
  function props(name: string) {
    return {
      "aria-invalid": !!errors[name]?.length,
      "aria-describedby": errors[name]?.length ? `${name}-error` : undefined,
    };
  }
  return {
    applyError,
    setErrors,
    errors,
    formError,
    setFormError,
    check,
    onChange,
    reset,
    props,
  };
}
