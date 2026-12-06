import type { Book, Chapter, Library, StoryEntry } from "./model.ts";

export const assistantModes = ["coach", "editor", "continuity", "draft"] as const;
export type AssistantMode = (typeof assistantModes)[number];
export type AssistantScope = "book" | "series";
export type AssistantTurn = { role: "user" | "assistant"; text: string };
export type AssistantSource = {
  ref: string;
  id: string;
  bookId: string | null;
  bookTitle?: string;
  title: string;
  kind: "book" | "series" | "chapter" | "note" | "board" | StoryEntry["kind"];
  chapterPosition?: number;
};
export type AssistantCoverage = {
  books: number;
  documents: number;
  fullDocuments: number;
  passages: number;
  fullPassages: number;
  strategy: "full" | "segmented" | "focused";
};
export type AssistantReply = {
  reply: string;
  sources: AssistantSource[];
  coverage: AssistantCoverage;
  limitations: string[];
};

type Document = Omit<AssistantSource, "ref"> & {
  seriesOrder?: number;
  fields?: Record<string, unknown>;
  summary?: string;
  body?: string;
};
type Passage = {
  source: AssistantSource;
  section: "record" | "summary" | "text";
  part: number;
  text: string;
};
type PassageWithSize = { passage: Passage; size: number };
type Brief = AssistantSource & { summary?: string; seriesOrder?: number };
type ScopeInput = {
  bookId: string;
  chapterId?: string;
  scope: AssistantScope;
  question: string;
  history: AssistantTurn[];
};

// GPT-5.4 mini supports a 400k-token context. Budget ASCII prose
// at two characters per token and other text at one byte per token,
// leaving room for the request, index, and generation.
const passageBudget = 300_000;
const briefBudget = 35_000;
const synthesisBudget = 48_000;
const maxBatches = 3;
const chunkSize = 4_800;
const chunkOverlap = 220;
const ignoredWords = new Set("about after also been before being book chapter each from here have into just like make many much only other over same should some than that their them then there these they this those through under very want were what when where which while will with would your".split(" "));

function measuredSize(value: unknown) {
  const json = JSON.stringify(value);
  return Buffer.byteLength(json) - Math.floor(json.replace(/[^\x00-\x7f]/g, "").length / 2) + 2;
}

function chapterFields(chapter: Chapter) {
  return {
    status: chapter.status, storyDate: chapter.date, storyTime: chapter.time,
    weather: chapter.weather, povId: chapter.povId, locationId: chapter.locationId,
    characterIds: chapter.characterIds,
    ...(chapter.changes?.trim() ? { proposedRevisionNotes: chapter.changes } : {}),
  };
}

function entryDocument(entry: StoryEntry, owner: { bookId: string | null; bookTitle?: string }): Document {
  return {
    ...owner, id: entry.id, title: entry.title || "Untitled entry", kind: entry.kind,
    summary: entry.summary, fields: { ...entry.fields, links: entry.links },
  };
}

function bookDocuments(book: Book): Document[] {
  const owner = { bookId: book.id, bookTitle: book.title || "Untitled book" };
  return [
    {
      ...owner, id: book.id, title: owner.bookTitle, kind: "book", seriesOrder: book.seriesOrder,
      summary: book.summary, fields: { subtitle: book.subtitle, genre: book.genre, format: book.format, seriesOrder: book.seriesOrder },
    },
    ...book.entries.map((entry) => entryDocument(entry, owner)),
    ...book.notes.map((note): Document => ({ ...owner, id: note.id, title: note.title || "Untitled note", kind: "note", body: note.body, fields: { noteScope: note.chapterId ? "chapter" : "book", chapterId: note.chapterId ?? null } })),
    ...book.images.map((image): Document => ({
      ...owner, id: image.id, title: image.title || "Vision board image", kind: "board", summary: image.caption,
      fields: { entryId: image.entryId },
    })),
    ...book.chapters.map((chapter, index): Document => ({
      ...owner, id: chapter.id, title: chapter.title || `Chapter ${index + 1}`, kind: "chapter",
      chapterPosition: index + 1, fields: chapterFields(chapter), summary: chapter.summary, body: chapter.body,
    })),
  ];
}

function chunkText(text: string) {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n", end);
      const space = text.lastIndexOf(" ", end);
      if (paragraph >= start + chunkSize * 0.8) end = paragraph + 1;
      else if (space >= start + chunkSize * 0.8) end = space + 1;
      const nextChar = text.charCodeAt(end);
      if (nextChar >= 0xdc00 && nextChar <= 0xdfff) end--;
    }
    chunks.push(text.slice(start, end));
    if (end === text.length) break;
    const overlapStart = end - chunkOverlap;
    const nextWord = text.indexOf(" ", overlapStart);
    start = nextWord >= overlapStart && nextWord < end ? nextWord + 1 : overlapStart;
    const firstChar = text.charCodeAt(start);
    if (firstChar >= 0xdc00 && firstChar <= 0xdfff) start--;
  }
  return chunks;
}

function makePassages(document: Document, source: AssistantSource) {
  const passages: PassageWithSize[] = [];
  const sections: [Passage["section"], string | undefined][] = [
    ["record", document.fields ? JSON.stringify(document.fields) : undefined],
    ["summary", document.summary],
    ["text", document.body],
  ];
  for (const [section, text] of sections) {
    if (!text?.trim()) continue;
    for (const [index, chunk] of chunkText(text).entries()) {
      const passage = { source, section, part: index + 1, text: chunk };
      passages.push({ passage, size: measuredSize(passage) });
    }
  }
  // A titled but unfilled record still exists and can be cited as such.
  if (!passages.length) {
    const passage: Passage = { source, section: "record", part: 1, text: "" };
    passages.push({ passage, size: measuredSize(passage) });
  }
  return passages;
}

function splitBatches(passages: PassageWithSize[]) {
  const batches: PassageWithSize[][] = [[]];
  let size = 0;
  for (const item of passages) {
    if (size + item.size > passageBudget) {
      batches.push([]);
      size = 0;
    }
    batches[batches.length - 1].push(item);
    size += item.size;
  }
  return batches;
}

function searchWords(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((word) => !ignoredWords.has(word));
}

function focusedPassages(
  passages: PassageWithSize[], input: ScopeInput, chapterPosition: number | undefined,
  linkedIds: ReadonlySet<string>, budget: number,
) {
  const latestQuestions = input.history.filter((turn) => turn.role === "user").slice(-2).map((turn) => turn.text);
  const terms = new Set(searchWords([input.question, ...latestQuestions].join(" ")));
  const scored = passages.map((item) => {
    const { source, section, text } = item.passage;
    const contextWords = new Set(searchWords(text));
    const titleWords = new Set(searchWords(source.title));
    const sameBook = source.bookId === input.bookId;
    const adjacent = sameBook && source.chapterPosition && chapterPosition
      ? Math.abs(source.chapterPosition - chapterPosition) === 1 : false;
    let score = section === "record" ? 6 : section === "summary" ? 5 : 0;
    if (source.kind === "book" || source.kind === "series") score += 9;
    if (sameBook) score += 2;
    if (sameBook && source.id === input.chapterId) score += 35;
    if (adjacent) score += 8;
    if (linkedIds.has(source.id)) score += 20;
    for (const term of terms) {
      if (titleWords.has(term)) score += 12;
      if (contextWords.has(term)) score += 5;
    }
    return { item, score };
  }).sort((a, b) => b.score - a.score);

  const selected = new Set<PassageWithSize>();
  const coveredBooks = new Set<string | null>();
  let size = 0;
  // Give every included volume one representative passage where space permits.
  for (const { item } of scored) {
    const bookId = item.passage.source.bookId;
    if (coveredBooks.has(bookId) || size + item.size > budget / 4) continue;
    selected.add(item);
    coveredBooks.add(bookId);
    size += item.size;
  }
  for (const { item } of scored) {
    if (selected.has(item) || size + item.size > budget) continue;
    selected.add(item);
    size += item.size;
  }
  // Send competing evidence in project order, including the original reading order.
  return passages.filter((item) => selected.has(item));
}

function buildIndex(briefs: Brief[], input: ScopeInput) {
  const selected: Brief[] = [];
  let size = 0;
  const priority = (brief: Brief) => brief.kind === "series" || brief.kind === "book" || brief.id === input.chapterId ? 0 : 1;
  for (const brief of [...briefs].sort((left, right) => priority(left) - priority(right))) {
    const nextSize = measuredSize(brief);
    if (size + nextSize > briefBudget) continue;
    selected.push(brief);
    size += nextSize;
  }
  return selected;
}

export function buildStoryContext(library: Library, input: ScopeInput) {
  const selectedBook = library.books.find((book) => book.id === input.bookId);
  if (!selectedBook) return null;
  const series = library.series.find((item) => item.id === selectedBook.seriesId);
  if (input.scope === "series" && !series) return null;
  const books = input.scope === "series" && series
    ? library.books.filter((book) => book.seriesId === series.id).sort((a, b) => a.seriesOrder - b.seriesOrder)
    : [selectedBook];
  const documents: Document[] = [];
  if (series) {
    documents.push({ id: series.id, bookId: null, title: series.title || "Untitled series", kind: "series", summary: series.summary });
    documents.push(...series.entries.map((entry) => entryDocument(entry, { bookId: null })));
    documents.push(...(series.notes ?? []).map((note): Document => ({ id: note.id, bookId: null, title: note.title || "Untitled series note", kind: "note", body: note.body, fields: { noteScope: "series" } })));
  }
  documents.push(...books.flatMap(bookDocuments));
  const briefs: Brief[] = [];
  const passages: PassageWithSize[] = [];
  for (const [index, document] of documents.entries()) {
    const { id, kind, title, bookId, bookTitle, chapterPosition, seriesOrder, summary } = document;
    const source: AssistantSource = { ref: `S${index + 1}`, id, kind, title, bookId, bookTitle, chapterPosition };
    briefs.push({ ...source, seriesOrder, summary: summary?.slice(0, 240) || undefined });
    passages.push(...makePassages(document, source));
  }
  const chapterPosition = input.chapterId
    ? selectedBook.chapters.findIndex((chapter) => chapter.id === input.chapterId) + 1 : undefined;
  if (chapterPosition === 0) return null;
  const chapter = chapterPosition ? selectedBook.chapters[chapterPosition - 1] : undefined;
  const linkedIds = new Set<string>(chapter ? chapter.characterIds : []);
  if (chapter?.povId) linkedIds.add(chapter.povId);
  if (chapter?.locationId) linkedIds.add(chapter.locationId);
  if (chapter) {
    for (const note of selectedBook.notes) if (note.chapterId === chapter.id) linkedIds.add(note.id);
    for (const entry of selectedBook.entries) {
      const { chapterId, setupChapterId, payoffChapterId } = entry.fields;
      if ([chapterId, setupChapterId, payoffChapterId].includes(chapter.id)) linkedIds.add(entry.id);
    }
  }
  const batches = splitBatches(passages);
  const strategy = batches.length === 1 ? "full" : batches.length <= maxBatches ? "segmented" : "focused";
  const included = strategy === "focused" ? focusedPassages(passages, input, chapterPosition, linkedIds, passageBudget) : passages;
  const includedSet = new Set(included);
  const incomplete = new Set(passages.filter((item) => !includedSet.has(item)).map(({ passage }) => passage.source.ref));
  const coverage: AssistantCoverage = {
    books: books.length, documents: documents.length, fullDocuments: documents.length - incomplete.size,
    passages: passages.length, fullPassages: included.length, strategy,
  };
  return {
    seriesTitle: series?.title,
    activeBook: { id: selectedBook.id, title: selectedBook.title },
    chapterPosition,
    index: buildIndex(briefs, input),
    passages: strategy === "segmented"
      ? focusedPassages(passages, input, chapterPosition, linkedIds, synthesisBudget).map((item) => item.passage)
      : included.map((item) => item.passage),
    batches: strategy === "segmented" ? batches.map((batch) => batch.map((item) => item.passage)) : [],
    sources: new Map(included.map(({ passage }) => [passage.source.ref, passage.source])),
    coverage,
  };
}
