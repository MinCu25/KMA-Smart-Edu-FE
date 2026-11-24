import { useCallback, useState } from "react";
import { useLiveRequest } from "./client";
import { useLiveData, DataStatus, DataTable } from "./LiveData";
import type { PageResponse } from "../../services/api/backendContract";
export function AdmissionDelivery({planId}: {planId:number}) {
 const request=useLiveRequest(); const [page,setPage]=useState(0); const [revision,reload]=useState(0);
 const result=useLiveData(useCallback(async()=> {
 const [progress,details]=await Promise.all([
 request<{completionPercentage:number;sentCount:number;totalNotifications:number;permanentlyFailedCount:number}>("admissionProgress",planId),
 request<PageResponse<{id:number;fullName:string;studentCode:string;deliveryState:string;error:string|null}>>("admissionNotificationDetails",planId,undefined,new URLSearchParams({page:String(page),size:"20"}))]);
 return {progress,details};},[request,planId,page]),revision);
 return <details><summary>Tiến độ và chi tiết thông báo</summary><button className="btn" onClick={()=>reload(n=>n+1)}>Làm mới</button><DataStatus error={result?.error}/>{result?.data && <>
 <p>{result.data.progress.completionPercentage}% hoàn tất; đã gửi {result.data.progress.sentCount}/{result.data.progress.totalNotifications}; lỗi hết lượt: {result.data.progress.permanentlyFailedCount}</p>
 <DataTable headers={["Họ tên","MSSV","Trạng thái","Lỗi"]} rows={result.data.details.content.map(x=>({id:x.id,cells:[x.fullName,x.studentCode,x.deliveryState,x.error]}))}/>
 <button disabled={!page} onClick={()=>setPage(n=>n-1)}>Trang trước</button><button disabled={result.data.details.last} onClick={()=>setPage(n=>n+1)}>Trang sau</button></>}</details>;
}
