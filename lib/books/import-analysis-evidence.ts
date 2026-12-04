import { z } from "zod";
import { entryKinds, type EntryKind, type StoryEntry } from "./model.ts";

const fieldKeys = {
  plot: ["status", "act", "stakes", "turningPoint", "resolution"],
  character: ["role", "pronouns", "appearance", "motivation", "fear", "emotion", "arc", "relationships", "voice"],
  location: ["region", "weather", "travelTime", "atmosphere", "geography", "history"],
  item: ["owner", "origin", "properties", "limitations"],
  magic: ["source", "rules", "cost", "limits"],
  foreshadowing: ["status", "clue", "setup", "meaning", "payoff"],
  timeline: ["date", "time", "weather", "participants", "consequences"],
} satisfies Record<EntryKind, string[]>;

const quoteSchema = z.string().trim().min(3).max(550);
const observation = z.object({ value: z.string().trim().min(1).max(1_600), evidence: quoteSchema });
export const importModelOutput = z.object({
  chapter: z.object({
    summary: observation.nullable(),
    date: observation.nullable(),
    time: observation.nullable(),
    weather: observation.nullable(),
    pov: observation.nullable(),
    location: observation.nullable(),
    characters: z.array(observation).max(28),
  }),
  entries: z.array(z.object({
    kind: z.enum(entryKinds),
    title: z.string().trim().min(1).max(180),
    summary: z.string().trim().max(1_600),
    evidence: quoteSchema,
    fields: z.array(observation.extend({ key: z.string().trim().min(1).max(100) })).max(12),
  })).max(36),
});

type ObservedValue = z.infer<typeof observation>;
export type ExtractedImport = z.infer<typeof importModelOutput>;
export const importFieldGuide = JSON.stringify(fieldKeys);

export type CanonEntry = Pick<StoryEntry, "kind" | "title" | "summary" | "fields"> & {
  collection: "book" | "series";
};

function normalizedName(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
}

function aliasesFor(item: CanonEntry) {
  return [item.fields.alias, item.fields.aliases, item.fields.aka, item.fields.alsoKnownAs]
    .filter(Boolean).join("\n").split(/[\n,;|]/u).map((alias) => alias.trim()).filter(Boolean).slice(0, 12);
}

export function importCanon(canon: CanonEntry[], source: string) {
  const draft = normalizedName(source);
  const ordered = canon.filter((item) => item.title.trim()).map((item) => {
    const aliases = aliasesFor(item);
    const match = [item.title, ...aliases].some((name) => {
      const key = normalizedName(name);
      return key.length > 1 && draft.includes(key);
    });
    return { item, aliases, match };
  }).sort((a, b) => Number(b.match) - Number(a.match));

  const entries = [];
  let size = 0;
  for (const { item, aliases, match } of ordered) {
    const entry = {
      kind: item.kind, title: item.title, collection: item.collection, aliases,
      summary: match ? item.summary.slice(0, 500) : undefined,
    };
    const entrySize = JSON.stringify(entry).length + 1;
    if (size + entrySize > 16_000) continue;
    entries.push(entry);
    size += entrySize;
  }
  return { entries, omitted: ordered.length - entries.length };
}

function canonicalTitle(canon: CanonEntry[], kind: EntryKind, title: string) {
  const normalized = normalizedName(title);
  const existing = canon.filter((item) => item.kind === kind && item.title.trim());
  const exact = existing.find((item) => normalizedName(item.title) === normalized);
  if (exact) return exact.title;
  const matchingTitles = new Set(existing.filter((item) => aliasesFor(item).some((alias) => normalizedName(alias) === normalized))
    .map((item) => item.title));
  return matchingTitles.size === 1 ? [...matchingTitles][0] : title;
}

function validFieldValue(kind: EntryKind, key: string, value: string) {
  if (!fieldKeys[kind].includes(key)) return false;
  if (key === "status" && kind === "plot") return ["Planned", "Active", "Resolved"].includes(value);
  if (key === "status" && kind === "foreshadowing") return ["Planned", "Seeded", "Paid off", "Dropped"].includes(value);
  return true;
}

export function reviewImportOutput(result: ExtractedImport, source: string, canon: CanonEntry[]) {
  let discarded = 0;
  const hasQuote = (evidence: string) => {
    if (source.includes(evidence.trim()) && /[\p{L}\p{N}]/u.test(evidence)) return true;
    discarded++;
    return false;
  };

  function supported(value: ObservedValue | null, limit: number, literal = false) {
    if (!value || !hasQuote(value.evidence)) return "";
    if (literal && !normalizedName(value.evidence).includes(normalizedName(value.value))) {
      discarded++;
      return "";
    }
    return value.value.slice(0, limit);
  }

  const chapter = {
    summary: supported(result.chapter.summary, 1_600),
    date: supported(result.chapter.date, 180, true),
    time: supported(result.chapter.time, 180, true),
    weather: supported(result.chapter.weather, 1_000),
    pov: canonicalTitle(canon, "character", supported(result.chapter.pov, 180)),
    location: canonicalTitle(canon, "location", supported(result.chapter.location, 180)),
    characters: [...new Set(result.chapter.characters.map((character) =>
      canonicalTitle(canon, "character", supported(character, 180))).filter(Boolean))],
  };

  const entries = [];
  const seen = new Set<string>();
  for (const entry of result.entries) {
    if (!hasQuote(entry.evidence)) continue;
    const title = canonicalTitle(canon, entry.kind, entry.title);
    const key = `${entry.kind}:${normalizedName(title)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const fields: Record<string, string> = {};
    for (const field of entry.fields) {
      if (!validFieldValue(entry.kind, field.key, field.value) || fields[field.key]) continue;
      const value = supported(field, 1_600, entry.kind === "timeline" && ["date", "time"].includes(field.key));
      if (value) fields[field.key] = value;
    }
    entries.push({ kind: entry.kind, title, summary: entry.summary, fields, evidence: entry.evidence.trim() });
  }
  return { chapter, entries, discarded };
}
