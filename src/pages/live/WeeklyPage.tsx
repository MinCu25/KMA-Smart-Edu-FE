import { SemesterTimetable } from "./SemesterSummaries";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
} from "lucide-react";
import "./weekly-page.css";
import { useCallback, useState } from "react";
import { Card } from "../../components/common";
import type {
  SemesterResponse,
  WeeklyTimetableResponse,
} from "../../services/api/backendContract";
import { exportCsv } from "../../utils/exportCsv";
import { useLiveRequest } from "./client";
import {
  DataStatus,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";

const displayDate = (date: string) => date.split("-").reverse().join("/");

function monday(date: string) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function WeeklyPage({
  kind,
}: {
  kind: "student" | "lecturer" | "semester";
}) {
  const request = useLiveRequest();
  const terms = useSemesters();
  const [selected, setSelected] = useState<string>();
  const semester =
    selected ??
    String(
      terms?.data?.find((s) => s.status === "ONGOING")?.id ??
        terms?.data?.[0]?.id ??
        "",
    );
  const term = terms?.data?.find((s) => String(s.id) === semester);
  return (
    <Card
      className="weekly-schedule"
      title={
        kind === "lecturer"
          ? "Lịch giảng dạy theo tuần"
          : "Thời khóa biểu theo tuần"
      }
    >
      {terms?.data ? (
        <SemesterPicker
          semesters={terms.data}
          value={semester}
          onChange={setSelected}
        />
      ) : (
        <DataStatus error={terms?.error} />
      )}
      {term && kind === "semester" && <SemesterTimetable key={term.id} semesterId={term.id} />}
      {term && (
        <Week key={semester} term={term} kind={kind} request={request} />
      )}
    </Card>
  );
}

function Week({
  term,
  kind,
  request,
}: {
  term: SemesterResponse;
  kind: "student" | "lecturer" | "semester";
  request: ReturnType<typeof useLiveRequest>;
}) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const first = monday(term.startDate);
  const last = monday(term.endDate);
  const [week, setWeek] = useState(
    monday(
      today >= term.startDate && today <= term.endDate ? today : term.startDate,
    ),
  );
  const op = {
    student: "studentWeekly",
    lecturer: "lecturerWeekly",
    semester: "semesterWeekly",
  }[kind] as "studentWeekly" | "lecturerWeekly" | "semesterWeekly";
  const result = useLiveData(
    useCallback(
      () =>
        request<WeeklyTimetableResponse>(
          op,
          term.id,
          undefined,
          new URLSearchParams({ weekStartDate: week }),
        ),
      [request, op, term.id, week],
    ),
  );
  function move(delta: number) {
    const date = new Date(week + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + delta);
    setWeek(date.toISOString().slice(0, 10));
  }
  const data = result?.data;
  const headers = ["Ngày", "Tiết", "Mã lớp", "Học phần", "Giảng viên", "Phòng"];
  const rows =
    data?.sessions.map((r) => ({
      id: r.scheduleId,
      cells: [
        r.date,
        `${r.lessonOrderStart}–${r.lessonOrderEnd}`,
        r.moduleClassCode,
        r.subjectName ?? "",
        r.lecturerName ?? "",
        r.roomCode,
      ],
    })) ?? [];
  return (
    <>
      <div className="weekly-controls">
        <div className="weekly-navigation">
          <button
            className="btn"
            disabled={week <= first}
            onClick={() => move(-7)}
          >
            <ChevronLeft size={16} /> Tuần trước
          </button>
          <span className="weekly-range" aria-live="polite">
            {data
              ? `${displayDate(data.weekStartDate)} – ${displayDate(data.weekEndDate)}`
              : displayDate(week)}
          </span>
          <button
            className="btn"
            disabled={week >= last}
            onClick={() => move(7)}
          >
            Tuần sau <ChevronRight size={16} />
          </button>
        </div>
        <button
          className="btn weekly-export"
          disabled={!rows.length}
          onClick={() =>
            exportCsv(`lich-tuan-${week}.csv`, [
              headers,
              ...rows.map((r) => r.cells),
            ])
          }
        >
          <Download size={16} /> Xuất CSV
        </button>
      </div>
      {data ? (
        <>
          <DayAgenda key={week} data={data} />
          {!rows.length && (
            <div className="weekly-empty" role="status">
              <CalendarDays size={26} aria-hidden="true" />
              <strong>Tuần này chưa có buổi học</strong>
              {first !== last && (
                <span>Chọn tuần khác để xem lịch trong kỳ.</span>
              )}
            </div>
          )}
          {!!data.unscheduledClasses.length && (
            <p>
              Chưa xếp lịch:{" "}
              {data.unscheduledClasses.map((r) => r.moduleClassCode).join(", ")}
            </p>
          )}
        </>
      ) : (
        <DataStatus error={result?.error} />
      )}
    </>
  );
}

function DayAgenda({ data }: { data: WeeklyTimetableResponse }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(data.weekStartDate + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  const [day, setDay] = useState(
    () => days.find((d) => data.sessions.some((s) => s.date === d)) ?? days[0],
  );
  const sessions = data.sessions
    .filter((s) => s.date === day)
    .sort(
      (a, b) =>
        a.lessonOrderStart - b.lessonOrderStart ||
        a.lessonOrderEnd - b.lessonOrderEnd ||
        a.moduleClassCode.localeCompare(b.moduleClassCode),
    );
  const groups = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const period = `${session.lessonOrderStart}–${session.lessonOrderEnd}`;
    const group = groups.get(period);
    if (group) group.push(session);
    else groups.set(period, [session]);
  }
  return (
    <section aria-label="Lịch học theo ngày">
      <div className="agenda-days" role="group" aria-label="Chọn ngày">
        {days.map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={day === d}
            onClick={() => setDay(d)}
          >
            <strong>{i === 6 ? "Chủ nhật" : "Thứ " + (i + 2)}</strong>
            <span>{displayDate(d).slice(0, 5)}</span>
          </button>
        ))}
      </div>
      {!sessions.length && (
        <p className="weekly-empty">Ngày này chưa có buổi học.</p>
      )}
      {Array.from(groups, ([period, classes]) => (
        <section key={period} className="agenda-period">
          <h3>
            Tiết {period}
            <small>{classes.length} lớp</small>
          </h3>
          <div className="agenda-classes">
            {classes.map((s) => (
              <article key={s.scheduleId}>
                <strong>
                  {s.subjectName || s.subjectCode || s.moduleClassCode}
                </strong>
                <small>{s.moduleClassCode}</small>
                <div>
                  <span>{s.lecturerName || "Chưa phân công"}</span>
                  <b>Phòng {s.roomCode}</b>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
