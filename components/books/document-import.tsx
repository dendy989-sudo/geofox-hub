"use client";

import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from "react";
import { entryMeta, wordCount, type Book, type Series } from "@/lib/books/model";
import {
  segmentImportText, splitImportFile, type ImportAnalysis, type ImportMode, type ImportSource, type ParsedImportDocument,
} from "@/lib/books/import-model";
import { applyImportPreview, buildImportPreview, type ImportPreview } from "@/lib/books/import-merge";
import { Icon } from "./icons";
import styles from "./document-import.module.css";

const acceptedFiles = ".txt,.md,.markdown,.docx,.pdf";
const supportedExtension = /\.(?:txt|md|markdown|docx|pdf)$/i;
const maxFiles = 30;
const maxFileBytes = 3.5 * 1024 * 1024;
const maxImportCharacters = 3_000_000;
const maxChapterCharacters = 500_000;
const maxAnalysisJobs = 120;
const analysisConcurrency = 2;
const importEndpoint = "/api/hub/books/import";

type QueuedFile = { id: string; file: File; mode: ImportMode; parsed?: ParsedImportDocument; error?: string };
type AnalysisJob = { id: string; source: ImportSource; text: string; part: number; parts: number };
type ChapterAction = "add" | "skip" | "replace";
type Stage = "files" | "reading" | "analyzing" | "incomplete" | "review" | "saving" | "done";
type Progress = { processed: number; total: number; label: string };
type PendingImport = { book: Book; revision: number };

class ImportError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function importRequest<T>(path: string, init: RequestInit) {
  const response = await fetch(`${importEndpoint}/${path}`, { cache: "no-store", ...init });
  const payload: { data?: T; error?: string } | null = await response.json().catch(() => null);
  if (!response.ok || !payload?.data) {
    const fallback = response.status === 413 ? "This document exceeds the upload size limit." : "The import service could not complete this request.";
    throw new ImportError(payload?.error || fallback, response.status);
  }
  return payload.data;
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

function fileKey(file: File) {
  return `${file.name}\0${file.size}\0${file.lastModified}`;
}

function fileSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MiB` : `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

function analysisJobs(sources: ImportSource[]): AnalysisJob[] {
  return sources.flatMap(source => {
    const segments = segmentImportText(source.body);
    return segments.map((text, index) => ({ id: `${source.id}-${index}`, source, text, part: index + 1, parts: segments.length }));
  });
}

function attachAnalysis(sources: ImportSource[], jobs: AnalysisJob[], analyses: Record<string, ImportAnalysis>) {
  const bySource = new Map<string, ImportAnalysis[]>();
  for (const job of jobs) {
    const analysis = analyses[job.id];
    if (!analysis) continue;
    const previous = bySource.get(job.source.id) ?? [];
    previous.push(analysis);
    bySource.set(job.source.id, previous);
  }
  return sources.map(source => ({ ...source, analysis: bySource.get(source.id) ?? [] }));
}

function chapterCanSave(body: string) {
  return body.length <= maxChapterCharacters;
}

function ImportReview({
  preview, chapterActions, approved, partialDrafts, onChapterChange, onApprove, onApproveAll,
}: {
  preview: ImportPreview;
  chapterActions: Record<string, ChapterAction>;
  approved: Set<string>;
  partialDrafts: Set<string>;
  onChapterChange: (id: string, action: ChapterAction) => void;
  onApprove: (id: string, selected: boolean) => void;
  onApproveAll: (selected: boolean) => void;
}) {
  const allowedEntries = preview.entries.filter(entry => entry.suggestedAction === "add" || entry.suggestedAction === "fill");
  const everyEntryApproved = allowedEntries.length > 0 && allowedEntries.every(entry => approved.has(entry.id));

  return <>
    {preview.warnings.length > 0 && <ul className={styles.warningList}>{preview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
    {preview.chapters.length > 0 && <section className={styles.reviewGroup} aria-label="Proposed chapters">
      <div className={styles.reviewHeading}><h4>Chapter drafts</h4><span className={styles.hint}>{preview.chapters.length} found</span></div>
      <ol className={styles.proposals}>{preview.chapters.map(chapter => <li className={styles.proposal} key={chapter.id}>
        <div className={styles.reviewHeading}><strong>{chapter.title}</strong><span className={styles.hint}>{wordCount(chapter.body).toLocaleString()} words</span></div>
        <div className={styles.hint}>{chapter.filename}</div>
        <label className={styles.fileMode}>
          <span>Import action</span>
          <select aria-label={`Import action for ${chapter.title}`} value={chapterCanSave(chapter.body) ? chapterActions[chapter.id] ?? chapter.suggestedAction : "skip"}
            disabled={!chapterCanSave(chapter.body)}
            onChange={event => onChapterChange(chapter.id, event.target.value as ChapterAction)}>
            <option value="add">Add as a new chapter</option>
            <option value="skip">Skip chapter</option>
            {chapter.existingChapterId && !partialDrafts.has(chapter.id) && <option value="replace">Replace existing draft</option>}
          </select>
        </label>
        {chapterCanSave(chapter.body)
          ? chapter.reason && <p className={styles.hint}>{chapter.reason}</p>
          : <p className={styles.hint}>This draft exceeds the 500,000-character chapter limit. Split it into smaller chapters and import them separately.</p>}
        {partialDrafts.has(chapter.id) && <p className={styles.hint}>This file supplied partial text. Available text can be added as a new draft.</p>}
        <details className={styles.reviewDetails}>
          <summary>Review draft and details</summary>
          {chapter.summary && <p>{chapter.summary}</p>}
          <dl>{[
            ["Story date", chapter.date],
            ["Story time", chapter.time],
            ["Weather", chapter.weather],
            ["Point of view", chapter.pov],
            ["Location", chapter.location],
            ["Characters", chapter.characters.join(", ")],
          ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <blockquote>{chapter.body}</blockquote>
        </details>
        {chapterActions[chapter.id] === "replace" && chapter.existingChapterBody && <details className={styles.reviewDetails}>
          <summary>Review the saved draft being replaced</summary>
          <blockquote>{chapter.existingChapterBody}</blockquote>
        </details>}
      </li>)}</ol>
    </section>}
    {preview.entries.length > 0 && <section className={styles.reviewGroup} aria-label="Proposed story records">
      <div className={styles.reviewHeading}>
        <h4>Story records</h4>
        {allowedEntries.length > 0 && <button type="button" className={styles.textButton} onClick={() => onApproveAll(!everyEntryApproved)}>
          {everyEntryApproved ? "Clear selections" : "Select all proposals"}
        </button>}
      </div>
      <ul className={styles.proposals}>{preview.entries.map(entry => {
        const canApprove = entry.suggestedAction === "add" || entry.suggestedAction === "fill";
        return <li key={entry.id} className={styles.proposal}>
          {canApprove ? <label className={styles.choice}>
            <input type="checkbox" checked={approved.has(entry.id)} onChange={event => onApprove(entry.id, event.target.checked)}/>
            <span><strong>{entry.title}</strong><small>{entry.chapterTitle} · {entry.filename}</small></span>
          </label> : <div><strong>{entry.title}</strong><div className={styles.hint}>{entry.chapterTitle} · {entry.filename}</div></div>}
          <div className={styles.entryMeta}>
            <span>{entryMeta[entry.kind].singular}</span>
            <span>{entry.suggestedAction === "add" ? "New record" : entry.suggestedAction === "fill"
              ? "Fill empty fields" : entry.suggestedAction === "link" ? "Shared series record" : "Already recorded"}</span>
          </div>
          {entry.summary && <p>{entry.summary}</p>}
          {entry.reason && <p className={styles.hint}>{entry.reason}</p>}
          {(entry.evidence || Object.keys(entry.fields).length > 0) && <details className={styles.reviewDetails}>
            <summary>Fields and source excerpt</summary>
            {Object.keys(entry.fields).length > 0 && <dl>{Object.entries(entry.fields).map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}</dl>}
            {entry.sources.map((source, index) => source.evidence && <div key={index}>
              <p>{source.chapterTitle} · {source.filename}</p>
              <blockquote>{source.evidence}</blockquote>
            </div>)}
          </details>}
        </li>;
      })}</ul>
    </section>}
    {preview.chapters.length === 0 && preview.entries.length === 0 && <p className={styles.noResults}>There are no importable drafts or story records in this selection.</p>}
  </>;
}

export function DocumentImport({
  book, series, onSave, onApply,
}: {
  book: Book;
  series: Series | null;
  onSave: () => Promise<number | null>;
  onApply: (next: Book, revision: number) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const applying = useRef(false);
  const pendingImport = useRef<PendingImport | null>(null);
  const currentBook = useRef({ book, series });
  const reviewBook = useRef({ book, series });
  const headingId = useId();
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [stage, setStage] = useState<Stage>("files");
  const [dragging, setDragging] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [sources, setSources] = useState<ImportSource[]>([]);
  const [analyses, setAnalyses] = useState<Record<string, ImportAnalysis>>({});
  const [partialDrafts, setPartialDrafts] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [reviewRevision, setReviewRevision] = useState<number | null>(null);
  const [progress, setProgress] = useState<Progress>({ processed: 0, total: 0, label: "" });
  const [chapterActions, setChapterActions] = useState<Record<string, ChapterAction>>({});
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [completed, setCompleted] = useState("");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const reviewRef = useRef<HTMLDivElement>(null);

  useEffect(() => { currentBook.current = { book, series }; }, [book, series]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (stage === "review") reviewRef.current?.focus();
  }, [stage]);

  const busy = stage === "reading" || stage === "analyzing" || stage === "saving";
  const jobs = useMemo(() => analysisJobs(sources), [sources]);
  const fileWarnings = files.flatMap(item => (item.parsed?.warnings ?? []).map(warning => `${item.file.name} · ${warning}`));

  function addFiles(added: FileList) {
    if (busy || stage !== "files") return;
    const keys = new Set(files.map(item => fileKey(item.file)));
    const next: QueuedFile[] = [];
    const notices: string[] = [];
    for (const file of Array.from(added)) {
      if (!supportedExtension.test(file.name)) {
        notices.push(`${file.name}: choose TXT, MD, DOCX, or PDF.`);
      } else if (!file.size || file.size > maxFileBytes) {
        notices.push(`${file.name}: choose a nonempty file up to 3.5 MiB.`);
      } else if (keys.has(fileKey(file))) {
        notices.push(`${file.name} is already on the list.`);
      } else if (files.length + next.length >= maxFiles) {
        notices.push(`Import up to ${maxFiles} documents at a time.`);
        break;
      } else {
        keys.add(fileKey(file));
        next.push({ id: crypto.randomUUID(), file, mode: "chapters" });
      }
    }
    setError(notices.join(" "));
    if (next.length > 0) setFiles(current => [...current, ...next]);
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  }

  function moveFile(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    [next[index], next[target]] = [next[target], next[index]];
    setFiles(next);
  }

  function resetReview() {
    pendingImport.current = null;
    setSources([]);
    setAnalyses({});
    setPartialDrafts(new Set());
    setPreview(null);
    setReviewRevision(null);
    setChapterActions({});
    setApproved(new Set());
    setReplaceConfirmed(false);
    setError("");
    setStage("files");
  }

  function close() {
    if (applying.current) return;
    request.current?.abort();
    request.current = null;
    setDragging(false);
    if (stage === "done") {
      setFiles([]);
      setConsent(false);
      setCompleted("");
      resetReview();
    } else if (stage === "reading") {
      setStage("files");
    } else if (stage === "analyzing") {
      setStage("incomplete");
    }
    dialog.current?.close();
  }

  function openReview(nextSources: ImportSource[], results: Record<string, ImportAnalysis>, revision: number) {
    const snapshot = currentBook.current;
    const nextPreview = buildImportPreview(snapshot.book, snapshot.series, attachAnalysis(nextSources, analysisJobs(nextSources), results));
    pendingImport.current = null;
    reviewBook.current = snapshot;
    setReviewRevision(revision);
    setPreview(nextPreview);
    setChapterActions({});
    setReplaceConfirmed(false);
    setApproved(new Set(nextPreview.entries.filter(entry => entry.suggestedAction === "add" || entry.suggestedAction === "fill").map(entry => entry.id)));
    setError("");
    setStage("review");
  }

  async function analyze(
    nextSources: ImportSource[], initial: Record<string, ImportAnalysis>, revision: number, controller: AbortController,
  ) {
    const allJobs = analysisJobs(nextSources);
    const allowedJobs = allJobs.slice(0, maxAnalysisJobs);
    const pendingJobs = allowedJobs.filter(item => !initial[item.id]);
    const next: Record<string, ImportAnalysis> = { ...initial };
    let lastError = "";
    let processed = allowedJobs.length - pendingJobs.length;
    setStage("analyzing");
    setProgress({ processed, total: allowedJobs.length, label: "Preparing story analysis…" });
    try {
      for (let index = 0; index < pendingJobs.length; index += analysisConcurrency) {
        const batch = pendingJobs.slice(index, index + analysisConcurrency);
        setProgress({ processed, total: allowedJobs.length, label: `Analyzing ${batch[0].source.title}…` });
        const results = await Promise.allSettled(batch.map(job => importRequest<ImportAnalysis>("analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bookId: book.id, revision, consent: true, title: job.source.title,
            mode: job.source.mode, text: job.text, part: job.part, parts: job.parts,
          }),
          signal: controller.signal,
        })));
        if (controller.signal.aborted) return;
        let stop = false;
        for (const [offset, result] of results.entries()) {
          if (result.status === "fulfilled") next[batch[offset].id] = result.value;
          else {
            lastError = errorMessage(result.reason, "A passage could not be analyzed.");
            if (result.reason instanceof ImportError && [401, 403, 409, 429, 503].includes(result.reason.status)) stop = true;
          }
          processed += 1;
        }
        setAnalyses({ ...next });
        if (stop) break;
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      lastError = errorMessage(cause, "Story analysis could not start.");
    }
    if (Object.keys(next).length < allJobs.length) {
      const limit = `Inkfox can analyze up to ${maxAnalysisJobs} passages per import. Additional chapter drafts are available for review.`;
      setError(lastError || (allJobs.length > maxAnalysisJobs ? limit : "Some passages still need analysis."));
      setStage("incomplete");
    } else {
      openReview(nextSources, next, revision);
    }
  }

  async function prepare() {
    if (request.current || files.length === 0) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setStage("reading");
    setProgress({ processed: 0, total: files.length, label: "Reading documents…" });
    const parsedFiles = [...files];
    let totalCharacters = parsedFiles.reduce((total, item) => total + (item.parsed?.text.length ?? 0), 0);

    try {
      for (const [index, item] of parsedFiles.entries()) {
        if (item.parsed) continue;
        setProgress({ processed: index, total: files.length, label: `Reading ${item.file.name}…` });
        try {
          const parsed = await importRequest<ParsedImportDocument>("parse", {
            method: "POST",
            headers: { "Content-Type": item.file.type || "application/octet-stream", "x-inkfox-filename": encodeURIComponent(item.file.name) },
            body: item.file,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (totalCharacters + parsed.text.length > maxImportCharacters) {
            throw new Error("This group exceeds the 3 million character limit. Remove this document and import it in a separate group.");
          }
          totalCharacters += parsed.text.length;
          parsedFiles[index] = { ...item, parsed, error: undefined };
        } catch (cause) {
          if (controller.signal.aborted) return;
          parsedFiles[index] = { ...item, error: errorMessage(cause, "This document could not be read.") };
        }
        setFiles([...parsedFiles]);
      }
      if (controller.signal.aborted) return;
      if (parsedFiles.some(item => !item.parsed)) {
        setError("Retry the unread documents or remove them from this import.");
        setStage("files");
        return;
      }
      const partial = new Set<string>();
      const nextSources = parsedFiles.flatMap(item => {
        if (!item.parsed) return [];
        const split = splitImportFile(item.parsed, item.mode);
        if (item.parsed.warnings?.length) for (const source of split) partial.add(source.id);
        return split;
      });
      if (!nextSources.length) {
        setError("No readable text was found in these documents.");
        setStage("files");
        return;
      }
      const revision = await onSave();
      if (controller.signal.aborted) return;
      if (revision === null) throw new Error("Save your current book before opening this import review.");
      setReviewRevision(revision);
      setSources(nextSources);
      setAnalyses({});
      setPartialDrafts(partial);
      if (consent) await analyze(nextSources, {}, revision, controller);
      else openReview(nextSources, {}, revision);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(errorMessage(cause, "These documents could not be prepared for import."));
      setStage("files");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  async function retryAnalysis() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setStage("analyzing");
    setProgress({ processed: Object.keys(analyses).length, total: Math.min(jobs.length, maxAnalysisJobs), label: "Preparing story analysis…" });
    try {
      const revision = await onSave();
      if (controller.signal.aborted) return;
      if (revision === null) throw new Error("Save your current book before retrying story analysis.");
      const currentAnalyses = revision === reviewRevision ? analyses : {};
      setReviewRevision(revision);
      setAnalyses(currentAnalyses);
      await analyze(sources, currentAnalyses, revision, controller);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(errorMessage(cause, "Story analysis could not restart."));
      setStage("incomplete");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const selectedChapters = preview?.chapters.filter(chapter => chapterCanSave(chapter.body) && (chapterActions[chapter.id] ?? chapter.suggestedAction) !== "skip") ?? [];
  const eligibleEntries = preview?.entries.filter(entry => entry.suggestedAction === "add" || entry.suggestedAction === "fill") ?? [];
  const selectedEntries = eligibleEntries.filter(entry => approved.has(entry.id));
  const replacesDraft = selectedChapters.some(chapter => chapterActions[chapter.id] === "replace");
  const counts = [
    selectedChapters.length ? `${selectedChapters.length} ${selectedChapters.length === 1 ? "chapter" : "chapters"}` : "",
    selectedEntries.length ? `${selectedEntries.length} ${selectedEntries.length === 1 ? "story record" : "story records"}` : "",
  ].filter(Boolean).join(" and ");

  async function saveImport() {
    if (!preview || reviewRevision === null || applying.current || !counts || (replacesDraft && !replaceConfirmed)) return;
    applying.current = true;
    setStage("saving");
    setError("");
    try {
      if (!pendingImport.current) {
        const actions = { ...chapterActions };
        for (const chapter of preview.chapters) {
          if (!chapterCanSave(chapter.body) || (partialDrafts.has(chapter.id) && actions[chapter.id] === "replace")) actions[chapter.id] = "skip";
        }
        const snapshot = reviewBook.current;
        const next = applyImportPreview(snapshot.book, snapshot.series, preview, {
          chapterActions: actions, excludedEntryIds: eligibleEntries.filter(entry => !approved.has(entry.id)).map(entry => entry.id),
        });
        pendingImport.current = { book: { ...next, updatedAt: new Date().toISOString() }, revision: reviewRevision };
      }
      await onApply(pendingImport.current.book, pendingImport.current.revision);
      pendingImport.current = null;
      setCompleted(counts);
      setStage("done");
    } catch (cause) {
      setError(errorMessage(cause, "Could not save the selected material. Try again."));
      setStage("review");
    } finally {
      applying.current = false;
    }
  }

  return <>
    <button type="button" className={styles.secondary} onClick={() => dialog.current?.showModal()}><Icon name="file"/> Import documents</button>
    <dialog className={styles.dialog} ref={dialog} aria-labelledby={headingId} onCancel={event => { event.preventDefault(); close(); }}>
      <div className={styles.importer}>
        <header className={styles.modalHeader}>
          <div className={styles.intro}>
            <h3 id={headingId}>Import documents</h3>
            <p>Bring chapter drafts and reference material into {book.title || "this book"}.</p>
          </div>
          <button type="button" className={styles.iconButton} onClick={close} disabled={stage === "saving"} aria-label="Close import"><Icon name="close"/></button>
        </header>

        {stage === "files" && <>
          <input ref={picker} type="file" accept={acceptedFiles} multiple hidden onChange={event => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = "";
          }}/>
          <div className={styles.dropZone} data-dragging={dragging}
            onDragOver={event => {
              if (event.dataTransfer.types.includes("Files")) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                setDragging(true);
              }
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
            }} onDrop={drop}>
            <button type="button" className={styles.secondary} onClick={() => picker.current?.click()}><Icon name="plus"/> Choose documents</button>
            <p className={styles.hint}>Or drag them here. TXT, MD, DOCX, or text-based PDF · up to 3.5 MiB each.</p>
          </div>
          {files.length > 0 && <>
            <p className={styles.hint}>Use the arrows to set the order of chapter drafts.</p>
            <ol className={styles.files} aria-label="Documents in import order">{files.map((item, index) => <li key={item.id} className={styles.file}>
              <div className={styles.fileName}><Icon name="file"/>
                <span><strong>{item.file.name}</strong><small>{fileSize(item.file.size)}{item.parsed ? " · Ready" : ""}</small></span>
                <button type="button" className={styles.iconButton} aria-label={`Remove ${item.file.name}`} onClick={() => setFiles(current => current.filter(candidate => candidate.id !== item.id))}><Icon name="close"/></button>
              </div>
              <div className={styles.fileActions}>
                <label className={styles.fileMode}><span>Use as</span>
                  <select aria-label={`Import mode for ${item.file.name}`} value={item.mode} onChange={event => setFiles(current => current.map(candidate =>
                    candidate.id === item.id ? { ...candidate, mode: event.target.value as ImportMode } : candidate))}>
                    <option value="chapters">Auto-detect chapters</option>
                    <option value="reference">Reference only</option>
                  </select>
                </label>
                <div className={styles.fileOrder}>
                  <button type="button" className={styles.iconButton} aria-label={`Move ${item.file.name} up`} onClick={() => moveFile(index, -1)} disabled={index === 0}><Icon name="up"/></button>
                  <button type="button" className={styles.iconButton} aria-label={`Move ${item.file.name} down`} onClick={() => moveFile(index, 1)} disabled={index === files.length - 1}><Icon name="down"/></button>
                </div>
              </div>
              {item.error && <p className={styles.error}>{item.error}</p>}
            </li>)}</ol>
            <label className={styles.consent}>
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/>
              <span><strong>Analyze with AI.</strong> Send document text and relevant saved story canon to Vercel AI Gateway for chapter summaries and story record proposals.</span>
            </label>
            {!consent && files.some(item => item.mode === "reference") && <p className={styles.hint}>Reference-only files use AI to propose story records.</p>}
            <button type="button" className={styles.primary} onClick={() => void prepare()}>
              <Icon name="arrow"/>{files.some(item => item.error) ? "Retry reading documents" : consent ? "Read and analyze documents" : "Review chapter drafts"}
            </button>
          </>}
        </>}

        {(stage === "reading" || stage === "analyzing") && <div className={styles.progress} role="status">
          <strong>{progress.label}</strong>
          {progress.total > 0 && <>
            <progress value={progress.processed} max={progress.total} aria-label={stage === "reading" ? "Documents read" : "Passages analyzed"}/>
            <span>{progress.processed} of {progress.total} {stage === "reading" ? "documents" : "passages"}</span>
          </>}
        </div>}

        {stage === "incomplete" && <>
          <p className={styles.hint}>{Object.keys(analyses).length} of {jobs.length} passages analyzed. Chapter drafts are available to review.</p>
          <div className={styles.footerActions}>
            {Object.keys(analyses).length < Math.min(jobs.length, maxAnalysisJobs) &&
              <button type="button" className={styles.secondary} onClick={() => void retryAnalysis()}>Retry analysis</button>}
            <button type="button" className={styles.secondary} disabled={reviewRevision === null} onClick={() => {
              if (reviewRevision !== null) openReview(sources, analyses, reviewRevision);
            }}>{Object.keys(analyses).length ? "Review available results" : "Review drafts only"}</button>
          </div>
        </>}

        {fileWarnings.length > 0 && stage !== "done" && <ul className={styles.warningList} aria-label="Document reading warnings">
          {fileWarnings.map((warning, index) => <li key={index}>{warning}</li>)}
        </ul>}

        {preview && (stage === "review" || stage === "saving") && <>
          <div className={styles.reviewIntro} ref={reviewRef} tabIndex={-1}>
            <h4>Review your import</h4>
            <p className={styles.hint}>Choose the drafts and story records to save. New chapters follow the order shown below.</p>
            {consent && Object.keys(analyses).length < jobs.length &&
              <p className={styles.hint}>Analysis covered {Object.keys(analyses).length} of {jobs.length} passages.</p>}
          </div>
          <fieldset className={styles.reviewFields} disabled={stage === "saving"}>
            <ImportReview preview={preview} chapterActions={chapterActions} approved={approved} partialDrafts={partialDrafts}
              onChapterChange={(id, action) => {
                pendingImport.current = null;
                setChapterActions(current => ({ ...current, [id]: action }));
                setReplaceConfirmed(false);
              }}
              onApprove={(id, selected) => {
                pendingImport.current = null;
                setApproved(current => {
                  const next = new Set(current);
                  if (selected) next.add(id);
                  else next.delete(id);
                  return next;
                });
              }}
              onApproveAll={selected => {
                pendingImport.current = null;
                setApproved(new Set(selected ? eligibleEntries.map(entry => entry.id) : []));
              }}/>
          </fieldset>
          <div className={styles.reviewFooter}>
            {replacesDraft && <label className={styles.consent}>
              <input type="checkbox" checked={replaceConfirmed} disabled={stage === "saving"} onChange={event => setReplaceConfirmed(event.target.checked)}/>
              <span>Replace the selected saved draft text with the imported chapter text.</span>
            </label>}
            {error && <p className={styles.error} role="alert">{error}</p>}
            <button type="button" className={styles.primary} onClick={() => void saveImport()} disabled={stage === "saving" || !counts || (replacesDraft && !replaceConfirmed)}>
              <Icon name="check"/>{stage === "saving" ? "Saving import…" : counts ? `Save ${counts}` : "Save selected material"}
            </button>
            <button type="button" className={styles.textButton} onClick={resetReview} disabled={stage === "saving"}><Icon name="back"/> Back to files</button>
          </div>
        </>}

        {error && !preview && <p className={styles.error} role="alert">{error}</p>}

        {stage === "done" && <>
          <p className={styles.message} role="status"><Icon name="check"/> Saved {completed} to {book.title || "your book"}.</p>
          <button type="button" className={styles.primary} onClick={close}>Done</button>
        </>}
      </div>
    </dialog>
  </>;
}
