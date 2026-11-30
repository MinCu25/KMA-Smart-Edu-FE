import type {
  FacultyResponse,
  TrainingTypeResponse,
  CreateStudentResponse,
} from "../../services/api/backendContract";
import { TeachingSubjectPicker } from "./TeachingSubjectPicker";
import {
  EditForm,
  type Field,
} from "../../components/academic-admin/AcademicUI";
import { PrerequisiteChoices } from "../academic-admin/SubjectsPage";
import type {
  ModuleClassCapacityResponse,
  SubjectResponse,
} from "../../services/api/backendContract";
import { useCallback, useEffect, useState } from "react";
import { accountEmailOutcome } from "./accountFeedback";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { operationActions } from "./operationActions";
import { removeNotification } from "../../utils/notifications";
import { ApiError } from "../../services/api/httpClient";
import { semesterWireName } from "../../services/api/eduApi";
import { semesterFormName } from "../../utils/semesterValidation";
import { names, labels, type Action, type Row } from "./catalog";
import { readAllPages, useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";
import {
  AdministrativeClassSelect,
  useAdministrativeClassScopes,
} from "./AdministrativeClassSelect";
const createSections: Partial<Record<Action["op"], Record<string, string>>> = {
  studentCreate: {
    fullName: "Thông tin cá nhân",
    dateOfBirth: "Thông tin cá nhân",
    gender: "Thông tin cá nhân",
    citizenId: "Thông tin cá nhân",
    email: "Liên hệ",
    phone: "Liên hệ",
    majorId: "Thông tin đào tạo",
    cohortId: "Thông tin đào tạo",
    trainingType: "Thông tin đào tạo",
    entranceScore: "Thông tin đào tạo",
    reason: "Thông tin đào tạo",
  },
  lecturerCreate: {
    fullName: "Thông tin cá nhân",
    dateOfBirth: "Thông tin cá nhân",
    email: "Thông tin cá nhân",
    phone: "Thông tin cá nhân",
    citizenId: "Thông tin cá nhân",
    facultyId: "Thông tin công tác",
    recruitmentYear: "Thông tin công tác",
    reason: "Thông tin công tác",
  },
  semesterCreate: {
    semesterName: "Thông tin kỳ học",
    registrationStart: "Thời gian đăng ký",
    registrationEnd: "Thời gian đăng ký",
    startDate: "Thời gian học",
    endDate: "Thời gian học",
  },
  subjectCreate: {
    subjectName: "Thông tin học phần",
    credits: "Khối lượng học tập",
    totalTeachingPeriods: "Khối lượng học tập",
    description: "Khối lượng học tập",
  },
};
const createSubmit: Partial<Record<Action["op"], string>> = {
  studentCreate: "Thêm sinh viên",
  lecturerCreate: "Thêm giảng viên",
  semesterCreate: "Tạo kỳ học",
  subjectCreate: "Thêm học phần",
};
export function errorMap(e: unknown) {
  const fields: Record<string, string> = {};
  if (e instanceof ApiError)
    for (const item of e.errors)
      fields[item.field] = [fields[item.field], item.message]
        .filter(Boolean)
        .join(" ");
  return fields;
}
export function show(key: string, v: unknown): string {
  if (v == null || v === "") return "—";
  if (Array.isArray(v))
    return (
      v
        .map((x) =>
          typeof x === "object"
            ? (x.subjectName ?? Object.values(x).join(" · "))
            : x,
        )
        .join(", ") || "—"
    );
  if (typeof v === "boolean") return v ? "Có" : "Không";
  if (key === "semesterName") return semesterFormName(String(v));
  return labels[String(v)] ?? String(v);
}
const toggle = ["confirmed", "confirmDateChange"];
export const fieldType = (k: string) =>
  toggle.includes(k)
    ? "checkbox"
    : (k.endsWith("Id") && k !== "citizenId") ||
        [
          "targetGpa",
          "entranceScore",
          "maxCapacity",
          "credits",
          "totalTeachingPeriods",
          "recruitmentYear",
        ].includes(k)
      ? "number"
      : [
            "dateOfBirth",
            "registrationStart",
            "registrationEnd",
            "startDate",
            "endDate",
          ].includes(k)
        ? "date"
        : k === "email"
          ? "email"
          : "text";
function initial(k: string, row: Row) {
  if (k === "prerequisiteSubjectIds")
    return ((row.prerequisites as Row[]) ?? []).map((x) => x.id).join(", ");
  if (k === "semesterName" && row[k]) return semesterFormName(String(row[k]));
  if (["reason", "statusReason"].includes(k)) return "";
  return String(row[k] ?? "");
}
export function ActionForm({
  action,
  row = {},
  done,
  cancel,
}: {
  action: Action;
  row?: Row;
  done: () => Promise<boolean>;
  cancel: () => void;
}) {
  const request = useLiveRequest();
  const needsCapacity = action.op === "moduleClassUpdate";
  const [capacityRevision, retryCapacity] = useState(0);
  const loadCapacity = useCallback(
    () => request<ModuleClassCapacityResponse>("moduleClassConfiguration"),
    [request],
  );
  const capacity = useLiveData(
    needsCapacity ? loadCapacity : undefined,
    capacityRevision,
  );
  const lecturerSubjects = ["lecturerCreate", "lecturerUpdate"].includes(
    action.op,
  );
  const isPrereq = action.op === "subjectSetPrerequisites";
  const studentClassForm = action.op === "studentCreate";
  const scopes = useAdministrativeClassScopes(studentClassForm);
  const [classScope, setClassScope] = useState({ majorId: "", cohortId: "" });
  const [selected, setSelected] = useState<number[]>(
      (
        ((lecturerSubjects
          ? row.teachingSubjects
          : row.prerequisites) as SubjectResponse[]) ?? []
      ).map((s) => s.id),
    ),
    [options, setOptions] = useState<SubjectResponse[]>(),
    [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (!isPrereq && !lecturerSubjects) return;
    let active = true;
    let toastId: string | undefined;
    async function load() {
      const rows = await readAllPages<SubjectResponse>(
        request,
        "subjectsSearch",
        new URLSearchParams({ status: "ACTIVE" }),
        () => active,
      );
      if (active) setOptions(rows);
    }
    load().catch((e) => {
      if (!active) return;
      setLoadError("Chưa tải được danh mục học phần.");
      toastId = notifyOperationFailure(e, "tải danh mục học phần");
    });
    return () => {
      active = false;
      if (toastId) removeNotification(toastId);
    };
  }, [request, isPrereq, lecturerSubjects]);
  const [facultyRevision, retryFaculties] = useState(0);
  const loadFaculties = useCallback(
    () => request<FacultyResponse[]>("facultyOptions"),
    [request],
  );
  const faculties = useLiveData(
    action.op === "lecturerCreate" ? loadFaculties : undefined,
    facultyRevision,
  );
  const loadTrainingTypes = useCallback(
    () => request<TrainingTypeResponse[]>("trainingTypeOptions"),
    [request],
  );
  const trainingTypes = useLiveData(
    action.fields.some((field) => field.replace("!", "") === "trainingType")
      ? loadTrainingTypes
      : undefined,
  );
  const fields: Field[] = action.fields
    .filter(
      (f) =>
        f !== "prerequisiteSubjectIds" &&
        !f.startsWith("teachingSubjectIds") &&
        !(studentClassForm && f.replace("!", "") === "administrativeClassId"),
    )
    .map((f) => {
      const key = f.replace("!", "");
      return {
        key,
        section: createSections[action.op]?.[key],
        wide:
          !!createSections[action.op] &&
          ["reason", "description", "semesterName"].includes(key),
        label:
          (
            { facultyId: "Khoa", majorId: "Ngành", cohortId: "Khóa" } as Record<
              string,
              string
            >
          )[key] ?? names[key],
        type: fieldType(key),
        required: f.endsWith("!"),
        max:
          key === "maxCapacity" ? capacity?.data?.maximumCapacity : undefined,
        hint:
          key === "citizenId" && action.op === "studentCreate"
            ? "Nhập đủ 12 chữ số CCCD, giữ nguyên số 0 ở đầu."
            : undefined,
        value: fieldType(key) === "checkbox" ? "yes" : initial(key, row),
        step: ["targetGpa", "entranceScore"].includes(key) ? "0.01" : "1",
        options:
          key === "facultyId"
            ? faculties?.data
                ?.filter((item) => item.active)
                .map((item) => ({
                  value: String(item.id),
                  label: item.facultyName,
                }))
            : key === "majorId" && studentClassForm
              ? scopes.majorOptions
              : key === "cohortId" && studentClassForm
                ? scopes.cohortOptions
                : key === "trainingType"
                  ? (trainingTypes?.data?.map((item) => ({
                      value: item.trainingType,
                      label: item.label,
                    })) ??
                    ["CHINH_QUY", "LIEN_THONG", "VAN_BANG_2"].map((v) => ({
                      value: v,
                      label: labels[v],
                    })))
                  : undefined,
      };
    });
  function parse(f: FormData) {
    const body: Row = {},
      err: Record<string, string> = {};
    for (const field of action.fields) {
      const k = field.replace("!", ""),
        raw = String(f.get(k) ?? "").trim(),
        type = fieldType(k);
      if (k === "teachingSubjectIds") {
        if (!selected.length)
          err._form = "Chọn ít nhất một học phần giảng dạy.";
        else body[k] = selected;
        continue;
      }
      if (field.endsWith("!") && !raw)
        err[k] =
          "Vui lòng " +
          (type === "checkbox" ? "xác nhận." : "điền trường này.");
      if (type === "checkbox") {
        body[k] = !!raw;
        continue;
      }
      if (k === "prerequisiteSubjectIds") {
        body[k] = selected;
        continue;
      }
      if (
        ["studentUpdate", "myStudentUpdate"].includes(action.op) &&
        raw === initial(k, row)
      )
        continue;
      const limitedReason =
        (k === "reason" &&
          ["studentCreate", "lecturerCreate"].includes(action.op)) ||
        k === "statusReason";
      if (
        (limitedReason && raw.length > 500) ||
        (["fullName", "email", "citizenId", "phone"].includes(k) &&
          raw.length > 255)
      )
        err[k] = "Nội dung vượt quá độ dài cho phép.";
      if (!raw) {
        if (action.op === "studentUpdate" && ["email", "fullName"].includes(k))
          err[k] = "Vui lòng nhập thông tin hợp lệ.";
        if (action.op === "myStudentUpdate") body[k] = null;
        else if (action.op === "subjectUpdate" && k === "description")
          body[k] = null;
        else if (
          [
            "academicWarningReason",
            "academicWarningStatus",
            "description",
          ].includes(k)
        )
          body[k] = "";
        continue;
      }
      if (k === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw))
        err[k] = "Email chưa hợp lệ.";
      if (
        k === "phone" &&
        !/^(?:0|\+84)(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}$/.test(raw)
      )
        err[k] = "Số điện thoại di động Việt Nam chưa hợp lệ.";
      if (type === "number") {
        const n = Number(raw);
        if (
          !Number.isFinite(n) ||
          n < 0 ||
          ((k.endsWith("Id") ||
            k === "credits" ||
            k === "maxCapacity" ||
            k === "totalTeachingPeriods") &&
            (!Number.isSafeInteger(n) || n < 1)) ||
          (k === "credits" && n > 5) ||
          (k === "maxCapacity" &&
            capacity?.data &&
            n > capacity.data.maximumCapacity) ||
          (k === "targetGpa" && (n > 4 || !/^\d+(?:\.\d{1,2})?$/.test(raw)))
        )
          err[k] = "Giá trị ngoài phạm vi cho phép.";
        body[k] = n;
      } else if (k === "semesterName") {
        try {
          body[k] = semesterWireName(raw);
        } catch {
          err[k] = "Nhập theo dạng HK_1 - 2026-2027.";
        }
      } else body[k] = raw;
    }
    if (body.registrationStart) {
      for (const [a, b] of [
        ["registrationStart", "registrationEnd"],
        ["registrationEnd", "startDate"],
        ["startDate", "endDate"],
      ])
        if (String(body[a]) >= String(body[b]))
          err[b] = "Ngày này phải sau " + names[a].toLowerCase() + ".";
    }
    if (
      ["lecturerCreate", "studentUpdate"].includes(action.op) &&
      body.dateOfBirth &&
      String(body.dateOfBirth) >= new Date().toLocaleDateString("sv-SE")
    )
      err.dateOfBirth = "Ngày sinh phải trong quá khứ.";
    return { err, body };
  }
  return (
    <>
      <h2>
        {action.title}
        {row.studentCode || row.subjectCode || row.moduleClassCode
          ? " · " +
            String(row.studentCode || row.subjectCode || row.moduleClassCode)
          : ""}
      </h2>
      {studentClassForm && scopes.loading && !scopes.error && (
        <p role="status">Đang tải danh sách ngành và khóa…</p>
      )}
      {studentClassForm && scopes.error && (
        <p role="alert">
          {scopes.error}{" "}
          <button type="button" className="btn" onClick={scopes.retry}>
            Tải lại ngành và khóa
          </button>
        </p>
      )}
      {action.op === "lecturerCreate" && (
        <div role="status">
          {!faculties && <p>Đang tải danh sách khoa…</p>}
          {faculties?.error && (
            <p role="alert">
              {faculties.error}{" "}
              <button
                className="btn"
                onClick={() => retryFaculties((n) => n + 1)}
              >
                Tải lại khoa
              </button>
            </p>
          )}
          {faculties?.data?.length === 0 && (
            <p>
              Chưa có khoa hoạt động có mã khoa chính thức để cấp mã giảng viên.
            </p>
          )}
        </div>
      )}
      {needsCapacity && !capacity?.data ? (
        <>
          <DataStatus error={capacity?.error} />
          {capacity?.error && (
            <button className="btn" onClick={() => retryCapacity((n) => n + 1)}>
              Thử lại
            </button>
          )}
          <button className="btn" onClick={cancel}>
            Đóng
          </button>
        </>
      ) : isPrereq && !options ? (
        <>
          <p>{loadError || "Đang tải danh mục học phần…"}</p>
          <button className="btn" onClick={cancel}>
            Đóng
          </button>
        </>
      ) : (
        <EditForm
          fields={fields}
          onValuesChange={
            studentClassForm
              ? (data) =>
                  setClassScope({
                    majorId: String(data.get("majorId") ?? ""),
                    cohortId: String(data.get("cohortId") ?? ""),
                  })
              : undefined
          }
          close={cancel}
          submit={
            createSubmit[action.op] ??
            (isPrereq
              ? "Lưu môn tiên quyết"
              : action.fields.length
                ? "Lưu thay đổi"
                : "Xác nhận")
          }
          validate={(f, errors) => {
            for (const [key, text] of Object.entries(parse(f).err))
              errors[key] = [text];
            if (
              action.op === "studentCreate" &&
              !f.get("administrativeClassId")
            )
              errors._form = ["Chọn ngành, khóa và lớp hành chính hợp lệ."];
            return errors;
          }}
          operationLabel={operationActions[action.op]}
          save={async (f, operation) => {
            const { body } = parse(f);
            const result = await request<Partial<Pick<CreateStudentResponse, "warnings" | "notificationStatus">> | undefined>(
              action.op, row.id as number, action.fields.length ? body : undefined,
            );
            const refreshed = await done();
            const outcome = accountEmailOutcome(
              result?.notificationStatus,
              Boolean(body.email),
              Array.isArray(result?.warnings) ? result.warnings : [],
            );
            const description = [
              outcome.message,
              !refreshed ? "Đã lưu thay đổi, nhưng chưa tải lại được danh sách mới." : "",
            ].filter(Boolean).join(" ");
            operation?.finish(description, outcome.warning || !refreshed ? "warning" : "success",
              `Đã ${operationActions[action.op]}`, { details: outcome.details });
          }}
        >
          {studentClassForm && (
            <section className="student-class-picker">
              <h3>Chọn lớp hành chính</h3>
              <label>
                Lớp hành chính *
                <AdministrativeClassSelect
                  key={`${classScope.majorId}:${classScope.cohortId}`}
                  majorId={classScope.majorId}
                  cohortId={classScope.cohortId}
                  name="administrativeClassId"
                  required
                />
              </label>
            </section>
          )}
          {action.op === "studentUpdate" && (
            <p className="muted">
              Chuyển lớp và đánh giá cảnh báo học vụ chưa được hỗ trợ trong biểu
              mẫu này.
            </p>
          )}
          {lecturerSubjects && (
            <section>
              {loadError && <DataStatus error={loadError} />}
              {!options && !loadError && (
                <p role="status">Đang tải học phần…</p>
              )}
              {options && (
                <TeachingSubjectPicker
                  subjects={options}
                  selected={selected}
                  onChange={setSelected}
                />
              )}
            </section>
          )}
          {isPrereq && (
            <PrerequisiteChoices
              subjects={(options ?? []).filter((s) => s.id !== row.id)}
              selected={selected}
              setSelected={setSelected}
            />
          )}
        </EditForm>
      )}
    </>
  );
}
