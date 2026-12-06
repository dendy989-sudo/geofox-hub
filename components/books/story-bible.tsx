"use client";

import { cloneElement, useId, useState, type ReactElement } from "react";
import {
  entryKinds,
  entryMeta,
  makeEntry,
  sectionLabel,
  wordCount,
  type Book,
  type Chapter,
  type EntryKind,
  type Series,
  type StoryEntry,
} from "@/lib/books/model";
import { BookPageStats } from "./book-preview";
import { Icon, type IconName } from "./icons";
import { ReadableText } from "./editorial-workspace";
import { PlotPlanning, StructurePlanning, HistoryPlanning, RevisionGrid, revisionOptions } from "./bible-planning";
import styles from "./story-bible.module.css";

type StoryView = EntryKind | "overview" | "series" | "structure" | "history";
type StoryLink = StoryEntry["links"][number];

interface StoryBibleProps {
  view: StoryView;
  book: Book;
  series: Series | null;
  seriesBooks: Book[];
  availableSeries?: Series[];
  entryId?: string;
  onBookChange: (book: Book) => void;
  onSeriesChange: (series: Series) => void;
  onOpenBook: (id: string) => void;
  onOpenChapter?: (id: string) => void;
  onOpenEntry?: (entryId: string) => void;
}

interface EntryField {
  key: string;
  label: string;
  placeholder?: string;
  type?: "textarea" | "select" | "chapter" | "number";
  options?: string[];
}

const kindDetails = {
  plot: {
    icon: "route",
    intro: "Track turning points, rising stakes, and the promises each thread makes.",
    fields: [
      { key: "status", label: "Status", type: "select", options: ["Planned", "Active", "Resolved"] },
      { key: "act", label: "Act or section", placeholder: "Act II" },
      { key: "chapterId", label: "Key chapter", type: "chapter" },
      { key: "stakes", label: "Stakes", type: "textarea", placeholder: "What can be won or lost?" },
      { key: "turningPoint", label: "Turning point", type: "textarea", placeholder: "What changes the direction of the story?" },
      { key: "resolution", label: "Resolution", type: "textarea" },
    ],
  },
  character: {
    icon: "people",
    intro: "Keep each character’s motivations, contradictions, relationships, and growth in view.",
    fields: [
      { key: "role", label: "Story role", placeholder: "Protagonist, rival, mentor…" },
      { key: "pronouns", label: "Pronouns" },
      { key: "appearance", label: "Appearance", type: "textarea" },
      { key: "motivation", label: "Wants and needs", type: "textarea", placeholder: "What are they after? What do they actually need?" },
      { key: "fear", label: "Fears and vulnerabilities", type: "textarea" },
      { key: "emotion", label: "Emotional starting point", type: "textarea", placeholder: "How do they feel, and what do they hide?" },
      { key: "arc", label: "Character arc", type: "textarea", placeholder: "Who are they becoming, and what changes them?" },
      { key: "relationships", label: "Relationships", type: "textarea" },
      { key: "voice", label: "Voice and mannerisms", type: "textarea" },
    ],
  },
  location: {
    icon: "pin",
    intro: "Record where scenes happen and what makes each place feel lived in.",
    fields: [
      { key: "region", label: "Region or world" },
      { key: "weather", label: "Climate and weather" },
      { key: "travelTime", label: "Travel and access" },
      { key: "atmosphere", label: "Sights, sounds, and atmosphere", type: "textarea" },
      { key: "geography", label: "Geography and layout", type: "textarea" },
      { key: "history", label: "History and culture", type: "textarea" },
    ],
  },
  item: {
    icon: "gem",
    intro: "Follow significant objects, who carries them, and what changes when they move.",
    fields: [
      { key: "owner", label: "Owner or keeper" },
      { key: "origin", label: "Origin" },
      { key: "properties", label: "Properties and uses", type: "textarea" },
      { key: "limitations", label: "Restrictions and known history", type: "textarea" },
    ],
  },
  magic: {
    icon: "spark",
    intro: "Write down how magic works, what it costs, and where its boundaries hold.",
    fields: [
      { key: "source", label: "Source or tradition" },
      { key: "rules", label: "Rules and requirements", type: "textarea" },
      { key: "cost", label: "Costs and consequences", type: "textarea" },
      { key: "limits", label: "Limits and exceptions", type: "textarea" },
    ],
  },
  foreshadowing: {
    icon: "eye",
    intro: "Pair each clue or motif with its intended payoff.",
    fields: [
      { key: "status", label: "Status", type: "select", options: ["Planned", "Seeded", "Paid off", "Dropped"] },
      { key: "setupChapterId", label: "Setup chapter", type: "chapter" },
      { key: "payoffChapterId", label: "Payoff chapter", type: "chapter" },
      { key: "clue", label: "On-page clue", type: "textarea" },
      { key: "setup", label: "Setup and placement", type: "textarea" },
      { key: "meaning", label: "What the clue really means", type: "textarea" },
      { key: "payoff", label: "Intended payoff", type: "textarea" },
    ],
  },
  timeline: {
    icon: "calendar",
    intro: "Keep dates, scene conditions, and cause-and-effect in story order.",
    fields: [
      { key: "date", label: "Story date", placeholder: "2026-12-04 or 12 Frostfall" },
      { key: "time", label: "Time or relative timing", placeholder: "07:30, dawn, three days later…" },
      { key: "sequence", label: "Manual sort order", type: "number", placeholder: "Optional" },
      { key: "chapterId", label: "Linked chapter", type: "chapter" },
      { key: "weather", label: "Weather or conditions" },
      { key: "participants", label: "Participants", type: "textarea" },
      { key: "consequences", label: "Consequences", type: "textarea" },
    ],
  },
} satisfies Record<EntryKind, {
  icon: IconName;
  intro: string;
  fields: EntryField[];
}>;

const numbers = new Intl.NumberFormat("en-US");
const chronology = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const chapterStatuses = {
  outline: "Outline",
  draft: "Draft",
  revision: "Revision",
  finished: "Finished",
} satisfies Record<Chapter["status"], string>;

interface LinkTarget extends StoryLink {
  name: string;
  kind: EntryKind;
  collection: string;
}

function linkKey(link: StoryLink) {
  return `${link.bookId ?? "series"}/${link.entryId}`;
}

function linkLabel(value: LinkTarget) {
  return `${value.name} · ${value.collection}`;
}

function singular(kind: EntryKind) {
  return entryMeta[kind].singular.toLowerCase();
}

function dateLabel(entry: StoryEntry) {
  return [entry.fields.date, entry.fields.time].filter(Boolean).join(" · ");
}

function byStoryTime(a: { date?: string; time?: string }, b: { date?: string; time?: string }) {
  const aDate = a.date?.trim() ?? "";
  const bDate = b.date?.trim() ?? "";
  if (Boolean(aDate) !== Boolean(bDate)) return aDate ? -1 : 1;
  return chronology.compare(aDate, bDate) || chronology.compare(a.time ?? "", b.time ?? "");
}

function compareDates(a: StoryEntry, b: StoryEntry) {
  const aOrder = a.fields.sequence?.trim();
  const bOrder = b.fields.sequence?.trim();
  if (aOrder || bOrder) {
    const order = (aOrder ? Number(aOrder) : Infinity) - (bOrder ? Number(bOrder) : Infinity);
    if (order) return order;
  }
  return byStoryTime(a.fields, b.fields);
}

function entryDescriptor(entry: StoryEntry) {
  switch (entry.kind) {
    case "timeline": return dateLabel(entry);
    case "character": return entry.fields.role;
    case "location": return entry.fields.region;
    case "item": return entry.fields.owner;
    case "magic": return entry.fields.source;
    default: return entry.fields.status;
  }
}

function Field({ label, multiline, children }: { label: string; multiline?: boolean; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return (
    <div className={`${styles.field} ${multiline ? styles.fieldWide : ""}`}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  );
}

function Overview({ book, series, availableSeries, onBookChange, onOpenChapter }: StoryBibleProps) {
  const manuscriptWords = book.chapters.reduce((count, chapter) => count + wordCount(chapter.body), 0);
  const finished = book.chapters.filter((chapter) => chapter.revisionStatus === "finalized").length;
  const seriesOptions = availableSeries ?? (series ? [series] : []);

  return (
    <section className={styles.bible} aria-label="Book overview">
      <header className={styles.heading} data-kind="overview">
        <div className={styles.headingMark}><Icon name="book" /></div>
        <div>
          <h2>Book overview</h2>
          <p>Keep the book’s synopsis and chapter summaries together.</p>
        </div>
      </header>
      <BookPageStats book={book} onChange={onBookChange}/>
      <RevisionGrid book={book} onChange={onBookChange}/>
      <div className={styles.metrics}>
        <div><strong>{numbers.format(manuscriptWords)}</strong><span>Manuscript words</span></div>
        <div><strong>{numbers.format(book.chapters.length)}</strong><span>Chapters</span></div>
        <div><strong>{numbers.format(finished)}</strong><span>Finalized chapters</span></div>
      </div>
      <div className={styles.paper}>
        <h3>Book details</h3>
        <div className={styles.fields}>
          <Field label="Title">
            <input value={book.title} maxLength={180} onChange={(event) => onBookChange({ ...book, title: event.target.value })} />
          </Field>
          <Field label="Author name">
            <input value={book.author ?? ""} maxLength={180} placeholder="Name as it should appear in print" onChange={(event) => onBookChange({ ...book, author: event.target.value })} />
          </Field>
          <Field label="Subtitle">
            <input value={book.subtitle} maxLength={180} onChange={(event) => onBookChange({ ...book, subtitle: event.target.value })} />
          </Field>
          <Field label="Genre">
            <input value={book.genre} maxLength={180} onChange={(event) => onBookChange({ ...book, genre: event.target.value })} />
          </Field>
          {seriesOptions.length > 0 && (
            <Field label="Series">
              <select
                value={book.seriesId ?? ""}
                onChange={(event) => onBookChange({ ...book, seriesId: event.target.value || null, seriesOrder: 1 })}
              >
                <option value="">Standalone book</option>
                {seriesOptions.map((option) => <option key={option.id} value={option.id}>{option.title || "Untitled series"}</option>)}
              </select>
            </Field>
          )}
          {book.seriesId && (
            <Field label="Reading order">
              <input
                key={`${book.id}/${book.seriesId}/${book.seriesOrder}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                defaultValue={book.seriesOrder}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                onBlur={(event) => {
                  const field = event.currentTarget;
                  const order = field.valueAsNumber;
                  if (!Number.isInteger(order) || order < 1 || order > 1000) field.value = String(book.seriesOrder);
                  else if (order !== book.seriesOrder) onBookChange({ ...book, seriesOrder: order });
                }}
              />
            </Field>
          )}
          <Field label="Synopsis" multiline>
            <textarea
              rows={6}
              value={book.summary}
              maxLength={32_000}
              placeholder="What is the story about? Include the main conflict and how it changes your characters."
              onChange={(event) => onBookChange({ ...book, summary: event.target.value })}
            />
          </Field>
        </div>
      </div>
      <div className={styles.paper}>
        <h3>Chapter summaries</h3>
        {book.chapters.length ? (
          <ol className={styles.chapterList}>
            {book.chapters.map((chapter, index) => (
              <li key={chapter.id}>
                <span className={styles.chapterNumber}>{index + 1}</span>
                <div>
                  <h4>{chapter.title || "Untitled chapter"}</h4>
                  {chapter.summary && <p>{chapter.summary}</p>}
                  <small>{revisionOptions.find(([value])=>value===(chapter.revisionStatus??""))?.[1]??"Not assessed"} · {numbers.format(wordCount(chapter.body))} words</small>
                </div>
                {onOpenChapter && (
                  <button className={styles.inline} type="button" onClick={() => onOpenChapter(chapter.id)}>
                    Open<span className={styles.srOnly}> {chapter.title || `chapter ${index + 1}`}</span>
                    <Icon name="arrow" />
                  </button>
                )}
              </li>
            ))}
          </ol>
        ) : <p className={styles.muted}>Chapter summaries will appear here when you add chapters to the manuscript.</p>}
      </div>
    </section>
  );
}

function SeriesDetails({ series, book, seriesBooks, onSeriesChange, onOpenBook }: StoryBibleProps) {
  if (!series) {
    return (
      <div className={styles.paper}>
        <h3>This is a standalone book</h3>
        <p className={styles.muted}>Create a series in your library, then select it in this book’s overview.</p>
      </div>
    );
  }
  const readingOrder = [...seriesBooks].sort((a, b) => a.seriesOrder - b.seriesOrder || a.title.localeCompare(b.title));

  return (
    <div className={styles.seriesGrid}>
      <div className={styles.paper}>
        <h3>Series details</h3>
        <div className={styles.fields}>
          <Field label="Series name" multiline>
            <input value={series.title} maxLength={180} onChange={(event) => onSeriesChange({ ...series, title: event.target.value })} />
          </Field>
          <Field label="Series synopsis" multiline>
            <textarea rows={4} value={series.summary} maxLength={32_000} onChange={(event) => onSeriesChange({ ...series, summary: event.target.value })}
              placeholder="Outline the larger story that connects these books." />
          </Field>
        </div>
      </div>
      <div className={styles.paper}>
        <h3>Reading order</h3>
        <ol className={styles.volumeList}>
          {readingOrder.map((volume) => (
            <li key={volume.id}>
              <span className={styles.chapterNumber}>{volume.seriesOrder}</span>
              <div>
                <h4>{volume.title || "Untitled book"}</h4>
                <small>{volume.id === book.id ? "Current book" : `${volume.chapters.length} ${volume.chapters.length === 1 ? "chapter" : "chapters"}`}</small>
              </div>
              {volume.id !== book.id && (
                <button className={styles.inline} type="button" onClick={() => onOpenBook(volume.id)}>
                  Open<span className={styles.srOnly}> {volume.title || "book"}</span>
                  <Icon name="arrow" />
                </button>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function DatedChapters({ book, onOpenChapter }: Pick<StoryBibleProps, "book" | "onOpenChapter">) {
  const dated = book.chapters
    .map((chapter, index) => ({ chapter, position: index + 1 }))
    .filter(({ chapter }) => chapter.date.trim() || chapter.time.trim())
    .sort((a, b) => byStoryTime(a.chapter, b.chapter));
  if (!dated.length) return null;

  return (
    <div className={styles.paper}>
      <h3>Chapter chronology</h3>
      <ul className={styles.chapterList}>
        {dated.map(({ chapter, position }) => (
          <li key={chapter.id}>
            <span className={styles.chapterNumber}>{position}</span>
            <div>
              <h4>{chapter.title || "Untitled chapter"}</h4>
              <small>{[chapter.date, chapter.time, chapter.weather].filter(Boolean).join(" · ")}</small>
            </div>
            {onOpenChapter && (
              <button className={styles.inline} type="button" onClick={() => onOpenChapter(chapter.id)}>
                Open<span className={styles.srOnly}> {chapter.title || `chapter ${position}`}</span>
                <Icon name="arrow" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryEditor({
  entry, chapters, targets, onChange, onDelete, onOpenEntry, onOpenChapter, focusTitle,
}: {
  entry: StoryEntry;
  chapters: Chapter[];
  targets: LinkTarget[];
  onChange: (entry: StoryEntry) => void;
  onDelete: () => void;
  onOpenEntry?: (id: string) => void;
  onOpenChapter?: (id: string) => void;
  focusTitle: boolean;
}) {
  const addLinkId = useId();
  const [editSummary, setEditSummary] = useState(!entry.summary.trim());
  const [allFields, setAllFields] = useState(false);
  const detail = kindDetails[entry.kind];
  const known: EntryField[] = detail.fields;
  const extra = Object.keys(entry.fields)
    .filter((key) => !known.some((field) => field.key === key))
    .map((key): EntryField => ({
      key,
      label: key === "importNotes" ? "Imported observations"
        : key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, (char) => char.toUpperCase()),
      type: "textarea",
    }));
  const appearances = new Set((entry.fields["Chapter appearances"] ?? "").split(",").map(value => value.trim().toLocaleLowerCase()));
  const relatedChapters = chapters.filter((chapter, index) => appearances.has(chapter.title.toLocaleLowerCase()) || appearances.has(sectionLabel(chapters, index).toLocaleLowerCase()) || [entry.fields.chapterId, entry.fields.setupChapterId, entry.fields.payoffChapterId].includes(chapter.id));
  const linkedKeys = new Set(entry.links.map(linkKey));
  const linkOptions = targets.filter((target) => !linkedKeys.has(linkKey(target)));

  function updateField(key: string, value: string) {
    onChange({ ...entry, fields: { ...entry.fields, [key]: value } });
  }

  function fieldInput(field: EntryField) {
    const value = entry.fields[field.key] ?? "";
    if (field.type === "textarea") {
      return <textarea rows={3} value={value} placeholder={field.placeholder} maxLength={8_000} onChange={(event) => updateField(field.key, event.target.value)} />;
    }
    if (field.type === "chapter") {
      return (
        <select value={value} onChange={(event) => updateField(field.key, event.target.value)}>
          <option value="">Choose a chapter</option>
          {value && !chapters.some((chapter) => chapter.id === value) && <option value={value}>Unavailable chapter</option>}
          {chapters.map((chapter, index) => <option key={chapter.id} value={chapter.id}>{index + 1}. {chapter.title || "Untitled chapter"}</option>)}
        </select>
      );
    }
    if (field.type === "select") {
      return (
        <select value={value} onChange={(event) => updateField(field.key, event.target.value)}>
          <option value="">Choose a status</option>
          {value && !field.options?.includes(value) && <option value={value}>{value}</option>}
          {field.options?.map((option) => <option key={option}>{option}</option>)}
        </select>
      );
    }
    if (field.type === "number") {
      return <input type="number" step="1" value={value} placeholder={field.placeholder} onChange={(event) => updateField(field.key, event.target.value)} />;
    }
    return <input value={value} placeholder={field.placeholder} maxLength={250} onChange={(event) => updateField(field.key, event.target.value)} />;
  }

  const name = singular(entry.kind);
  return (
    <article className={styles.paper} data-kind={entry.kind} aria-label={`Edit ${name}`}>
      <div className={styles.editorHeader}>
        <span className={styles.kindChip}><Icon name={detail.icon} />{entryMeta[entry.kind].singular}</span>
        <button
          className={styles.delete}
          type="button"
          onClick={() => {
            if (window.confirm(`Delete “${entry.title || `Untitled ${name}`}”?`)) onDelete();
          }}
        >
          <Icon name="trash" /> Delete
        </button>
      </div>
      <div className={styles.fields}>
        <label className={`${styles.field} ${styles.fieldWide} ${styles.titleField}`}>
          <span className={styles.srOnly}>{name} title</span>
          <input
            autoFocus={focusTitle}
            value={entry.title}
            placeholder={`Untitled ${name}`}
            maxLength={180}
            onChange={(event) => onChange({ ...entry, title: event.target.value })}
          />
        </label>
        <section className={styles.entryReader} aria-label="Story summary">
          <div className={styles.entryReaderHead}><h4>Story notes</h4><button className={styles.inline} type="button" onClick={() => setEditSummary(!editSummary)}><Icon name={editSummary ? "check" : "pen"} /> {editSummary ? "Done" : "Edit notes"}</button></div>
          {editSummary ? <textarea aria-label="Story summary" rows={Math.min(24, Math.max(6, Math.ceil(entry.summary.length / 100)))} value={entry.summary} maxLength={32_000} onChange={event => onChange({ ...entry, summary: event.target.value })} /> : <ReadableText value={entry.summary} empty="No story notes yet." />}
        </section>
        {relatedChapters.length > 0 && onOpenChapter && <section className={styles.entryReader} aria-label="Linked chapters"><div className={styles.entryReaderHead}><h4>Where this appears</h4><span>{relatedChapters.length} sections</span></div><div className={styles.chapterLinks}>{relatedChapters.map(chapter => <button key={chapter.id} type="button" className={styles.inline} onClick={() => onOpenChapter(chapter.id)}>{chapter.title || "Untitled chapter"}<Icon name="arrow" /></button>)}</div></section>}
        <div className={styles.entryReaderHead + " " + styles.fieldWide}><h4>Reference details</h4><button type="button" className={styles.inline} aria-expanded={allFields} onClick={() => setAllFields(!allFields)}>{allFields ? "Hide empty fields" : "Show all fields"}<Icon name="down" /></button></div>
        {[...known, ...extra].filter((field) => (allFields || Boolean(entry.fields[field.key]?.trim())) && (field.type !== "chapter" || chapters.length > 0 || entry.fields[field.key])).map((field) => (
          <Field key={field.key} label={field.label} multiline={field.type === "textarea"}>
            {fieldInput(field)}
          </Field>
        ))}
      </div>
      <section className={styles.related} aria-label="Related story entries">
        <h4>Related entries</h4>
        {entry.links.length > 0 && (
          <ul>
            {entry.links.map((link) => {
              const key = linkKey(link);
              const target = targets.find((option) => linkKey(option) === key);
              const name = target ? linkLabel(target) : "Unavailable entry";
              return (
                <li key={key}>
                  {target && onOpenEntry ? (
                    <button className={styles.linkName} type="button" onClick={() => onOpenEntry(link.entryId)}>{name}</button>
                  ) : <span>{name}</span>}
                  <button
                    className={styles.linkRemove}
                    type="button"
                    aria-label={`Remove link to ${name}`}
                    onClick={() => onChange({ ...entry, links: entry.links.filter((other) => linkKey(other) !== key) })}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {linkOptions.length > 0 && (
          <div className={styles.addLink}>
            <label className={styles.srOnly} htmlFor={addLinkId}>Link a related entry</label>
            <select
              id={addLinkId}
              value=""
              disabled={entry.links.length >= 150}
              onChange={(event) => {
                const target = linkOptions.find((option) => linkKey(option) === event.target.value);
                if (target) onChange({ ...entry, links: [...entry.links, { entryId: target.entryId, bookId: target.bookId }] });
              }}
            >
              <option value="">Link a related entry…</option>
              {linkOptions.map((option) => <option key={linkKey(option)} value={linkKey(option)}>{linkLabel(option)} · {singular(option.kind)}</option>)}
            </select>
          </div>
        )}
        {entry.links.length === 0 && linkOptions.length === 0 && (
          <p className={styles.muted}>Add another story record to create a link.</p>
        )}
      </section>
    </article>
  );
}

function StoryRecords({ view, book, series, seriesBooks, entryId, onBookChange, onSeriesChange, onOpenEntry, onOpenChapter }: Omit<StoryBibleProps, "view"> & {
  view: EntryKind | "series";
}) {
  const shared = view === "series";
  const [picked, setPicked] = useState<string | null>(entryId ?? null);
  const [newEntryId, setNewEntryId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sharedKind, setSharedKind] = useState<EntryKind | "all">("all");
  const [addKind, setAddKind] = useState<EntryKind>("character");
  const allRecords = shared ? (series?.entries ?? []) : book.entries;
  const category = shared ? sharedKind : view;
  const group = category === "all" ? allRecords : allRecords.filter((entry) => entry.kind === category);
  const records = category === "timeline" ? group.sort(compareDates) : group;
  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleRecords = records.filter((record) => (
    !searchTerm || [record.title, record.summary, ...Object.values(record.fields)].some((value) => value.toLocaleLowerCase().includes(searchTerm))
  ));
  const entry = visibleRecords.find(record => record.id === picked) ?? visibleRecords[0];
  const linkBooks = [book, ...seriesBooks.filter((volume) => volume.id !== book.id)];
  const targets: LinkTarget[] = [
    ...linkBooks.flatMap((volume) => volume.entries.map((record) => ({
      entryId: record.id, bookId: volume.id, name: record.title || `Untitled ${singular(record.kind)}`, kind: record.kind, collection: volume.title || "Untitled book",
    }))),
    ...(series?.entries.map((record) => ({
      entryId: record.id, bookId: null, name: record.title || `Untitled ${singular(record.kind)}`, kind: record.kind, collection: series.title || "Series canon",
    })) ?? []),
  ].filter((target) => target.entryId !== entry?.id || target.bookId !== (shared ? null : book.id));
  const selectedKind = shared ? addKind : view;
  const addLabel = `Add ${singular(selectedKind)}`;
  const allIds = new Set(allRecords.map((record) => record.id));
  const chapters = shared ? [] : book.chapters;
  const emptyHeading = shared
    ? (allRecords.length ? "No entries of this kind" : "Start your shared canon")
    : `Add your first ${singular(selectedKind)}`;

  function saveRecords(entries: StoryEntry[]) {
    if (shared && series) onSeriesChange({ ...series, entries });
    if (!shared) onBookChange({ ...book, entries });
  }

  function addEntry() {
    const created = makeEntry(selectedKind);
    saveRecords([...allRecords, created]);
    if (shared && sharedKind !== "all") setSharedKind(selectedKind);
    setSearch("");
    setNewEntryId(created.id);
    setPicked(created.id);
  }

  function deleteEntry(id: string) {
    const ownerId = shared ? null : book.id;
    const entries = allRecords.filter((record) => record.id !== id).map((record) => ({
      ...record,
      links: record.links.filter((link) => link.entryId !== id || link.bookId !== ownerId),
    }));
    if (shared) {
      saveRecords(entries);
    } else {
      onBookChange({
        ...book,
        entries,
        chapters: book.chapters.map((chapter) => ({
          ...chapter,
          povId: chapter.povId === id ? null : chapter.povId,
          locationId: chapter.locationId === id ? null : chapter.locationId,
          characterIds: chapter.characterIds.filter((characterId) => characterId !== id),
        })),
        images: book.images.map((image) => image.entryId === id ? { ...image, entryId: null } : image),
      });
    }
    setPicked(null);
    setNewEntryId(null);
  }

  function openLinkedEntry(id: string) {
    if (records.some((record) => record.id === id)) {
      setSearch("");
      setPicked(id);
    } else if (shared && allIds.has(id)) {
      setSearch("");
      setSharedKind("all");
      setPicked(id);
    } else {
      onOpenEntry?.(id);
    }
  }

  return (
    <>
      {shared && <h3 className={styles.sectionTitle}>Shared canon</h3>}
      <div className={styles.recordTools}>
        <label className={styles.search}>
          <span className={styles.srOnly}>Find a story entry</span>
          <Icon name="search" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find an entry…" />
        </label>
        {shared && (
          <div className={styles.seriesControls}>
            <select aria-label="Filter shared canon" value={sharedKind} onChange={(event) => setSharedKind(event.target.value as EntryKind | "all")}>
              <option value="all">All kinds</option>
              {entryKinds.map((kind) => <option key={kind} value={kind}>{entryMeta[kind].title}</option>)}
            </select>
            <select aria-label="Kind of new shared entry" value={addKind} onChange={(event) => setAddKind(event.target.value as EntryKind)}>
              {entryKinds.map((kind) => <option key={kind} value={kind}>{entryMeta[kind].singular}</option>)}
            </select>
          </div>
        )}
        <button className={styles.add} type="button" onClick={addEntry} disabled={allRecords.length >= 2000}>
          <Icon name="plus" /> {addLabel}
        </button>
      </div>
      <div className={styles.records}>
        <ul className={styles.recordList} aria-label={shared ? "Shared canon entries" : entryMeta[view].title}>
          {visibleRecords.map((record) => (
            <li key={record.id} data-kind={record.kind}>
              <button
                className={styles.recordButton}
                type="button"
                aria-pressed={record.id === entry?.id}
                onClick={() => {
                  setNewEntryId(null);
                  setPicked(record.id);
                }}
              >
                <span className={styles.recordIcon}><Icon name={kindDetails[record.kind].icon} /></span>
                <span className={styles.recordText}>
                  <strong>{record.title || `Untitled ${singular(record.kind)}`}</strong>
                  <small>{entryDescriptor(record) || record.summary || entryMeta[record.kind].singular}</small>
                </span>
                <Icon name="right" />
              </button>
            </li>
          ))}
          {visibleRecords.length === 0 && (
            <li className={styles.emptyList}>{searchTerm ? "No matching entries." : "No entries yet."}</li>
          )}
        </ul>
        {entry ? (
          <EntryEditor
            key={entry.id}
            entry={entry}
            chapters={chapters}
            targets={targets}
            focusTitle={entry.id === newEntryId}
            onChange={(updated) => saveRecords(allRecords.map((record) => record.id === updated.id ? updated : record))}
            onDelete={() => deleteEntry(entry.id)}
            onOpenEntry={openLinkedEntry}
            onOpenChapter={onOpenChapter}
          />
        ) : (
          <div className={styles.empty} data-kind={selectedKind}>
            <span className={styles.headingMark}><Icon name={kindDetails[selectedKind].icon} /></span>
            <h3>{emptyHeading}</h3>
            {shared && !allRecords.length && <p>Keep facts that apply across the series together and link them to individual books.</p>}
          </div>
        )}
      </div>
    </>
  );
}

export function StoryBible(props: StoryBibleProps) {
  const { view, book, series, entryId } = props;
  if (view === "overview") return <Overview {...props} />;
  if (view === "structure") return <StructurePlanning {...props}/>;
  if (view === "history") return <HistoryPlanning {...props}/>;
  const shared = view === "series";
  const detail = shared ? {
    title: "Series",
    icon: "books" as const,
    intro: "Manage the books in this series and the canon they share.",
  } : { ...kindDetails[view], title: entryMeta[view].title };

  return (
    <section className={styles.bible} aria-label={detail.title}>
      <header className={styles.heading} data-kind={view}>
        <div className={styles.headingMark}><Icon name={detail.icon} /></div>
        <div><h2>{detail.title}</h2><p>{detail.intro}</p></div>
      </header>
      {view === "plot" && <PlotPlanning {...props}/>}
      {shared && <SeriesDetails {...props} />}
      {(!shared || series) && (
        <StoryRecords
          key={`${shared ? series?.id : book.id}/${view}/${entryId ?? ""}`}
          {...props}
          view={view}
        />
      )}
      {view === "timeline" && <DatedChapters book={book} onOpenChapter={props.onOpenChapter} />}
    </section>
  );
}
