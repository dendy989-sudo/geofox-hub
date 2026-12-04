"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import type { AssistantMode as Mode, AssistantReply as Reply, AssistantScope as Scope, AssistantSource as WritingSource } from "@/lib/books/assistant-context";
import { entryMeta, type BoardImage, type Book, type Note, type Series } from "@/lib/books/model";
import { DocumentImport } from "./document-import";
import styles from "./writing-tools.module.css";

type ToolPanel = "notes" | "vision" | "assistant";

type Turn = { question: string; answer: Reply };
type IconName = "note" | "image" | "spark" | "plus" | "arrow" | "upload" | "trash" | "expand" | "send" | "check" | "clock";

const presets: { label: string; mode: Mode; question: string }[] = [
  { label: "Check continuity", mode: "continuity", question: "Flag continuity issues in the selected scope. Prioritize conflicting dates, travel time, changes in setting or weather, and details about characters or objects. Cite the evidence for each possible issue." },
  { label: "Edit this chapter", mode: "editor", question: "Give this chapter a constructive editorial pass. Point out clarity, pacing, voice, and character problems, and suggest specific revisions grounded in the manuscript." },
  { label: "Trace a character arc", mode: "coach", question: "Help me trace a character's emotional arc. Ask which character if I haven't named one, then connect their choices, feelings, relationships, and change to specific scenes." },
  { label: "Unstick a scene", mode: "draft", question: "Suggest a few ways to continue the current scene that fit the character's emotional state, current stakes, and setting. If you need a scene or a direction, ask me which one." },
];

const modes: { value: Mode; label: string }[] = [
  { value: "coach", label: "Writing coach" },
  { value: "editor", label: "Editor" },
  { value: "continuity", label: "Continuity" },
  { value: "draft", label: "Drafting" },
];
const acceptedImageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const maxImageBytes = 3 * 1024 * 1024;

function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  const shapes: Record<IconName, ReactNode> = {
    note: <><path d="M6 3.5h9l3.5 3.7v13.3H6z"/><path d="M14.5 3.5v4H18M9 11.5h6.5M9 15h6.5"/></>,
    image: <><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="m4 17 4.5-4.5 3 3 4.5-5 4.5 5"/><circle cx="8.5" cy="8.5" r="1"/></>,
    spark: <><path d="M12 2.8 14.3 9.7 21.2 12l-6.9 2.3-2.3 6.9-2.3-6.9L2.8 12l6.9-2.3L12 2.8Z"/><path d="M19 3v4M17 5h4"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    arrow: <path d="M5 12h13m-5-5 5 5-5 5"/>,
    upload: <><path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13m-8 4v5m4-5v5"/></>,
    expand: <path d="M13 4h7v7m0-7-6 6M11 20H4v-7m0 7 6-6"/>,
    send: <path d="m3 11 17-7-6.8 17L11 13l-8-2Zm8 2 5-5"/>,
    check: <path d="m5 12 4.5 4.5L19 7"/>,
    clock: <><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></>,
  };

  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {shapes[name]}
    </svg>
  );
}

function PanelIntro({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <div className={styles.intro}>
      <span className={styles.introIcon}><Icon name={icon} size={20}/></span>
      <div><h3>{title}</h3><p>{children}</p></div>
    </div>
  );
}

function Notes({ book, sourceId, onBookChange }: { book: Book; sourceId?: string; onBookChange: (book: Book) => void }) {
  const [activeId, setActiveId] = useState(book.notes[0]?.id);
  const active = book.notes.find((note) => note.id === activeId);

  useEffect(() => {
    if (sourceId) setActiveId(sourceId);
  }, [sourceId]);

  function addNote() {
    if (book.notes.length >= 1000) return;
    const note: Note = { id: crypto.randomUUID(), title: "", body: "" };
    onBookChange({ ...book, notes: [note, ...book.notes] });
    setActiveId(note.id);
  }

  function editNote(changes: Partial<Pick<Note, "title" | "body">>) {
    onBookChange({ ...book, notes: book.notes.map((note) => note.id === activeId ? { ...note, ...changes } : note) });
  }

  function removeNote(note: Note) {
    if (!window.confirm(`Delete "${note.title || "Untitled note"}"?`)) return;
    const notes = book.notes.filter((item) => item.id !== note.id);
    onBookChange({ ...book, notes });
    setActiveId(notes[0]?.id);
  }

  return (
    <section className={styles.panel} aria-label="Book notes">
      <PanelIntro icon="note" title="Keep an idea close">Capture questions, scraps of dialogue, and ideas while you write.</PanelIntro>
      <button className={styles.secondary} type="button" onClick={addNote} disabled={book.notes.length >= 1000}>
        <Icon name="plus"/> Add note
      </button>
      {book.notes.length ? (
        <div className={styles.notesList} aria-label="Saved notes">
          {book.notes.map((note) => (
            <button key={note.id} className={styles.noteCard} aria-pressed={note.id === activeId} type="button" onClick={() => setActiveId(note.id)}>
              <Icon name="note" size={16}/>
              <span><strong>{note.title || "Untitled note"}</strong>{note.body && <small>{note.body}</small>}</span>
              <Icon name="arrow" size={15}/>
            </button>
          ))}
        </div>
      ) : <p className={styles.empty}>Add a note to pin the first idea to this book.</p>}
      {active && (
        <div className={styles.editor} key={active.id}>
          <label className={styles.field}>
            <span>Note title</span>
            <input type="text" value={active.title} maxLength={180} placeholder="Untitled note" onChange={(event) => editNote({ title: event.target.value })}/>
          </label>
          <label className={styles.field}>
            <span>Note</span>
            <textarea rows={8} value={active.body} maxLength={32_000} placeholder="What do you want to remember?" onChange={(event) => editNote({ body: event.target.value })}/>
          </label>
          <button className={styles.remove} type="button" onClick={() => removeNote(active)}><Icon name="trash" size={15}/> Delete note</button>
        </div>
      )}
    </section>
  );
}

async function uploadBody(file: File) {
  if (file.size <= maxImageBytes) return file;
  if (file.type === "image/gif" || file.size > 25 * 1024 * 1024) {
    throw new Error("Choose a GIF up to 3 MiB or a still image up to 25 MiB.");
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("This image could not be opened. Choose a smaller copy.");
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1900 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This image could not be resized. Choose a smaller copy.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const resized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", .83));
    if (!resized || resized.size > maxImageBytes) throw new Error("This image could not be resized below 3 MiB. Choose a smaller copy.");
    return resized;
  } finally {
    bitmap.close();
  }
}

function VisionBoard({
  book, series, sourceId, onBookChange,
}: { book: Book; series: Series | null; sourceId?: string; onBookChange: (book: Book) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string>();
  const [previewId, setPreviewId] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDialogElement>(null);
  const latestBook = useRef(book);
  const latestUpdate = useRef(onBookChange);
  const uploadRequest = useRef<AbortController | null>(null);
  const previewImage = book.images.find((image) => image.id === previewId);

  useEffect(() => {
    latestBook.current = book;
    latestUpdate.current = onBookChange;
  }, [book, onBookChange]);

  useEffect(() => () => uploadRequest.current?.abort(), []);

  useEffect(() => {
    if (sourceId) setEditingId(sourceId);
  }, [sourceId]);

  useEffect(() => {
    const dialog = preview.current;
    if (previewImage && dialog && !dialog.open) dialog.showModal();
  }, [previewImage]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadRequest.current) return;
    setError("");
    if (!acceptedImageTypes.includes(file.type)) {
      setError("Choose a JPEG, PNG, WebP, or GIF image.");
      return;
    }
    const controller = new AbortController();
    uploadRequest.current = controller;
    setUploading(true);
    try {
      const body = await uploadBody(file);
      if (controller.signal.aborted) return;
      const response = await fetch("/api/hub/books/assets", {
        method: "POST", headers: { "Content-Type": body.type }, body, signal: controller.signal,
      });
      const result: { data?: { url: string }; error?: string } | null = await response.json().catch(() => null);
      if (!response.ok || !result?.data?.url) throw new Error(result?.error || "The image could not be uploaded.");
      const current = latestBook.current;
      const image: BoardImage = {
        id: crypto.randomUUID(),
        title: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 180) || "New reference",
        caption: "",
        url: result.data.url,
        entryId: null,
      };
      latestUpdate.current({ ...current, images: [image, ...current.images] });
      setEditingId(image.id);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The image could not be uploaded.");
    } finally {
      uploadRequest.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  }

  function editImage(id: string, changes: Partial<Pick<BoardImage, "title" | "caption" | "entryId">>) {
    onBookChange({ ...book, images: book.images.map((image) => image.id === id ? { ...image, ...changes } : image) });
  }

  function removeImage(image: BoardImage) {
    if (!window.confirm(`Remove "${image.title || "Untitled image"}" from this vision board?`)) return;
    onBookChange({ ...book, images: book.images.filter((item) => item.id !== image.id) });
    setEditingId(undefined);
  }

  const ownEntries = book.entries;
  const sharedEntries = series?.entries ?? [];
  const entries = [...ownEntries, ...sharedEntries];

  return (
    <section className={styles.panel} aria-label="Vision board">
      <PanelIntro icon="image" title="See your story">Keep faces, settings, and visual references beside your draft.</PanelIntro>
      <input type="file" ref={fileInput} accept={acceptedImageTypes.join(",")} onChange={upload} hidden/>
      <button className={styles.upload} type="button" onClick={() => fileInput.current?.click()} disabled={uploading || book.images.length >= 250}>
        <Icon name="upload" size={22}/>
        <span><strong>{uploading ? "Adding image…" : "Add an image"}</strong><small>JPEG, PNG, WebP, or GIF. Large stills resize automatically.</small></span>
      </button>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {book.images.length === 0 && <p className={styles.empty}>Your references will appear here as you add them.</p>}
      <div className={styles.board}>
        {book.images.map((image) => {
          const entry = entries.find((item) => item.id === image.entryId);
          const editing = editingId === image.id;
          return (
            <article key={image.id} className={styles.referenceCard}>
              <button type="button" className={styles.referenceImage} onClick={() => setPreviewId(image.id)} aria-label={`Enlarge ${image.title || "image"}`}>
                <Image src={image.url} alt="" fill sizes="(max-width: 520px) 100vw, 400px" unoptimized/>
                <span className={styles.expand}><Icon name="expand" size={16}/></span>
              </button>
              <div className={styles.referenceBody}>
                <div className={styles.referenceHeading}>
                  <strong>{image.title || "Untitled image"}</strong>
                  <button type="button" className={styles.textButton} aria-expanded={editing} onClick={() => setEditingId(editing ? undefined : image.id)}>
                    {editing ? "Done" : "Edit"}
                  </button>
                </div>
                {editing ? (
                  <div className={styles.referenceEditor}>
                    <label className={styles.field}><span>Image title</span><input value={image.title} maxLength={180} onChange={(event) => editImage(image.id, { title: event.target.value })}/></label>
                    <label className={styles.field}><span>Caption</span><textarea value={image.caption} maxLength={8000} rows={3} placeholder="What does this image establish?" onChange={(event) => editImage(image.id, { caption: event.target.value })}/></label>
                    <label className={styles.field}>
                      <span>Story entry</span>
                      <select aria-label="Story entry" value={entry?.id ?? ""} onChange={(event) => editImage(image.id, { entryId: event.target.value || null })}>
                        <option value="">No linked entry</option>
                        {ownEntries.length > 0 && <optgroup label="This book">{ownEntries.map((item) => <option key={item.id} value={item.id}>{item.title || entryMeta[item.kind].singular}</option>)}</optgroup>}
                        {sharedEntries.length > 0 && <optgroup label="Shared series canon">{sharedEntries.map((item) => <option key={item.id} value={item.id}>{item.title || entryMeta[item.kind].singular}</option>)}</optgroup>}
                      </select>
                    </label>
                    <button type="button" className={styles.remove} onClick={() => removeImage(image)}><Icon name="trash" size={15}/> Remove from board</button>
                  </div>
                ) : <>
                  {entry && <span className={styles.tag}>{entry.title || entryMeta[entry.kind].singular}</span>}
                  {image.caption && <p className={styles.caption}>{image.caption}</p>}
                </>}
              </div>
            </article>
          );
        })}
      </div>
      <dialog className={styles.dialog} ref={preview} onClose={() => setPreviewId(undefined)} aria-label="Image preview">
        {previewImage && <>
          <div className={styles.dialogTop}><strong>{previewImage.title || "Untitled image"}</strong><button className={styles.secondary} type="button" onClick={() => preview.current?.close()}>Close</button></div>
          <Image src={previewImage.url} alt={previewImage.title || "Visual reference"} width={960} height={720} unoptimized/>
          {previewImage.caption && <p className={styles.caption}>{previewImage.caption}</p>}
        </>}
      </dialog>
    </section>
  );
}

function formatReply(reply: Reply, onOpenSource: (source: WritingSource) => void) {
  const byRef = new Map(reply.sources.map((source) => [source.ref, source]));
  function inline(text: string) {
    return text.split(/(\*\*[^*]+\*\*|\[S\d+\])/g).map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
      const source = /^\[S\d+\]$/.test(part) ? byRef.get(part.slice(1, -1)) : undefined;
      return source ? <button key={index} className={styles.citation} type="button" title={source.title} onClick={() => onOpenSource(source)}>{source.ref}</button> : part;
    });
  }

  return reply.reply.trim().split(/\n{2,}/).map((block, index) => (
    <div key={index} className={styles.replyBlock}>
      {block.split("\n").map((line, lineIndex) => {
        const title = /^#{1,6}\s+(.+)$/.exec(line);
        if (title) return <h4 key={lineIndex}>{inline(title[1])}</h4>;
        const bullet = /^(?:[-*+]\s+|\d+\.\s+)(.+)$/.exec(line);
        if (bullet) return <div key={lineIndex} className={styles.replyBullet}>{inline(bullet[1])}</div>;
        return <p key={lineIndex}>{inline(line)}</p>;
      })}
    </div>
  ));
}

function Assistant({
  book, series, activeChapterId, onSave, onApplyImport, onOpenSource,
}: {
  book: Book;
  series: Series | null;
  activeChapterId?: string;
  onSave: () => Promise<number | null>;
  onApplyImport: (next: Book, revision: number) => Promise<void>;
  onOpenSource: (source: WritingSource) => void;
}) {
  const [scope, setScope] = useState<Scope>("book");
  const [mode, setMode] = useState<Mode>("coach");
  const [question, setQuestion] = useState("");
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState<{ answer: Reply; text: string }>();
  const [conversations, setConversations] = useState<Record<string, Turn[]>>({});
  const currentScope: Scope = series ? scope : "book";
  const thread = currentScope === "series" && series ? series.id : "book";
  const conversation = conversations[thread] ?? [];
  const questionField = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const latestSeriesId = useRef(series?.id);
  const chapter = book.chapters.find((item) => item.id === activeChapterId);

  useEffect(() => { latestSeriesId.current = series?.id; }, [series?.id]);
  useEffect(() => () => request.current?.abort(), []);

  async function copy(answer: Reply) {
    try {
      await navigator.clipboard.writeText(answer.reply);
      setCopyStatus({ answer, text: "Copied" });
    } catch {
      setCopyStatus({ answer, text: "Select and copy the reply" });
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || !consent || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setPending(prompt);
    try {
      const revision = await onSave();
      if (controller.signal.aborted) return;
      if (revision === null) throw new Error("Save your latest changes before asking the assistant.");
      if (currentScope === "series" && latestSeriesId.current !== series?.id) throw new Error("The book changed series. Check the context and send your question again.");
      const history = conversation.slice(-4).flatMap((turn) => [
        { role: "user", text: turn.question.slice(0, 3000) },
        { role: "assistant", text: turn.answer.reply.slice(0, 3000) },
      ]);
      const response = await fetch("/api/hub/books/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id, scope: currentScope, mode, question: prompt, chapterId: chapter?.id, history, consent: true, revision }),
        signal: controller.signal,
      });
      const result: { data?: Reply; error?: string } | null = await response.json().catch(() => null);
      if (!response.ok || !result?.data) throw new Error(result?.error || "The assistant could not complete your request.");
      const answer = result.data;
      setConversations((previous) => ({ ...previous, [thread]: [...(previous[thread] ?? []), { question: prompt, answer }].slice(-20) }));
      setQuestion("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The assistant could not complete your request.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending("");
    }
  }

  return (
    <section className={styles.panel} aria-label="Writing assistant">
      <PanelIntro icon="spark" title="Ask Inkfox">Find a story detail, work through a scene, or get another editorial perspective.</PanelIntro>
      <DocumentImport book={book} series={series} onSave={onSave} onApply={onApplyImport} />
      <form onSubmit={submit} className={styles.assistantForm}>
        <div className={styles.assistantControls}>
          <label className={styles.field}>
            <span>Context</span>
            <select aria-label="Context" value={currentScope} disabled={Boolean(pending)} onChange={(event) => { setScope(event.target.value === "series" ? "series" : "book"); setQuestion(""); setError(""); }}>
              <option value="book">This book</option>
              {series && <option value="series">Entire series</option>}
            </select>
          </label>
          <label className={styles.field}>
            <span>Mode</span>
            <select aria-label="Mode" value={mode} disabled={Boolean(pending)} onChange={(event) => setMode(event.target.value as Mode)}>
              {modes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        {chapter && <p className={styles.chapterContext}><Icon name="note" size={14}/> Active chapter: {chapter.title || "Untitled chapter"}</p>}
        {conversation.length === 0 && (
          <div className={styles.presets} aria-label="Suggested prompts">
            {presets.map((preset) => (
              <button key={preset.label} type="button" className={styles.prompt} disabled={Boolean(pending)} onClick={() => {
                setMode(preset.mode);
                setQuestion(preset.question);
                questionField.current?.focus();
              }}>{preset.label}<Icon name="arrow" size={14}/></button>
            ))}
          </div>
        )}
        {conversation.length > 0 && <div className={styles.chatHeader}><h4>Conversation</h4><button type="button" className={styles.textButton} disabled={Boolean(pending)} onClick={() => setConversations((previous) => ({ ...previous, [thread]: [] }))}>Clear chat</button></div>}
        <div className={styles.chat} aria-live="polite" aria-relevant="additions">
          {conversation.map((turn, index) => (
            <div className={styles.turn} key={index}>
              <p className={styles.question}>{turn.question}</p>
              <article className={styles.answer}>
                <div className={styles.answerHead}>
                  <div className={styles.answerName}><Icon name="spark" size={15}/> Inkfox</div>
                  <button type="button" className={styles.textButton} onClick={() => void copy(turn.answer)}>{copyStatus?.answer === turn.answer ? copyStatus.text : "Copy reply"}</button>
                </div>
                {formatReply(turn.answer, onOpenSource)}
                <p className={styles.coverage}>
                  <Icon name={turn.answer.coverage.strategy === "focused" ? "clock" : "check"} size={15}/>
                  {turn.answer.coverage.fullPassages === turn.answer.coverage.passages
                    ? `Reviewed all ${turn.answer.coverage.documents.toLocaleString()} saved records in scope.`
                    : `Reviewed ${turn.answer.coverage.fullPassages.toLocaleString()} of ${turn.answer.coverage.passages.toLocaleString()} passages.`}
                </p>
                {turn.answer.limitations.map((limitation, index) => <p className={styles.limit} key={index}>{limitation}</p>)}
                {turn.answer.sources.length > 0 && <details className={styles.sources}>
                  <summary>Story sources ({turn.answer.sources.length})</summary>
                  <ul>{turn.answer.sources.map((source) => <li key={source.ref}>
                    <button type="button" className={styles.source} onClick={() => onOpenSource(source)}>
                      <span className={styles.citation}>{source.ref}</span>
                      <span>{source.title || "Untitled source"}{source.bookTitle && <small>{source.bookTitle}</small>}</span><Icon name="arrow" size={14}/>
                    </button>
                  </li>)}</ul>
                </details>}
              </article>
            </div>
          ))}
          {pending && <p className={styles.pending} role="status"><Icon name="spark" size={17}/> Reading your story…</p>}
        </div>
        <label className={styles.field}>
          <span>{conversation.length ? "Ask a follow-up" : "Your question"}</span>
          <textarea rows={4} ref={questionField} maxLength={6000} value={question} onChange={(event) => setQuestion(event.target.value)} disabled={Boolean(pending)} placeholder="What would help you move this story forward?"/>
        </label>
        <label className={styles.consent}>
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={Boolean(pending)}/>
          <span>Send the selected saved manuscript, notes, and story details to Vercel AI Gateway for this conversation. Vision board captions can be included. Image files stay in Inkfox.</span>
        </label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.primary} disabled={Boolean(pending) || !question.trim() || !consent}>
          <Icon name="send"/> {pending ? "Waiting for Inkfox…" : "Ask assistant"}
        </button>
      </form>
    </section>
  );
}

export function WritingTools({
  panel, book, series, activeChapterId, sourceId, onBookChange, onSave, onApplyImport, onOpenSource,
}: {
  panel: ToolPanel;
  book: Book;
  series: Series | null;
  activeChapterId?: string;
  sourceId?: string;
  onBookChange: (book: Book) => void;
  onSave: () => Promise<number | null>;
  onApplyImport: (next: Book, revision: number) => Promise<void>;
  onOpenSource: (source: { id: string; bookId: string | null; kind: string }) => void;
}) {
  return (
    <>
      <div hidden={panel !== "notes"}><Notes book={book} sourceId={book.notes.some((note) => note.id === sourceId) ? sourceId : undefined} onBookChange={onBookChange}/></div>
      <div hidden={panel !== "vision"}><VisionBoard book={book} series={series} sourceId={book.images.some((image) => image.id === sourceId) ? sourceId : undefined} onBookChange={onBookChange}/></div>
      <div hidden={panel !== "assistant"}><Assistant book={book} series={series} activeChapterId={activeChapterId} onSave={onSave} onApplyImport={onApplyImport} onOpenSource={onOpenSource}/></div>
    </>
  );
}
