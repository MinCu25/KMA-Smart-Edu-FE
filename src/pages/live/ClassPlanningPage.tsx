import { useState } from "react";
import { useUI } from "../../context/UIContext";
import type { PageProps } from "../../types/navigation";
import { DataStatus, SemesterPicker, useSemesters } from "./LiveData";
import { Opening } from "./Opening";
import { TimetablePlanning } from "./TimetablePlanning";
import "./class-planning-page.css";

type Step = 1 | 2 | 3 | 4 | 5;
const steps = [
  { number: 1, title: "Gợi ý môn", description: "Xem nhu cầu mở" },
  { number: 2, title: "Chốt lớp", description: "Số lớp, sức chứa" },
  { number: 3, title: "Tạo phương án", description: "Chạy xếp lịch" },
  { number: 4, title: "Duyệt và áp dụng", description: "Kiểm tra kết quả" },
  { number: 5, title: "Công bố", description: "Mở đăng ký" },
] as const;

export function ClassPlanningPage({ onNavigate }: PageProps) {
  const terms = useSemesters();
  const { planningSemesterId, setPlanningSemesterId } = useUI();
  const [step, setStep] = useState<Step>(1);
  const selectedTerm =
    terms?.data?.find((term) => term.id === planningSemesterId) ??
    terms?.data?.find((term) => term.status === "ONGOING") ??
    terms?.data?.find((term) => !term.isLocked && term.status !== "ENDED") ??
    terms?.data?.[0];

  return (
    <div className="semester-planning-page">
      <header className="page-title">
        <div>
          <h1>Xếp lịch học phần</h1>
          <p>
            Chuẩn bị lớp, xếp lịch và công bố đăng ký theo từng bước trong một
            nơi.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => onNavigate("terms")}
        >
          Quản lý kỳ học
        </button>
      </header>
      <section className="card semester-planning-scope">
        <div>
          <h2>Chọn kỳ học đã tạo</h2>
          <p>Chưa có kỳ học? Tạo ở tab Kỳ học rồi quay lại đây để bắt đầu.</p>
        </div>
        {terms?.data ? (
          <SemesterPicker
            semesters={terms.data}
            value={selectedTerm ? String(selectedTerm.id) : ""}
            onChange={(value) => {
              setPlanningSemesterId(value ? Number(value) : null);
              setStep(1);
            }}
          />
        ) : (
          <DataStatus error={terms?.error} variant="form" rows={2} />
        )}
      </section>
      {terms?.data && !terms.data.length && (
        <p className="empty-state">
          Chưa có kỳ học. Hãy tạo kỳ học trước khi mở lớp và xếp lịch.
        </p>
      )}
      {selectedTerm && (
        <div key={selectedTerm.id}>
          <ol
            className="semester-planning-steps"
            aria-label="Các bước xếp lịch"
          >
            {steps.map((item) => (
              <li
                key={item.number}
                className={
                  step === item.number
                    ? "is-current"
                    : step > item.number
                      ? "is-passed"
                      : ""
                }
                aria-current={step === item.number ? "step" : undefined}
              >
                <span>{item.number}</span>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.description}</small>
                </div>
              </li>
            ))}
          </ol>
          <div className="semester-planning-panel" hidden={step > 2}>
            <Opening
              semesterId={selectedTerm.id}
              semesterName={selectedTerm.semesterName}
              onStageChange={setStep}
              onPlan={() => setStep(3)}
            />
            <p className="semester-planning-resume">
              Kỳ này đã mở lớp trước đó?{" "}
              <button
                type="button"
                className="text-link"
                onClick={() => setStep(3)}
              >
                Tiếp tục tạo phương án xếp lịch
              </button>
            </p>
          </div>
          <div
            className="semester-planning-panel"
            hidden={step < 3 || step > 4}
          >
            <div className="semester-planning-back">
              <button type="button" className="btn" onClick={() => setStep(2)}>
                ← Xem lại lớp cần mở
              </button>
            </div>
            <TimetablePlanning
              semesterId={selectedTerm.id}
              semesterName={selectedTerm.semesterName}
              mode="planning"
              onPlanReady={() =>
                setStep((current) => (current < 4 ? 4 : current))
              }
              onContinue={() => setStep(5)}
            />
            <p className="semester-planning-resume">
              Lịch kỳ này đã được áp dụng trước đó?{" "}
              <button
                type="button"
                className="text-link"
                onClick={() => setStep(5)}
              >
                Tới bước công bố đăng ký
              </button>
            </p>
          </div>
          <div className="semester-planning-panel" hidden={step !== 5}>
            <div className="semester-planning-back">
              <button type="button" className="btn" onClick={() => setStep(4)}>
                ← Xem lại phương án
              </button>
            </div>
            <p className="semester-planning-note">
              Chỉ công bố những lớp đã có lịch và đủ điều kiện để sinh viên đăng
              ký. Lịch chính thức có thể xem ở tab Thời khóa biểu.
            </p>
            <TimetablePlanning
              semesterId={selectedTerm.id}
              semesterName={selectedTerm.semesterName}
              mode="publication"
            />
          </div>
        </div>
      )}
    </div>
  );
}
