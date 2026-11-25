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
  live?: boolean;
  duplicate?: (email: string) => boolean;
  saveContact: (email: string, phone: string) => void | Promise<void>;
  saveTarget: (value: string) => void | Promise<void>;
}) {
  const { notify } = useUI();
  const [pending, setPending] = useState(false);
  const contactForm = useFormErrors((f) => ({
    email: live
      ? []
      : [
          validateEmail(String(f.get("email") ?? "")),
          duplicate?.(
            String(f.get("email") ?? "")
              .trim()
              .toLowerCase(),
          )
            ? "Email đã được sử dụng."
            : "",
        ].filter(Boolean),
    phone:
      live && !f.get("phone")
        ? []
        : [validatePhone(String(f.get("phone") ?? ""))].filter(Boolean),
  }));
  const targetForm = useFormErrors((f) => ({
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
                  String(f.get("email") ?? currentStudent.email ?? "")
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
              {live ? (
                <dl className="student-profile-email">
                  <dt>Email</dt>
                  <dd>{currentStudent.email || "—"}</dd>
                </dl>
              ) : (
                <label>
                  Email
                  <input
                    {...contactForm.props("email")}
                    name="email"
                    type="email"
                    defaultValue={currentStudent.email ?? ""}
                    required
                  />
                  {fieldError(contactForm, "email")}
                </label>
              )}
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
                {live ? "Lưu số điện thoại" : "Lưu liên hệ"}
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
              const value = String(
                new FormData(e.currentTarget).get("targetGpa") ?? "",
              );
              setPending(true);
              try {
                await saveTarget(value);
                notify("Đã cập nhật GPA mục tiêu.");
              } catch (e) {
                targetForm.applyError(e);
              } finally {
                setPending(false);
              }
            }}
          >
            <label>
              Điểm mục tiêu (thang 4)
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
