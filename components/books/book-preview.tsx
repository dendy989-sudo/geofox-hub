"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/admin/icons";
import type { Book, BookFormat, Chapter, ChapterArt, InteriorDesign } from "@/lib/books/model";
import { sectionLabel, wordCount } from "@/lib/books/model";
import { estimateFinalPages, summarizePages } from "@/lib/books/page-estimates";
import { facingWindow } from "@/lib/books/preview-spreads";
import { createDropCapTypesetter, type DropCapLayout } from "@/lib/books/drop-cap";
import { bookTrims, fitPageScale, hasCornerArt, hasHeadingArt, hasWatermark, prepareParagraphs, sceneBreakText, resolveChapterArt, resolveDesign } from "@/lib/books/interior-design";
import { InteriorControls, fontOptions } from "./interior-controls";
import { BookOrnament } from "./book-ornaments";
import { runs, styleRun, sliceStyles, messageRole, messageParagraphStyle, type TextStyle } from "@/lib/books/text-styles";
import { ManuscriptFind } from "./manuscript-find";
import { StyledText, ManuscriptFormat } from "./manuscript-format";
import styles from "./book-preview.module.css";

type PageParagraph = { text: string; indent: boolean; scene: boolean; dropCap: DropCapLayout | null; formatting?: TextStyle[]; messageRole?: "header" | "body" };
type PoetryRole = "poem" | "part" | "title" | "copyright" | "contents" | "back" | "front";
function isPoetry(book: Book) { return /\bpoetry\b/i.test(book.genre); }

// Poetry books can use the existing editable manuscript records and custom
// overview sections. No private manuscript text is bundled in the application.
function poetryRoles(book: Book): Map<string, PoetryRole> | undefined {
  if (!isPoetry(book)) return undefined;
  const groups = new Map<string,string>();
  for (const section of book.overviewSections ?? [])
    for (const id of section.chapterIds) groups.set(id, section.title);
  return new Map(book.chapters.map(chapter => {
    const group = groups.get(chapter.id) ?? "";
    const title = chapter.title.trim();
    let role: PoetryRole = "poem";
    if (/^front matter$/i.test(group.trim())) {
      role = title === book.title.trim() ? "title" : /^copyright$/i.test(title) ? "copyright" : /^contents$/i.test(title) ? "contents" : "front";
    } else if (/^back matter$/i.test(group.trim())) role = "back";
    else if (group === chapter.title && /^part\b/i.test(title)) role = "part";
    return [chapter.id,role];
  }));
}
function poetryHeadingStyle(role?: PoetryRole): CSSProperties {
  if (role === "title" || role === "part") return { paddingTop: "1.65in", fontWeight: 400, whiteSpace: "pre-line", lineHeight: 1.25 };
  if (role) return { fontWeight: 400, paddingTop: role === "copyright" ? ".65in" : "var(--chapter-drop)" };
  return {};
}
function poetryHeading(title: string, role?: PoetryRole) {
  return role === "part" ? title.replace(/\s+[—–]\s+/, "\n") : title;
}
function poetryParagraphStyle(role?: PoetryRole): CSSProperties {
  if (role === "title" || role === "part" || role === "front") return { textAlign: "center", textIndent: 0 };
  if (role === "copyright") return { textAlign: "left", fontSize: "9pt", lineHeight: 1.4, textIndent: 0 };
  if (role === "contents") return { textAlign: "left", textIndent: 0, fontSize: "10pt", lineHeight: 1.45 };
  if (role) return { textAlign: "left", whiteSpace: "pre-wrap", textIndent: 0 };
  return {};
}
const contentsRowStyle: CSSProperties = { display: "flex", justifyContent: "space-between", gap: "1em", alignItems: "baseline" };
const contentsNumberStyle: CSSProperties = { flexShrink: 0, fontVariantNumeric: "tabular-nums" };
function contentsLines(text: string) { return text.split("\n").filter(line => line.trim()); }
function contentsIsPart(line: string) { return /^Part\s+[IVXLCDM]+\b/i.test(line.trim()); }

type PreviewPage = {
  poetryRole?: PoetryRole;
  chapterId: string;
  title?: string;
  art?: ChapterArt;
  text: PageParagraph[];
  number: number;
  blank?: boolean;
  overflow?: boolean;
};
type PreviewLayout = { bookId: string; chapters: Chapter[]; formatKey: string; pages: PreviewPage[] };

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


function* paginate(chapters: Chapter[], probe: HTMLDivElement, bodyHeight: number, design: InteriorDesign, includeOutlines: boolean, publicationRole?: PoetryRole): Generator<PreviewPage> {
  let pageNumber = 0;
  const typesetDropCap = publicationRole ? () => null : createDropCapTypesetter(probe);
  for (const [index, chapter] of chapters.entries()) {
    if (!includeOutlines && !chapter.body.trim()) continue;
    if (design.rectoStart && (pageNumber + 1) % 2 === 0) {
      yield { chapterId: "", blank: true, text: [], number: ++pageNumber };
    }
    const title = chapter.title.trim() || sectionLabel(chapters, index);
    const art = resolveChapterArt(design, chapter.id);
    let page: PreviewPage = { chapterId: chapter.id, title, art, text: [], number: ++pageNumber, poetryRole: publicationRole };
    const heading = document.createElement("h3");
    heading.className = styles.chapterHeading;
    heading.textContent = poetryHeading(title, publicationRole);
    Object.assign(heading.style, poetryHeadingStyle(publicationRole));
    heading.dir = "auto";
    probe.replaceChildren(heading);
    if (hasHeadingArt(art)) {
      const ornament = document.createElement("div");
      ornament.className = styles.headingOrnament;
      probe.append(ornament);
    }
    if (art.hint.trim()) {
      const hint = document.createElement("p");
      hint.className = styles.chapterHint;
      hint.textContent = art.hint.trim();
      hint.dir = "auto";
      probe.append(hint);
    }
    if (probe.getBoundingClientRect().height > bodyHeight + .01) page.overflow = true;

    let opening = true;
    let chapterOpening = true;
    let sourceCursor = 0;
    for (const item of prepareParagraphs(chapter.body, publicationRole ? false : design.autoFormat)) {
      const paragraph = item.scene ? sceneBreakText(item.text,design.sceneBreaks) : item.text;
      const sourceIndex = chapter.body.indexOf(item.text, sourceCursor);
      if(sourceIndex >= 0) sourceCursor = sourceIndex + item.text.length;
      const formatting = sourceIndex >= 0 && paragraph === item.text ? sliceStyles(chapter.textStyles,sourceIndex,sourceIndex+paragraph.length) : [];
      const role=messageRole(paragraph,formatting);
      const initial = chapterOpening && !item.scene && !role ? typesetDropCap(paragraph, formatting) : null;
      function fill(node: HTMLElement, start:number,end:number, dropCap:DropCapLayout | null) {
        const value=paragraph.slice(start,end);
        if (publicationRole === "contents") {
          node.replaceChildren(...contentsLines(value).map(line => {
            const row = document.createElement("span");
            Object.assign(row.style, contentsRowStyle);
            const name = document.createElement("span");
            name.textContent = line.trim();
            if (contentsIsPart(line)) name.style.fontWeight = "600";
            const number = document.createElement("span");
            Object.assign(number.style, contentsNumberStyle);
            number.textContent = "000";
            row.append(name,number);
            return row;
          }));
          return;
        }
        const marks=sliceStyles(formatting,start,end);
        const styledNodes=(text:string,styles:TextStyle[])=>runs(text,styles).map(run=>{const span=document.createElement("span");Object.assign(span.style,styleRun(run.kinds,run.text));span.textContent=run.text;return span;});
        if(!dropCap){node.replaceChildren(...styledNodes(value,marks));return;}
        const cap=document.createElement("span");
        cap.className=styles.dropCap;Object.assign(cap.style,dropCap.box);
        const prefix=document.createElement("span");prefix.className=styles.dropCapPrefix;
        prefix.append(...styledNodes(value.slice(0,dropCap.start),sliceStyles(marks,0,dropCap.start)));
        const letter=document.createElement("span");letter.className=styles.dropCapLetter;
        Object.assign(letter.style,dropCap.letter);letter.textContent=value.slice(dropCap.start,dropCap.end);
        cap.append(prefix,letter);
        node.replaceChildren(cap,...styledNodes(value.slice(dropCap.end),sliceStyles(marks,dropCap.end,value.length)));
      }
      const boundaries = Array.from(paragraph.matchAll(publicationRole ? /[^\n]+\n?|\n/gu : /[^ \t\n]+[ \t\n]*|[ \t\n]+/gu), match => match.index + match[0].length);
      let graphemes: Intl.Segments | undefined;
      let start = 0;
      let boundary = 0;
      while (start < paragraph.length) {
        const candidate = document.createElement("p");
        candidate.className = styles.paragraph;
        candidate.dir = "auto";
        const indent = !publicationRole && !item.scene && start === 0 && (!opening || design.openingIndent);
        const dropCap = start === 0 ? initial : null;
        candidate.dataset.dropCap = String(Boolean(dropCap));
        candidate.dataset.indent = String(indent);
        candidate.dataset.scene = String(item.scene);
        Object.assign(candidate.style,messageParagraphStyle(role),poetryParagraphStyle(publicationRole));
        probe.append(candidate);
        const fits = (end: number) => {
          let length = Math.min(end - start, 8192);
          for (;;) {
            fill(candidate,start,start+length,dropCap);
            if (probe.getBoundingClientRect().height > bodyHeight + .01) return false;
            if (start + length === end) return true;
            length = Math.min(end - start, length * 2);
          }
        };
        // A verse stanza that does not fit the remaining page starts on the
        // next page. Oversized stanzas can still split at line boundaries.
        if (publicationRole === "poem" && start === 0 && page.text.length && !fits(paragraph.length)) {
          candidate.remove();
          yield page;
          page = { chapterId: chapter.id, art, text: [], number: ++pageNumber, poetryRole: publicationRole };
          probe.replaceChildren();
          continue;
        }
        while (boundaries[boundary] <= start || (dropCap && boundaries[boundary] < dropCap.end)) boundary++;
        let end = lastFittingOffset(boundary, boundaries.length - 1, i => boundaries[i], fits);
        if (!end && !page.title && !page.text.length) {
          if (!graphemes && typeof Intl.Segmenter === "function") graphemes = new Intl.Segmenter().segment(paragraph);
          const offsetAfter = (i: number) => {
            const cluster = graphemes?.containing(i);
            if (cluster) return Math.max(dropCap?.end ?? 0, cluster.index + cluster.segment.length);
            const next = paragraph.charCodeAt(i + 1);
            return Math.max(dropCap?.end ?? 0, i + (next >= 0xdc00 && next <= 0xdfff ? 2 : 1));
          };
          end = lastFittingOffset(start, boundaries[boundary] - 1, offsetAfter, fits) || offsetAfter(start);
        }
        if (end > start) {
          fill(candidate,start,end,dropCap);
          page.text.push({ text: paragraph.slice(start,end), indent, scene: item.scene, dropCap, formatting:sliceStyles(formatting,start,end), messageRole:role });
          if (!item.scene) chapterOpening = false;
          start = end;
        } else candidate.remove();
        if (start < paragraph.length) {
          yield page;
          page = { chapterId: chapter.id, art, text: [], number: ++pageNumber, poetryRole: publicationRole };
          probe.replaceChildren();
        }
      }
      opening = item.scene;
    }
    yield page;
  }
}

function PreviewParagraphText({paragraph}:{paragraph:PageParagraph}) {
  const {text,formatting,dropCap}=paragraph;
  if(!dropCap)return <StyledText text={text} styles={formatting}/>;
  return <><span className={styles.dropCap} style={dropCap.box}><span className={styles.dropCapPrefix}><StyledText text={text.slice(0,dropCap.start)} styles={sliceStyles(formatting,0,dropCap.start)}/></span><span className={styles.dropCapLetter} style={dropCap.letter}>{text.slice(dropCap.start,dropCap.end)}</span></span><StyledText text={text.slice(dropCap.end)} styles={sliceStyles(formatting,dropCap.end,text.length)}/></>;
}

// Reuse measured pages for untouched chapters during live editing. Page numbers
// and recto blanks are reassigned from the current chapter order.
function* paginateLive(chapters: Chapter[], probe: HTMLDivElement, bodyHeight: number, design: InteriorDesign, includeOutlines: boolean, previous: PreviewLayout | null, roles?: ReadonlyMap<string,PoetryRole>): Generator<PreviewPage> {
  const oldChapters = new Map(previous?.chapters.map((chapter,index)=>[chapter.id,{chapter,index}]) ?? []);
  const oldPages = new Map<string,PreviewPage[]>();
  for(const page of previous?.pages??[]) {
    if(page.blank)continue;
    const list=oldPages.get(page.chapterId)??[];
    list.push(page);oldPages.set(page.chapterId,list);
  }
  let number=0;
  for(const [index,chapter] of chapters.entries()){
    if(!includeOutlines&&!chapter.body.trim())continue;
    if(design.rectoStart&&(number+1)%2===0)yield {chapterId:"",blank:true,text:[],number:++number};
    const old=oldChapters.get(chapter.id);
    const cached=oldPages.get(chapter.id);
    const publicationRole = roles?.get(chapter.id);
    const title=chapter.title.trim()||sectionLabel(chapters,index);
    const unchanged=old&&cached?.length&&cached[0].poetryRole===publicationRole&&old.chapter.body===chapter.body&&
      (old.chapter.title.trim()||sectionLabel(previous!.chapters,old.index))===title&&
      (old.chapter.textStyles===chapter.textStyles||JSON.stringify(old.chapter.textStyles)===JSON.stringify(chapter.textStyles));
    const source=unchanged?cached!:paginate([{...chapter,title}],probe,bodyHeight,design,includeOutlines,publicationRole);
    for(const page of source)if(!page.blank)yield {...page,number:++number};
  }
}

function pluralPages(count: number) {
  return `${count.toLocaleString()} ${count === 1 ? "page" : "pages"}`;
}

// Book Overview uses the same measurement CSS and paginator as Book Preview.
function pageStyleVariables(format: BookFormat, design: InteriorDesign, scale = 1, spreadWidth?: number) {
  const trim=bookTrims[format.trim], pageWidth=trim.width*96, pageHeight=trim.height*96;
  const bodyWidth=pageWidth-(design.marginInside+design.marginOutside)*96;
  spreadWidth ??= pageWidth;
  return {
    "--paper-width": pageWidth + "px", "--paper-height": pageHeight + "px",
    "--paper-text-width": bodyWidth + "px", "--paper-scale": scale,
    "--paper-gap": "4px", "--spread-width": spreadWidth + "px",
    "--paper-font": fontOptions[format.font].family, "--paper-size": format.size + "pt",
    "--paper-leading": format.leading, "--heading-font": fontOptions[design.headingFont].family,
    "--heading-size": design.headingSize + "pt", "--chapter-drop": (pageHeight * design.chapterDrop) + "px",
    "--paragraph-indent": design.indent * 96 + "px", "--paragraph-gap": design.paragraphGap + "pt",
    "--paper-align": design.alignment, "--paper-whitespace": design.autoFormat ? "normal" : "pre-wrap",
    "--margin-top": design.marginTop * 96 + "px", "--margin-bottom": design.marginBottom * 96 + "px",
    "--margin-inside": design.marginInside * 96 + "px", "--margin-outside": design.marginOutside * 96 + "px",
    "--paper-color": design.paper === "white" ? "#ffffff" : "#fffaf0",
  } as CSSProperties;
}

type BookPageCounts = { total: number; byChapter: ReadonlyMap<string, number> };
const PageCountsContext = createContext<BookPageCounts | null>(null);

export function useBookPageCounts() {
  return useContext(PageCountsContext);
}

export function chapterPageCount(chapter: Chapter, counts: BookPageCounts | null): number | null {
  return chapter.body.trim() ? counts?.byChapter.get(chapter.id) ?? null : 0;
}

export function BookPageCountProvider({book,children}:{book:Book;children:ReactNode}) {
  const probe=useRef<HTMLDivElement>(null);
  const cache=useRef<PreviewLayout|null>(null);
  const [layout,setLayout]=useState<PreviewLayout|null>(null);
  const {chapters,format}=book;
  const design=useMemo(()=>resolveDesign(format),[format]);
  const roles=useMemo(()=>poetryRoles(book),[book]);
  const formatKey=JSON.stringify(format)+"/false/"+isPoetry(book);
  const bodyHeight=(bookTrims[format.trim].height-design.marginTop-design.marginBottom)*96;
  useEffect(()=>{
    const node=probe.current;
    if(!node)return;
    let cancelled=false,frame=0;
    const pages:PreviewPage[]=[];
    const previous=cache.current;
    const iterator=paginateLive(chapters,node,bodyHeight,design,false,previous?.bookId===book.id&&previous.formatKey===formatKey?previous:null,roles);
    const measure=()=>{
      if(cancelled)return;
      const deadline=performance.now()+8;
      do {
        const item=iterator.next();
        if(item.done){
          const result={bookId:book.id,chapters,formatKey,pages};
          cache.current=result;setLayout(result);node.replaceChildren();return;
        }
        pages.push(item.value);
      }while(performance.now()<deadline);
      frame=requestAnimationFrame(measure);
    };
    const timer=window.setTimeout(()=>{
      // Load the same configured body and heading fonts before measuring.
      const fonts=document.fonts;
      const load=fonts?Promise.allSettled([fonts.load(format.size+"pt "+fontOptions[format.font].family),fonts.load(design.headingSize+"pt "+fontOptions[design.headingFont].family),fonts.ready]):Promise.resolve();
      void load.then(()=>{if(!cancelled)frame=requestAnimationFrame(measure);});
    },120);
    return()=>{cancelled=true;window.clearTimeout(timer);cancelAnimationFrame(frame);node.replaceChildren();};
  },[book.id,chapters,formatKey,bodyHeight,design,format.font,format.size,roles]);
  const counts=useMemo(()=>layout?.bookId===book.id&&layout.formatKey===formatKey&&layout.chapters===chapters?summarizePages(layout.pages):null,[layout,book.id,formatKey,chapters]);
  return <PageCountsContext.Provider value={counts}>
    <div aria-hidden="true" ref={probe} className={styles.pageBody+" "+styles.probe} style={pageStyleVariables(format,design)}/>
    {children}
  </PageCountsContext.Provider>;
}

export function BookPageStats({book,onChange}:{book:Book;onChange:(book:Book)=>void}) {
  const counts=useBookPageCounts();
  const [goal,setGoal]=useState(book.targetWordCount?.toString()??"");
  const {chapters,format}=book;
  const words=useMemo(()=>chapters.reduce((sum,chapter)=>sum+wordCount(chapter.body),0),[chapters]);
  const written=chapters.filter(chapter=>chapter.body.trim()).length;
  useEffect(()=>setGoal(book.targetWordCount?.toString()??""),[book.id,book.targetWordCount]);
  const current=counts?.total??null;
  const estimated=current===null?null:estimateFinalPages(current,words,written,chapters.length,book.targetWordCount);
  const saveGoal=()=>{
    const value=goal.trim()?Number(goal):undefined;
    if(value!==undefined&&(!Number.isSafeInteger(value)||value<1||value>10000000)){setGoal(book.targetWordCount?.toString()??"");return;}
    if(value!==book.targetWordCount)onChange({...book,targetWordCount:value});
  };
  return <section className={styles.pageStats} aria-label="Book page counts">
    <div className={styles.pageStatsHead}><div><h3>Book length</h3><p>Based on your current print layout · {bookTrims[format.trim].width} × {bookTrims[format.trim].height} in · {format.size} pt</p></div></div>
    <div className={styles.pageStatsGrid}>
      <div><span>Current pages</span><strong>{current===null?"…":current.toLocaleString("en-US")}</strong><small>{current===null?"Measuring manuscript…":"Written chapters, including layout blanks"}</small></div>
      <div><span>Estimated final pages</span><strong>{estimated===null?"—":"~"+estimated.toLocaleString("en-US")}</strong><small>{book.targetWordCount?"Based on your final word-count goal":written<chapters.length?"Based on average length of written chapters":"All planned chapters have text; revisions may change this"}</small></div>
    </div>
    <div className={styles.pageGoal}><label>Final word-count goal (optional)<input type="number" min={1} max={10000000} step={1} value={goal} placeholder="e.g. 120000" onChange={event=>setGoal(event.target.value)} onBlur={saveGoal} onKeyDown={event=>{if(event.key==="Enter")event.currentTarget.blur();}}/></label><small>Set a goal to project the length after revisions. Estimates exclude front or back matter not in your manuscript.</small></div>
  </section>;
}

type PreviewTool = "notes" | "vision" | "assistant";
export function BookPreview({ book, activeChapterId, format, onFormatChange, onChapterChange, renderTools, onClose }: {
  book: Book;
  activeChapterId?: string;
  format: BookFormat;
  onFormatChange: (format: BookFormat) => void;
  onChapterChange: (chapter: Chapter) => void;
  renderTools: (tool: PreviewTool, chapterId?: string) => ReactNode;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<"chapter" | "book">(() => isPoetry(book) ? "book" : "chapter");
  const [display, setDisplay] = useState<"spread" | "single">("spread");
  const [fit, setFit] = useState<"screen" | "width">("screen");
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const [focus, setFocus] = useState(true);
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<PreviewTool | "design" | null>(null);
  const [includeOutlines, setIncludeOutlines] = useState(false);
  const [previewChapterId, setPreviewChapterId] = useState<string | undefined>();
  const [dimensions, setDimensions] = useState({ width: 660, height: 400 });
  const [cursor, setCursor] = useState({ key: "", index: 0 });
  const [layout, setLayout] = useState<PreviewLayout | null>(null);
  const layoutCache = useRef<PreviewLayout | null>(null);
  const probe = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const { chapters } = book;
  const bookId = book.id;
  const trim = bookTrims[format.trim];
  const design = useMemo(() => resolveDesign(format), [format]);
  const roles=useMemo(()=>poetryRoles(book),[book]);
  const formatKey = JSON.stringify(format) + "/" + includeOutlines + "/" + isPoetry(book);
  const pageWidth = trim.width * 96;
  const pageHeight = trim.height * 96;
  const bodyWidth = pageWidth - (design.marginInside + design.marginOutside) * 96;
  const bodyHeight = pageHeight - (design.marginTop + design.marginBottom) * 96;

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    function measure() {
      if (!node) return;
      const width = Math.max(1, node.clientWidth - 32);
      const height = Math.max(1, node.clientHeight - 32);
      setDimensions(old => old.width === width && old.height === height ? old : { width, height });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (toolbar.current) observer.observe(toolbar.current);
    window.addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [focus, editing, tool]);

  useEffect(() => {
    const bar=toolbar.current;
    if(!bar)return;
    const closeMenus=(event:PointerEvent)=>{
      const target=event.target;
      if(!(target instanceof Node))return;
      bar.querySelectorAll("details[open]").forEach(menu=>{if(!menu.contains(target))menu.removeAttribute("open");});
    };
    document.addEventListener("pointerdown",closeMenus);
    return ()=>document.removeEventListener("pointerdown",closeMenus);
  },[]);

  useEffect(() => {
    if (!focus) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) {const menus=toolbar.current?.querySelectorAll("details[open]");if(menus?.length){menus.forEach(menu=>menu.removeAttribute("open"));return;}setEditing(false);setTool(null);setFocus(false);} };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [focus]);

  useEffect(() => {
    const node = probe.current;
    if (!node) return;
    const pages: PreviewPage[] = [];
    const previous=layoutCache.current;
    const iterator = paginateLive(chapters, node, bodyHeight, design, includeOutlines, previous?.bookId===bookId&&previous.formatKey===formatKey?previous:null,roles);
    let frame = 0;
    let cancelled = false;
    const measure = () => {
      const stopAt = performance.now() + 8;
      do {
        const item = iterator.next();
        if (item.done) {
          const next={ bookId, chapters, formatKey, pages };
          layoutCache.current=next;
          setLayout(next);
          node.replaceChildren();
          return;
        }
        pages.push(item.value);
      } while (performance.now() < stopAt);
      frame = requestAnimationFrame(measure);
    };
    const start = window.setTimeout(() => {
      const fonts=document.fonts;
      const loaded=fonts?Promise.allSettled([
        fonts.load(format.size+"pt "+fontOptions[format.font].family),
        fonts.load(design.headingSize+"pt "+fontOptions[design.headingFont].family),
        fonts.ready,
      ]):Promise.resolve();
      void loaded.then(() => {
        if (!cancelled) frame = requestAnimationFrame(measure);
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
      cancelAnimationFrame(frame);
      node.replaceChildren();
    };
  }, [bookId, chapters, formatKey, bodyHeight, design, includeOutlines, roles]);

  const matchingLayout = layout?.bookId === bookId && layout.formatKey === formatKey ? layout : null;
  const ready = matchingLayout?.chapters === chapters;
  const pages = matchingLayout?.pages ?? [];
  const tocNumbers = new Map(pages.filter(p=>p.title&&(p.poetryRole==='poem'||p.poetryRole==='part')).map(p=>[p.title!,p.number]));
  const chapter = chapters.find(({ id }) => id === (previewChapterId ?? activeChapterId)) ?? chapters[0];
  const chapterPages = pages.filter(({ chapterId }) => chapterId === chapter?.id);
  const shownPages = scope === "chapter" ? chapterPages : pages;
  const cursorKey = `${bookId}/${scope === "chapter" ? chapter?.id ?? "" : "all"}/${includeOutlines}`;
  const pageIndex = Math.min(cursor.key === cursorKey ? cursor.index : 0, Math.max(0, shownPages.length - 1));
  const page = shownPages[pageIndex];
  const spread = display === "spread";
  const pageWindow = facingWindow(shownPages.map(item => item.number), pageIndex, spread);
  const leftPage = pageWindow.left > 0 ? pages[pageWindow.left - 1] : undefined;
  const rightPage = spread ? pages[pageWindow.right - 1] : undefined;
  const spreadWidth = spread ? pageWidth * 2 + 4 : pageWidth;
  const fitScale = fitPageScale(dimensions.width, dimensions.height, spreadWidth, pageHeight, fit);
  const scale = manualZoom === null ? fitScale : manualZoom / 100;
  const previousScale=useRef(scale);
  useLayoutEffect(()=>{
    const node=stage.current,old=previousScale.current;previousScale.current=scale;
    if(!node||old===scale)return;
    const oldWidth=spreadWidth*old, newWidth=spreadWidth*scale;
    const x=node.scrollLeft+node.clientWidth/2-Math.max(16,(node.clientWidth-oldWidth)/2);
    const y=node.scrollTop+node.clientHeight/2-16;
    node.scrollLeft=Math.max(0,x*scale/old+Math.max(16,(node.clientWidth-newWidth)/2)-node.clientWidth/2);
    node.scrollTop=Math.max(0,y*scale/old+16-node.clientHeight/2);
  },[scale,spreadWidth]);
  const zoomPercent = Math.round(scale * 100);
  const zoomMin=2;
  useEffect(()=>{const node=stage.current;if(node){node.scrollTop=0;node.scrollLeft=Math.max(0,(node.scrollWidth-node.clientWidth)/2);}},[cursorKey,pageIndex,display]);
  const visiblePages = (spread ? [leftPage, rightPage] : [page]).filter((item): item is PreviewPage => Boolean(item));
  const visibleNumbers = visiblePages.map(item => item.number);
  const pageLabel = visibleNumbers.length === 2 ? "Pages " + visibleNumbers.join("–") : visibleNumbers.length ? "Page " + visibleNumbers[0] : "—";
  const artworkChapter = scope === "chapter" ? chapter : chapters.find(item => item.id === (page?.chapterId || visiblePages.find(item => !item.blank)?.chapterId)) ?? chapter;
  const openingWarning = pages.some(item => item.overflow);
  function toggleEditing() {
    if (!editing && artworkChapter) {
      if (scope === "book") {
        setPreviewChapterId(artworkChapter.id);
        setScope("chapter");
        const localIndex=pages.filter(p=>p.chapterId===artworkChapter.id && !p.blank && p.number<(page?.number??0)).length;
        setCursor({key:`${bookId}/${artworkChapter.id}/${includeOutlines}`,index:localIndex});
      }
      setFocus(true);
    }
    setEditing(value=>!value);
  }
  function toggleTool(next: PreviewTool | "design") { setTool(old=>old===next?null:next); setFocus(true); }
  const pageStyles = pageStyleVariables(format,design,scale,spreadWidth);

  const printWholePoetry = isPoetry(book) && scope === "book";
  const printChapterPages = printWholePoetry ? pages.filter(item=>item.poetryRole!=="back") : pages.filter(item => item.chapterId === artworkChapter?.id && !item.blank);
  const printSource = useRef<HTMLDivElement>(null);
  async function printChapter(size: "book" | "letter") {
    if (!ready || !printSource.current || !printChapterPages.length) return;
    const frame = document.createElement("iframe");
    frame.title = "Print chapter";
    frame.style.cssText = "position:fixed;width:1px;height:1px;right:0;bottom:0;border:0;";
    document.body.append(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); return; }
    doc.open();
    doc.write("<!doctype html><html><head><title>Print chapter</title></head><body></body></html>");
    doc.close();
    doc.title = printWholePoetry ? book.title : artworkChapter?.title || "Print chapter";
    const stylesReady = Array.from(document.querySelectorAll('link[rel="stylesheet"],style')).map(source => {
      const clone = source.cloneNode(true) as HTMLElement;
      if (clone.tagName !== "LINK") { doc.head.append(clone); return Promise.resolve(); }
      return new Promise<void>(resolve => {
        clone.addEventListener("load", () => resolve(), {once:true});
        clone.addEventListener("error", () => resolve(), {once:true});
        doc.head.append(clone);
      });
    });
    const letter = size === "letter";
    const css = doc.createElement("style");
    css.textContent = `@page { size: ${letter ? 8.5 : trim.width}in ${letter ? 11 : trim.height}in; margin:0; }
      html,body { margin:0!important; padding:0!important; background:white!important; }
      .${styles.sheet} { display:block!important; margin:0!important; box-shadow:none!important; background:white!important; border-radius:0!important; break-after:page; page-break-after:always; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
      .${styles.sheet}:last-child { break-after:auto; page-break-after:auto; }`;
    doc.head.append(css);
    const content = printSource.current.cloneNode(true) as HTMLDivElement;
    content.removeAttribute("hidden");
    content.removeAttribute("aria-hidden");
    doc.body.append(content);
    await Promise.all(stylesReady);
    await doc.fonts.ready;
    if (letter) {
      const scale = Math.min(1.18, 7.5 / trim.width, 10 / trim.height);
      const sheets = Array.from(content.querySelectorAll<HTMLElement>("article"));
      const wrappers = sheets.map(sheet => {
        const wrapper = doc.createElement("div");
        wrapper.style.cssText = "width:8.5in;height:11in;display:flex;justify-content:center;align-items:center;box-sizing:border-box;break-after:page;page-break-after:always;overflow:hidden;";
        sheet.style.setProperty("transform", "scale("+scale+")");
        sheet.style.setProperty("transform-origin", "center");
        sheet.style.setProperty("flex-shrink", "0");
        sheet.style.setProperty("break-after", "auto", "important");
        sheet.style.setProperty("page-break-after", "auto", "important");
        wrapper.append(sheet);
        return wrapper;
      });
      if (wrappers.length) {
        wrappers[wrappers.length-1].style.breakAfter="auto";
        wrappers[wrappers.length-1].style.pageBreakAfter="auto";
      }
      content.replaceChildren(...wrappers);
    }
    win.addEventListener("afterprint", () => frame.remove(), {once:true});
    win.focus();
    win.print();
  }

  function go(index: number) {
    if (index >= 0 && index < shownPages.length) setCursor({ key: cursorKey, index });
  }
  function renderPage(item: PreviewPage | undefined, side: "left" | "right" | "single") {
    const art = item?.art;
    const blank = !item || item.blank;
    const showDecoration = Boolean(art && (item?.title || art.everyPage));
    const actualSide = side === "single" ? (item && item.number % 2 === 0 ? "left" : "right") : side;
    const runningHeader = item && !item.title && !item.poetryRole ? (item.number % 2 === 0 ? book.author?.trim() : book.title.trim()) : undefined;
    return <article className={styles.sheet} data-side={actualSide} data-single={side === "single"} data-blank={Boolean(blank)}
      aria-label={blank ? "Blank facing page" : "Book page " + (item?.number ?? "")} key={item?.number ?? side}>
      {!blank && item && <>
        {runningHeader && <div className={styles.runningHeader} dir="auto">{runningHeader}</div>}
        {art && showDecoration && hasWatermark(art) && <div className={styles.watermark} style={{ opacity: art.opacity }}><BookOrnament motif={art.motif}/></div>}
        {art && showDecoration && hasCornerArt(art) && <><BookOrnament motif={art.motif} className={styles.cornerTop}/><BookOrnament motif={art.motif} className={styles.cornerBottom}/></>}
        <div className={styles.pageBody}>
          {item.title && <>
            <h3 className={styles.chapterHeading} style={poetryHeadingStyle(item.poetryRole)} dir="auto">{poetryHeading(item.title,item.poetryRole)}</h3>
            {art && hasHeadingArt(art) && <div className={styles.headingOrnament}><BookOrnament motif={art.motif}/></div>}
            {art?.hint.trim() && <p className={styles.chapterHint} dir="auto">{art.hint.trim()}</p>}
          </>}
          {item.text.map((paragraph, index) => <p key={index} className={styles.paragraph} data-indent={paragraph.indent} data-scene={paragraph.scene} data-drop-cap={Boolean(paragraph.dropCap)} style={{...messageParagraphStyle(paragraph.messageRole),...poetryParagraphStyle(item.poetryRole)}} dir="auto">{item.poetryRole==="contents"?contentsLines(paragraph.text).map((line,i)=><span key={i} style={contentsRowStyle}><span style={{fontWeight:contentsIsPart(line)?600:400}}>{line.trim()}</span><span style={contentsNumberStyle}>{tocNumbers.get(line.trim())??""}</span></span>):<PreviewParagraphText paragraph={paragraph}/>}</p>)}
        </div>
        {(!item.poetryRole || item.poetryRole==="poem") && <span className={styles.folio} aria-hidden="true">{item.number}</span>}
      </>}
    </article>;
  }

  return <section aria-label="Manuscript layout" className={styles.preview} data-focus={focus} data-editing={editing} data-tool={tool??"none"} style={pageStyles}>
    <div className={styles.compactToolbar} ref={toolbar} aria-label="Book preview controls">
      <div className={styles.toolbarGroup} aria-label="Writing tools">
        <button type="button" className={styles.toolbarButton} aria-pressed={editing} disabled={!artworkChapter} title={editing?"Hide manuscript editor":"Edit manuscript"} aria-label={editing?"Hide manuscript editor":"Edit manuscript"} onClick={toggleEditing}><Icon name="edit" size={16}/><span>Edit</span></button>
        {([["notes","Notes","checklist"],["vision","Vision board","image"],["assistant","AI assistant","bolt"],["design","Book design","settings"]] as const).map(([id,label,icon])=><button key={id} type="button" className={styles.toolbarButton} aria-pressed={tool===id} title={label} aria-label={label} onClick={()=>toggleTool(id)}><Icon name={icon} size={16}/><span>{id==="vision"?"Vision":id==="assistant"?"AI":id==="design"?"Design":label}</span></button>)}
      </div>
      <div className={styles.toolbarGroup} data-group="chapter">
        <select className={styles.compactChapter} aria-label="Choose preview chapter or whole book" title="Choose chapter or whole book" value={scope==="book"?"__book__":chapter?.id??""} onChange={event=>{const value=event.target.value;if(value==="__book__"){setScope("book");}else{setPreviewChapterId(value);setScope("chapter");}}}>
          <option value="__book__" disabled={editing}>Whole book</option>
          {!chapters.length&&<option value="">No chapters</option>}
          {chapters.map((item,index)=><option key={item.id} value={item.id}>{isPoetry(book)?item.title||"Untitled poem":sectionLabel(chapters,index)+(item.title&&item.title!==sectionLabel(chapters,index)?" · "+item.title:"")}</option>)}
        </select>
        <div className={styles.compactPagination} aria-label="Preview pages">
          <button type="button" className={styles.toolbarButton} aria-label={spread?"Previous spread":"Previous page"} title="Previous" disabled={!ready||pageWindow.previous<0} onClick={()=>go(pageWindow.previous)}><Icon name="chevron" size={15} className={styles.previous}/></button>
          <span aria-live="polite" title={ready?pageLabel:"Laying out pages…"}>{ready?pageLabel.replace(/^Pages? /,""):"…"}</span>
          <button type="button" className={styles.toolbarButton} aria-label={spread?"Next spread":"Next page"} title="Next" disabled={!ready||pageWindow.next<0} onClick={()=>go(pageWindow.next)}><Icon name="chevron" size={15} className={styles.next}/></button>
        </div>
      </div>
      <div className={styles.toolbarGroup} data-group="zoom">
        <button type="button" className={styles.toolbarButton} aria-label="Zoom out" title="Zoom out" disabled={zoomPercent<=zoomMin} onClick={()=>setManualZoom(Math.max(zoomMin,zoomPercent-5))}>−</button>
        <input className={styles.compactSlider} type="range" min={zoomMin} max={150} step={1} value={zoomPercent} aria-label="Book preview zoom percentage" onChange={event=>setManualZoom(Number(event.target.value))}/>
        <button type="button" className={styles.toolbarButton} aria-label="Zoom in" title="Zoom in" disabled={zoomPercent>=150} onClick={()=>setManualZoom(Math.min(150,zoomPercent+5))}>+</button>
        <output className={styles.compactPercent}>{zoomPercent}%</output>
        <button type="button" className={styles.toolbarButton} title="Fit pages to screen" aria-label="Fit pages to screen" aria-pressed={manualZoom===null&&fit==="screen"} onClick={()=>{setManualZoom(null);setFit("screen");}}>Fit</button>
      </div>
      <div className={styles.toolbarGroup} data-group="utilities">
        <details className={styles.toolbarMenu}>
          <summary className={styles.toolbarButton} title="View settings" aria-label="View settings"><Icon name="columns" size={16}/><Icon name="chevron" size={10}/></summary>
          <div className={styles.toolbarPopover}>
            <strong>View settings</strong>
            <label>Page layout<select value={display} onChange={event=>setDisplay(event.target.value as typeof display)}><option value="spread">Facing pages</option><option value="single">Single page</option></select></label>
            <label>Zoom mode<select value={manualZoom===null?fit:"custom"} onChange={event=>{if(event.target.value==="custom")setManualZoom(zoomPercent);else{setManualZoom(null);setFit(event.target.value as typeof fit);}}}><option value="screen">Fit page</option><option value="width">Fit width</option><option value="custom">Custom</option></select></label>
            <label className={styles.menuCheck}><input type="checkbox" checked={includeOutlines} onChange={event=>setIncludeOutlines(event.target.checked)}/> Include outline pages</label>
            <small>Book size: {trim.width} × {trim.height} in</small>
            <button type="button" className={styles.toolbarMenuAction} onClick={event=>{event.currentTarget.closest("details")?.removeAttribute("open");if(focus){setEditing(false);setTool(null);}setFocus(value=>!value);}}>{focus?"Exit expanded view":"Expand preview"}</button>
          </div>
        </details>
        <details className={styles.toolbarMenu}>
          <summary className={styles.toolbarButton} title={printWholePoetry?"Print book interior":"Print chapter"} aria-label={printWholePoetry?"Print book interior":"Print chapter"}><Icon name="printer" size={16}/><Icon name="chevron" size={10}/></summary>
          <div className={styles.toolbarPopover}><strong>{printWholePoetry?"Print book interior":"Print chapter"}</strong><button type="button" className={styles.toolbarMenuAction} disabled={!ready||!printChapterPages.length} onClick={event=>{event.currentTarget.closest("details")?.removeAttribute("open");void printChapter("book");}}>Book size</button><button type="button" className={styles.toolbarMenuAction} disabled={!ready||!printChapterPages.length} onClick={event=>{event.currentTarget.closest("details")?.removeAttribute("open");void printChapter("letter");}}>Full page (US Letter)</button></div>
        </details>
        <button type="button" className={styles.toolbarButton} title="Close preview" aria-label="Close preview" onClick={onClose}><Icon name="close" size={18}/></button>
      </div>
    </div>
    <div className={styles.designLayout}>
      {editing && artworkChapter && <aside className={styles.liveEditor} aria-label="Live manuscript editor"><header className={styles.sideHead}><div><strong>{artworkChapter.title || "Chapter"}</strong><small>Live manuscript · changes update preview</small></div><button type="button" className={styles.focusButton} onClick={()=>setEditing(false)}>Close</button></header><div className={styles.editSurface}><ManuscriptFind key={artworkChapter.id} body={artworkChapter.body} textStyles={artworkChapter.textStyles} mode="editing" variant="preview"><ManuscriptFormat key={artworkChapter.id} chapter={artworkChapter} onChange={onChapterChange}/></ManuscriptFind></div></aside>}
      <section className={styles.viewer} aria-label="Reading room" onKeyDown={event => {
        if (event.target !== event.currentTarget && event.target !== stage.current) return;
        const reader=stage.current;
        if(event.target===reader && reader && reader.scrollWidth>reader.clientWidth+2)return;
        if (event.key === "ArrowLeft") { event.preventDefault(); go(pageWindow.previous); }
        if (event.key === "ArrowRight") { event.preventDefault(); go(pageWindow.next); }
      }} tabIndex={0}>
        <div className={styles.stage} data-display={display} ref={stage} tabIndex={0} aria-label="Scrollable book pages" aria-busy={chapters.length > 0 && !ready}>
          {page ? <div className={styles.canvasSpace}><div className={styles.zoomCanvas} style={{width:spreadWidth*scale,height:pageHeight*scale}}><div className={styles.spread} data-display={display}>{spread?<>{renderPage(leftPage,"left")}{renderPage(rightPage,"right")}</>:renderPage(page,"single")}</div></div></div>
            : <div className={styles.empty}><Icon name="book" size={30}/><p>{!ready?"Laying out your pages…":scope==="chapter"&&chapter&&!chapter.body.trim()?"This chapter is an outline. Turn on Outline pages to design its opening.":"No written pages yet. Add manuscript text or turn on Outline pages."}</p></div>}
        </div>
        {openingWarning && <div className={styles.readerFoot}><span role="alert" className={styles.layoutWarning}>One or more chapter openings are too tall. Reduce title size, top spacing, hint length or margins.</span></div>}
      </section>
      {tool === "design" || (!focus && !editing && !tool) ? <InteriorControls format={format} design={design} chapter={artworkChapter} onChange={onFormatChange}/> : null}
      {tool && tool !== "design" && <aside className={styles.liveTools} aria-label={tool}><header className={styles.sideHead}><strong>{tool==="vision"?"Vision board":tool==="assistant"?"AI assistant":"Notes"}</strong>{tool==="vision"&&<button type="button" className={styles.focusButton} aria-label="Add an image" title="Add an image" disabled={book.images.length>=250} onClick={()=>document.getElementById("inkfox-vision-upload")?.click()}>+</button>}<button type="button" className={styles.focusButton} onClick={()=>setTool(null)}>Close</button></header>{renderTools(tool,artworkChapter?.id)}</aside>}
    </div>
    <div hidden aria-hidden="true" ref={printSource} style={pageStyles}>{printChapterPages.map(item=>renderPage(item,item.number%2===0?"left":"right"))}</div>
    <div className={`${styles.pageBody} ${styles.probe}`} aria-hidden="true" ref={probe}/>
  </section>;
}

