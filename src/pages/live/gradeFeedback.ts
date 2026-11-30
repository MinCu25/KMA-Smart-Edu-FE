import { announce } from "../../utils/notifications";

export function canEnterScores(status: string) {
  return status === "CLOSED" || status === "COMPLETED";
}

export function checkGradeFile(file: FormDataEntryValue | null): file is File {
  const message =
    !(file instanceof File) || !file.size
      ? "Hãy chọn tệp mẫu Excel có dữ liệu."
      : !/\.xlsx$/i.test(file.name)
        ? "Hãy chọn tệp .xlsx theo mẫu của lớp."
        : file.size > 5 * 1024 * 1024
          ? "Tệp nhập điểm không được vượt quá 5 MB."
          : "";
  if (message) announce(message, "warning", "Tệp điểm chưa hợp lệ");
  return !message;
}
