"use client";

import { useState } from "react";
import type { Book, Chapter, Series, SectionKind } from "@/lib/books/model";
import { chapterStatuses, sectionKind, sectionLabel, wordCount } from "@/lib/books/model";
import { isSceneBreak, sceneBreakText, resolveDesign } from "@/lib/books/interior-design";
import { revisionStats } from "@/lib/books/revision-notes";
import { Icon } from "./icons";
import { ReadableText, RevisionWorkspace, type ChapterMode } from "./editorial-workspace";
import { RevisionSelect } from "./bible-planning";
import { chapterPageCount, useBookPageCounts } from "./book-preview";
import { ManuscriptFind } from "./manuscript-find";
import { ManuscriptFormat, StyledText } from "./manuscript-format";
import { sliceStyles, messageRole, messageParagraphStyle } from "@/lib/books/text-styles";
import styles from "./workspace.module.css";

type Props = {
  book: Book;
  chapter?: Chapter;
  series: Series | null;
  mode: ChapterMode;
  onMode: (mode: ChapterMode) => void;
  onPlanner: () => void;
  onAdd: (kind: SectionKind) => void;
  onChange: (chapter: Chapter) => void;
  onSelect: (id: string) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
};

function ChapterPlan({ chapter, characters, locations, onChange }: {
  chapter: Chapter;
  characters: Book["entries"];
  locations: Book["entries"];
  onChange: (chapter: Chapter) => void;
}) {
  const [editing, setEditing] = useState(!chapter.summary.trim());
  return <div className={styles.chapterPlan}>
    <section className={styles.planCard}>
      <div className={styles.planHead}><div><h2>Chapter summary</h2><p>The main story beat and what this chapter needs to accomplish.</p></div><button type="button" className={styles.secondary} onClick={() => setEditing(!editing)}><Icon name={editing ? "check" : "pen"} />{editing ? "Done" : "Edit plan"}</button></div>
      <div className={styles.planBody}>{editing ? <textarea className={styles.planText} aria-label="Chapter summary" rows={Math.min(20, Math.max(6, Math.ceil(chapter.summary.length / 100)))} maxLength={32_000} value={chapter.summary} placeholder="What happens in this chapter?" onChange={event => onChange({ ...chapter, summary: event.target.value })} /> : <ReadableText value={chapter.summary} empty="No chapter summary yet." />}</div>
    </section>
    <section className={styles.planCard}>
      <div className={styles.planHead}><div><h2>Scene details</h2><p>Keep your timeline, setting, point of view and cast connected.</p></div></div>
      <div className={styles.detailFields}>
        <label>Story date <input maxLength={180} value={chapter.date} placeholder="Calendar or in-world date" onChange={event => onChange({ ...chapter, date: event.target.value })} /></label>
        <label>Time <input maxLength={180} value={chapter.time} placeholder="e.g. Early morning" onChange={event => onChange({ ...chapter, time: event.target.value })} /></label>
        <label>Weather <input maxLength={1000} value={chapter.weather} placeholder="e.g. Freezing rain" onChange={event => onChange({ ...chapter, weather: event.target.value })} /></label>
        <label>Location <select value={chapter.locationId ?? ""} onChange={event => onChange({ ...chapter, locationId: event.target.value || null })}><option value="">Choose a location</option>{locations.map(item => <option key={item.id} value={item.id}>{item.title || "Untitled location"}</option>)}</select></label>
        <label>Point of view <select value={chapter.povId ?? ""} onChange={event => onChange({ ...chapter, povId: event.target.value || null })}><option value="">Choose a character</option>{characters.map(item => <option key={item.id} value={item.id}>{item.title || "Untitled character"}</option>)}</select></label>
        {characters.length > 0 && <fieldset className={styles.cast}><legend>Characters in this chapter</legend>{characters.map(item => <label key={item.id}><input type="checkbox" checked={chapter.characterIds.includes(item.id)} onChange={event => onChange({ ...chapter, characterIds: event.target.checked ? [...chapter.characterIds, item.id] : chapter.characterIds.filter(id => id !== item.id) })} />{item.title || "Untitled character"}</label>)}</fieldset>}
      </div>

    </section>
  </div>;
}

export function Manuscript({ book, chapter, series, mode, onMode, onPlanner, onAdd, onChange, onSelect, onMove, onRemove }: Props) {
  const [reading, setReading] = useState(true);
  const pageCounts = useBookPageCounts();
  const addSection = <select aria-label="Add manuscript section" value="" className={styles.statusSelect} onChange={event => { if (event.target.value) onAdd(event.target.value as SectionKind); }}><option value="" disabled>Add section</option><option value="chapter">Chapter</option><option value="prologue">Prologue</option><option value="epilogue">Epilogue</option></select>;
  if (!chapter) return <section className={styles.blank}><span className={styles.blankIcon}><Icon name="pen" /></span><h1>Manuscript</h1><p>Add a chapter, prologue, or epilogue to start your manuscript.</p>{addSection}</section>;
  const position = book.chapters.findIndex(item => item.id === chapter.id);
  const records = [...book.entries, ...(series?.entries ?? [])];
  const characters = records.filter(item => item.kind === "character");
  const locations = records.filter(item => item.kind === "location");
  const location = locations.find(item => item.id === chapter.locationId);
  const pov = characters.find(item => item.id === chapter.povId);
  const chapterWords = wordCount(chapter.body);
  const chapterPages = chapterPageCount(chapter, pageCounts);
  const totalWords = book.chapters.reduce((total, item) => total + wordCount(item.body), 0);
  const stats = revisionStats(chapter.changes ?? "", chapter.reviewedChanges);
  const modes: { id: ChapterMode; label: string; icon: "pen" | "route" | "note" }[] = [{ id: "write", label: "Manuscript", icon: "pen" }, { id: "plan", label: "Chapter plan", icon: "route" }, { id: "changes", label: "Changes & notes", icon: "note" }];
  return <section className={styles.chapterWorkspace} aria-label="Chapter workspace">
    <div className={styles.chapterHeader} data-revision={chapter.revisionStatus??""}>
      <div className={styles.chapterNav}>
        <button type="button" className={styles.secondary} onClick={onPlanner}><Icon name="back" /> Chapter planner</button>
        <div className={styles.chapterPicker}>
          <button type="button" className={styles.iconButton} disabled={position <= 0} title="Previous chapter" aria-label="Previous chapter" onClick={() => onSelect(book.chapters[position - 1].id)}><Icon name="left" /></button>
          <label className={styles.visuallyHidden} htmlFor="active-chapter">Open chapter</label><select id="active-chapter" value={chapter.id} onChange={event => onSelect(event.target.value)}>{book.chapters.map((item, index) => <option key={item.id} value={item.id}>{sectionLabel(book.chapters, index)}{item.title && item.title !== sectionLabel(book.chapters, index) ? " · " + item.title : ""}</option>)}</select>
          <button type="button" className={styles.iconButton} disabled={position >= book.chapters.length - 1} title="Next chapter" aria-label="Next chapter" onClick={() => onSelect(book.chapters[position + 1].id)}><Icon name="right" /></button>
        </div>
        <button type="button" className={styles.secondary} style={{color:"#953d39"}} onClick={onRemove} title="Delete this section"><Icon name="trash" /> Delete {sectionKind(chapter)}</button>
        <details className={styles.organizeMenu}><summary>Organize <Icon name="down" /></summary><div><button type="button" disabled={position <= 0 || sectionKind(book.chapters[position - 1]) !== sectionKind(chapter)} onClick={() => onMove(-1)}><Icon name="up" /> Move earlier</button><button type="button" disabled={position >= book.chapters.length - 1 || sectionKind(book.chapters[position + 1]) !== sectionKind(chapter)} onClick={() => onMove(1)}><Icon name="down" /> Move later</button>{addSection}<button type="button" onClick={onRemove}><Icon name="trash" /> Delete section</button></div></details>
      </div>
      <div className={styles.chapterIdentity}>
        <div><div className={styles.chapterKicker}>{sectionLabel(book.chapters, position)}</div><label className={styles.visuallyHidden} htmlFor="chapter-title">Chapter title</label><input className={styles.chapterTitle} id="chapter-title" value={chapter.title} maxLength={180} placeholder="Untitled chapter" onChange={event => onChange({ ...chapter, title: event.target.value })} /></div>
        <label className={styles.statusField}>Writing stage<select className={styles.statusSelect} value={chapter.status} onChange={event => onChange({ ...chapter, status: event.target.value as Chapter["status"] })}>{chapterStatuses.map(status => <option key={status} value={status}>{status === "revision" ? "In revision" : status[0].toUpperCase() + status.slice(1)}</option>)}</select></label>
      </div>
      <div className={styles.chapterMeta}><label>Revision status <RevisionSelect chapter={chapter} onChange={onChange}/></label><span><Icon name="calendar" />{[chapter.date, chapter.time].filter(Boolean).join(" · ") || "Date not set"}</span><span><Icon name="pin" />{location?.title || "Setting not set"}</span><span><Icon name="people" />{pov?.title || "POV not set"}</span><span><Icon name="file" />{chapterWords.toLocaleString()} words</span><span title="Pages in the current book layout, excluding blank facing pages"><Icon name="book" />{chapterPages===null?"Measuring pages…":chapterPages.toLocaleString()+" "+(chapterPages===1?"page":"pages")}</span></div>
      <nav className={styles.chapterTabs} aria-label="Chapter workspace sections">{modes.map(item => <button key={item.id} type="button" aria-current={mode === item.id ? "page" : undefined} onClick={() => onMode(item.id)}><Icon name={item.icon} />{item.label}{item.id === "changes" && stats.notes > 0 && <small>{stats.notes}</small>}{item.id === "changes" && stats.decisions.length > 0 && <i title={stats.decisions.length + " open decisions"} />}</button>)}</nav>
    </div>
    {mode === "write" ? <section className={styles.manuscript} data-reading={reading} aria-label={reading ? "Manuscript reading view" : "Manuscript editor"}><ManuscriptFind body={chapter.body} textStyles={chapter.textStyles} mode={reading?"reading":"editing"} actions={<><span className={styles.findModeLabel}>{reading ? "Reading view" : "Editing view"}</span><button type="button" className={styles.secondary} aria-pressed={reading} onClick={() => setReading(value => !value)}>{reading ? "Switch to editing" : "Switch to reading"}</button></>}><div className={styles.paper}>{reading ? <div className={styles.draftReading}>{chapter.body.trim() ? Array.from(chapter.body.matchAll(/[^\r\n]+/g)).filter(match=>match[0].trim()).map(match=>{if(isSceneBreak(match[0]))return <p key={match.index} data-find-start={match.index} className={styles.manuscriptSceneBreak} data-scene="true" aria-label="Scene break">{sceneBreakText(match[0],resolveDesign(book.format).sceneBreaks)}</p>;const marks=sliceStyles(chapter.textStyles,match.index,match.index+match[0].length);return <p key={match.index} data-find-start={match.index} style={messageParagraphStyle(messageRole(match[0],marks))}><StyledText text={match[0]} styles={marks}/></p>;}) : <p>Begin your chapter…</p>}</div> : <ManuscriptFormat key={chapter.id} chapter={chapter} onChange={onChange}/>}</div></ManuscriptFind><footer className={styles.documentFooter}><span>{chapterWords.toLocaleString()} chapter words · {chapterPages===null?"Measuring pages…":chapterPages.toLocaleString()+" "+(chapterPages===1?"page":"pages")}</span><span>{totalWords.toLocaleString()} manuscript words</span></footer></section> : mode === "plan" ? <ChapterPlan key={chapter.id} chapter={chapter} characters={characters} locations={locations} onChange={onChange} /> : <RevisionWorkspace key={chapter.id} chapter={chapter} book={book} onChange={onChange} />}
  </section>;
}
