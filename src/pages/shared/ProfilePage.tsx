import { useState } from "react";
import type { StudentResponse } from "../../services/api/backendContract";
import { useAuth } from "../../context/AuthContext";
import { useFormErrors } from "../../hooks/useFormErrors";
import {
  validateEmail,
  validatePhone,
  normalizePhone,
  validateTarget,
} from "../../utils/profileValidation";
import { updateStudent } from "../../services/mock/dtoService";
import { studentView } from "../../services/adapters";
import { Card } from "../../components/common";
import { useDemoData } from "../../context/DemoDataContext";
import { useUI } from "../../context/UIContext";
import "./student-profile.css";
export default function ProfilePage() {
  const { target, setTarget, studentData, updateStudents } = useDemoData();

  const { session, users, setUsers } = useAuth();
  const currentStudent = studentData.find(
    (s) => s.dto.studentCode === session?.user.username,
  )?.dto;
  if (!currentStudent)
    return (
      <Card title="Hồ sơ cá nhân">
        Không tìm thấy hồ sơ sinh viên của tài khoản đang đăng nhập.
      </Card>
    );
  return (
    <ProfileForm
      currentStudent={currentStudent}
      target={target}
      duplicate={(email) =>
        [
          ...studentData.map((s) => ({ username: s.id, email: s.dto.email })),
          ...users,
        ].some(
          (u) =>
            u.username !== session?.user.username &&
            (u.email ?? "").trim().toLowerCase() === email,
        )
      }
      saveContact={(email, phone) => {
        updateStudents(
          studentData.map((s) =>
            s.dto.id === currentStudent.id
              ? studentView(updateStudent(s.dto, { email, phone }))
              : s,
          ),
        );
        setUsers((old) =>
          old.map((u) => (u.id === session?.user.id ? { ...u, email } : u)),
        );
      }}
      saveTarget={(value) => {
        updateStudents(
          studentData.map((s) =>
            s.dto.id === currentStudent.id
              ? studentView(updateStudent(s.dto, { targetGpa: Number(value) }))
              : s,
          ),
        );
        setTarget(value);
      }}
    />
  );
}
export function ProfileForm({
  currentStudent,
  target,
  semesterTarget,
  live = false,
  duplicate,
  saveContact,
  saveTarget,
}: {
  currentStudent: Pick<
    StudentResponse,
    "fullName" | "studentCode" | "email" | "phone" | "className" | "majorName"
  >;
  target: string;
  semesterTarget?: string;
  live?: boolean;
  duplicate?: (email: string) => boolean;
  saveContact: (email: string, phone: string) => void | Promise<void>;
  saveTarget: (value: string, semesterValue?: string) => void | Promise<void>;
}) {
  const { notify } = useUI();
  const [pending, setPending] = useState(false);
  const contactForm = useFormErrors((f) => {
    const email = String(f.get("email") ?? "").trim().toLowerCase();
    const phone = String(f.get("phone") ?? "");
    return {
      email:
        live && (!email || email === currentStudent.email)
          ? []
          : [
              validateEmail(email),
              duplicate?.(email) ? "Email đã được sử dụng." : "",
            ].filter(Boolean),
      phone:
        live && (!phone.trim() || phone === currentStudent.phone)
          ? []
          : [validatePhone(phone)].filter(Boolean),
    };
  });
  const targetForm = useFormErrors((f) => ({
    semesterTargetGpa: f.get("semesterTargetGpa")
      ? [validateTarget(String(f.get("semesterTargetGpa")))].filter(Boolean)
      : [],
    targetGpa:
      live && !f.get("targetGpa")
        ? []
        : [validateTarget(String(f.get("targetGpa") ?? ""))].filter(Boolean),
  }));
  function fieldError(form: typeof contactForm, name: string) {
    return form.errors[name]?.length ? (
      <div id={`${name}-error`} className="field-error" aria-live="polite">
        {form.errors[name].map((message) => (
          <div key={message}>{message}</div>
        ))}
      </div>
    ) : null;
  }
  return (
    <div className="student-profile">
      <h1>Hồ sơ cá nhân</h1>
      <section
        className="student-profile-identity"
        aria-label="Thông tin sinh viên"
      >
        <div>
          <p>Mã sinh viên · {currentStudent.studentCode}</p>
          <h2>{currentStudent.fullName}</h2>
        </div>
        <dl>
          <div>
            <dt>Lớp</dt>
            <dd>{currentStudent.className || "—"}</dd>
          </div>
          <div>
            <dt>Ngành</dt>
            <dd>{currentStudent.majorName || "—"}</dd>
          </div>
        </dl>
      </section>
      <div className="student-profile-forms">
        <Card title="Thông tin liên hệ">
          <form
            noValidate
            onChange={contactForm.onChange}
            onSubmit={async (e) => {
              e.preventDefault();
              if (pending || !contactForm.check(e.currentTarget)) return;
              const f = new FormData(e.currentTarget);
              setPending(true);
              try {
                await saveContact(
                  String(f.get("email") ?? "")
                    .trim()
                    .toLowerCase(),
                  normalizePhone(String(f.get("phone") ?? "")),
                );
                notify("Đã lưu thông tin liên hệ.");
              } catch (e) {
                contactForm.applyError(e);
              } finally {
                setPending(false);
              }
            }}
          >
            <div className="student-profile-fields">
              <label>
                Email
                <input
                  key={currentStudent.email}
                  {...contactForm.props("email")}
                  name="email"
                  type="email"
                  autoComplete="email"
                  defaultValue={currentStudent.email ?? ""}
                  required={!live}
                />
                {fieldError(contactForm, "email")}
              </label>
              <label>
                Số điện thoại
                <input
                  {...contactForm.props("phone")}
                  name="phone"
                  defaultValue={currentStudent.phone ?? ""}
                  type="tel"
                  autoComplete="tel"
                  required={!live}
                />
                {fieldError(contactForm, "phone")}
              </label>
            </div>
            <div className="student-profile-actions">
              {contactForm.formError && (
                <p className="field-error" role="alert">
                  {contactForm.formError}
                </p>
              )}
              <button disabled={pending} className="btn primary">
                Lưu liên hệ
              </button>
            </div>
          </form>
        </Card>
        <Card title="GPA mục tiêu">
          <form
            noValidate
            onChange={targetForm.onChange}
            onSubmit={async (e) => {
              e.preventDefault();
              if (pending || !targetForm.check(e.currentTarget)) return;
              const data = new FormData(e.currentTarget);
              const value = String(data.get("targetGpa") ?? "");
              const semesterValue = data.get("semesterTargetGpa");
              setPending(true);
              try {
                await saveTarget(value, typeof semesterValue === "string" ? semesterValue : undefined);
                notify("Đã cập nhật GPA mục tiêu.");
              } catch (e) {
                targetForm.applyError(e);
              } finally {
                setPending(false);
              }
            }}
          >
            <label>
              {live ? "GPA mục tiêu tốt nghiệp (thang 4)" : "Điểm mục tiêu (thang 4)"}
              <input
                {...targetForm.props("targetGpa")}
                name="targetGpa"
                type="number"
                min="0"
                max="4"
                step="0.01"
                defaultValue={target}
                required={!live}
              />
              {fieldError(targetForm, "targetGpa")}
            </label>
            {semesterTarget !== undefined && (
              <label>
                GPA mục tiêu học kỳ (thang 4)
                <input
                  {...targetForm.props("semesterTargetGpa")}
                  name="semesterTargetGpa"
                  type="number"
                  min="0"
                  max="4"
                  step="0.01"
                  defaultValue={semesterTarget}
                />
                {fieldError(targetForm, "semesterTargetGpa")}
              </label>
            )}
            {targetForm.formError && (
              <p className="field-error" role="alert">
                {targetForm.formError}
              </p>
            )}
            <div className="student-profile-actions">
              <button disabled={pending} className="btn primary">
                Lưu mục tiêu
              </button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
