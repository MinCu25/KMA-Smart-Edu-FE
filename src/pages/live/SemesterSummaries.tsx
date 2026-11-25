import "./semester-summaries.css";
import { CalendarDays, ChevronDown } from "lucide-react";
import {useCallback} from "react";
import {useLiveRequest} from "./client";
import {useLiveData,DataStatus,DataTable} from "./LiveData";
import {Card} from "../../components/common";
import type {StudentSemesterRegistrationResponse,TimetableResponse} from "../../services/api/backendContract";
export function RegistrationSummary({
  semesterId,
  revision,
  scopeNotice,
}: {
  semesterId: string;
  revision: number;
  scopeNotice?: string;
}) {
  const request = useLiveRequest();
  const load = useCallback(
    () =>
      request<StudentSemesterRegistrationResponse>(
        "academicRegistration",
        undefined,
        undefined,
        new URLSearchParams({ semesterId }),
      ),
    [request, semesterId],
  );
  const result = useLiveData(semesterId ? load : undefined, revision);
  if (!semesterId) return null;
  const data = result?.data;
  return (
    <Card
      title="Học phần đã đăng ký trong kỳ"
      className="registration-classes"
      action={
        data && (
          <span className="registration-credit-total">
            {data.registeredCredits} tín chỉ
          </span>
        )
      }
    >
      {data ? (
        <>
          {data.scopeNotice && data.scopeNotice !== scopeNotice && (
            <p className="registration-scope">{data.scopeNotice}</p>
          )}
          {!data.historyComplete && (
            <p role="status">Lịch sử học tập chưa đầy đủ.</p>
          )}
          <DataTable
            headers={["Mã học phần", "Học phần", "Tín chỉ"]}
            rows={data.courses.map(({ enrollment }) => ({
              id: enrollment.enrollmentId,
              cells: [
                enrollment.subjectCode,
                enrollment.subjectName,
                enrollment.credits,
              ],
            }))}
          />
        </>
      ) : (
        <DataStatus error={result?.error} />
      )}
    </Card>
  );
}
export function SemesterTimetable({semesterId}:{semesterId:number}){
 const request=useLiveRequest();
 const result=useLiveData(useCallback(()=>request<TimetableResponse>("semesterTimetable",semesterId),[request,semesterId]));
 return <details className="semester-timetable-summary"><summary><span className="semester-summary-icon"><CalendarDays size={19}/></span><span className="semester-summary-title"><strong>Lịch chính thức toàn học kỳ</strong><small>Danh sách lớp và lịch học đã xếp trong kỳ</small></span><span className="semester-summary-count">{result?.data ? `${result.data.moduleClasses.length} lớp học phần` : result?.error ? "Chưa tải được" : "Đang tải…"}</span><ChevronDown className="semester-summary-chevron" size={18}/></summary><div className="semester-summary-content">{result?.data?<>{!result.data.moduleClasses.length ? <div className="semester-summary-empty"><CalendarDays size={24}/><div><strong>Chưa có lịch chính thức</strong><p>Lịch học sẽ hiển thị sau khi phương án xếp lịch của kỳ được áp dụng.</p></div></div> : <DataTable headers={["Lớp học phần","Học phần","Giảng viên","Lịch học"]} rows={result.data.moduleClasses.map(c=>({id:c.id,cells:[c.moduleClassCode,c.subjectName,c.lecturerName,c.schedules.map(s=>`${s.dayOfWeek===8?"CN":"Thứ "+s.dayOfWeek}: ${s.startDate??""} - ${s.endDate??""}, tiết ${s.lessonOrderStart}-${s.lessonOrderEnd}, ${s.roomCode}`).join("; ")||"Chưa xếp lịch"]}))}/>}</>:<DataStatus error={result?.error}/>}</div></details>;
}
