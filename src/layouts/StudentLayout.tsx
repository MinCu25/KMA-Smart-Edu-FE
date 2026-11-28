import { StudentChatWidget } from "../components/common/StudentChatWidget";
import { AcademicBrand } from "../components/common/Brand";
import { brandName } from "../config/branding";
import { useAuth } from "../context/AuthContext";
import { openAdvisorTab } from "../context/sessionStore";
import { useUI } from "../context/UIContext";
import type { ReactNode } from "react";
import { studentNavigation, lecturerNavigation } from "../config/navigation";
import type { Page, PageProps } from "../types/navigation";
import "./academic-portal.css";
import "./student-portal.css";
type Props = PageProps & {
  page: Page;
  children: ReactNode;
  onLogout: () => void;
};
export default function StudentLayout({
  page,
  children,
  onNavigate,
  onLogout,
}: Props) {
  const { session, role } = useAuth();
  const { notifyError } = useUI();
  const lecturer = role === "lecturer";
  const label = lecturer ? "Giảng viên" : "Sinh viên";
  const menu = lecturer
    ? lecturerNavigation
    : [
        ...studentNavigation,
        { id: "profile" as const, label: "Hồ sơ cá nhân" },
        { id: "student-password" as const, label: "Đổi mật khẩu" },
      ];
  const firstLogin = !!session?.requirePasswordChange;
  const advisorPage = ["chat", "chat-history", "chat-graduation"].includes(
    page,
  );
  if (!lecturer && !firstLogin && advisorPage) {
    return (
      <div className="academic-portal student-portal student-advisor-layout">
        <main id="student-content" data-page={page} tabIndex={-1}>
          {children}
        </main>
      </div>
    );
  }
  return (
    <div className="academic-portal student-portal">
      <a
        className="academic-skip"
        href="#student-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("student-content")?.focus();
        }}
      >
        Bỏ qua điều hướng
      </a>
      <header className="academic-header">
        <div className="academic-utility">
          <div className="academic-container">
            <span>
              {brandName} / CỔNG THÔNG TIN{" "}
              {lecturer ? "GIẢNG VIÊN" : "SINH VIÊN"}
            </span>
            <span>
              {lecturer ? "Không gian giảng dạy" : "Không gian học tập"}
            </span>
          </div>
        </div>
        <div className="academic-masthead academic-container">
          <button
            className="academic-identity"
            onClick={() =>
              onNavigate(
                firstLogin
                  ? lecturer
                    ? "lecturer-password"
                    : "student-password"
                  : lecturer
                    ? "teaching-classes"
                    : "academic",
              )
            }
          >
            <AcademicBrand />
          </button>
          <div className="academic-account">
            <span className="academic-avatar">{lecturer ? "GV" : "SV"}</span>
            <div>
              <strong>
                {session?.user.fullName || session?.user.username}
              </strong>
              <small>
                {session?.user.username} · {label}
              </small>
            </div>
          </div>
        </div>
        <nav
          className="academic-nav"
          aria-label={"Chức năng " + label.toLowerCase()}
        >
          <div className="academic-container">
            {menu.map((item) => (
              <button
                key={item.id}
                disabled={firstLogin && !item.id.endsWith("-password")}
                aria-current={page === item.id ? "page" : undefined}
                onClick={() => onNavigate(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button onClick={onLogout}>Đăng xuất</button>
          </div>
        </nav>
      </header>
      <div className="academic-body">
        <main
          data-page={page}
          id="student-content"
          className="academic-container"
          tabIndex={-1}
        >
          <div className="academic-breadcrumb">
            <span>{label}</span>
            <span>/</span>
            <span>
              {menu.find((item) => item.id === page)?.label || "Trợ lý AI"}
            </span>
          </div>
          {children}
        </main>
        <footer className="academic-footer">
          <div className="academic-container">
            <span>© 2026 {brandName}</span>
            <span>Cổng {label.toLowerCase()}</span>
          </div>
        </footer>
      </div>
      {!lecturer && !firstLogin && page !== "student-password" && (
        <StudentChatWidget
          openAdvisor={() => {
            if (!openAdvisorTab())
              notifyError(
                "Trình duyệt đã chặn tab mới. Hãy cho phép mở tab rồi thử lại.",
              );
          }}
        />
      )}
    </div>
  );
}
