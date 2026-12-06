"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  covers, entryKinds, entryMeta, makeBook, makeChapter, makeSeries, orderSections, sectionKind, wordCount, type SectionKind,
  type Book, type Chapter, type EntryKind, type Series, type Note,
} from "@/lib/books/model";
import { BookPageCountProvider, BookPreview } from "./book-preview";
import { Icon, type IconName } from "./icons";
import { InkfoxMark } from "./inkfox-mark";
import { Manuscript } from "./manuscript";
import { ChapterPlanner, type ChapterMode } from "./editorial-workspace";
import { StoryBible } from "./story-bible";
import { StoryFlow, ChapterUnfolding } from "./story-flow";
import { useLibrary } from "./use-library";
import { Notes, WritingTools } from "./writing-tools";
import styles from "./workspace.module.css";

type BookView = "manuscript" | "planner" | "storyflow" | "storyboard" | "decisions" | "notebook" | "overview" | "series" | "structure" | "history" | EntryKind;
type Panel = "notes" | "vision" | "preview" | "assistant";
type CreateKind = "book" | "series";

const tools: { id: Panel; label: string; icon: IconName }[] = [
  { id: "notes", label: "Notes", icon: "note" },
  { id: "vision", label: "Vision board", icon: "image" },
  { id: "preview", label: "Book preview", icon: "book" },
  { id: "assistant", label: "AI assistant", icon: "spark" },
];

function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Cover({ book }: { book: Book }) {
  return <span className={styles.cover} data-cover={book.cover} aria-hidden="true">
    <span className={styles.coverFrame}><Icon name="spark" /><span>{book.title || "Untitled book"}</span><i /></span>
  </span>;
}

function NavButton({ icon, active, children, onClick, color }: {
  icon: IconName; active: boolean; children: ReactNode; onClick: () => void; color?: string;
}) {
  return <button className={styles.navButton} type="button" aria-current={active ? "page" : undefined} onClick={onClick} data-color={color}>
    <Icon name={icon} /><span>{children}</span>
  </button>;
}

function CreationDialog({ kind, allSeries, onClose, onCreate }: {
  kind: CreateKind; allSeries: Series[]; onClose: () => void;
  onCreate: (kind: CreateKind, title: string, seriesId: string | null, cover: Book["cover"]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [seriesId, setSeriesId] = useState("");
  const [cover, setCover] = useState<Book["cover"]>("forest");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim()) onCreate(kind, title.trim(), seriesId || null, cover);
  }

  return <dialog className={styles.dialog} ref={dialog} onCancel={onClose} aria-labelledby="ink-dialog-title">
    <form onSubmit={submit}>
      <div className={styles.dialogHeader}>
        <div><h2 id="ink-dialog-title">{kind === "book" ? "New book" : "New series"}</h2>
          <p>{kind === "book" ? "Give your story a working title." : "Give related books a shared home."}</p></div>
        <button className={styles.iconButton} type="button" onClick={onClose} aria-label="Close dialog"><Icon name="close" /></button>
      </div>
      <label>Title<input autoFocus maxLength={180} required value={title} onChange={event => setTitle(event.target.value)} /></label>
      {kind === "book" && <>
        <label>Series
          <select value={seriesId} onChange={event => setSeriesId(event.target.value)}>
            <option value="">Standalone book</option>
            {allSeries.map(series => <option key={series.id} value={series.id}>{series.title || "Untitled series"}</option>)}
          </select>
        </label>
        <fieldset className={styles.swatches}><legend>Cover color</legend>{covers.map(color =>
          <label data-cover={color} title={color} key={color}>
            <input type="radio" name="cover" value={color} checked={color === cover} onChange={() => setCover(color)} />
            <span className={styles.visuallyHidden}>{color}</span>{color === cover && <Icon name="check" />}
          </label>
        )}</fieldset>
      </>}
      <div className={styles.dialogActions}>
        <button className={styles.secondary} type="button" onClick={onClose}>Cancel</button>
        <button className={styles.primary} type="submit" disabled={!title.trim()}><Icon name="plus" /> Create {kind}</button>
      </div>
    </form>
  </dialog>;
}

export default function InkfoxWorkspace() {
  const data = useLibrary();
  const [bookId, setBookId] = useState<string | null>(null);
  const [view, setCurrentView] = useState<BookView>("planner");
  const [chapterMode, setChapterMode] = useState<ChapterMode>("write");
  const [chapterId, setChapterId] = useState<string>();
  const [entryId, setEntryId] = useState<string>();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [lastTool, setLastTool] = useState<Exclude<Panel, "preview">>("notes");
  const [create, setCreate] = useState<CreateKind | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [query, setQuery] = useState("");
  const book = data.library.books.find(item => item.id === bookId);
  const series = data.library.series.find(item => item.id === book?.seriesId) ?? null;
  const seriesBooks = series
    ? data.library.books.filter(item => item.seriesId === series.id).sort((a, b) => a.seriesOrder - b.seriesOrder)
    : [];
  const chapter = book?.chapters.find(item => item.id === chapterId) ?? book?.chapters[0];
  const ready = data.status !== "loading" && data.status !== "load-error";

  function setView(next: BookView) {
    setCurrentView(next);
    setPanel(current => current === "preview" ? null : current);
  }

  function openBook(id: string) {
    if (id !== bookId) {
      setChapterId(undefined);
      setEntryId(undefined);
      setPanel(null);
    }
    setBookId(id);
    setView("planner");
    setMobileNav(false);
  }

  function goLibrary() {
    setBookId(null);
    setPanel(null);
    setMobileNav(false);
  }

  function updateBook(next: Book) {
    data.update(library => ({
      ...library,
      books: library.books.map(current => current.id === next.id ? { ...next, updatedAt: new Date().toISOString() } : current),
    }));
  }

  function updateSeries(next: Series) {
    data.update(library => ({
      ...library,
      series: library.series.map(current => current.id === next.id ? { ...next, updatedAt: new Date().toISOString() } : current),
    }));
  }

  // Move notes between book and series in a single library update/save.
  function updateScopedNotes(bookNotes: Note[], seriesNotes?: Note[]) {
    if (!book) return;
    const stamp = new Date().toISOString();
    data.update(library => ({
      ...library,
      books: library.books.map(current => current.id === book.id ? { ...current, notes: bookNotes, updatedAt: stamp } : current),
      series: seriesNotes && series ? library.series.map(current => current.id === series.id ? { ...current, notes: seriesNotes, updatedAt: stamp } : current) : library.series,
    }));
  }

  function createProject(kind: CreateKind, title: string, seriesId: string | null, cover: Book["cover"]) {
    setQuery("");
    setCreate(null);
    if (kind === "series") {
      const created = makeSeries(title);
      data.update(library => ({ ...library, series: [...library.series, created] }));
      return;
    }
    const order = data.library.books.reduce((last, existing) => existing.seriesId === seriesId ? Math.max(last, existing.seriesOrder) : last, 0);
    const created = makeBook(title, seriesId, seriesId ? Math.min(order + 1, 1000) : 1, cover);
    data.update(library => ({ ...library, books: [...library.books, created] }));
    openBook(created.id);
    setView("overview");
  }

  function openChapter(id: string, mode: ChapterMode = "plan") {
    setChapterId(id);
    setChapterMode(mode);
    setView("manuscript");
    setMobileNav(false);
  }

  function openStoryboard(id: string) {
    setChapterId(id);
    setCurrentView("storyboard");
    setPanel(null);
    setMobileNav(false);
  }

  function addChapter(kind: SectionKind) {
    if (!book) return;
    const added = makeChapter(book.chapters.filter(item => sectionKind(item) === "chapter").length + 1, kind);
    updateBook({ ...book, chapters: orderSections([...book.chapters, added]) });
    openChapter(added.id, "write");
  }

  function changeChapter(next: Chapter) {
    if (book) updateBook({ ...book, chapters: book.chapters.map(item => item.id === next.id ? next : item) });
  }

  function moveChapter(delta: number) {
    if (!book || !chapter) return;
    const chapters = [...book.chapters];
    const current = chapters.findIndex(item => item.id === chapter.id);
    const target = current + delta;
    if (target < 0 || target >= chapters.length || sectionKind(chapters[target]) !== sectionKind(chapter)) return;
    chapters.splice(current, 1);
    chapters.splice(target, 0, chapter);
    updateBook({ ...book, chapters });
  }

  function confirmRemoveChapter() {
    if (!book || !chapter || !window.confirm(`Delete “${chapter.title || "Untitled chapter"}” and its draft?`)) return;
    const position = book.chapters.findIndex(item => item.id === chapter.id);
    const chapters = book.chapters.filter(item => item.id !== chapter.id);
    updateBook({ ...book, chapters });
    setChapterId(chapters[Math.min(position, chapters.length - 1)]?.id);
  }

  function togglePanel(next: Panel) {
    setPanel(panel === next ? null : next);
    if (next !== "preview") setLastTool(next);
  }

  function openSource(source: { id: string; bookId: string | null; kind: string }) {
    const sourceBook = data.library.books.find(item => item.id === source.bookId);
    const sourceEntry = sourceBook?.entries.find(item => item.id === source.id) ?? series?.entries.find(item => item.id === source.id);
    if (sourceBook && sourceBook.id !== bookId) openBook(sourceBook.id);
    if (sourceBook?.chapters.some(item => item.id === source.id)) {
      openChapter(source.id);
    } else if (sourceEntry) {
      setEntryId(source.id);
      setView(source.bookId ? sourceEntry.kind : "series");
    } else if (sourceBook?.notes.some(item => item.id === source.id) || (!source.bookId && series?.notes?.some(item => item.id === source.id))) {
      setEntryId(source.id);
      setLastTool("notes");
      setPanel("notes");
    } else if (sourceBook?.images.some(item => item.id === source.id)) {
      setEntryId(source.id);
      setLastTool("vision");
      setPanel("vision");
    } else {
      setView(source.bookId ? "overview" : "series");
    }
  }

  function openLinkedEntry(id: string) {
    const sourceBook = [book, ...seriesBooks].find(volume => volume?.entries.some(record => record.id === id));
    openSource({ id, bookId: sourceBook?.id ?? null, kind: "entry" });
  }

  const saveLabel = { loading: "Opening library", "load-error": "Library unavailable", saved: "All changes saved",
    pending: "Unsaved changes", saving: "Saving…", error: "Save failed", conflict: "Save conflict" }[data.status];

  return <main className={styles.app} id="main-content">
    <header className={styles.top}>
      <div className={styles.brandGroup}>
        <button type="button" className={`${styles.iconButton} ${styles.mobileMenu}`} aria-label="Toggle navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)}><Icon name="menu" /></button>
        <button className={styles.brand} type="button" onClick={goLibrary}><InkfoxMark size={36} /><span>Inkfox</span></button>
        <a href="/hub" className={styles.hubLink} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !["pending", "saving", "error", "conflict"].includes(data.status)) return;
          event.preventDefault();
          void data.save().then(revision => { if (revision !== null) window.location.assign("/hub"); });
        }}><Icon name="back" /><span>GeoFox Hub</span></a>
      </div>
      <div className={styles.topRight}>
        <span className={styles.saveStatus} data-status={data.status} role="status"><span />{saveLabel}</span>
        {!book && <button className={styles.primary} type="button" disabled={!ready} onClick={() => setCreate("book")}><Icon name="plus" /> New book</button>}
        {book && <button className={styles.secondary} type="button" onClick={() => {
          const manuscript = [book.title, book.subtitle, ...book.chapters.map(item => `${item.title}\n\n${item.body}`)].filter(Boolean).join("\n\n");
          download(manuscript, `${book.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "manuscript"}.txt`, "text/plain;charset=utf-8");
        }}><Icon name="download" /><span>Export manuscript</span></button>}
      </div>
    </header>
    <div className={styles.shell}>
      <aside className={styles.sidebar} data-open={mobileNav} aria-label="Inkfox navigation">
        <div className={styles.sidebarNav}>
          <NavButton icon="books" active={!book} onClick={goLibrary}>My library</NavButton>
          {book ? <>
            <div className={styles.sidebarBook}><Cover book={book} /><div><strong>{book.title || "Untitled book"}</strong><span>{series?.title || "Standalone book"}</span></div></div>
            <p className={styles.navHeading}>WRITE</p>
            <NavButton icon="grid" active={view === "overview"} onClick={() => { setView("overview"); setMobileNav(false); }}>Book overview</NavButton>
            <NavButton icon="route" active={view === "planner"} onClick={() => { setView("planner"); setMobileNav(false); }}>Chapter planner</NavButton>
            <NavButton icon="pen" active={view === "manuscript"} onClick={() => { setView("manuscript"); setChapterMode("write"); setMobileNav(false); }}>Manuscript</NavButton>
            <p className={styles.navHeading}>STORY DEVELOPMENT</p>
            <NavButton icon="route" active={view === "storyflow"} onClick={() => { setCurrentView("storyflow"); setPanel(null); setMobileNav(false); }}>Story Flow</NavButton>
            <NavButton icon="image" active={view === "storyboard"} onClick={() => { if(chapter) openStoryboard(chapter.id); else {setCurrentView("storyboard");setPanel(null);setMobileNav(false);} }}>Chapter Unfolding</NavButton>
            <p className={styles.navHeading}>REVIEW &amp; ORGANIZE</p>
            <NavButton icon="eye" active={view === "decisions"} onClick={() => { setView("decisions"); setMobileNav(false); }}>Open decisions</NavButton>
            <NavButton icon="note" active={view === "notebook"} onClick={() => { setView("notebook"); setMobileNav(false); }}>Book notebook</NavButton>
            <p className={styles.navHeading}>STORY BIBLE</p>
            <NavButton icon="route" active={view === "structure"} onClick={() => {setView("structure");setMobileNav(false);}}>Structure</NavButton><NavButton icon="books" active={view === "history"} onClick={() => {setView("history");setMobileNav(false);}}>History</NavButton>
            {entryKinds.map(kind => <NavButton icon={entryMeta[kind].icon as IconName} color={entryMeta[kind].color} key={kind} active={view === kind}
              onClick={() => { setView(kind); setEntryId(undefined); setMobileNav(false); }}>{entryMeta[kind].title}</NavButton>)}
            {series && <><p className={styles.navHeading}>CONNECTED BOOKS</p><NavButton icon="books" active={view === "series"} onClick={() => { setView("series"); setEntryId(undefined); setMobileNav(false); }}>Series canon</NavButton></>}
          </> : <>
            <p className={styles.navHeading}>COLLECTIONS</p>
            {data.library.series.map(item => <a key={item.id} href={`#series-${item.id}`} onClick={() => { setQuery(""); setMobileNav(false); }} className={styles.seriesLink}><Icon name="books" /> {item.title || "Untitled series"}</a>)}
            <button type="button" className={styles.quiet} disabled={!ready} onClick={() => setCreate("series")}><Icon name="plus" /> New series</button>
          </>}
        </div>
        <div className={styles.privateLabel}><Icon name="lock" /> Private workspace</div>
      </aside>

      <div className={styles.main}>
        {(data.status === "error" || data.status === "conflict") && <div className={styles.warning} role="alert">
          <span>{data.error}</span>
          <button type="button" onClick={() => download(JSON.stringify(data.library, null, 2), "inkfox-unsaved-library.json", "application/json")}>Download unsaved copy</button>
          {data.status === "conflict"
            ? <button type="button" onClick={() => { if (window.confirm("Reload the latest saved library and discard the unsaved changes in this tab?")) void data.load(); }}>Reload saved library</button>
            : <button type="button" onClick={() => void data.save()}>Retry save</button>}
        </div>}
        {!ready ? <div className={styles.blank}>
          <span className={styles.blankIcon}><Icon name="books" /></span>
          <h1>{data.status === "loading" ? "Opening your library" : "Your library is unavailable"}</h1>
          {data.error && <p role="alert">{data.error}</p>}
          {data.status === "load-error" && <button className={styles.primary} type="button" onClick={() => void data.load()}>Try again</button>}
        </div> : book ? <BookPageCountProvider key={book.id} book={book}>
          <div className={styles.bookTop}>
            <div className={styles.breadcrumb}><button type="button" onClick={goLibrary}>My library</button><Icon name="right" /><strong>{book.title || "Untitled book"}</strong></div>
            <nav className={styles.tools} aria-label="Writing tools">
              {tools.map(tool => <button key={tool.id} className={styles.tool} type="button" aria-pressed={tool.id === panel} onClick={() => togglePanel(tool.id)}><Icon name={tool.icon} /><span>{tool.label}</span></button>)}
            </nav>
          </div>
          <div className={styles.bookGrid} data-panel={Boolean(panel && panel !== "preview")} data-preview={panel === "preview"}>
            <div className={styles.working}>
              {view === "manuscript"
                ? <Manuscript key={chapter?.id??book.id} book={book} chapter={chapter} series={series} mode={chapterMode} onMode={setChapterMode} onPlanner={() => setView("planner")} onAdd={addChapter} onChange={changeChapter} onSelect={id => openChapter(id, chapterMode)} onMove={moveChapter} onRemove={confirmRemoveChapter} />
                : view === "planner" || view === "decisions" ? <ChapterPlanner key={book.id + "/" + view} book={book} onOpen={openChapter} onAdd={() => addChapter("chapter")} initialFilter={view === "decisions" ? "decisions" : "all"} />
                : view === "storyflow" ? <StoryFlow key={book.id} book={book} series={series} onOpen={openStoryboard} onChapterChange={changeChapter} />
                : view === "storyboard" ? <ChapterUnfolding key={chapter?.id ?? book.id} book={book} chapter={chapter} series={series} onSelect={openStoryboard} onBack={() => {setCurrentView("storyflow");setPanel(null);}} onChange={changeChapter} onOpen={openChapter} />
                : view === "notebook" ? <Notes key={book.id} notebook book={book} series={series} activeChapterId={chapter?.id} onNotesChange={updateScopedNotes} />
                : <StoryBible key={book.id} view={view} book={book} series={series} seriesBooks={seriesBooks} availableSeries={data.library.series}
                    entryId={entryId} onOpenEntry={openLinkedEntry} onOpenChapter={id => openChapter(id, "plan")} onBookChange={updateBook} onSeriesChange={updateSeries} onOpenBook={openBook} />}
            </div>
            <aside className={styles.panel} aria-label={tools.find(tool => tool.id === panel)?.label ?? "Writing tools"} hidden={!panel}>
              {panel && <header className={styles.panelHeader}>
                <span className={styles.panelIcon}><Icon name={tools.find(tool => tool.id === panel)?.icon ?? "note"} /></span>
                <h2>{tools.find(tool => tool.id === panel)?.label}</h2>
                {panel === "vision" && <button type="button" className={styles.iconButton} aria-label="Add an image" title="Add an image" disabled={book.images.length >= 250} onClick={()=>document.getElementById("inkfox-vision-upload")?.click()}><Icon name="plus" /></button>}
                <button className={styles.iconButton} type="button" onClick={() => setPanel(null)} aria-label="Close writing panel"><Icon name="close" /></button>
              </header>}
              {panel === "preview" && <BookPreview book={book} activeChapterId={chapter?.id} format={book.format} onFormatChange={format => updateBook({ ...book, format })} onChapterChange={changeChapter} onClose={()=>setPanel(null)} renderTools={(tool,chapterId)=><WritingTools key={book.id} panel={tool} book={book} series={series} activeChapterId={chapterId} sourceId={entryId} onBookChange={updateBook} onNotesChange={updateScopedNotes} onSave={data.save} onApplyImport={data.applyImportedBook} onOpenSource={openSource} />} />}
              {panel !== "preview" && <div hidden={!panel}>
                <WritingTools key={book.id} panel={lastTool} book={book} series={series} activeChapterId={view==="manuscript"||view==="storyboard"?chapter?.id:undefined} sourceId={entryId}
                  onBookChange={updateBook} onNotesChange={updateScopedNotes} onSave={data.save} onApplyImport={data.applyImportedBook} onOpenSource={openSource} />
              </div>}
            </aside>
          </div>
        </BookPageCountProvider> : <LibraryHome books={data.library.books} allSeries={data.library.series} query={query} onQuery={setQuery} onOpen={openBook}
          onNewBook={() => setCreate("book")} onNewSeries={() => setCreate("series")} onSeriesChange={updateSeries} />}
      </div>
    </div>
    {create && <CreationDialog key={create} kind={create} allSeries={data.library.series} onClose={() => setCreate(null)} onCreate={createProject} />}
  </main>;
}

function LibraryHome({ books, allSeries, query, onQuery, onOpen, onNewBook, onNewSeries, onSeriesChange }: {
  books: Book[]; allSeries: Series[]; query: string; onQuery: (query: string) => void;
  onOpen: (id: string) => void; onNewBook: () => void; onNewSeries: () => void; onSeriesChange: (series: Series) => void;
}) {
  const normalized = query.trim().toLocaleLowerCase();
  const matching = books.filter(book => [book.title, book.genre, book.subtitle, allSeries.find(item => item.id === book.seriesId)?.title].some(value => value?.toLocaleLowerCase().includes(normalized)));
  const standalone = matching.filter(book => !book.seriesId || !allSeries.some(item => item.id === book.seriesId));
  const grouping = allSeries.filter(series => !normalized || series.title.toLocaleLowerCase().includes(normalized) || matching.some(book => book.seriesId === series.id));

  return <div className={styles.library}>
    <section className={styles.hero}>
      <h1>My library</h1>
      <p>Draft your books, build their worlds, and keep every story thread within reach.</p>
      <button className={styles.heroButton} type="button" onClick={onNewBook}><Icon name="plus" /> {books.length ? "New book" : "Create your first book"}</button>
    </section>
    <section className={styles.collection}>
      <div className={styles.collectionHeader}>
        <div><h2>Your books</h2><p>{books.length} {books.length === 1 ? "book" : "books"} <span>·</span> {allSeries.length} {allSeries.length === 1 ? "series" : "series"}</p></div>
        <div className={styles.collectionTools}>
          {(books.length > 0 || allSeries.length > 0) && <label className={styles.search}><Icon name="search" /><span className={styles.visuallyHidden}>Search library</span><input value={query} onChange={event => onQuery(event.target.value)} placeholder="Search library" type="search" /></label>}
          <button className={styles.secondary} type="button" onClick={onNewSeries}><Icon name="plus" /> New series</button>
        </div>
      </div>
      {!books.length && !allSeries.length && <div className={styles.emptyShelf}>
        <span className={styles.blankIcon}><Icon name="book" /></span>
        <h3>Your shelf is empty</h3>
        <p>Create a standalone book or start a series to connect books that share a world.</p>
      </div>}
      {normalized && !matching.length && !grouping.length && <p className={styles.shelfMessage}>No books or series match “{query.trim()}”.</p>}
      {standalone.length > 0 && <div className={styles.shelf}>{standalone.map(book => <BookCard key={book.id} book={book} onOpen={onOpen} />)}</div>}
      {grouping.map(series => {
        const members = matching.filter(book => book.seriesId === series.id).sort((a, b) => a.seriesOrder - b.seriesOrder);
        return <section className={styles.seriesShelf} key={series.id} id={`series-${series.id}`}>
          <div className={styles.seriesHead}><span><Icon name="books" /></span><input aria-label={`Series title, ${series.title || "Untitled series"}`} value={series.title} maxLength={180} onChange={event => onSeriesChange({ ...series, title: event.target.value })} placeholder="Untitled series" /></div>
          {members.length > 0 ? <div className={styles.shelf}>{members.map(book => <BookCard key={book.id} book={book} onOpen={onOpen} inSeries />)}</div> :
            <p className={styles.shelfMessage}>{normalized ? "No matching books in this series." : "Choose this series when creating a book, or assign an existing book from its overview."}</p>}
        </section>;
      })}
    </section>
  </div>;
}

function BookCard({ book, onOpen, inSeries }: { book: Book; onOpen: (id: string) => void; inSeries?: boolean }) {
  const words = book.chapters.reduce((total, chapter) => total + wordCount(chapter.body), 0);
  return <button type="button" className={styles.bookCard} onClick={() => onOpen(book.id)}>
    <Cover book={book} />
    <span className={styles.cardText}>
      {inSeries && <span className={styles.cardStatus}>BOOK {book.seriesOrder}</span>}
      <strong>{book.title || "Untitled book"}</strong>
      <span>{book.genre || book.subtitle || (book.chapters.length ? `${book.chapters.length} ${book.chapters.length === 1 ? "chapter" : "chapters"}` : "New manuscript")}</span>
      <small>{words.toLocaleString()} words</small>
    </span><Icon name="right" />
  </button>;
}
