import { brandName } from "../config/branding";
import { exportCsv } from "./exportCsv";

export function exportScheduleCsv(
  entries: {
    date: string;
    id: string;
    name: string;
    day: number;
    start: number;
    end: number;
    room: string;
  }[],
) {
  exportCsv(`${brandName}-thoi-khoa-bieu.csv`, [
    ["Mã lớp", "Học phần", "Thứ", "Tiết", "Phòng", "Ngày"],
    ...entries.map((c) => [
      c.id,
      c.name,
      c.day,
      `${c.start}-${c.end}`,
      c.room,
      c.date,
    ]),
  ]);
}
