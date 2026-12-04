import type { Book, Chapter, Series, SectionKind } from "@/lib/books/model";
import { chapterStatuses, sectionKind, sectionLabel, wordCount } from "@/lib/books/model";
import { Icon } from "./icons";
import styles from "./workspace.module.css";

type Props = {
  book: Book;
  chapter?: Chapter;
  series: Series | null;
  onAdd: (kind: SectionKind) => void;
  onChange: (chapter: Chapter) => void;
  onSelect: (id: string) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
};

export function Manuscript({ book, chapter, series, onAdd, onChange, onSelect, onMove, onRemove }: Props) {
  const addSection = <select aria-label="Add manuscript section" value="" className={styles.statusSelect}
    onChange={event => { if (event.target.value) onAdd(event.target.value as SectionKind); }}>
    <option value="" disabled>Add section</option>
    <option value="chapter">Chapter</option>
    <option value="prologue">Prologue</option>
    <option value="epilogue">Epilogue</option>
  </select>;
  if (!chapter) {
    return <section className={styles.blank}>
      <span className={styles.blankIcon}><Icon name="pen" /></span>
      <h1>Manuscript</h1>
      <p>Add a chapter, prologue, or epilogue to start your manuscript.</p>
      {addSection}
    </section>;
  }

  const position = book.chapters.findIndex(({ id }) => id === chapter.id);
  const records = [...book.entries, ...(series?.entries ?? [])];
  const characters = records.filter(({ kind }) => kind === "character");
  const locations = records.filter(({ kind }) => kind === "location");
  const chapterWords = wordCount(chapter.body);
  const totalWords = book.chapters.reduce((total, item) => total + wordCount(item.body), 0);

  return <>
    <section className={styles.manuscript} aria-label="Manuscript editor">
      <div className={styles.documentToolbar}>
        <div className={styles.chapterPosition}>
          <Icon name="file" />
          <label className={styles.visuallyHidden} htmlFor="active-chapter">Open chapter</label>
          <select id="active-chapter" value={chapter.id} onChange={event => onSelect(event.target.value)}>
            {book.chapters.map((item, index) => <option key={item.id} value={item.id}>{sectionLabel(book.chapters, index)}{item.title && item.title !== sectionLabel(book.chapters, index) ? ` · ${item.title}` : ""}</option>)}
          </select>
        </div>
        <div className={styles.documentActions}>
          <button className={styles.iconButton} aria-label="Move chapter earlier" title="Move chapter earlier" disabled={position <= 0 || sectionKind(book.chapters[position - 1]) !== sectionKind(chapter)} type="button" onClick={() => onMove(-1)}><Icon name="up" /></button>
          <button className={styles.iconButton} aria-label="Move chapter later" title="Move chapter later" disabled={position >= book.chapters.length - 1 || sectionKind(book.chapters[position + 1]) !== sectionKind(chapter)} type="button" onClick={() => onMove(1)}><Icon name="down" /></button>
          <button className={styles.iconButton} aria-label="Delete chapter" title="Delete chapter" type="button" onClick={onRemove}><Icon name="trash" /></button>
          {addSection}
        </div>
      </div>
      <div className={styles.paper}>
        <div className={styles.paperTop}>
          <span>{sectionLabel(book.chapters, position).toUpperCase()}</span>
          <label className={styles.visuallyHidden} htmlFor="chapter-status">Chapter status</label>
          <select className={styles.statusSelect} id="chapter-status" value={chapter.status} onChange={event => onChange({ ...chapter, status: event.target.value as Chapter["status"] })}>
            {chapterStatuses.map(status => <option key={status} value={status}>{status === "revision" ? "In revision" : status[0].toUpperCase() + status.slice(1)}</option>)}
          </select>
        </div>
        <label className={styles.visuallyHidden} htmlFor="chapter-title">Chapter title</label>
        <input className={styles.chapterTitle} id="chapter-title" maxLength={180} value={chapter.title} placeholder="Untitled chapter" onChange={event => onChange({ ...chapter, title: event.target.value })} />
        <label className={styles.visuallyHidden} htmlFor="chapter-body">Chapter draft</label>
        <textarea className={styles.chapterBody} id="chapter-body" maxLength={500_000} value={chapter.body}
          placeholder="Begin your chapter…" onChange={event => onChange({ ...chapter, body: event.target.value })} />
      </div>
      <footer className={styles.documentFooter}><span>{chapterWords.toLocaleString()} chapter words</span><span>{totalWords.toLocaleString()} manuscript words</span></footer>
    </section>
    <details className={styles.details} key={`changes-${chapter.id}`}>
      <summary><Icon name="note" /><span>Changes &amp; revision notes{chapter.changes?.trim() ? " · Notes added" : ""}</span><Icon name="down" /></summary>
      <div className={styles.detailFields}>
        <label className={styles.wide}>Chapter changes<textarea aria-label="Chapter changes and revision notes" maxLength={32_000} rows={12} value={chapter.changes ?? ""} placeholder="Record proposed changes, continuity questions, and revision tasks here. This does not change your manuscript." onChange={event => onChange({ ...chapter, changes: event.target.value })} /></label>
      </div>
    </details>
    <details className={styles.details} key={chapter.id}>
      <summary><Icon name="note" /><span>Chapter summary &amp; scene details</span><Icon name="down" /></summary>
      <div className={styles.detailFields}>
        <label className={styles.wide}>Chapter summary<textarea maxLength={32_000} rows={4} value={chapter.summary} onChange={event => onChange({ ...chapter, summary: event.target.value })} /></label>
        <label>Story date <input maxLength={180} value={chapter.date} placeholder="Calendar or in-world date" onChange={event => onChange({ ...chapter, date: event.target.value })} /></label>
        <label>Time <input maxLength={180} value={chapter.time} placeholder="e.g. Early morning" onChange={event => onChange({ ...chapter, time: event.target.value })} /></label>
        <label>Weather <input maxLength={1000} value={chapter.weather} placeholder="e.g. Freezing rain" onChange={event => onChange({ ...chapter, weather: event.target.value })} /></label>
        <label>Location <select value={chapter.locationId ?? ""} onChange={event => onChange({ ...chapter, locationId: event.target.value || null })}><option value="">Choose a location</option>{locations.map(item => <option key={item.id} value={item.id}>{item.title || "Untitled location"}</option>)}</select></label>
        <label>Point of view <select value={chapter.povId ?? ""} onChange={event => onChange({ ...chapter, povId: event.target.value || null })}><option value="">Choose a character</option>{characters.map(item => <option key={item.id} value={item.id}>{item.title || "Untitled character"}</option>)}</select></label>
        {characters.length > 0 && <fieldset className={styles.cast}><legend>Characters in this chapter</legend>{characters.map(item => <label key={item.id}><input type="checkbox" checked={chapter.characterIds.includes(item.id)} onChange={event => onChange({ ...chapter, characterIds: event.target.checked ? [...chapter.characterIds, item.id] : chapter.characterIds.filter(id => id !== item.id) })} />{item.title || "Untitled character"}</label>)}</fieldset>}
      </div>
    </details>
  </>;
}
