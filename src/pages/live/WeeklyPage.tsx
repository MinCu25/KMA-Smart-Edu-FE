import { Download } from "lucide-react";
import { useCallback, useState } from "react";
import { Card } from "../../components/common";
import {
  formatScheduleDate,
  ScheduleCalendar,
  useScheduleCalendar,
} from "../../components/common/ScheduleCalendar";
import type {
  SemesterResponse,
  WeeklyTimetableResponse,
} from "../../services/api/backendContract";
import { exportCsv } from "../../utils/exportCsv";
import { addDays, monday } from "../../utils/timetable";
import { useLiveRequest } from "./client";
import {
  DataStatus,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";
import { SemesterTimetable } from "./SemesterSummaries";

const operations = {
  student: "studentWeekly",
  lecturer: "lecturerWeekly",
  semester: "semesterWeekly",
} as const;

type TimetableKind = keyof typeof operations;

export function WeeklyPage({ kind }: { kind: TimetableKind }) {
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
    <Card title={kind === "lecturer" ? "Lịch giảng dạy" : "Thời khóa biểu"}>
      {terms?.data?.length ? (
        <div className="schedule-term">
          <SemesterPicker
            semesters={terms.data}
            value={semester}
            onChange={setSelected}
          />
          {term && (
            <div className="schedule-term-dates">
              <span>
                {formatScheduleDate(term.startDate)} –{" "}
                {formatScheduleDate(term.endDate)}
              </span>
              {term.status === "ONGOING" && (
                <span className="schedule-term-current">Đang diễn ra</span>
              )}
            </div>
          )}
        </div>
      ) : terms?.data ? (
        <p className="schedule-status">Chưa có kỳ học.</p>
      ) : (
        <DataStatus error={terms?.error} />
      )}
      {term && kind === "semester" && (
        <SemesterTimetable key={term.id} semesterId={term.id} />
      )}
      {term && <LiveCalendar key={term.id} term={term} kind={kind} />}
    </Card>
  );
}

function LiveCalendar({
  term,
  kind,
}: {
  term: SemesterResponse;
  kind: TimetableKind;
}) {
  const request = useLiveRequest();
  const calendar = useScheduleCalendar(term);
  const { start, end, view } = calendar;
  const firstWeek = monday(start < term.startDate ? term.startDate : start);
  const lastWeek = monday(end > term.endDate ? term.endDate : end);
  const operation = operations[kind];
  const result = useLiveData(
    useCallback(() => {
      const weeks: Promise<WeeklyTimetableResponse>[] = [];
      for (let week = firstWeek; week <= lastWeek; week = addDays(week, 7)) {
        weeks.push(
          request<WeeklyTimetableResponse>(
            operation,
            term.id,
            undefined,
            new URLSearchParams({ weekStartDate: week }),
          ),
        );
      }
      return Promise.all(weeks);
    }, [request, operation, term.id, firstWeek, lastWeek]),
  );

  const sessions =
    result?.data
      ?.flatMap((week) => week.sessions)
      .filter((session) => session.date >= start && session.date <= end) ?? [];
  const unscheduled = result?.data?.[0]?.unscheduledClasses ?? [];

  function downloadCalendar() {
    const filePeriod = view === "month" ? start.slice(0, 7) : start;
    const fileView = { month: "thang", week: "tuan", day: "ngay" }[view];
    exportCsv(`lich-${fileView}-${filePeriod}.csv`, [
      ["Ngày", "Tiết", "Mã lớp", "Học phần", "Giảng viên", "Phòng"],
      ...sessions.map((session) => [
        session.date,
        `${session.lessonOrderStart}–${session.lessonOrderEnd}`,
        session.moduleClassCode,
        session.subjectName ?? "",
        session.lecturerName ?? "",
        session.roomCode,
      ]),
    ]);
  }

  return (
    <>
      <ScheduleCalendar
        calendar={calendar}
        events={sessions.map((session) => ({
          key: session.scheduleId,
          date: session.date,
          subjectKey: session.subjectId,
          subject:
            session.subjectName ||
            session.subjectCode ||
            session.moduleClassCode,
          classCode: session.moduleClassCode,
          start: session.lessonOrderStart,
          end: session.lessonOrderEnd,
          startTime: session.startTime,
          endTime: session.endTime,
          room: session.roomCode,
          lecturer: session.lecturerName,
        }))}
        status={result?.data ? undefined : <DataStatus error={result?.error} />}
        action={
          <button
            className="btn"
            type="button"
            disabled={!sessions.length}
            onClick={downloadCalendar}
          >
            <Download size={16} /> Xuất CSV
          </button>
        }
      />
      {!!unscheduled.length && (
        <p>
          Chưa xếp lịch:{" "}
          {unscheduled.map((item) => item.moduleClassCode).join(", ")}
        </p>
      )}
    </>
  );
}
