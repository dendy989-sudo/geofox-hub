"use client";

import { useMemo, useState } from "react";
import type { Book, Chapter, Note } from "@/lib/books/model";
import { sectionLabel, wordCount } from "@/lib/books/model";
import { appendRevisionNote, parseRevisionNotes, replaceRevisionSection, revisionItems, revisionStats, type RevisionSection } from "@/lib/books/revision-notes";
import { Icon } from "./icons";
import { chapterPageCount, useBookPageCounts } from "./book-preview";
import s from "./editorial.module.css";

export type ChapterMode = "write" | "plan" | "changes";
type ReviewFilter = "all" | "pending" | "reviewed" | "decisions";

const statusLabels = { outline: "Outline", draft: "Draft", revision: "In revision", finished: "Finished" } as const;

function excerpt(value: string, limit = 170) {
  const text = value.replace(/^•\s*/, "").replace(/\s+/g, " ").trim();
  return text.length > limit ? text.slice(0, limit).trimEnd() + "…" : text;
}

export function ReadableText({ value, empty = "No notes yet." }: { value: string; empty?: string }) {
  if (!value.trim()) return <p className={s.muted}>{empty}</p>;
  return <div className={s.prose}>{value.trim().split(/\r?\n[ \t]*\r?\n/).filter(Boolean).map((paragraph, i) => <p key={i}>{paragraph}</p>)}</div>;
}

function Status({ chapter }: { chapter: Chapter }) {
  return <span className={s.status} data-status={chapter.status}>{statusLabels[chapter.status]}</span>;
}

function Meter({ value, total }: { value: number; total: number }) {
  return <div className={s.meter} role="progressbar" aria-label="Reviewed revision topics" aria-valuemin={0} aria-valuemax={Math.max(total, 1)} aria-valuenow={value}><span style={{ width: (total ? Math.min(100, 100 * value / total) : 0) + "%" }} /></div>;
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className={s.search}><Icon name="search" /><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} /></label>;
}

export function ChapterPlanner({ book, onOpen, onAdd, initialFilter = "all" }: { book: Book; onOpen: (id: string, mode: ChapterMode) => void; onAdd: () => void; initialFilter?: "all" | "decisions" }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "written" | "outline" | "pending" | "decisions">(initialFilter);
  const pageCounts = useBookPageCounts();
  const rows = useMemo(() => {
    const locations = new Map(book.entries.filter(entry => entry.kind === "location").map(entry => [entry.id, entry.title]));
    return book.chapters.map((chapter, index) => ({
      chapter, label: sectionLabel(book.chapters, index), location: locations.get(chapter.locationId ?? "") ?? "",
      ...revisionStats(chapter.changes ?? "", chapter.reviewedChanges ?? []),
    }));
  }, [book.chapters, book.entries]);
  const decisions = useMemo(() => {
    const unique = new Map<string, { text: string; chapters: { id: string; label: string }[] }>();
    for (const row of rows) for (const item of row.decisions) {
      const key = item.replace(/\s+/g, " ").trim().toLocaleLowerCase();
      const current = unique.get(key) ?? { text: item, chapters: [] };
      if (!current.chapters.some(chapter => chapter.id === row.chapter.id)) current.chapters.push({ id: row.chapter.id, label: row.chapter.title || row.label });
      unique.set(key, current);
    }
    return [...unique.values()];
  }, [rows]);
  const written = rows.filter(row => row.chapter.body.trim()).length;
  const pending = rows.filter(row => row.notes > row.reviewed).length;
  const totalTopics = rows.reduce((total, row) => total + row.notes, 0);
  const reviewedTopics = rows.reduce((total, row) => total + row.reviewed, 0);
  const term = query.trim().toLocaleLowerCase();
  const visible = rows.filter(row => {
    if (filter === "written" && !row.chapter.body.trim()) return false;
    if (filter === "outline" && row.chapter.body.trim()) return false;
    if (filter === "pending" && row.notes === row.reviewed) return false;
    if (filter === "decisions" && !row.decisions.length) return false;
    return !term || [row.label, row.chapter.title, row.chapter.summary, row.chapter.changes ?? "", row.chapter.date, row.location].some(value => value.toLocaleLowerCase().includes(term));
  });
  const visibleDecisions = decisions.filter(decision => !term || [decision.text, ...decision.chapters.map(chapter => chapter.label)].some(value => value.toLocaleLowerCase().includes(term)));
  return <section className={s.desk} aria-label="Chapter planner">
    <header className={s.pageHead}>
      <div><div className={s.eyebrow}>Story development</div><h1>Chapter planner</h1><p>See what happens, what needs work, and where every change belongs.</p></div>
      <div className={s.formActions}><button type="button" className={s.secondary} onClick={onAdd}><Icon name="plus" /> Add chapter</button>{rows.length > 0 && <button type="button" className={s.primary} onClick={() => onOpen((rows.find(row => row.notes > row.reviewed) ?? rows[0]).chapter.id, pending ? "changes" : "write")}><Icon name="arrow" /> Continue {pending ? "review" : "writing"}</button>}</div>
    </header>
    <div className={s.stats}>
      <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"}><span>Story sections</span><strong>{rows.length}</strong><small>Full book outline</small></button>
      <button type="button" onClick={() => setFilter("written")} aria-pressed={filter === "written"}><span>Written sections</span><strong>{written}</strong><small>{rows.length - written} outline only</small></button>
      <button type="button" onClick={() => setFilter("pending")} aria-pressed={filter === "pending"}><span>Revision progress</span><strong>{reviewedTopics}<small> / {totalTopics}</small></strong><Meter total={totalTopics} value={reviewedTopics} /></button>
      <button type="button" onClick={() => setFilter("decisions")} aria-pressed={filter === "decisions"}><span>Open decisions</span><strong>{decisions.length}</strong><small>Author direction needed</small></button>
    </div>
    <div className={s.surface}>
      <div className={s.listHead}><div><h2>{filter === "decisions" ? "Decision queue" : "Chapter outline"}</h2><p>{filter === "decisions" ? "Repeated questions are grouped; reviewing a note does not resolve it." : "Open any chapter directly in its plan, draft or revision notes."}</p></div></div>
      <div className={s.controls}><Search value={query} onChange={setQuery} placeholder="Search chapters, dates or storylines…" /><select aria-label="Filter chapters" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}><option value="all">All sections</option><option value="written">Written sections</option><option value="outline">Outline only</option><option value="pending">Needs review</option><option value="decisions">Open decisions</option></select></div>
      {filter === "decisions" ? <div className={s.decisionList}>
        {visibleDecisions.map((decision, index) => {
          const divider = decision.text.indexOf(":");
          const title = divider > 0 && divider < 150 ? decision.text.slice(0, divider) : "Story decision";
          const body = divider > 0 && divider < 150 ? decision.text.slice(divider + 1).trim() : decision.text;
          return <article key={index} className={s.decisionCard}><div className={s.kicker}>Needs author decision</div><h3>{title}</h3><ReadableText value={body} /><div className={s.links}>{decision.chapters.map(chapter => <button key={chapter.id} type="button" onClick={() => onOpen(chapter.id, "changes")}>{chapter.label}<Icon name="arrow" /></button>)}</div></article>;
        })}
        {!visibleDecisions.length && <p className={s.empty}>No matching open decisions.</p>}
      </div> : <div className={s.tableWrap}>
        <table className={s.chapterTable}><thead><tr><th scope="col">Chapter / story beat</th><th scope="col">Date &amp; setting</th><th scope="col">Draft</th><th scope="col" title="Current book-layout pages, excluding blank facing pages">Pages</th><th scope="col">Revision topics</th><th scope="col"><span className={s.srOnly}>Actions</span></th></tr></thead><tbody>
          {visible.map(row => {const pages=chapterPageCount(row.chapter,pageCounts);return <tr key={row.chapter.id}>
            <td><button type="button" className={s.chapterName} onClick={() => onOpen(row.chapter.id, "plan")}><strong>{row.chapter.title || row.label}</strong>{row.chapter.title && row.chapter.title !== row.label && <small>{row.label}</small>}</button><div className={s.chapterExcerpt}>{excerpt(row.chapter.summary) || "No summary yet"}</div></td>
            <td><span>{row.chapter.date || "No date"}</span><small className={s.blockMuted}>{row.location || "—"}</small></td>
            <td><Status chapter={row.chapter} /><small className={s.blockMuted}>{row.chapter.body.trim() ? wordCount(row.chapter.body).toLocaleString() + " words" : "Not written"}</small></td>
            <td className={s.chapterPages}>{pages===null?<span className={s.blockMuted} aria-label="Measuring pages">…</span>:pages.toLocaleString()}</td>
            <td><span className={s.reviewCount}>{row.reviewed} / {row.notes} reviewed</span><Meter value={row.reviewed} total={row.notes} />{row.decisions.length > 0 && <small className={s.decisionLabel}>{row.decisions.length} to decide</small>}</td>
            <td><div className={s.rowActions}><button type="button" onClick={() => onOpen(row.chapter.id, "write")} aria-label={"Write " + row.label} title="Write"><Icon name="pen" /></button><button type="button" onClick={() => onOpen(row.chapter.id, "changes")} aria-label={"Review " + row.label} title="Review changes"><Icon name="note" /></button></div></td>
          </tr>;})}
        </tbody></table>
        {!visible.length && <p className={s.empty}>No matching chapters.</p>}
      </div>}
      <footer className={s.listFoot}>{filter === "decisions" ? visibleDecisions.length + " decisions" : visible.length + " of " + rows.length + " sections"}</footer>
    </div>
  </section>;
}

function RevisionCard({ section, title, reviewed, onReview, onEdit, expanded }: { section: RevisionSection; title: string; reviewed: boolean; onReview: () => void; onEdit: (body: string) => string | null; expanded: boolean }) {
  const [open, setOpen] = useState(section.kind === "decision" || expanded);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const items = revisionItems(section.body);
  const show = open || draft !== null;
  return <article className={s.revisionCard} data-kind={section.kind} data-reviewed={reviewed}>
    <div className={s.revisionCardTop}>
      <button type="button" className={s.revisionToggle} aria-expanded={show} onClick={() => setOpen(!open)}>
        <span className={s.topicIcon}><Icon name={section.kind === "decision" ? "eye" : section.kind === "context" ? "file" : "note"} /></span>
        <span className={s.topicTitle}><strong>{title}</strong><small>{section.kind === "decision" ? items.length + " open question" + (items.length === 1 ? "" : "s") : section.kind === "context" ? "Original import information" : items.length + " note" + (items.length === 1 ? "" : "s")}</small></span>
        <span className={s.chevron} data-open={show}><Icon name="down" /></span>
      </button>
      {section.kind === "note" && <label className={s.reviewCheck}><input type="checkbox" checked={reviewed} onChange={onReview} /><span>{reviewed ? "Reviewed" : "Mark reviewed"}</span></label>}
    </div>
    {!show && section.kind === "note" && <p className={s.preview}>{excerpt(section.body, 200)}</p>}
    {show && <div className={s.revisionCardBody}>
      {draft !== null ? <form onSubmit={event => { event.preventDefault(); const message = onEdit(draft); setError(message ?? ""); if (!message) setDraft(null); }}>
        <textarea aria-label={"Edit " + title} autoFocus rows={Math.min(18, Math.max(6, Math.ceil(draft.length / 100)))} value={draft} onChange={event => setDraft(event.target.value)} maxLength={32_000} />
        {error && <p className={s.error} role="alert">{error}</p>}
        <div className={s.formActions}><button type="button" className={s.secondary} onClick={() => { setDraft(null); setError(""); }}>Cancel</button><button className={s.primary} type="submit">Save note</button></div>
      </form> : <><div className={s.noteItems}>{items.length ? items.map((item, index) => <div key={index} className={s.noteItem}>{items.length > 1 && <span className={s.noteIndex}>{String(index + 1).padStart(2, "0")}</span>}<ReadableText value={item} /></div>) : <ReadableText value="" />}</div>
        <button type="button" className={s.textButton} onClick={() => { setDraft(section.body); setOpen(true); }}><Icon name="pen" /> Edit {section.kind === "context" ? "source information" : "notes"}</button></>}
    </div>}
  </article>;
}

export function RevisionWorkspace({ chapter, book, onChange }: { chapter: Chapter; book: Book; onChange: (chapter: Chapter) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [showSource, setShowSource] = useState(false);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const source = chapter.changes ?? "";
  const { sections, notes, reviewed, decisions } = useMemo(() => revisionStats(source, chapter.reviewedChanges), [source, chapter.reviewedChanges]);
  const reviewKeys = new Set(chapter.reviewedChanges ?? []);
  const titles = useMemo(() => new Map(book.entries.map(entry => [entry.title.toLocaleLowerCase(), entry.title])), [book.entries]);
  const term = query.trim().toLocaleLowerCase();
  const matching = sections.filter(section => {
    if (filter === "decisions" && section.kind !== "decision") return false;
    if (filter === "pending" && (section.kind !== "note" || reviewKeys.has(section.reviewKey))) return false;
    if (filter === "reviewed" && (section.kind !== "note" || !reviewKeys.has(section.reviewKey))) return false;
    return !term || (section.title + "\n" + section.body).toLocaleLowerCase().includes(term);
  }).sort((a, b) => (a.kind === "decision" ? 0 : a.kind === "note" ? 1 : 2) - (b.kind === "decision" ? 0 : b.kind === "note" ? 1 : 2));
  function saveSource(next: string) {
    if (next.length > 32_000) return "This chapter’s revision notes exceed 32,000 characters. Shorten the edit before saving.";
    const validKeys = new Set(parseRevisionNotes(next).map(section => section.reviewKey));
    onChange({ ...chapter, changes: next, reviewedChanges: [...reviewKeys].filter(key => validKeys.has(key)) });
    return null;
  }
  function toggleReview(section: RevisionSection) {
    const validKeys = new Set(sections.map(item => item.reviewKey));
    const next = new Set([...reviewKeys].filter(key => validKeys.has(key)));
    if (next.has(section.reviewKey)) next.delete(section.reviewKey);
    else next.add(section.reviewKey);
    onChange({ ...chapter, reviewedChanges: [...next] });
  }
  return <section className={s.revisions} aria-label="Chapter revision notes">
    <div className={s.revisionHead}><div><div className={s.eyebrow}>Revision desk</div><h2>Changes &amp; notes</h2><p>Review ideas by topic. Nothing here changes your draft or confirms canon.</p></div><button type="button" className={s.primary} onClick={() => { setAdding(!adding); setError(""); setShowSource(false); }}><Icon name="plus" /> Add note</button></div>
    <div className={s.reviewBar}><div><strong>{reviewed} of {notes} topics reviewed</strong><Meter value={reviewed} total={notes} /></div><span>{decisions.length ? decisions.length + " open decision" + (decisions.length === 1 ? "" : "s") : "No flagged decisions"}</span></div>
    {adding && <form className={s.addForm} onSubmit={event => { event.preventDefault(); const message = saveSource(appendRevisionNote(source, title, body)); setError(message ?? ""); if (!message) { setAdding(false); setTitle(""); setBody(""); setFilter("all"); setQuery(""); } }}><h3>New chapter note</h3><label>Topic<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={130} placeholder="e.g. Character motivation" /></label><label>Revision note<textarea value={body} onChange={event => setBody(event.target.value)} required rows={5} maxLength={32_000} placeholder="What should be changed or considered?" /></label>{error && <p role="alert" className={s.error}>{error}</p>}<div className={s.formActions}><button type="button" className={s.secondary} onClick={() => setAdding(false)}>Cancel</button><button type="submit" className={s.primary} disabled={!title.trim() || !body.trim()}>Save note</button></div></form>}
    <div className={s.controls}><Search value={query} onChange={setQuery} placeholder="Search notes and story threads…" /><select aria-label="Filter revision topics" value={filter} onChange={event => setFilter(event.target.value as ReviewFilter)}><option value="all">All topics</option><option value="pending">To review</option><option value="reviewed">Reviewed</option><option value="decisions">Needs decision</option></select><button className={s.secondary} type="button" aria-pressed={showSource} onClick={() => { setShowSource(!showSource); setError(""); }}>{showSource ? "Topic view" : "Full source"}</button></div>
    {showSource ? <div className={s.sourceEditor}><h3>Complete source notes</h3><p>All original note text is preserved here. Edits save automatically.</p><textarea aria-label="Complete revision notes" value={source} maxLength={32_000} rows={22} onChange={event => { setError(saveSource(event.target.value) ?? ""); }} />{error && <p role="alert" className={s.error}>{error}</p>}</div> : <div className={s.topicList}>{matching.map(section => <RevisionCard key={section.id + "/" + Boolean(term)} section={section} title={titles.get(section.title.toLocaleLowerCase()) ?? (section.kind === "decision" ? "Needs author decision" : section.kind === "context" ? "Import context" : section.title)} reviewed={reviewKeys.has(section.reviewKey)} onReview={() => toggleReview(section)} onEdit={value => saveSource(replaceRevisionSection(source, section, value))} expanded={Boolean(term)} />)}{matching.length === 0 && <p className={s.empty}>{sections.length ? "No matching revision notes." : "No revision notes yet. Add a topic to start planning changes."}</p>}</div>}
  </section>;
}

export function BookNotebook({ book, onChange }: { book: Book; onChange: (book: Book) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const term = query.trim().toLocaleLowerCase();
  const notes = book.notes.filter(note => !term || (note.title + "\n" + note.body).toLocaleLowerCase().includes(term));
  const active = notes.find(note => note.id === selected) ?? notes[0];
  function edit(note: Note) { onChange({ ...book, notes: book.notes.map(item => item.id === note.id ? note : item) }); }
  function add() { const note = { id: crypto.randomUUID(), title: "", body: "" }; onChange({ ...book, notes: [note, ...book.notes] }); setQuery(""); setSelected(note.id); setEditing(true); }
  return <section className={s.desk} aria-label="Book notebook">
    <header className={s.pageHead}><div><div className={s.eyebrow}>Story development</div><h1>Book notebook</h1><p>Keep general ideas, research and story decisions separate from chapter-level changes.</p></div><button type="button" className={s.primary} disabled={book.notes.length >= 1000} onClick={add}><Icon name="plus" /> New note</button></header>
    <div className={s.notebookGrid}><div className={s.surface}><div className={s.listHead}><Search value={query} onChange={setQuery} placeholder="Search book notes…" /></div><div className={s.notebookList}>{notes.map(note => <button type="button" key={note.id} aria-pressed={active?.id === note.id} onClick={() => { setSelected(note.id); setEditing(false); }}><Icon name="note" /><span><strong>{note.title || "Untitled note"}</strong><small>{excerpt(note.body, 110) || "Empty note"}</small></span></button>)}{!notes.length && <p className={s.empty}>No matching notes.</p>}</div></div>
    {active ? <article key={active.id} className={s.surface}><div className={s.readerHead}><div><div className={s.eyebrow}>Book note</div><h2>{active.title || "Untitled note"}</h2></div><button type="button" className={s.secondary} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</button></div><div className={s.readerBody}>{editing ? <div className={s.addForm}><label>Title<input maxLength={180} value={active.title} onChange={event => edit({ ...active, title: event.target.value })} /></label><label>Note<textarea rows={16} maxLength={32_000} value={active.body} onChange={event => edit({ ...active, body: event.target.value })} /></label><button type="button" className={s.textButton} onClick={() => { if (window.confirm("Delete this book note?")) { onChange({ ...book, notes: book.notes.filter(note => note.id !== active.id) }); setSelected(null); setEditing(false); } }}><Icon name="trash" /> Delete note</button></div> : <ReadableText value={active.body} />}</div></article> : <div className={s.surface}><p className={s.empty}>Select or create a note to get started.</p></div>}</div>
  </section>;
}
