import { useErrorToast } from "../../hooks/useErrorToast";
import { CourseGrades } from "../live/CourseGrades";
import {
  StudentAcademics,
  StudentRegistration,
} from "../live/StudentAcademics";
import { TeachingPage } from "../live/TeachingPage";
import { WeeklyPage } from "../live/WeeklyPage";
import AdvisorPage from "../student/AdvisorPage";
import { LiveKnowledge } from "../live/LiveKnowledge";
import { LiveSystemConfigs } from "../live/LiveSystemConfigs";
import { LiveRoomsPage } from "../academic-admin/RoomsPage";
import { useEffect, useState } from "react";
import { catalog } from "../live/catalog";
import { ListPage } from "../live/ListPage";
import { ClassPlanningPage } from "../live/ClassPlanningPage";
import { Admission } from "../live/Admission";
import { PendingPage } from "../live/PendingPage";
import { LiveAccounts } from "../system-admin/AccountsPage";
import { ProfileForm } from "../shared/ProfilePage";
import { useLiveRequest } from "../live/client";
import type {
  StudentResponse,
  UpdateMyStudentProfileRequest,
} from "../../services/api/backendContract";
import type { Page, PageProps } from "../../types/navigation";
import { Card } from "../../components/common/Card";
import { normalizePhone } from "../../utils/profileValidation";
import "../live/live.css";
function StudentProfile() {
  const request = useLiveRequest(),
    [profile, setProfile] = useState<StudentResponse>(),
    [error, setError] = useState(""),
    [revision, reload] = useState(0);
  useErrorToast(error);
  useEffect(() => {
    let active = true;
    setError("");
    request<StudentResponse>("myStudentGet")
      .then((r) => {
        if (active) setProfile(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [request, revision]);
  async function save(patch: UpdateMyStudentProfileRequest) {
    setProfile(
      await request<StudentResponse>("myStudentUpdate", undefined, patch),
    );
  }
  if (!profile)
    return (
      <Card title="Hồ sơ cá nhân">
        <p role="status">{error || "Đang tải hồ sơ…"}</p>
        {error && (
          <button className="btn" onClick={() => reload((n) => n + 1)}>
            Thử lại
          </button>
        )}
      </Card>
    );
  return (
    <ProfileForm
      currentStudent={profile}
      target={String(profile.targetGpa ?? "")}
      semesterTarget={profile.semesterTargetGpa === undefined ? undefined : String(profile.semesterTargetGpa ?? "")}
      live
      saveContact={(email, phone) =>
        save({
          ...(email !== (profile.email ?? "") && { email: email || null }),
          ...(phone !== normalizePhone(profile.phone ?? "") && {
            phone: phone || null,
          }),
        })
      }
      saveTarget={(value, semesterValue) =>
        save({
          targetGpa: value === "" ? null : Number(value),
          ...(semesterValue !== undefined && {
            semesterTargetGpa: semesterValue === "" ? null : Number(semesterValue),
          }),
        })
      }
    />
  );
}
export function LiveAccountPage({
  page,
  onNavigate,
}: { page: Page } & PageProps) {
  if (page === "course-grades") return <CourseGrades />;
  if (page === "profile") return <StudentProfile />;
  if (page === "academic") return <StudentAcademics />;
  if (page === "register") return <StudentRegistration />;
  if (page === "schedule") return <WeeklyPage kind="student" />;
  if (
    page === "teaching-classes" ||
    page === "lecturer-dashboard" ||
    page === "grades"
  )
    return <TeachingPage grading={page === "grades"} onNavigate={onNavigate} />;
  if (page === "teaching-schedule") return <WeeklyPage kind="lecturer" />;
  if (page === "academic-timetable") return <WeeklyPage kind="semester" />;
  if (page === "class-planning") return <ClassPlanningPage onNavigate={onNavigate} />;
  if (page === "chat" || page === "chat-history" || page === "chat-graduation")
    return <AdvisorPage onNavigate={onNavigate} />;
  if (page === "knowledge") return <LiveKnowledge />;
  if (page === "settings") return <LiveSystemConfigs />;
  if (page === "rooms") return <LiveRoomsPage />;
  if (page === "accounts") return <LiveAccounts />;
  if (page === "admissions") return <Admission />;
  if (page in catalog) return <ListPage key={page} page={page} onNavigate={onNavigate} />;
  return <PendingPage page={page} onNavigate={onNavigate} />;
}
