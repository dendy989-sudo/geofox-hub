"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/admin/icons";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { PROJECT_FILE_MAX_BYTES, PROJECT_FILE_TYPES, type PortalContext, type ProjectClient, type ProjectDetail, type ProjectFile, type ProjectMessage, type ProjectUpload } from "@/lib/projects/types";
import { ActionForm, ConfirmDialog, dateLabel, EmptyState, ErrorNotice, fileSize, LoadingState, Modal, projectRequest, StatusPill, useProjectResource } from "./common";
import { ProjectEditor } from "./editors";

export function ProjectDetailView({ id, context, clients, version, changed, back }: { id: string; context: PortalContext; clients: ProjectClient[]; version: number; changed: (message?: string) => void; back: () => void }) {
  const detail = useProjectResource<ProjectDetail>(`projects/${id}`, version);
  const [tab, setTab] = useState<"conversation" | "files" | "activity">("conversation");
  const [edit, setEdit] = useState(false);
  const [archive, setArchive] = useState(false);
  const [statusEdit, setStatusEdit] = useState(false);
  const lastActivity = detail.data ? [detail.data.project.updatedAt, ...detail.data.messages.slice(-1).map(item => item.createdAt), ...detail.data.activity.slice(0, 1).map(item => item.createdAt), ...detail.data.activity.slice(-1).map(item => item.createdAt)].sort().at(-1) : undefined;
  useEffect(() => {
    if (lastActivity && document.visibilityState === "visible") void projectRequest(`projects/${id}/read`, "POST", {}).catch(() => {});
  }, [id, lastActivity]);
  if (detail.loading && !detail.data) return <LoadingState />;
  if (!detail.data) return <><button className="project-back" onClick={back}><Icon name="chevron" size={16} />All projects</button><ErrorNotice message={detail.error} /><EmptyState icon="lock" title="This project isn’t available">It may have been moved, or your project access may have changed. Return to your project list to see your available workspaces.</EmptyState></>;
  const { project, messages, files, activity } = detail.data;
  return <><button className="project-back" onClick={back}><Icon name="chevron" size={16} />All projects</button><section className="project-detail-heading"><div><div className="project-actions"><StatusPill status={project.status} />{project.archived ? <span className="project-label">Archived</span> : null}</div><h2>{project.title}</h2><p>{project.clientName} <span>·</span> {project.dueDate ? `Target ${dateLabel(project.dueDate)}` : "Target date to be arranged"}</p></div>{context.isOwner ? <div className="project-actions"><button className="portal-button secondary" onClick={() => setEdit(true)}><Icon name="edit" size={16} />Project details</button><button className="portal-icon-button" onClick={() => setArchive(true)} title={project.archived ? "Restore project" : "Archive project"} aria-label={project.archived ? "Restore project" : "Archive project"}><Icon name="layers" size={19} /></button></div> : !project.archived ? <button className="portal-button secondary" onClick={() => setStatusEdit(true)}><Icon name="checklist" size={16} />Update status</button> : null}</section><ErrorNotice message={detail.error} />
    <div className="project-detail-grid"><section className="project-panel project-thread-panel"><div className="project-detail-tabs" role="tablist" aria-label="Project content">{[{ id: "conversation" as const, label: "Conversation", icon: "message" as const }, { id: "files" as const, label: "Files & review", icon: "layers" as const }, { id: "activity" as const, label: "Activity", icon: "clock" as const }].map(item => <button key={item.id} role="tab" id={`project-tab-${item.id}`} aria-selected={tab === item.id} aria-controls={`project-panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const tabs = ["conversation", "files", "activity"] as const;
          const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[2] : tabs[(tabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : 2)) % tabs.length];
          setTab(next); document.getElementById(`project-tab-${next}`)?.focus();
        }} onClick={() => setTab(item.id)}><Icon name={item.icon} size={17} />{item.label}{item.id === "files" && files.length > 0 ? <span>{files.length}</span> : null}</button>)}</div><div role="tabpanel" id="project-panel-conversation" aria-labelledby="project-tab-conversation" hidden={tab !== "conversation"}><Conversation key={`${context.user.id}-${context.isOwner}`} projectId={id} messages={messages} olderMessagesCursor={detail.data.olderMessagesCursor || null} context={context} changed={changed} archived={project.archived} /></div>
      <div role="tabpanel" id="project-panel-files" aria-labelledby="project-tab-files" hidden={tab !== "files"}><Files projectId={id} files={files} context={context} changed={changed} archived={project.archived} /></div>
      <div role="tabpanel" id="project-panel-activity" aria-labelledby="project-tab-activity" hidden={tab !== "activity"}>{activity.length ? <ol className="project-activity-list">{activity.map(item => <li key={item.id}><span className="project-activity-icon"><Icon name={item.type.includes("file") ? "layers" : item.type.includes("message") ? "message" : "checklist"} size={17} /></span><div><p>{item.summary}</p><time>{dateLabel(item.createdAt, true)} CT</time>{item.internal ? <span className="project-label">Private</span> : null}</div></li>)}</ol> : <EmptyState icon="clock" title="The story starts here.">Updates to this project will create a shared history as the work moves forward.</EmptyState>}
    </div></section><aside className="project-panel project-side-panel"><div className="project-brief-heading"><span className="project-row-icon"><Icon name="target" size={22} /></span><h3>The project brief</h3></div><p className="project-notes-copy">{project.description || "We’ll add the project goals and next steps here."}</p><div className="project-side-divider" /><dl className="project-facts"><div><dt>Project status</dt><dd><StatusPill status={project.status} /></dd></div><div><dt>Target date</dt><dd>{project.dueDate ? dateLabel(project.dueDate) : "To be arranged"}</dd></div><div><dt>Started</dt><dd>{dateLabel(project.createdAt)}</dd></div></dl><div className="project-side-note"><Icon name="lock" size={17} /><p>{context.isOwner ? "Shared messages and files are visible to this client’s approved members. Private notes are only visible to you." : "Your comments and files are shared with Geofox and the approved members of your client workspace."}</p></div></aside></div>
    {statusEdit ? <Modal title="Update project status" onClose={() => setStatusEdit(false)}><ActionForm submitLabel="Update status" onCancel={() => setStatusEdit(false)} onDone={() => { setStatusEdit(false); changed("Project status updated."); }} onSubmit={async form => { await projectRequest(`projects/${id}`, "PATCH", { status: form.get("status") }); }}><label>What’s next?<select autoFocus name="status" defaultValue={project.status === "changes_requested" ? "changes_requested" : "awaiting_review"}><option value="awaiting_review">Ready for review</option><option value="changes_requested">Changes requested</option></select></label><p className="project-field-help">Let Geofox know when your materials are ready or another revision is needed. Add any details to the project conversation.</p></ActionForm></Modal> : null}
    {edit ? <ProjectEditor project={project} clients={clients} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); changed("Project updated."); }} /> : null}
    {archive ? <ConfirmDialog title={project.archived ? "Restore this project?" : "Archive this project?"} actionLabel={project.archived ? "Restore project" : "Archive project"} onClose={() => setArchive(false)} onDone={() => { setArchive(false); changed("Project updated."); }} action={async () => { await projectRequest(`projects/${id}`, "PATCH", { archived: !project.archived }); }}>{project.archived ? "The project will return to your active list." : "The project will leave the active list, while its conversations and files stay available in the archive."}</ConfirmDialog> : null}
  </>;
}

function Conversation({ projectId, messages, olderMessagesCursor, context, changed, archived }: { projectId: string; messages: ProjectDetail["messages"]; olderMessagesCursor: string | null; context: PortalContext; changed: (message?: string) => void; archived: boolean }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ content: string; requestId: string } | null>(null);
  const [history, setHistory] = useState<ProjectMessage[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null | undefined>(undefined);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const cursor = historyCursor === undefined ? olderMessagesCursor : historyCursor;
  function mergeMessages(first: ProjectMessage[], second: ProjectMessage[]) {
    const items = new Map(first.map(message => [message.id, message]));
    for (const message of second) items.set(message.id, message);
    return [...items.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }
  useEffect(() => { setHistory(previous => mergeMessages(previous, messages)); }, [messages]);
  const visibleMessages = mergeMessages(history, messages);
  async function loadEarlier() {
    if (!cursor || historyBusy) return;
    setHistoryBusy(true); setHistoryError("");
    try {
      const result = await projectRequest<ProjectDetail>(`projects/${projectId}?before=${encodeURIComponent(cursor)}`);
      setHistory(previous => mergeMessages(result.messages, previous));
      setHistoryCursor(result.olderMessagesCursor || null);
    } catch (reason) { setHistoryError(reason instanceof Error ? reason.message : "Earlier messages could not be loaded."); }
    finally { setHistoryBusy(false); }
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || !body.trim()) return;
    setBusy(true); setError("");
    const content = `${internal}:${body.trim()}`;
    if (attempt.current?.content !== content) attempt.current = { content, requestId: crypto.randomUUID() };
    try { await projectRequest(`projects/${projectId}/messages`, "POST", { body: body.trim(), internal, requestId: attempt.current.requestId }); setBody(""); attempt.current = null; changed(internal ? "Private note saved." : "Message posted to the project."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "We couldn’t post your message. Please try again."); }
    finally { setBusy(false); }
  }
  return <>{cursor ? <div className="project-load-earlier"><button className="portal-button secondary small" disabled={historyBusy} onClick={() => void loadEarlier()}>{historyBusy ? "Loading earlier messages…" : "Load earlier messages"}</button></div> : null}<ErrorNotice message={historyError} /><div className="project-message-list">{visibleMessages.length ? visibleMessages.map(message => <article key={message.id} className={`project-message${message.internal ? " internal" : ""}${message.authorId === context.user.id ? " mine" : ""}`}><div className="project-message-top"><span className="project-message-avatar">{(message.authorName || "G").slice(0, 1).toUpperCase()}</span><strong>{message.authorName || "Geofox"}{message.authorId === context.user.id ? " (you)" : ""}</strong>{message.internal ? <span className="project-label"><Icon name="lock" size={12} />Private note</span> : null}<time>{dateLabel(message.createdAt, true)} CT</time></div><p>{message.body}</p></article>) : <div className="project-conversation-empty"><Icon name="message" size={31} /><h3>Let’s start the conversation.</h3><p>Ask a question, share an idea, or leave feedback. Everything stays with the project.</p></div>}</div>{archived ? <div className="project-notice"><Icon name="info" size={18} /><span>This project is archived. {context.isOwner ? "Restore it to continue the conversation." : "Geofox can reopen it when you’re ready to continue."}</span></div> : <form className={`project-composer${internal ? " internal" : ""}`} onSubmit={send}>{context.isOwner ? <div className="project-composer-top"><label>Post as<select value={internal ? "internal" : "shared"} onChange={event => setInternal(event.target.value === "internal")} disabled={busy}><option value="shared">Shared message</option><option value="internal">Private note</option></select></label><span>{internal ? "Only visible to you" : "Visible to this client"}</span></div> : <label className="project-composer-label" htmlFor="project-message">Add to the conversation</label>}<textarea id="project-message" aria-label={internal ? "Private project note" : "Project message"} value={body} onChange={event => setBody(event.target.value)} maxLength={12000} rows={4} required placeholder={internal ? "Add a private note for your own reference…" : "Share an update, ask a question, or leave feedback…"} disabled={busy} /><ErrorNotice message={error} /><div className="project-composer-bottom"><span>{internal ? "Private notes stay separate from client communication." : "Messages are saved in this project workspace."}</span><button className="portal-button" disabled={busy || !body.trim()} type="submit"><Icon name={internal ? "lock" : "send"} size={16} />{busy ? "Posting…" : internal ? "Save note" : "Post message"}</button></div></form>}</>;
}

const extensions: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf", zip: "application/zip", txt: "text/plain", csv: "text/csv", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };

function Files({ projectId, files, context, changed, archived }: { projectId: string; files: ProjectFile[]; context: PortalContext; changed: (message?: string) => void; archived: boolean }) {
  const [upload, setUpload] = useState(false);
  const [review, setReview] = useState<{ file: ProjectFile; status: "approved" | "changes_requested" } | null>(null);
  const [deleting, setDeleting] = useState<ProjectFile | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("all");
  const visible = files.filter(file => filter === "all" || filter === "deliverables" && file.kind === "deliverable" || filter === "materials" && file.kind === "file");
  async function download(file: ProjectFile) {
    setBusy(file.id); setError("");
    try {
      const result = await projectRequest<{ url: string }>(`uploads/${file.id}`);
      const anchor = document.createElement("a"); anchor.href = result.url; anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; anchor.download = file.name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "We couldn’t open this file. Please try again."); }
    finally { setBusy(""); }
  }
  return <><div className="project-files-toolbar"><select value={filter} onChange={event => setFilter(event.target.value)} aria-label="Filter project files"><option value="all">All files</option><option value="deliverables">Deliverables</option><option value="materials">Project materials</option></select>{!archived ? <button className="portal-button" onClick={() => setUpload(true)}><Icon name="upload" size={16} />Upload files</button> : null}</div><ErrorNotice message={error} />{visible.length ? <div className="project-file-list">{visible.map(file => <article className="project-file-card" key={file.id}><div className={`project-file-symbol${file.kind === "deliverable" ? " deliverable" : ""}`}><Icon name={file.contentType.startsWith("image/") ? "image" : file.contentType.startsWith("video/") ? "image" : "layers"} size={27} /></div><div className="project-file-content"><div className="project-file-title"><h3>{file.name}</h3>{file.internal ? <span className="project-label"><Icon name="lock" size={12} />Private</span> : null}</div><p>{fileSize(file.size)} <span>·</span> {dateLabel(file.createdAt)} <span>·</span> {file.kind === "deliverable" ? "Deliverable" : "Project material"}</p>{file.kind === "deliverable" ? <div className="project-review-state"><span className={`project-label ${file.reviewStatus === "approved" ? "green" : file.reviewStatus === "changes_requested" ? "coral" : "lavender"}`}><Icon name={file.reviewStatus === "approved" ? "check" : "checklist"} size={13} />{file.reviewStatus === "approved" ? "Approved" : file.reviewStatus === "changes_requested" ? "Changes requested" : "Ready for review"}</span>{file.reviewNote ? <p className="project-review-note">{file.reviewNote}</p> : null}</div> : null}<div className="project-file-actions"><button className="portal-button secondary small" disabled={busy === file.id} onClick={() => void download(file)}><Icon name="download" size={15} />{busy === file.id ? "Opening…" : "Open / download"}</button>{file.kind === "deliverable" && !file.internal && !archived && !context.isOwner ? <>{file.reviewStatus !== "approved" ? <button className="project-text-button" onClick={() => setReview({ file, status: "approved" })}><Icon name="check" size={15} />Approve</button> : null}<button className="project-text-button" onClick={() => setReview({ file, status: "changes_requested" })}>Request changes</button></> : null}{!archived && (context.isOwner || file.uploaderId === context.user.id) ? <button className="portal-icon-button" onClick={() => setDeleting(file)} title="Remove file" aria-label={`Remove ${file.name}`}><Icon name="trash" size={16} /></button> : null}</div></div></article>)}</div> : <EmptyState icon="layers" title={filter !== "all" ? "No files in this view yet" : "A home for everything we’re making."} action={!archived ? <button className="portal-button secondary" onClick={() => setUpload(true)}>Upload your first file</button> : undefined}>{filter !== "all" ? "Choose another filter or upload a file to get started." : "Share project materials, photos, and videos here. Deliverables will appear with options to approve or request changes."}</EmptyState>}
    {upload ? <UploadDialog projectId={projectId} isOwner={context.isOwner} onClose={() => setUpload(false)} onUploaded={message => { setUpload(false); changed(message); }} /> : null}
    {review ? <Modal title={review.status === "approved" ? "Approve this deliverable?" : "What would you like to change?"} onClose={() => setReview(null)}><ActionForm submitLabel={review.status === "approved" ? "Approve deliverable" : "Send change request"} onCancel={() => setReview(null)} onDone={() => { setReview(null); changed("Your review has been saved to the project."); }} onSubmit={async form => { await projectRequest(`uploads/${review.file.id}`, "PATCH", { action: "review", reviewStatus: review.status, reviewNote: form.get("reviewNote") }); }}><p className="project-confirm-copy"><strong>{review.file.name}</strong></p><label>{review.status === "approved" ? "Review note (optional)" : "Requested changes"}<textarea autoFocus name="reviewNote" rows={5} required={review.status === "changes_requested"} minLength={review.status === "changes_requested" ? 3 : undefined} maxLength={4000} placeholder={review.status === "approved" ? "Anything you’d like us to know?" : "Describe the changes you need so we can keep the next version moving."} /></label><p className="project-field-help">Your review is shared with everyone approved for this project.</p></ActionForm></Modal> : null}
    {deleting ? <ConfirmDialog title="Remove this file?" actionLabel="Remove file" onClose={() => setDeleting(null)} onDone={() => { setDeleting(null); changed("File removed."); }} action={async () => { await projectRequest(`uploads/${deleting.id}`, "DELETE", {}); }}><strong>{deleting.name}</strong> will be removed from this project. Download a copy first if you need to keep it.</ConfirmDialog> : null}
  </>;
}

function UploadDialog({ projectId, isOwner, onClose, onUploaded }: { projectId: string; isOwner: boolean; onClose: () => void; onUploaded: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [selected, setSelected] = useState<File[]>([]);
  const [kind, setKind] = useState("file");
  const [internal, setInternal] = useState(false);
  const attempts = useRef(new Map<File, { upload: ProjectUpload; stage: "prepared" | "uploaded" | "complete" }>());
  const completedCount = useRef(0);
  const staged = selected.some(file => attempts.current.has(file));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setError("");
    if (!selected.length) { setError("Choose at least one file."); return; }
    if (selected.length > 10) { setError("Upload up to 10 files at a time."); return; }
    const prepared = selected.map(file => ({ file, contentType: file.type || extensions[file.name.split(".").pop()?.toLowerCase() || ""] || "" }));
    const invalid = prepared.find(item => item.file.size === 0 || item.file.size > PROJECT_FILE_MAX_BYTES || !(PROJECT_FILE_TYPES as readonly string[]).includes(item.contentType));
    if (invalid) { setError(`${invalid.file.name}: choose a supported, nonempty file up to 50 MB.`); return; }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) { setError("File uploads are temporarily unavailable. Please try again later."); return; }
    setBusy(true); let completed = 0;
    for (const item of prepared) {
      try {
        setProgress(`Uploading ${completed + 1} of ${prepared.length}: ${item.file.name}`);
        let attempt = attempts.current.get(item.file);
        if (!attempt) {
          const upload = await projectRequest<ProjectUpload>("uploads", "POST", { projectId, name: item.file.name, contentType: item.contentType, size: item.file.size, internal: isOwner && kind !== "deliverable" && internal, kind: isOwner ? kind : "file" });
          attempt = { upload, stage: "prepared" }; attempts.current.set(item.file, attempt);
        }
        if (attempt.stage === "prepared") {
          const result = await supabase.storage.from("hub-projects").uploadToSignedUrl(attempt.upload.path, attempt.upload.token, item.file, { contentType: item.contentType });
          if (result.error) {
            // A previous upload may have succeeded before its response was lost.
            // Complete verifies the stored object instead of deleting or duplicating it.
            try { await projectRequest(`uploads/${attempt.upload.id}`, "PATCH", { action: "complete" }); attempt.stage = "complete"; }
            catch { throw new Error("The upload didn’t finish. Check your connection and retry to continue this file."); }
          } else attempt.stage = "uploaded";
        }
        if (attempt.stage === "uploaded") { await projectRequest(`uploads/${attempt.upload.id}`, "PATCH", { action: "complete" }); attempt.stage = "complete"; }
        completed += 1; completedCount.current += 1;
      } catch (reason) {
        setSelected(prepared.slice(completed).map(item => item.file));
        setError(`${completedCount.current ? `${completedCount.current} ${completedCount.current === 1 ? "file was" : "files were"} uploaded. ` : ""}${reason instanceof Error ? reason.message : "This file could not be uploaded."}`);
        setBusy(false); setProgress(""); return;
      }
    }
    onUploaded(`${completedCount.current} ${completedCount.current === 1 ? "file" : "files"} uploaded to the project.`);
  }
  return <Modal title="Upload project files" onClose={() => { if (!busy) onClose(); }}><form className="project-form" onSubmit={submit}><fieldset disabled={busy}><label className="project-upload-picker"><Icon name="upload" size={27} /><strong>Choose your files</strong><span>Photos, videos, PDFs, documents, or ZIP files</span><input type="file" multiple accept={Object.keys(extensions).map(extension => `.${extension}`).join(",")} onChange={event => { setSelected(Array.from(event.target.files || [])); setError(""); }} /></label>{selected.length ? <ul className="project-selected-files">{selected.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span><small>{fileSize(file.size)}</small></li>)}</ul> : null}<p className="project-field-help">Up to 50 MB per file, 10 files at a time. Files are private to this project’s approved members.</p>{isOwner ? <><label>File type<select value={kind} disabled={staged} onChange={event => { setKind(event.target.value); if (event.target.value === "deliverable") setInternal(false); }}><option value="file">Project material</option><option value="deliverable">Deliverable for client review</option></select></label><label className="project-check"><input type="checkbox" checked={internal} disabled={kind === "deliverable" || staged} onChange={event => setInternal(event.target.checked)} />Keep these files private to me</label>{kind === "deliverable" ? <p className="project-field-help">Deliverables are shared with the client for approval or change requests.</p> : null}</> : null}</fieldset>{progress ? <p className="project-upload-progress" role="status"><span className="project-spinner" />{progress}</p> : null}<ErrorNotice message={error} /><div className="project-form-actions"><button className="portal-button secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="portal-button" type="submit" disabled={busy || !selected.length}>{busy ? "Uploading…" : staged ? "Retry upload" : "Upload files"}</button></div></form></Modal>;
}
