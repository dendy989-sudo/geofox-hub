import { z } from "zod";

export const entryKinds = ["plot", "character", "location", "item", "magic", "foreshadowing", "timeline"] as const;
export type EntryKind = (typeof entryKinds)[number];

export const entryMeta = {
  plot: { title: "Plot", singular: "Plot beat", icon: "route", color: "amber" },
  character: { title: "Characters", singular: "Character", icon: "people", color: "rose" },
  location: { title: "Locations", singular: "Location", icon: "pin", color: "mint" },
  item: { title: "Items", singular: "Item", icon: "gem", color: "amber" },
  magic: { title: "Magic & lore", singular: "Magic or lore entry", icon: "spark", color: "violet" },
  foreshadowing: { title: "Foreshadowing", singular: "Foreshadowing thread", icon: "eye", color: "rose" },
  timeline: { title: "Timeline", singular: "Event", icon: "calendar", color: "mint" },
} satisfies Record<EntryKind, { title: string; singular: string; icon: string; color: string }>;

export const chapterStatuses = ["outline", "draft", "revision", "finished"] as const;
export const covers = ["forest", "dusk", "gold", "rose", "tide"] as const;
export const trims = ["trade", "digest", "compact", "manuscript", "hardcover"] as const;
export const fonts = ["garamond", "georgia", "baskerville", "palatino", "times"] as const;
export const ornamentMotifs = ["none", "crescent", "dragon", "vines", "crystal", "gate", "rose", "mountains", "stars", "sword"] as const;
export const ornamentPlacements = ["heading", "corners", "watermark", "heading-corners", "heading-watermark"] as const;

const id = z.uuid();
const title = z.string().max(180);
const summary = z.string().max(32_000);
const detail = z.string().max(8_000);
const chapterArtSchema = z.object({
  motif: z.enum(ornamentMotifs),
  placement: z.enum(ornamentPlacements),
  opacity: z.number().min(.06).max(.65),
  everyPage: z.boolean(),
  hint: z.string().max(240),
});
const interiorDesignSchema = z.object({
  headingFont: z.enum(fonts),
  headingSize: z.number().min(10).max(36),
  chapterDrop: z.number().min(0).max(.22),
  indent: z.number().min(0).max(.5),
  openingIndent: z.boolean(),
  paragraphGap: z.number().min(0).max(18),
  alignment: z.enum(["left", "justify"]),
  autoFormat: z.boolean(),
  sceneBreaks: z.enum(["original", "stars", "diamond"]),
  rectoStart: z.boolean(),
  paper: z.enum(["cream", "white"]),
  marginTop: z.number().min(.35).max(1.5),
  marginBottom: z.number().min(.35).max(1.5),
  marginInside: z.number().min(.35).max(1.5),
  marginOutside: z.number().min(.35).max(1.5),
  art: chapterArtSchema,
  chapterArt: z.record(id, chapterArtSchema).refine(value => Object.keys(value).length <= 1200),
});
const formatSchema = z.object({
  trim: z.enum(trims),
  font: z.enum(fonts),
  size: z.number().min(8).max(20),
  leading: z.number().min(1).max(2.25),
  design: interiorDesignSchema.optional(),
});
export const sectionKinds = ["prologue", "chapter", "epilogue"] as const;
export type SectionKind = (typeof sectionKinds)[number];

export const storyVisuals = ["auto", "earth", "forest", "garden", "castle", "hall", "road", "camp", "mountains", "waterfall", "islands", "crystal", "darkness", "moon", "relic", "battle"] as const;
export const storyReviewStatuses = ["unreviewed", "works", "revise", "consider"] as const;
const storySceneSchema = z.object({
  id,
  title,
  summary: z.string().max(4000),
  setting: z.string().max(180),
  cast: z.string().max(300),
  emotion: z.string().max(180),
  role: z.string().max(180),
  review: z.enum(storyReviewStatuses),
  revision: z.string().max(4000),
  visual: z.enum(storyVisuals),
  imageId: id.nullable(),
});
const storyBoardSchema = z.object({
  part: z.string().max(180),
  headline: title,
  synopsis: z.string().max(1800),
  tone: z.string().max(180),
  role: z.string().max(180),
  movement: z.string().max(500),
  pov: z.string().max(180),
  visual: z.enum(storyVisuals),
  imageId: id.nullable(),
  review: z.enum(storyReviewStatuses),
  source: z.enum(["outline", "draft", "author"]),
  scenes: z.array(storySceneSchema).max(100),
  whatWorks: z.string().max(8000),
  whatChanges: z.string().max(8000),
  ideas: z.string().max(8000),
});
const chapterSchema = z.object({
  kind: z.enum(sectionKinds).optional(),
  id,
  title,
  summary,
  changes: z.string().max(32_000).optional(),
  reviewedChanges: z.array(z.string().max(64)).max(1200).optional(),
  storyboard: storyBoardSchema.optional(),
  revisionStatus: z.enum(["finalized","redo","work","good"]).optional(),
  plotBeats: z.record(z.string().max(100), z.string().max(8000)).optional(),
  body: z.string().max(500_000),
  textStyles: z.array(z.object({start:z.number().int().min(0).max(500000),end:z.number().int().min(0).max(500000),kind:z.enum(["bold","italic","underline","message"])})).max(10000).optional(),
  status: z.enum(chapterStatuses),
  date: z.string().max(180),
  time: z.string().max(180),
  weather: z.string().max(1_000),
  povId: id.nullable(),
  locationId: id.nullable(),
  characterIds: z.array(id).max(150),
});
const entrySchema = z.object({
  id,
  kind: z.enum(entryKinds),
  title,
  summary,
  fields: z.record(z.string().min(1).max(100), detail).refine((fields) => Object.keys(fields).length <= 50),
  links: z.array(z.object({ entryId: id, bookId: id.nullable() })).max(150),
});
const noteSchema = z.object({ id, title, body: summary, chapterId: id.nullable().optional() });
const boardImageSchema = z.object({
  id,
  title,
  caption: detail,
  url: z.string().regex(/^\/api\/hub\/books\/assets\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i),
  entryId: id.nullable(),
});
const bookSchema = z.object({
  targetWordCount: z.number().int().min(1).max(10000000).optional(),
  id,
  title,
  author: z.string().max(180).optional(),
  subtitle: title,
  genre: title,
  summary,
  seriesId: id.nullable(),
  seriesOrder: z.number().int().min(1).max(1000),
  cover: z.enum(covers),
  format: formatSchema,
  chapters: z.array(chapterSchema).max(1200),
  overviewSections: z.array(z.object({ id, title: z.string().min(1).max(180), chapterIds: z.array(id).max(1200) })).max(1200).optional(),
  entries: z.array(entrySchema).max(2000),
  notes: z.array(noteSchema).max(1000),
  historyNotes: z.string().max(32000).optional(),
  images: z.array(boardImageSchema).max(250),
  updatedAt: z.iso.datetime(),
});
const seriesSchema = z.object({
  notes: z.array(noteSchema).max(1000).optional(),
  historyNotes: z.string().max(32000).optional(),
  id,
  title,
  summary,
  entries: z.array(entrySchema).max(2000),
  updatedAt: z.iso.datetime(),
});

export const LibrarySchema = z.object({
  books: z.array(bookSchema).max(150),
  series: z.array(seriesSchema).max(100),
});

export type Library = z.infer<typeof LibrarySchema>;
export type Book = z.infer<typeof bookSchema>;
export type BookFormat = z.infer<typeof formatSchema>;
export type InteriorDesign = z.infer<typeof interiorDesignSchema>;
export type ChapterArt = z.infer<typeof chapterArtSchema>;
export type Chapter = z.infer<typeof chapterSchema>;
export type StoryBoard = z.infer<typeof storyBoardSchema>;
export type StoryScene = z.infer<typeof storySceneSchema>;
export type StoryVisual = (typeof storyVisuals)[number];
export type StoryReviewStatus = (typeof storyReviewStatuses)[number];
export type StoryEntry = z.infer<typeof entrySchema>;
export type Note = z.infer<typeof noteSchema>;
export type BoardImage = z.infer<typeof boardImageSchema>;
export type Series = z.infer<typeof seriesSchema>;

export const emptyLibrary: Library = { books: [], series: [] };
export const defaultFormat: BookFormat = { trim: "trade", font: "georgia", size: 11, leading: 1.45 };

export function makeBook(name: string, seriesId: string | null, seriesOrder: number, cover: Book["cover"]): Book {
  return {
    id: crypto.randomUUID(), title: name, subtitle: "", genre: "", summary: "", seriesId, seriesOrder, cover,
    format: { ...defaultFormat }, chapters: [], entries: [], notes: [], images: [], updatedAt: new Date().toISOString(),
  };
}

export function makeSeries(name: string): Series {
  return { id: crypto.randomUUID(), title: name, summary: "", entries: [], updatedAt: new Date().toISOString() };
}

export function sectionKind(section: Pick<Chapter, "kind" | "title">): SectionKind {
  if (section.kind) return section.kind;
  const heading = /^(prologue|epilogue)(?=$|\s*[:.\-–—])/i.exec(section.title.trim());
  return heading ? heading[1].toLowerCase() as SectionKind : "chapter";
}

export function orderSections(chapters: Chapter[]) {
  return [...chapters].sort((a, b) => sectionKinds.indexOf(sectionKind(a)) - sectionKinds.indexOf(sectionKind(b)));
}

export function sectionLabel(chapters: Chapter[], position: number) {
  const kind = sectionKind(chapters[position]);
  if (kind === "prologue") return "Prologue";
  if (kind === "epilogue") return "Epilogue";
  return `Chapter ${chapters.slice(0, position + 1).filter(item => sectionKind(item) === "chapter").length}`;
}

export function makeChapter(position: number, kind: SectionKind = "chapter"): Chapter {
  return {
    id: crypto.randomUUID(), kind, title: kind === "chapter" ? `Chapter ${position}` : kind === "prologue" ? "Prologue" : "Epilogue", summary: "", body: "", status: "draft",
    date: "", time: "", weather: "", povId: null, locationId: null, characterIds: [],
  };
}

export function makeEntry(kind: EntryKind): StoryEntry {
  return { id: crypto.randomUUID(), kind, title: "", summary: "", fields: {}, links: [] };
}

export function wordCount(text: string) {
  const words = text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu);
  return words?.length ?? 0;
}
