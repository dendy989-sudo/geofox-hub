"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/admin/icons";
import type { Book, BookFormat, Chapter } from "@/lib/books/model";
import { sectionLabel } from "@/lib/books/model";
import { facingWindow } from "@/lib/books/preview-spreads";
import styles from "./book-preview.module.css";

const trims = {
  trade: { label: "Trade paperback", width: 6, height: 9, margin: .72 },
  digest: { label: "Digest", width: 5, height: 8, margin: .6 },
  manuscript: { label: "US Letter", width: 8.5, height: 11, margin: 1 },
  hardcover: { label: "Hardcover", width: 6.25, height: 9.25, margin: .8 },
} satisfies Record<BookFormat["trim"], { label: string; width: number; height: number; margin: number }>;

const fonts = {
  garamond: { label: "Garamond", family: 'Garamond, "EB Garamond", "Latin Modern Roman", serif' },
  georgia: { label: "Georgia", family: 'Georgia, "Bitstream Charter", "DejaVu Serif", serif' },
  baskerville: { label: "Baskerville", family: 'Baskerville, "Baskerville Old Face", "Libre Baskerville", C059, serif' },
  palatino: { label: "Palatino", family: 'Palatino, "Palatino Linotype", "Book Antiqua", P052, serif' },
  times: { label: "Times New Roman", family: '"Times New Roman", "Liberation Serif", Times, serif' },
} satisfies Record<BookFormat["font"], { label: string; family: string }>;

const pointSizes = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20];
const lineHeights = [1, 1.25, 1.45, 1.5, 1.75, 2, 2.25];

type PreviewPage = {
  chapterId: string;
  title?: string;
  text: string[];
  number: number;
};

type PreviewLayout = {
  bookId: string;
  chapters: Chapter[];
  formatKey: string;
  pages: PreviewPage[];
};

function lastFittingOffset(start: number, end: number, offsetAt: (index: number) => number, fits: (end: number) => boolean) {
  let low = start - 1;
  let high = start;
  let step = 1;

  while (fits(offsetAt(high))) {
    low = high;
    if (low === end) return offsetAt(low);
    high = Math.min(end, high + step);
    step *= 2;
  }

  while (high - low > 1) {
    const middle = Math.floor((high + low) / 2);
    if (fits(offsetAt(middle))) low = middle;
    else high = middle;
  }

  return low < start ? 0 : offsetAt(low);
}

function* paginate(chapters: Chapter[], probe: HTMLDivElement, bodyHeight: number): Generator<PreviewPage> {
  let pageNumber = 0;

  for (const [index, chapter] of chapters.entries()) {
    const title = chapter.title.trim() || sectionLabel(chapters, index);
    let page: PreviewPage = { chapterId: chapter.id, title, text: [], number: ++pageNumber };
    const heading = document.createElement("h3");
    heading.className = styles.chapterHeading;
    heading.textContent = title;
    heading.dir = "auto";
    probe.replaceChildren(heading);

    const paragraphs = chapter.body.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/).filter((part) => part.trim());

    for (const paragraph of paragraphs) {
      const boundaries = Array.from(paragraph.matchAll(/[^ \t\n]+[ \t\n]*|[ \t\n]+/gu), (match) => match.index + match[0].length);
      let graphemes: Intl.Segments | undefined;
      let start = 0;
      let boundary = 0;

      while (start < paragraph.length) {
        const candidate = document.createElement("p");
        candidate.className = styles.paragraph;
        candidate.dir = "auto";
        probe.append(candidate);

        const fits = (end: number) => {
          // Measure oversized candidates in steps so a single long paragraph
          // does not force the browser to lay out text far past the page edge.
          let length = Math.min(end - start, 8192);
          for (;;) {
            candidate.textContent = paragraph.slice(start, start + length);
            if (probe.getBoundingClientRect().height > bodyHeight + .01) return false;
            if (start + length === end) return true;
            length = Math.min(end - start, length * 2);
          }
        };

        while (boundaries[boundary] <= start) boundary++;
        let end = lastFittingOffset(boundary, boundaries.length - 1, (i) => boundaries[i], fits);

        // A single long token can wrap across an otherwise empty page.
        if (!end && !page.title && !page.text.length) {
          if (!graphemes && typeof Intl.Segmenter === "function") {
            graphemes = new Intl.Segmenter().segment(paragraph);
          }
          const offsetAfter = (index: number) => {
            const cluster = graphemes?.containing(index);
            if (cluster) return cluster.index + cluster.segment.length;
            const next = paragraph.charCodeAt(index + 1);
            return index + (next >= 0xdc00 && next <= 0xdfff ? 2 : 1);
          };
          end = lastFittingOffset(start, boundaries[boundary] - 1, offsetAfter, fits) || offsetAfter(start);
        }

        if (end > start) {
          candidate.textContent = paragraph.slice(start, end);
          page.text.push(candidate.textContent);
          start = end;
        } else {
          candidate.remove();
        }

        if (start < paragraph.length) {
          yield page;
          page = { chapterId: chapter.id, text: [], number: ++pageNumber };
          probe.replaceChildren();
        }
      }
    }

    yield page;
  }
}

function pluralPages(count: number) {
  return `${count.toLocaleString()} ${count === 1 ? "page" : "pages"}`;
}

export function BookPreview({ book, activeChapterId, format, onFormatChange }: {
  book: Book;
  activeChapterId?: string;
  format: BookFormat;
  onFormatChange: (format: BookFormat) => void;
}) {
  const [scope, setScope] = useState<"chapter" | "book">("chapter");
  const [display, setDisplay] = useState<"spread" | "single">("spread");
  const [previewChapterId, setPreviewChapterId] = useState<string | undefined>();
  const [width, setWidth] = useState(290);
  const [cursor, setCursor] = useState({ key: "", index: 0 });
  const [layout, setLayout] = useState<PreviewLayout | null>(null);
  const probe = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { chapters } = book;
  const bookId = book.id;
  const trim = trims[format.trim];
  const formatKey = `${format.trim}/${format.font}/${format.size}/${format.leading}`;
  const pageWidth = trim.width * 96;
  const pageHeight = trim.height * 96;
  const margin = trim.margin * 96;
  const bodyHeight = pageHeight - margin * 2;

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = probe.current;
    if (!node) return;
    const pages: PreviewPage[] = [];
    const iterator = paginate(chapters, node, bodyHeight);
    let frame = 0;
    let cancelled = false;

    const measure = () => {
      const stopAt = performance.now() + 8;
      do {
        const item = iterator.next();
        if (item.done) {
          setLayout({ bookId, chapters, formatKey, pages });
          node.replaceChildren();
          return;
        }
        pages.push(item.value);
      } while (performance.now() < stopAt);
      frame = requestAnimationFrame(measure);
    };

    const start = window.setTimeout(() => {
      void (document.fonts?.ready ?? Promise.resolve()).then(() => {
        if (!cancelled) frame = requestAnimationFrame(measure);
      });
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(start);
      cancelAnimationFrame(frame);
      node.replaceChildren();
    };
  }, [bookId, chapters, formatKey, bodyHeight]);

  const matchingLayout = layout?.bookId === bookId && layout.formatKey === formatKey ? layout : null;
  const ready = matchingLayout?.chapters === chapters;
  const pages = matchingLayout?.pages ?? [];
  const chapter = chapters.find(({ id }) => id === (previewChapterId ?? activeChapterId)) ?? chapters[0];
  const chapterPages = pages.filter(({ chapterId }) => chapterId === chapter?.id);
  const shownPages = scope === "chapter" ? chapterPages : pages;
  const cursorKey = `${bookId}/${scope === "chapter" ? chapter?.id ?? "" : "all"}`;
  const pageIndex = Math.min(cursor.key === cursorKey ? cursor.index : 0, Math.max(0, shownPages.length - 1));
  const page = shownPages[pageIndex];
  const spread = display === "spread";
  const pageWindow = facingWindow(shownPages.map(item => item.number), pageIndex, spread);
  const leftPage = pageWindow.left > 0 ? pages[pageWindow.left - 1] : undefined;
  const rightPage = spread ? pages[pageWindow.right - 1] : undefined;
  const gap = 4;
  const spreadWidth = spread ? pageWidth * 2 + gap : pageWidth;
  const scale = Math.max(.05, Math.min(1, width / spreadWidth));
  const visibleNumbers = (spread ? [leftPage, rightPage] : [page]).flatMap(item => item ? [item.number] : []);
  const pageLabel = visibleNumbers.length === 2 ? "Pages " + visibleNumbers.join("–") : "Page " + (visibleNumbers[0] ?? "");
  function renderPage(item: PreviewPage | undefined, side: "left" | "right" | "single") {
    return <article className={styles.sheet} data-side={side} data-blank={!item} aria-label={item ? "Book page " + item.number : "Blank facing page"} key={side}>
      {item && <><div className={styles.pageBody}>
        {item.title && <h3 className={styles.chapterHeading} dir="auto">{item.title}</h3>}
        {item.text.map((paragraph, index) => <p key={index} className={styles.paragraph} dir="auto">{paragraph}</p>)}
      </div><span className={styles.folio} aria-hidden="true">{item.number}</span></>}
    </article>;
  }
  const pageStyles = {
    "--paper-width": `${pageWidth}px`,
    "--paper-height": `${pageHeight}px`,
    "--paper-margin": `${margin}px`,
    "--paper-text-width": `${pageWidth - margin * 2}px`,
    "--paper-scale": scale,
    "--paper-gap": `${gap}px`,
    "--spread-width": `${spreadWidth}px`,
    "--paper-font": fonts[format.font].family,
    "--paper-size": `${format.size}pt`,
    "--paper-leading": format.leading,
  } as CSSProperties;

  return (
    <section aria-label="Manuscript layout" className={styles.preview} style={pageStyles}>
      <div className={styles.previewHeading}><div><span className={styles.eyebrow}>Reading room</span><h2>Book preview</h2><p>See your manuscript as it would appear on the printed page.</p></div><span className={styles.trimLabel}>{trim.label} · {trim.width} × {trim.height} in</span></div>
      <div className={styles.previewControls}>
      <div className={styles.scopes} role="group" aria-label="Preview scope">
        <button type="button" aria-pressed={scope === "chapter"} onClick={() => setScope("chapter")}>Chapter</button>
        <button type="button" aria-pressed={scope === "book"} onClick={() => setScope("book")}>Whole book</button>
      </div>
      <div className={styles.scopes} role="group" aria-label="Page display">
        <button type="button" aria-pressed={spread} onClick={() => setDisplay("spread")}>Facing pages</button>
        <button type="button" aria-pressed={!spread} onClick={() => setDisplay("single")}>Single page</button>
      </div>
      </div>
      {scope === "chapter" && chapter && <div className={styles.fields} style={{ padding: 0, gridTemplateColumns: "minmax(0, 1fr)" }}><label>Preview chapter<select value={chapter.id} onChange={event => setPreviewChapterId(event.target.value)}>{chapters.map((item, index) => <option key={item.id} value={item.id}>{sectionLabel(chapters, index)}{item.title && item.title !== sectionLabel(chapters, index) ? " · " + item.title : ""}</option>)}</select></label></div>}
      <details className={styles.settings}>
        <summary>
          <Icon name="settings" size={15} />
          <span>Page format</span>
          <small>{trim.width} × {trim.height} in</small>
          <Icon name="chevron" size={14} />
        </summary>
        <div className={styles.fields}>
          <label>Trim
            <select value={format.trim} onChange={(event) => onFormatChange({ ...format, trim: event.target.value as BookFormat["trim"] })}>
              {Object.entries(trims).map(([id, option]) => <option key={id} value={id}>{option.label} ({option.width} × {option.height})</option>)}
            </select>
          </label>
          <label>Typeface
            <select value={format.font} onChange={(event) => onFormatChange({ ...format, font: event.target.value as BookFormat["font"] })}>
              {Object.entries(fonts).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
            </select>
          </label>
          <label>Type size
            <select value={format.size} onChange={(event) => onFormatChange({ ...format, size: Number(event.target.value) })}>
              {Array.from(new Set([...pointSizes, format.size])).sort((first, second) => first - second).map((size) => <option key={size} value={size}>{size} pt</option>)}
            </select>
          </label>
          <label>Line spacing
            <select value={format.leading} onChange={(event) => onFormatChange({ ...format, leading: Number(event.target.value) })}>
              {Array.from(new Set([...lineHeights, format.leading])).sort((first, second) => first - second).map((leading) => <option key={leading} value={leading}>{leading}×</option>)}
            </select>
          </label>
        </div>
      </details>
      <div className={styles.statistics} aria-live="polite">
        {chapters.length > 0 && (ready ? <><strong>{pluralPages(pages.length)} in book</strong>{chapter && <span>{pluralPages(chapterPages.length)} in chapter</span>}</> : <span>Measuring page layout…</span>)}
      </div>
      {page && (
        <div className={styles.pagination} aria-label="Preview pages">
          <button type="button" aria-label={spread ? "Previous spread" : "Previous page"} disabled={pageWindow.previous < 0} onClick={() => setCursor({ key: cursorKey, index: pageWindow.previous })}>
            <Icon name="chevron" size={16} className={styles.previous} />
          </button>
          <span aria-live="polite">{pageLabel} <span className={styles.pageCount}>· {pluralPages(shownPages.length)} in {scope === "chapter" ? "chapter" : "book"}</span></span>
          <button type="button" aria-label={spread ? "Next spread" : "Next page"} disabled={pageWindow.next < 0} onClick={() => setCursor({ key: cursorKey, index: pageWindow.next })}>
            <Icon name="chevron" size={16} className={styles.next} />
          </button>
        </div>
      )}
      <div className={styles.stage} data-display={display} ref={stage} aria-busy={chapters.length > 0 && !ready} style={page ? { height: pageHeight * scale } : undefined}>
        {page ? (
          <div className={styles.spread} data-display={display}>
            {spread ? <>{renderPage(leftPage, "left")}{renderPage(rightPage, "right")}</> : renderPage(page, "single")}
          </div>
        ) : (
          <div className={styles.empty}>
            <Icon name="book" size={30} />
            <p>{chapters.length ? "Laying out your pages…" : "Add a chapter to see how your book will look."}</p>
          </div>
        )}
      </div>
      {chapters.length > 0 && <p className={styles.caption}>Estimated interior layout. Facing pages follow the book’s page numbering, so a chapter preview may include its neighboring page. Outline-only sections and final print front/back matter can affect the page count.</p>}
      <div className={`${styles.pageBody} ${styles.probe}`} aria-hidden="true" ref={probe} />
    </section>
  );
}
