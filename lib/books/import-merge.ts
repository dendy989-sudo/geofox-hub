import type { ImportAnalysis, ImportEntry, ImportSource } from "./import-model.ts";
import { makeChapter, makeEntry, orderSections, sectionKind, type Book, type Chapter, type Series, type StoryEntry } from "./model.ts";

type ChapterAnalysis = ImportAnalysis["chapter"];
export type ImportChapterAction = "add" | "skip" | "replace";

export type ImportChapterCandidate = ChapterAnalysis & {
  id: string;
  newChapterId: string;
  title: string;
  filename: string;
  body: string;
  suggestedAction: "add" | "skip";
  existingChapterId?: string;
  existingChapterTitle?: string;
  existingChapterBody?: string;
  reason?: string;
};

export type ImportRecordCandidate = ImportEntry & {
  id: string;
  filename: string;
  chapterTitle: string;
  suggestedAction: "add" | "fill" | "link" | "skip";
  existingEntryId?: string;
  reason?: string;
  sources: ImportRecordSupport[];
};

export type ImportPreview = {
  bookId: string;
  seriesId: string | null;
  chapters: ImportChapterCandidate[];
  entries: ImportRecordCandidate[];
  warnings: string[];
};

export type ImportOptions = {
  chapterActions?: Record<string, ImportChapterAction>;
  excludedEntryIds?: string[];
};

type EntryIdentity = Pick<StoryEntry, "kind" | "title" | "fields">;
type CanonRecord = { entry: StoryEntry; shared: boolean };
type Match<T> = { item?: T; ambiguous?: true };
type ImportRecordSupport = Pick<ImportEntry, "summary" | "fields" | "evidence"> & {
  sourceId: string;
  filename: string;
  chapterTitle: string;
};
type SourceRecord = ImportEntry & ImportRecordSupport;
type LinkedChapter = Pick<Chapter, "id" | "body">;

const chapterLimit = 1200;
const chapterBodyLimit = 500_000;
const entryLimit = 2000;
const fieldLimit = 50;
const recordFieldLimit = 8_000;
const characterLimit = 150;
const titleLimit = 180;
const titleFallback = "Untitled import";
const protectedFields = new Set(["__proto__", "prototype", "constructor", "chapterId", "setupChapterId", "payoffChapterId", "importNotes"]);
const chapterDetailKeys = ["date", "time", "weather", "pov", "location"] as const;
const aliasKeys = ["alias", "aliases", "aka", "alsoKnownAs"] as const;

function identity(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/['’]/gu, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}

function aliasNames(record: EntryIdentity) {
  return aliasKeys.flatMap((key) => record.fields[key]?.split(/[\r\n;,|]+/u) ?? []);
}

function aliases(record: EntryIdentity) {
  return aliasNames(record).map(identity).filter(Boolean);
}

function uniqueMatch<T>(matches: T[]): Match<T> {
  if (matches.length > 1) return { ambiguous: true };
  return { item: matches[0] };
}

function canonicalRecords(book: Book, series: Series | null): CanonRecord[] {
  const shared = series?.id === book.seriesId ? series.entries : [];
  return [
    ...book.entries.map((entry) => ({ entry, shared: false })),
    ...shared.map((entry) => ({ entry, shared: true })),
  ];
}

function lookupRecord(
  record: EntryIdentity,
  collection: CanonRecord[],
  provisionalAliases: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
) {
  const title = identity(record.title);
  if (!title) return {};
  const candidates = collection.filter(({ entry }) => entry.kind === record.kind);
  const byTitle = candidates.filter(({ entry }) => identity(entry.title) === title);
  if (byTitle.length) {
    const local = byTitle.filter(({ shared }) => !shared);
    return uniqueMatch(local.length ? local : byTitle);
  }
  const suggestedAliases = aliases(record);
  return uniqueMatch(candidates.filter(({ entry }) => (
    aliases(entry).includes(title) ||
    provisionalAliases.get(entry.id)?.has(title) ||
    suggestedAliases.includes(identity(entry.title))
  )));
}

function allowedFields(fields: Record<string, string>) {
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => (
    key.trim() && key.length <= 100 && !protectedFields.has(key) && value.trim() && value.length <= recordFieldLimit
  )).slice(0, fieldLimit));
}

function fillFields(current: Record<string, string>, suggestions: Record<string, string>) {
  let next = current;
  let fieldCount = Object.keys(current).length;
  for (const [key, value] of Object.entries(suggestions)) {
    const exists = Object.hasOwn(current, key);
    if (exists && current[key].trim()) continue;
    if (!exists) {
      if (fieldCount >= fieldLimit) continue;
      fieldCount++;
    }
    if (next === current) next = { ...current };
    next[key] = value;
  }
  return next;
}

function distinctNames(names: string[]) {
  const unique = new Map<string, string>();
  for (const name of names) {
    const key = identity(name);
    if (key && !unique.has(key)) unique.set(key, name.trim());
  }
  return [...unique.values()];
}

function boundText(value: string, limit: number) {
  if (value.length <= limit) return value;
  const finalChar = value.charCodeAt(limit);
  return value.slice(0, finalChar >= 0xdc00 && finalChar <= 0xdfff ? limit - 1 : limit);
}

function chapterNumber(title: string) {
  const normalized = identity(title);
  const match = /^(?:chapter|ch) (\d+)(?= |$)/u.exec(normalized);
  return match && {
    number: match[1].replace(/^0+(?=\d)/u, ""),
    placeholder: match[0] === normalized,
  };
}

function chapterMatches(title: string, chapters: Chapter[]) {
  const key = identity(title);
  const titles = key ? chapters.filter((chapter) => identity(chapter.title) === key) : [];
  if (titles.length) return { chapters: titles, numbered: false };
  const heading = chapterNumber(title);
  if (!heading) return { chapters: [], numbered: false };
  const numbered = chapters.flatMap((chapter) => {
    const existing = chapterNumber(chapter.title);
    return existing?.number === heading.number ? [{ chapter, placeholder: existing.placeholder }] : [];
  });
  return {
    chapters: heading.placeholder || numbered.some(({ placeholder }) => placeholder)
      ? numbered.map(({ chapter }) => chapter) : [],
    numbered: true,
  };
}

function chapterMetadata(source: ImportSource, warnings: Set<string>): ChapterAnalysis {
  const facts: ChapterAnalysis = { summary: "", date: "", time: "", weather: "", pov: "", location: "", characters: [] };
  const summaries = new Set<string>();
  const conflicting = new Set<string>();
  const cast: string[] = [];
  for (const { chapter } of source.analysis) {
    if (chapter.summary.trim()) summaries.add(chapter.summary.trim());
    for (const key of chapterDetailKeys) {
      const value = chapter[key].trim();
      if (!value) continue;
      if (!facts[key]) facts[key] = value;
      else if (identity(facts[key]) !== identity(value)) conflicting.add(key === "pov" ? "point of view" : key);
    }
    cast.push(...chapter.characters);
  }
  if (conflicting.size) {
    warnings.add(`${source.title} · Review differing suggestions for ${[...conflicting].join(", ")}.`);
  }
  return {
    ...facts,
    summary: boundText([...summaries].join("\n\n"), 32_000),
    date: boundText(facts.date, 180),
    time: boundText(facts.time, 180),
    weather: boundText(facts.weather, 1_000),
    characters: distinctNames(cast),
  };
}

function chapterDrafts(book: Book, sources: ImportSource[], warnings: Set<string>) {
  const incomingNames = new Set<string>();
  const incomingBodies = new Set<string>();
  const chapters: ImportChapterCandidate[] = [];
  for (const source of sources) {
    if (source.mode !== "chapters") continue;
    const title = boundText(source.title.trim() || source.filename.trim() || titleFallback, titleLimit);
    const titleKey = identity(title);
    const { chapters: matches, numbered } = chapterMatches(title, book.chapters);
    const sameBody = source.body.trim() ? book.chapters.find((chapter) => chapter.body === source.body) : undefined;
    const canReplace = matches.length === 1 && source.body.length <= chapterBodyLimit ? matches[0] : undefined;
    let reason: string | undefined;
    if (source.body.length > chapterBodyLimit) {
      reason = "This chapter exceeds the maximum saved length. Split its source text before importing.";
      warnings.add(`${title} · ${reason}`);
    } else if (matches.length > 1) {
      reason = numbered ? "Several saved chapters use this chapter number." : "Several saved chapters have this title.";
    } else if (matches.length === 1) {
      reason = numbered ? "A saved chapter uses this chapter number." : "A saved chapter has the same title.";
    } else if (sameBody) {
      reason = `The same text already appears in ${sameBody.title || "an untitled chapter"}.`;
    } else if (incomingNames.has(titleKey) || incomingBodies.has(source.body)) {
      reason = "An earlier import chapter has the same title or text.";
    }
    chapters.push({
      id: source.id, newChapterId: crypto.randomUUID(), title, filename: source.filename, body: source.body,
      ...chapterMetadata(source, warnings),
      suggestedAction: reason ? "skip" : "add", reason,
      existingChapterId: canReplace?.id, existingChapterTitle: canReplace?.title, existingChapterBody: canReplace?.body,
    });
    if (titleKey) incomingNames.add(titleKey);
    if (source.body.trim()) incomingBodies.add(source.body);
  }
  return chapters;
}

function normalizedWhitespace(value: string) {
  return value.replace(/\s+/gu, " ").trim();
}

function containsEvidence(body: string, evidence: string) {
  return Boolean(evidence) && (body.includes(evidence) || normalizedWhitespace(body).includes(normalizedWhitespace(evidence)));
}

function collectRecordSuggestions(sources: ImportSource[], warnings: Set<string>) {
  const suggestions: SourceRecord[] = [];
  for (const source of sources) {
    let normalizedSource: string | undefined;
    let unverified = 0;
    for (const analysis of source.analysis) {
      for (const warning of analysis.warnings) {
        if (warning.trim()) warnings.add(`${source.title} · ${warning.trim()}`);
      }
      for (const entry of analysis.entries) {
        const evidence = entry.evidence.trim();
        const title = boundText(entry.title.trim(), titleLimit);
        if (!identity(title)) continue;
        if (!evidence || (
          !source.body.includes(evidence) &&
          !(normalizedSource ??= normalizedWhitespace(source.body)).includes(normalizedWhitespace(evidence))
        )) {
          unverified++;
          continue;
        }
        suggestions.push({
          kind: entry.kind, title, evidence, summary: boundText(entry.summary.trim(), 32_000), fields: allowedFields(entry.fields),
          sourceId: source.id, filename: source.filename, chapterTitle: source.title,
        });
      }
    }
    if (unverified) warnings.add(`${source.title} · ${unverified} ${unverified === 1 ? "suggestion lacked" : "suggestions lacked"} a matching source excerpt.`);
  }
  return suggestions;
}

function recordsForPreview(
  book: Book, series: Series | null, sources: ImportSource[], chapters: ImportChapterCandidate[], warnings: Set<string>,
) {
  const canon = canonicalRecords(book, series);
  const groups: { suggestion: SourceRecord; match: Match<CanonRecord>; sources: ImportRecordSupport[] }[] = [];
  for (const suggestion of collectRecordSuggestions(sources, warnings)) {
    const match = lookupRecord(suggestion, canon);
    const title = identity(suggestion.title);
    const sameKind = groups.filter(({ suggestion: other }) => other.kind === suggestion.kind);
    const sameTitle = sameKind.find(({ suggestion: other }) => identity(other.title) === title);
    const sameTarget = match.item ? sameKind.find(({ match: other }) => other.item?.entry.id === match.item?.entry.id) : undefined;
    const temporary = sameKind.filter(({ suggestion: other, match: existing }) => (
      !existing.item && !existing.ambiguous &&
      (aliases(other).includes(title) || aliases(suggestion).includes(identity(other.title)))
    ));
    const prior = sameTitle ?? sameTarget ?? (!match.ambiguous && temporary.length === 1 ? temporary[0] : undefined);
    if (!prior) {
      groups.push({ suggestion, match, sources: [suggestion] });
      continue;
    }
    const current = prior.suggestion;
    let fields = fillFields(current.fields, suggestion.fields);
    const currentName = identity(current.title);
    const names = distinctNames([...aliasNames(current), ...aliasNames(suggestion), suggestion.title])
      .filter((name) => identity(name) !== currentName);
    if (names.length && (fields.aliases || Object.keys(fields).length < fieldLimit)) {
      fields = { ...fields, aliases: boundText(names.join("\n"), recordFieldLimit) };
    }
    prior.suggestion = { ...current, summary: current.summary || suggestion.summary, fields };
    prior.sources.push(suggestion);
    if (!prior.match.item && match.item) prior.match = match;
  }

  const possibleChapters = new Map(chapters.map((chapter) => [chapter.id, { id: chapter.newChapterId, body: chapter.body }]));
  return groups.map(({ suggestion, match, sources }): ImportRecordCandidate => {
    const { kind, title, evidence, summary, fields, filename, chapterTitle } = suggestion;
    const base = { kind, title, evidence, summary, fields, filename, chapterTitle, sources, id: makeEntry(kind).id };
    if (match.ambiguous) return { ...base, suggestedAction: "skip", reason: "Several story records match this name or alias." };
    if (!match.item) return { ...base, suggestedAction: "add" };
    const { entry, shared } = match.item;
    const existingEntryId = entry.id;
    if (shared) return { ...base, existingEntryId, suggestedAction: "link", reason: `Shared canon already includes ${entry.title}.` };
    if (enrichEntry(entry, base, possibleChapters) !== entry) {
      return { ...base, existingEntryId, suggestedAction: "fill", reason: "Fills blank fields and keeps additional sourced details as imported observations." };
    }
    return { ...base, existingEntryId, suggestedAction: "skip", reason: "The saved record already has these fields." };
  });
}

export function buildImportPreview(book: Book, series: Series | null, sources: ImportSource[]): ImportPreview {
  const warnings = new Set<string>();
  const chapters = chapterDrafts(book, sources, warnings);
  const entries = recordsForPreview(book, series, sources, chapters, warnings);
  return { bookId: book.id, seriesId: book.seriesId, chapters, entries, warnings: [...warnings] };
}

function knownName(
  kind: "character" | "location", title: string, records: CanonRecord[],
  aliasesById: ReadonlyMap<string, ReadonlySet<string>>,
) {
  return lookupRecord({ kind, title, fields: {} }, records, aliasesById).item?.entry.id ?? null;
}

function chapterLink(
  kind: StoryEntry["kind"], sources: ImportRecordSupport[], chapters: ReadonlyMap<string, LinkedChapter>,
) {
  const field = kind === "plot" || kind === "timeline" ? "chapterId"
    : kind === "foreshadowing" ? "setupChapterId" : undefined;
  if (!field) return {};
  for (const source of sources) {
    const chapter = chapters.get(source.sourceId);
    if (!chapter || !containsEvidence(chapter.body, source.evidence)) continue;
    if (kind === "foreshadowing" && (!source.fields.setup || !source.fields.clue)) continue;
    return { [field]: chapter.id };
  }
  return {};
}

function importedObservations(summary: string, fields: Record<string, string>, sources: ImportRecordSupport[]) {
  let result = fields.importNotes ?? "";
  const observed = new Set<string>();
  for (const source of sources) {
    const observations: string[] = [];
    const knownNotes = ` ${identity(result)} `;
    for (const [key, value] of Object.entries({ summary: source.summary, ...source.fields })) {
      if ((aliasKeys as readonly string[]).includes(key)) continue;
      const claim = identity(value);
      const saved = key === "summary" ? summary : Object.hasOwn(fields, key) ? fields[key] : "";
      const stored = ` ${identity(saved)} `;
      const observationKey = `${key}/${claim}`;
      if (!claim || observed.has(observationKey) || stored.includes(` ${claim} `) || knownNotes.includes(` ${claim} `)) continue;
      observed.add(observationKey);
      const label = key.replace(/([a-z])([A-Z])/gu, "$1 $2").replace(/[_-]/gu, " ").replace(/^./u, (first) => first.toUpperCase());
      observations.push(`${label} · ${boundText(value, 700)}`);
    }
    if (!observations.length) continue;
    const heading = [source.filename, source.chapterTitle].map(normalizedWhitespace).filter(Boolean).join(" · ");
    const excerpt = normalizedWhitespace(source.evidence);
    const quote = `Excerpt · “${boundText(excerpt, 240)}${excerpt.length > 240 ? "…" : ""}”`;
    const block = [boundText(heading, 350), ...observations, quote].join("\n");
    const next = result ? `${result}\n\n${block}` : block;
    if (next.length <= recordFieldLimit) result = next;
  }
  return result;
}

function enrichEntry(
  entry: StoryEntry,
  proposal: Pick<ImportRecordCandidate, "summary" | "fields" | "sources">,
  chapters: ReadonlyMap<string, LinkedChapter>,
) {
  const summary = entry.summary.trim() ? entry.summary : proposal.summary;
  let fields = fillFields(entry.fields, { ...proposal.fields, ...chapterLink(entry.kind, proposal.sources, chapters) });
  if (Object.hasOwn(fields, "importNotes") || Object.keys(fields).length < fieldLimit) {
    const importNotes = importedObservations(summary, fields, proposal.sources);
    if (importNotes && importNotes !== fields.importNotes) fields = { ...fields, importNotes };
  }
  return summary === entry.summary && fields === entry.fields ? entry : { ...entry, summary, fields };
}

function fillChapter(
  chapter: Chapter, candidate: ImportChapterCandidate, records: CanonRecord[],
  aliasesById: ReadonlyMap<string, ReadonlySet<string>>,
): Chapter {
  const characterIds = new Set(chapter.characterIds);
  for (const name of candidate.characters) {
    const id = knownName("character", name, records, aliasesById);
    if (id) characterIds.add(id);
  }
  return {
    ...chapter, body: candidate.body,
    summary: chapter.summary.trim() ? chapter.summary : candidate.summary,
    date: chapter.date.trim() ? chapter.date : candidate.date,
    time: chapter.time.trim() ? chapter.time : candidate.time,
    weather: chapter.weather.trim() ? chapter.weather : candidate.weather,
    povId: chapter.povId ?? knownName("character", candidate.pov, records, aliasesById),
    locationId: chapter.locationId ?? knownName("location", candidate.location, records, aliasesById),
    characterIds: [...characterIds].slice(0, characterLimit),
  };
}

function chapterPlan(book: Book, preview: ImportPreview, actions: NonNullable<ImportOptions["chapterActions"]>) {
  const chapters = [...book.chapters];
  const linked = new Map<string, LinkedChapter>();
  const planned: { position: number; candidate: ImportChapterCandidate }[] = [];
  const replaced = new Set<string>();
  const skipped: ImportChapterCandidate[] = [];
  for (const candidate of preview.chapters) {
    const action = Object.hasOwn(actions, candidate.id) ? actions[candidate.id] : candidate.suggestedAction;
    if (action === "skip") {
      skipped.push(candidate);
      continue;
    }
    if (candidate.body.length > chapterBodyLimit) throw new Error(`Split ${candidate.title} before importing. It exceeds the maximum chapter length.`);
    let position: number;
    if (action === "replace") {
      position = chapters.findIndex((chapter) => chapter.id === candidate.existingChapterId);
      const target = chapters[position];
      if (!target || target.title !== candidate.existingChapterTitle) {
        throw new Error(`The replacement for ${candidate.title} no longer matches a saved chapter. Review the import again.`);
      }
      if (replaced.has(target.id)) throw new Error(`Choose one replacement for ${target.title || "the same chapter"}.`);
      replaced.add(target.id);
      if (target.body !== candidate.existingChapterBody) {
        if (target.body !== candidate.body) {
          throw new Error(`The replacement for ${candidate.title} no longer matches a saved chapter. Review the import again.`);
        }
        linked.set(candidate.id, target);
        continue;
      }
      chapters[position] = { ...target, body: candidate.body };
    } else {
      const added = chapters.find((chapter) => chapter.id === candidate.newChapterId);
      if (added) {
        linked.set(candidate.id, added);
        continue;
      }
      if (chapters.length >= chapterLimit) throw new Error("This book has reached its chapter limit. Skip some imported chapters and try again.");
      position = chapters.length;
      chapters.push({ ...makeChapter(position + 1, sectionKind({ title: candidate.title })), id: candidate.newChapterId, title: candidate.title, body: candidate.body });
    }
    linked.set(candidate.id, chapters[position]);
    planned.push({ position, candidate });
  }
  for (const candidate of skipped) {
    const saved = chapters.find((chapter) => chapter.id === candidate.existingChapterId) ??
      (candidate.body.trim() ? chapters.find((chapter) => chapter.body === candidate.body) : undefined);
    if (saved) linked.set(candidate.id, saved);
  }
  return { chapters, linked, planned };
}

export function applyImportPreview(book: Book, series: Series | null, preview: ImportPreview, options: ImportOptions = {}): Book {
  if (preview.bookId !== book.id) throw new Error("This review belongs to another book. Open it from the original book to import.");
  if (preview.seriesId !== book.seriesId) throw new Error("This book’s series changed during review. Open the import preview again.");
  const excluded = new Set(options.excludedEntryIds);
  const entries = [...book.entries];
  const { chapters, linked, planned } = chapterPlan(book, preview, options.chapterActions ?? {});
  const records = canonicalRecords(book, series);
  const proposedAliases = new Map<string, Set<string>>();
  for (const candidate of preview.entries) {
    if (excluded.has(candidate.id)) continue;
    const prior = records.find(({ entry }) => entry.id === candidate.id);
    const match = prior ? { item: prior } : lookupRecord(candidate, records);
    let matched = match.item;
    if (!matched && (match.ambiguous || candidate.suggestedAction !== "add")) continue;
    if (!matched) {
      if (entries.length >= entryLimit) throw new Error("This book has reached its story record limit. Exclude some new records and try again.");
      const entry = enrichEntry({
        id: candidate.id, kind: candidate.kind, title: candidate.title, summary: "", fields: {}, links: [],
      }, candidate, linked);
      matched = { entry, shared: false };
      entries.push(entry);
      records.push(matched);
    } else if (!matched.shared && (candidate.suggestedAction === "add" || candidate.suggestedAction === "fill")) {
      const { entry } = matched;
      const current = entries.findIndex((record) => record.id === entry.id);
      matched.entry = enrichEntry(entry, candidate, linked);
      entries[current] = matched.entry;
    }
    const names = proposedAliases.get(matched.entry.id) ?? new Set<string>();
    for (const name of [identity(candidate.title), ...aliases(candidate)]) if (name) names.add(name);
    proposedAliases.set(matched.entry.id, names);
  }

  for (const { position, candidate } of planned) {
    chapters[position] = fillChapter(chapters[position], candidate, records, proposedAliases);
  }
  return { ...book, chapters: orderSections(chapters), entries };
}
