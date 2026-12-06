"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/admin/icons";
import { sectionLabel, wordCount, type Book, type Note, type Series } from "@/lib/books/model";
import styles from "./notes.module.css";

export type NotesChange = (bookNotes: Note[], seriesNotes?: Note[]) => void;
type NoteScope = "chapter" | "book" | "series" | "all";
type NoteRecord = { note: Note; shared: boolean };
const noteKey = ({ note, shared }: NoteRecord) => `${shared ? "series" : "book"}:${note.id}`;

export function Notes({ book, series, activeChapterId, sourceId, onNotesChange, notebook = false }: {
  book: Book; series: Series | null; activeChapterId?: string; sourceId?: string;
  onNotesChange: NotesChange; notebook?: boolean;
}) {
  const currentChapter = book.chapters.find(item => item.id === activeChapterId);
  const [scope, setScope] = useState<NoteScope>(notebook ? "all" : currentChapter ? "chapter" : "book");
  const [scopeChapterId, setScopeChapterId] = useState(currentChapter?.id ?? book.chapters[0]?.id);
  const [activeKey, setActiveKey] = useState<string>();
  const [query, setQuery] = useState("");
  const titleInput = useRef<HTMLInputElement>(null);
  const focusNewNote = useRef<string | null>(null);
  const chapter = book.chapters.find(item => item.id === scopeChapterId) ?? currentChapter ?? book.chapters[0];
  const shared = series?.notes ?? [];
  const records: NoteRecord[] = [
    ...book.notes.map(note => ({ note, shared: false })),
    ...shared.map(note => ({ note, shared: true })),
  ];

  function chapterName(id?: string | null, withTitle = false) {
    const index = book.chapters.findIndex(item => item.id === id);
    if (index < 0) return "Unlinked chapter";
    const name = sectionLabel(book.chapters, index);
    const title = book.chapters[index].title;
    return withTitle && title && title !== name ? `${name} · ${title}` : name;
  }

  function scopeLabel(record: NoteRecord) {
    return record.shared ? "Series" : record.note.chapterId ? chapterName(record.note.chapterId) : "Full book";
  }

  function matchesScope(record: NoteRecord, selectedScope: NoteScope) {
    return selectedScope === "all"
      || selectedScope === "series" && record.shared
      || selectedScope === "book" && !record.shared && !record.note.chapterId
      || selectedScope === "chapter" && !record.shared && Boolean(chapter) && record.note.chapterId === chapter.id;
  }

  useEffect(() => {
    if (activeChapterId) setScopeChapterId(activeChapterId);
    if (!notebook) {
      setScope(currentChapter ? "chapter" : "book");
      setActiveKey(undefined);
      setQuery("");
    }
  }, [activeChapterId, notebook, book.id]);

  useEffect(() => {
    if (!sourceId) return;
    const local = book.notes.find(note => note.id === sourceId);
    const global = shared.find(note => note.id === sourceId);
    if (local || global) {
      setScope("all");
      setActiveKey(`${local ? "book" : "series"}:${sourceId}`);
      setQuery("");
    }
  }, [sourceId, book.id, activeChapterId]);

  const term = query.trim().toLowerCase();
  const scopedRecords = records.filter(record => matchesScope(record, scope));
  const visible = scopedRecords.filter(({ note }) => !term || `${note.title} ${note.body}`.toLowerCase().includes(term));
  // Keep an opened search result stable while its title/body is being edited.
  const active = scopedRecords.find(record => noteKey(record) === activeKey) ?? visible[0];
  const selectedKey = active ? noteKey(active) : undefined;
  const addScope = scope === "all" ? "book" : scope;
  const atLimit = addScope === "series" ? shared.length >= 1000 : book.notes.length >= 1000;
  const canAdd = !atLimit && (addScope !== "series" || Boolean(series)) && (addScope !== "chapter" || Boolean(chapter));
  const newNoteLocation = addScope === "series" ? "Series" : addScope === "chapter" ? chapterName(chapter?.id) : "Full book";
  const scopeTitle = scope === "chapter" ? chapterName(chapter?.id, true) : scope === "book" ? book.title : scope === "series" ? series?.title || "Series notes" : "All notes";
  const activeMatches = !active || visible.some(record => noteKey(record) === selectedKey);

  useEffect(() => {
    if (selectedKey && focusNewNote.current === selectedKey) {
      titleInput.current?.focus();
      focusNewNote.current = null;
    }
  }, [selectedKey]);

  function addNote() {
    if (!canAdd) return;
    const note: Note = {
      id: crypto.randomUUID(), title: "", body: "",
      ...(addScope === "chapter" && chapter ? { chapterId: chapter.id } : {}),
    };
    const key = `${addScope === "series" ? "series" : "book"}:${note.id}`;
    focusNewNote.current = key;
    if (addScope === "series") onNotesChange(book.notes, [note, ...shared]);
    else onNotesChange([note, ...book.notes]);
    setQuery("");
    setActiveKey(key);
  }

  function editNote(changes: Partial<Pick<Note, "title" | "body">>) {
    if (!active) return;
    setActiveKey(noteKey(active));
    if (active.shared) onNotesChange(book.notes, shared.map(note => note.id === active.note.id ? { ...note, ...changes } : note));
    else onNotesChange(book.notes.map(note => note.id === active.note.id ? { ...note, ...changes } : note));
  }

  function moveNote(destination: string) {
    if (!active) return;
    const moveToSeries = destination === "series";
    if (moveToSeries && !series || moveToSeries && !active.shared && shared.length >= 1000 || !moveToSeries && active.shared && book.notes.length >= 1000) return;
    const note: Note = { ...active.note, chapterId: destination.startsWith("chapter:") ? destination.slice(8) : null };
    const local = book.notes.filter(item => item.id !== note.id);
    const global = shared.filter(item => item.id !== note.id);
    if (moveToSeries) onNotesChange(local, [note, ...global]);
    else if (active.shared) onNotesChange([note, ...local], global);
    else onNotesChange(book.notes.map(item => item.id === note.id ? note : item));
    setScope("all");
    setActiveKey(`${moveToSeries ? "series" : "book"}:${note.id}`);
    setQuery("");
  }

  function removeNote() {
    if (!active || !window.confirm(`Delete "${active.note.title || "Untitled note"}"?`)) return;
    if (active.shared) onNotesChange(book.notes, shared.filter(note => note.id !== active.note.id));
    else onNotesChange(book.notes.filter(note => note.id !== active.note.id));
    setActiveKey(undefined);
  }

  function changeScope(next: NoteScope) {
    setScope(next);
    setActiveKey(undefined);
    setQuery("");
  }

  return <section className={styles.panel} data-notebook={notebook} aria-label={notebook ? "Book notebook" : "Writing notes"}>
    {notebook && <header className={styles.heading}>
      <span className={styles.eyebrow}>Your writing desk</span>
      <h2>Book notebook</h2>
      <p>Keep ideas close, with a home for every chapter, book and series note.</p>
    </header>}
    <div className={styles.controls}>
      <div className={styles.scopes} role="group" aria-label="Note scope">
        {([["chapter", "Chapter"], ["book", "Full book"], ["series", "Series"], ["all", "All notes"]] as const).map(([value, title]) => <button
          key={value} type="button" aria-pressed={scope === value}
          disabled={value === "chapter" && !chapter || value === "series" && !series}
          title={value === "chapter" && !chapter ? "Add a chapter to keep chapter notes" : value === "series" && !series ? "Add this book to a series to keep shared notes" : undefined}
          onClick={() => changeScope(value)}
        ><span>{title}</span><span className={styles.scopeCount}>{records.filter(record => matchesScope(record, value)).length}</span></button>)}
      </div>
      <div className={styles.toolbar}>
        <label className={styles.search}><Icon name="search" size={17}/><input type="search" aria-label="Search notes" placeholder="Search titles and notes…" value={query} onChange={event => { setQuery(event.target.value); setActiveKey(undefined); }}/>{query && <button type="button" aria-label="Clear note search" onClick={() => { setQuery(""); setActiveKey(undefined); }}><Icon name="close" size={14}/></button>}</label>
        <button className={styles.add} type="button" disabled={!canAdd} title={`Add a note to ${newNoteLocation}`} onClick={addNote}><Icon name="plus" size={16}/> New note</button>
      </div>
      {scope === "chapter" && chapter && <label className={styles.chapterPicker}><span>Chapter</span><select aria-label="Chapter notes" value={chapter.id} onChange={event => { setScopeChapterId(event.target.value); setActiveKey(undefined); setQuery(""); }}>{book.chapters.map(item => <option key={item.id} value={item.id}>{chapterName(item.id, true)}</option>)}</select></label>}
      <div className={styles.scopeLine}><span title={scopeTitle}>{scopeTitle}</span><small>{term ? `${visible.length} of ${scopedRecords.length}` : scopedRecords.length} {scopedRecords.length === 1 ? "note" : "notes"}</small></div>
    </div>
    <div className={styles.layout}>
      <div className={styles.listPane}>
        <div className={styles.list} aria-label="Saved notes">
          {visible.map(record => <button key={noteKey(record)} className={styles.card} aria-pressed={selectedKey === noteKey(record)} type="button" onClick={() => setActiveKey(noteKey(record))}>
            <span className={styles.cardTop}><span className={styles.tag}>{scopeLabel(record)}</span>{selectedKey === noteKey(record) && <Icon name="check" size={15}/>}</span>
            <strong>{record.note.title || "Untitled note"}</strong>
            <span className={styles.excerpt}>{record.note.body.trim() ? record.note.body.replace(/\s+/g, " ") : "A fresh page for your next idea."}</span>
          </button>)}
          {!visible.length && <div className={styles.empty}>
            <Icon name={term ? "search" : "edit"} size={25}/>
            <strong>{term ? "No notes match" : "Room for an idea"}</strong>
            <p>{term ? "Try a different phrase or clear your search." : `Add your first ${newNoteLocation === "Full book" ? "book" : addScope} note here.`}</p>
            {term ? <button className={styles.quiet} type="button" onClick={() => { setQuery(""); setActiveKey(undefined); }}>Clear search</button> : <button className={styles.quiet} type="button" disabled={!canAdd} onClick={addNote}>Create a note <Icon name="plus" size={14}/></button>}
          </div>}
        </div>
        <p className={styles.listHint}>{atLimit ? "This collection has reached its 1,000-note limit." : <>New notes go to <strong>{newNoteLocation}</strong>.</>}</p>
      </div>
      {active ? <article className={styles.editor} key={selectedKey} aria-label="Note editor">
        <div className={styles.editorHead}><span className={styles.tag}>{scopeLabel(active)}</span><span className={styles.autosave}>Saves with your book</span></div>
        {!activeMatches && <p className={styles.searchNotice}>This note no longer matches your search. You can keep editing. <button type="button" onClick={() => setQuery("")}>Clear search</button></p>}
        <label className={styles.titleField}><span>Note title</span><input ref={titleInput} type="text" value={active.note.title} maxLength={180} placeholder="Untitled note" onChange={event => editNote({ title: event.target.value })}/></label>
        <details className={styles.location}>
          <summary><Icon name="layers" size={14}/><span>{active.shared ? series?.title || "Entire series" : active.note.chapterId ? chapterName(active.note.chapterId, true) : book.title}</span><span className={styles.changeLocation}>Change scope</span></summary>
          <label><span>Keep this note in</span><select value={active.shared ? "series" : active.note.chapterId ? `chapter:${active.note.chapterId}` : "book"} onChange={event => moveNote(event.target.value)}>
            <option value="book" disabled={active.shared && book.notes.length >= 1000}>Full book</option>
            {series && <option value="series" disabled={!active.shared && shared.length >= 1000}>Entire series · {series.title || "Untitled series"}</option>}
            {active.note.chapterId && !book.chapters.some(item => item.id === active.note.chapterId) && <option value={`chapter:${active.note.chapterId}`}>Unlinked chapter</option>}
            <optgroup label="Chapter">{book.chapters.map(item => <option key={item.id} value={`chapter:${item.id}`} disabled={active.shared && book.notes.length >= 1000}>{chapterName(item.id, true)}</option>)}</optgroup>
          </select></label>
        </details>
        <label className={styles.bodyField}><span>Your note</span><textarea rows={notebook ? 16 : 9} value={active.note.body} maxLength={32000} placeholder="Capture an idea, a detail to remember, or a question to explore…" onChange={event => editNote({ body: event.target.value })}/></label>
        <footer className={styles.editorFooter}><small>{wordCount(active.note.body).toLocaleString()} words{active.note.body.length > 30000 ? ` · ${active.note.body.length.toLocaleString()} / 32,000 characters` : ""}</small><button className={styles.remove} type="button" onClick={removeNote}><Icon name="trash" size={14}/> Delete</button></footer>
      </article> : <div className={styles.editorPlaceholder}><Icon name="book" size={32}/><h3>A little space to think</h3><p>{term ? "Your notes will appear here when you select a search result." : "Choose a note or start a new one. Ideas, reminders and story details stay together here."}</p></div>}
    </div>
  </section>;
}
