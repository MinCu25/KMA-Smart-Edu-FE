import { DataStatus, DataTable } from "./LiveData";
import {Card} from "../../components/common";
import type {StudentSemesterRegistrationResponse} from "../../services/api/backendContract";
export function RegistrationSummary({
  data,
  error,
  scopeNotice,
}: {
  data?: StudentSemesterRegistrationResponse;
  error?: string;
  scopeNotice?: string;
}) {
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
        <DataStatus error={error} variant="table" columns={3} rows={5} />
      )}
    </Card>
  );
}
