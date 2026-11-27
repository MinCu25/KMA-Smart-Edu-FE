import { useCallback, useEffect, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import { advisorBridgeError, advisorRequest, advisorStream, readAdvisorFrames } from "../../services/api/advisorClient";
import type { StudentAcademicOverviewResponse } from "../../services/api/backendContract";
import { backendEnabled } from "../../services/api/httpClient";
import type { PageProps } from "../../types/navigation";
import { useUI } from "../../context/UIContext";
import { useLiveRequest } from "../live/client";
import { useLiveData } from "../live/LiveData";
import "./advisor-page.css";

export default function AdvisorPage({ onNavigate }: PageProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { session, withAccessToken } = useAuth();
  const { notify } = useUI();
  const request = useLiveRequest();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "EduHub | Trợ lý AI";
    return () => { document.title = previousTitle; };
  }, []);
  const load = useCallback(
    () => request<StudentAcademicOverviewResponse>("academicOverview"),
    [request],
  );
  const overview = useLiveData(backendEnabled ? load : undefined);
  const publishProfile = useCallback(() => {
    if (!backendEnabled) return;
    const data = overview?.data;
    const profile = data && {
      cumulativeGpa: data.cumulativeGpa,
      currentSemesterGpa: data.currentSemesterGpa,
      accumulatedCredits: data.accumulatedCredits,
      requiredGraduationCredits: data.requiredGraduationCredits,
      semesterTargetGpa: data.student.semesterTargetGpa ?? null,
      graduationTargetGpa: data.student.targetGpa,
      majorName: data.student.majorName,
      semesterName: data.currentSemester?.semesterName ?? null,
      scopeNotice: data.historyComplete ? null : data.scopeNotice,
    };
    frame.current?.contentWindow?.postMessage({
      type: "eduhub:advisor-profile",
      status: profile ? "ready" : overview?.error ? "error" : "loading",
      profile,
    }, window.location.origin);
  }, [overview]);
  useEffect(publishProfile, [publishProfile]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      const data = event.data;
      if (data?.type === "eduhub:open-student-portal") {
        onNavigate("academic");
      }
      if (backendEnabled && data?.type === "eduhub:open-student-profile") {
        onNavigate("profile");
      }
      if (data?.type === "eduhub:advisor-notification" && typeof data.message === "string") {
        const tone = data.tone === "error" || data.tone === "success" || data.tone === "warning" ? data.tone : "info";
        notify(data.message, tone);
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [notify, onNavigate]);
  useEffect(() => {
    if (!backendEnabled) return;
    const requests = new Map<string, AbortController>();
    async function relay(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      const origin = window.location.origin;
      if (!child || event.source !== child || event.origin !== origin) return;
      const data = event.data;
      if (!data || typeof data.id !== "string") return;
      if (data.type === "eduhub:advisor-abort") {
        requests.get(data.id)?.abort();
        return;
      }
      if (data.type !== "eduhub:advisor-request" || requests.has(data.id)) return;
      const controller = new AbortController();
      requests.set(data.id, controller);
      const { signal } = controller;
      function reply(payload: object) {
        if (!signal.aborted) child?.postMessage({ type: "eduhub:advisor-response", id: data.id, ...payload }, origin);
      }
      try {
        if (data.operation === "stream") {
          const stream = await advisorStream(data.args ?? {}, withAccessToken, signal);
          for await (const frame of readAdvisorFrames(stream)) {
            reply({ frame });
            if (["agent.completed", "agent.cancelled", "agent.error", "agent.limit_reached"].includes(frame.event)) break;
          }
          reply({ done: true });
        } else {
          reply({ done: true, result: await advisorRequest(data, withAccessToken, signal) });
        }
      } catch (error) {
        reply({ error: advisorBridgeError(error) });
      } finally {
        requests.delete(data.id);
      }
    }
    window.addEventListener("message", relay);
    return () => {
      window.removeEventListener("message", relay);
      requests.forEach((request) => request.abort());
    };
  }, [withAccessToken]);

  return (
    <section className="student-advisor-page" aria-label="Trợ lý AI">
      <iframe
        ref={frame}
        className="student-advisor-frame"
        title="EduHub · AI Academic Advisor"
        src={`${import.meta.env?.BASE_URL ?? "/"}eduhub-ai-advisor-v7.6.html${backendEnabled ? "?profile=live" : ""}`}
        onLoad={() => {
          publishProfile();
          if (backendEnabled && session) {
            frame.current?.contentWindow?.postMessage({
              type: "eduhub:advisor-ready",
              accountId: String(session.user.id),
            }, window.location.origin);
          }
        }}
      />
    </section>
  );
}
