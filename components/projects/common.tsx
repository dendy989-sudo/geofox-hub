"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/admin/icons";
import { PROJECT_STATUS_LABELS, type ProjectStatus } from "@/lib/projects/types";

const ACCESS_CHANGED = "geofox-project-access-changed";
function clearPrivateViews(status: number, message: string) {
  if (typeof window !== "undefined" && (status === 401 || status === 403)) window.dispatchEvent(new CustomEvent(ACCESS_CHANGED, { detail: message }));
}

export async function projectRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api/projects/${path}`, { method, credentials: "same-origin", cache: "no-store", ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message = result?.error || (response.status === 401 ? "Your session has ended. Sign in again to continue." : "We couldn’t complete this action. Please try again.");
    clearPrivateViews(response.status, message);
    throw new Error(message);
  }
  return result?.data as T;
}

export function useProjectResource<T>(path: string | null, version = 0) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const previousPath = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    let inFlight = false;
    const controller = new AbortController();
    if (previousPath.current !== path) { setData(null); setLoading(true); previousPath.current = path; }
    if (!path) { setData(null); setLoading(false); setError(""); return; }
    async function load() {
      if (inFlight || !path) return;
      inFlight = true;
      try {
        const response = await fetch(`/api/projects/${path}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) {
          if (live && (response.status === 401 || response.status === 403 || response.status === 404)) setData(null);
          if (live) clearPrivateViews(response.status, result.error || "Your project access has changed. Sign in again or refresh your workspace.");
          throw new Error(result.error || "We couldn’t load this workspace. Please try again.");
        }
        if (live) { setData(result.data as T); setError(""); }
      } catch (reason) { if (live && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Please try again."); }
      finally { inFlight = false; if (live) setLoading(false); }
    }
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    const visible = () => { if (document.visibilityState === "visible") void load(); };
    const accessChanged = (event: Event) => { controller.abort(); setData(null); setLoading(false); setError((event as CustomEvent<string>).detail); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(ACCESS_CHANGED, accessChanged);
    return () => { live = false; controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); window.removeEventListener(ACCESS_CHANGED, accessChanged); };
  }, [path, version]);
  return { data, loading, error };
}

export function ErrorNotice({ message }: { message?: string }) { return message ? <div className="project-notice error" role="alert"><Icon name="alert" size={19} /><span>{message}</span></div> : null; }
export function EmptyState({ icon = "layers", title, children, action }: { icon?: IconName; title: string; children: ReactNode; action?: ReactNode }) { return <section className="project-empty"><span className="project-empty-icon"><Icon name={icon} size={27} /></span><h2>{title}</h2><p>{children}</p>{action}</section>; }
export function LoadingState() { return <div className="project-loading" role="status"><span className="project-spinner" />Opening your workspace…</div>; }
export function StatusPill({ status }: { status: ProjectStatus }) { return <span className={`project-status status-${status}`}>{PROJECT_STATUS_LABELS[status] || status}</span>; }
export function dateLabel(value: string | null, includeTime = false): string {
  if (!value) return "No date set";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", ...(includeTime ? { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" } as const : {}) }).format(date);
}
export function fileSize(size: number) { return size >= 1_048_576 ? `${(size / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`; }

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className={`project-dialog${wide ? " wide" : ""}`} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose(); } }}><header><h2 id={id}>{title}</h2><button type="button" className="portal-icon-button" onClick={onClose} aria-label="Close dialog"><Icon name="close" size={21} /></button></header>{children}</dialog>;
}

export function ActionForm({ children, submitLabel = "Save changes", onSubmit, onDone, onCancel, danger = false }: { children: ReactNode; submitLabel?: string; onSubmit: (form: FormData) => Promise<void>; onDone: () => void; onCancel: () => void; danger?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try { await onSubmit(form); onDone(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); setBusy(false); }
  }
  return <form className="project-form" onSubmit={submit}><fieldset disabled={busy}>{children}</fieldset><ErrorNotice message={error} /><div className="project-form-actions"><button className="portal-button secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button><button className={`portal-button${danger ? " danger" : ""}`} type="submit" disabled={busy}>{busy ? "Saving…" : submitLabel}</button></div></form>;
}

export function ConfirmDialog({ title, children, actionLabel, action, onClose, onDone }: { title: string; children: ReactNode; actionLabel: string; action: () => Promise<void>; onClose: () => void; onDone: () => void }) {
  return <Modal title={title} onClose={onClose}><ActionForm submitLabel={actionLabel} danger onCancel={onClose} onDone={onDone} onSubmit={action}><p className="project-confirm-copy">{children}</p></ActionForm></Modal>;
}
