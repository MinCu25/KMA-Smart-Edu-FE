import { useAuth } from "../../context/AuthContext";
import { useUI } from "../../context/UIContext";
import { usePersistentState } from "../../hooks/usePersistentState";
import { useVietnamDay } from "../../hooks/useVietnamDay";
import { DataStatus, SemesterPicker, useSemesters } from "./LiveData";
import { TimetablePlanning } from "./TimetablePlanning";
import { canScheduleSemester } from "./timetableWorkflow";
import "./class-planning-page.css";

export function ClassPlanningPage() {
  const terms = useSemesters();
  const { session } = useAuth();
  const { planningSemesterId, setPlanningSemesterId } = useUI();
  const [lastSemesterId, setLastSemesterId] = usePersistentState<number | null>(
    `eduhub-timetable:${session?.user.id}:semester`,
    null,
  );
  const day = useVietnamDay();
  const selectedTerm =
    terms?.data?.find((term) => term.id === planningSemesterId) ??
    terms?.data?.find((term) => term.id === lastSemesterId) ??
    terms?.data?.find((term) => canScheduleSemester(term, day)) ??
    terms?.data?.[0];

  return (
    <div className="semester-planning-page">
      <header className="page-title semester-planning-scope">
        <div>
          <h1>Xếp lịch học phần</h1>
        </div>
        {!!terms?.data?.length && (
          <SemesterPicker
            semesters={terms.data}
            value={selectedTerm ? String(selectedTerm.id) : ""}
            onChange={(value) => {
              if (!value) return;
              setPlanningSemesterId(Number(value));
              setLastSemesterId(Number(value));
            }}
          />
        )}
      </header>
      {!terms?.data ? (
        <DataStatus error={terms?.error} variant="form" rows={2} />
      ) : selectedTerm && session ? (
        <TimetablePlanning
          key={selectedTerm.id}
          semester={selectedTerm}
          day={day}
          userId={session.user.id}
        />
      ) : (
        <p className="empty-state">
          Hãy tạo kỳ học ở tab Kỳ học để bắt đầu xếp lịch.
        </p>
      )}
    </div>
  );
}
