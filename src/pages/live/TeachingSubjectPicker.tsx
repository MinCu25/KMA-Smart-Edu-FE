import { useId, useState } from "react";
import { Search, X } from "lucide-react";
import type { SubjectResponse } from "../../services/api/backendContract";
import "./teaching-subject-picker.css";

export function TeachingSubjectPicker({
  subjects,
  selected,
  onChange,
}: {
  subjects: SubjectResponse[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const searchId = useId();
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  const query = normalize(keyword.trim());
  const visible = subjects.filter((subject) =>
    normalize(subject.subjectCode + " " + subject.subjectName).includes(query),
  );
  const chosen = subjects.filter((subject) => selected.includes(subject.id));
  return (
    <section className="teaching-picker" aria-label="Học phần giảng dạy">
      <div className="teaching-picker-heading">
        <h3>Học phần giảng dạy</h3>
        <span>Đã chọn {selected.length}</span>
      </div>
      <p className="teaching-picker-hint">
        Chọn ít nhất một học phần mà giảng viên có thể giảng dạy.
      </p>
      {!!chosen.length && (
        <div className="teaching-picked">
          {chosen.map((subject) => (
            <button
              type="button"
              key={subject.id}
              onClick={() =>
                onChange(selected.filter((id) => id !== subject.id))
              }
              aria-label={`Bỏ chọn ${subject.subjectName}`}
            >
              {subject.subjectCode} · {subject.subjectName}
              <X size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      <label className="teaching-search" htmlFor={searchId}>
        <Search size={17} aria-hidden="true" />
        <input
          id={searchId}
          type="search"
          placeholder="Tìm theo mã hoặc tên học phần…"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </label>
      <div className="teaching-options">
        {!visible.length && (
          <p role="status">Không tìm thấy học phần phù hợp.</p>
        )}
        {visible.map((subject) => (
          <label className="teaching-option" key={subject.id}>
            <input
              type="checkbox"
              checked={selected.includes(subject.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, subject.id]
                    : selected.filter((id) => id !== subject.id),
                )
              }
            />
            <span>
              <strong>{subject.subjectName}</strong>
              <small>
                {subject.subjectCode} · {subject.credits} tín chỉ
              </small>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
