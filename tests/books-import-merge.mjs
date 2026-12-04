import assert from "node:assert/strict";
import test from "node:test";
import { applyImportPreview, buildImportPreview } from "../lib/books/import-merge.ts";
import { LibrarySchema, makeBook, makeChapter, makeEntry, makeSeries } from "../lib/books/model.ts";

const emptyChapter = { summary: "", date: "", time: "", weather: "", pov: "", location: "", characters: [] };

function draft(title, body, analysis = [], mode = "chapters") {
  return { id: crypto.randomUUID(), filename: `${title}.docx`, title, body, mode, analysis };
}

function analysis(chapter = {}, entries = []) {
  return { chapter: { ...emptyChapter, ...chapter }, entries, warnings: [] };
}

function record(kind, title, summary, fields, evidence) {
  return { kind, title, summary, fields, evidence };
}

function canon(kind, title, summary = "", fields = {}) {
  return { ...makeEntry(kind), title, summary, fields };
}

function bookIn(series = null) {
  return makeBook("Tide House", series?.id ?? null, 1, "forest");
}

test("draft import preserves exact chapter text, order, and identity on retry", () => {
  const book = bookIn();
  const first = draft("Chapter 1", "\n  First\r\n\r\n   line.\u00a0雪  \r\n");
  const second = draft("Chapter 2", " \r\nSecond paragraph.\n\n");
  const repeated = draft("An alternate label", first.body);
  const preview = buildImportPreview(book, null, [first, second, repeated]);
  assert.deepEqual(preview.chapters.map((chapter) => chapter.suggestedAction), ["add", "add", "skip"]);
  const result = applyImportPreview(book, null, preview);
  assert.deepEqual(result.chapters.map((chapter) => chapter.body), [first.body, second.body]);
  assert.deepEqual(result.chapters.map((chapter) => chapter.id), preview.chapters.slice(0, 2).map((chapter) => chapter.newChapterId));
  assert.deepEqual(applyImportPreview(result, null, preview), result);
  assert.equal(book.chapters.length, 0);
  assert.ok(LibrarySchema.safeParse({ books: [result], series: [] }).success);
});

test("same-title and numbered placeholder chapters default to skip, and replacement is explicit", () => {
  const series = makeSeries("Tide Cycle");
  const sailor = canon("character", "The Sailor", "", { aka: "Rook" });
  const location = canon("location", "Breakwater", "", { alsoKnownAs: "Sea Gate" });
  series.entries = [sailor, location];
  const book = bookIn(series);
  const oldCast = canon("character", "Ava");
  const original = {
    ...makeChapter(1), status: "finished", body: "The old chapter.", date: "Second Moon",
    summary: "Writer’s summary.", characterIds: [oldCast.id],
  };
  book.entries = [oldCast];
  book.chapters = [original];
  const source = draft("Chapter 01: A Door", "  Rook finds a door at the Sea Gate.\n", [
    analysis({ summary: "AI summary.", date: "Third Moon", time: "Midday", pov: "Rook", location: "Sea Gate", characters: ["Rook"] }),
  ]);
  const preview = buildImportPreview(book, series, [source]);
  const candidate = preview.chapters[0];
  assert.equal(candidate.suggestedAction, "skip");
  assert.equal(candidate.existingChapterId, original.id);
  assert.deepEqual(applyImportPreview(book, series, preview), book);

  const options = { chapterActions: { [candidate.id]: "replace" } };
  const result = applyImportPreview(book, series, preview, options);
  assert.deepEqual(result.chapters[0], {
    ...original, body: source.body, time: "Midday", povId: sailor.id, locationId: location.id, characterIds: [oldCast.id, sailor.id],
  });
  assert.deepEqual(applyImportPreview(result, series, preview, options), result);
  const edited = { ...book, chapters: [{ ...original, body: "A newer saved draft." }] };
  assert.throws(() => applyImportPreview(edited, series, preview, options), /no longer matches a saved chapter/);

  const ambiguous = { ...book, chapters: [original, { ...makeChapter(2), title: "Chapter 1: Another Door" }] };
  const ambiguousCandidate = buildImportPreview(ambiguous, series, [source]).chapters[0];
  assert.equal(ambiguousCandidate.suggestedAction, "skip");
  assert.equal(ambiguousCandidate.existingChapterId, undefined);
});

test("multiple source passages coalesce known and new records while preserving canon and distinct observations", () => {
  const series = makeSeries("Estuary");
  const shared = canon("location", "Haven Pier", "Older than the city.", { aliases: "First Pier" });
  series.entries = [shared];
  const book = bookIn(series);
  const local = canon("character", "Mara Vale", "She navigates the coast.", { role: "Captain", fear: "", aliases: "Mara" });
  book.entries = [local];
  const first = "Mara feared losing the ship. Theo checked the compass at First Pier.";
  const second = "Theo Lark, called Rook, signaled twice. Mara took command.";
  const source = draft("An alarm", `${first}\n\n${second}`, [
    analysis({ summary: "The crew gathers.", characters: ["Theo"] }, [
      record("character", "Mara", "Mara feared losing the ship.", { fear: "Losing the ship" }, "Mara feared losing the ship."),
      record("character", "Theo", "Checks the compass.", {}, "Theo checked the compass"),
      record("location", "First Pier", "The crew checks the compass here.", { weather: "Fog" }, "the compass at First Pier"),
    ]),
    analysis({ summary: "The crew signals.", location: "First Pier", characters: ["Rook", "Mara"] }, [
      record("character", "Theo Lark", "Signals twice.", { aliases: "Theo\nRook", role: "Lookout" }, "Theo Lark, called Rook, signaled twice."),
      record("character", "MARA VALE", "Mara took command.", { role: "Acting captain", emotion: "Decisive" }, "Mara took command."),
      record("item", "Theo", "Name painted on the compass.", {}, "Theo checked the compass"),
    ]),
  ]);
  const preview = buildImportPreview(book, series, [source]);
  assert.equal(preview.entries.length, 4);
  assert.equal(preview.entries.find((entry) => entry.existingEntryId === local.id).suggestedAction, "fill");
  assert.equal(preview.entries.find((entry) => entry.existingEntryId === shared.id).suggestedAction, "link");
  const result = applyImportPreview(book, series, preview);
  const mara = result.entries.find((entry) => entry.id === local.id);
  const theo = result.entries.find((entry) => entry.kind === "character" && entry.title === "Theo");
  assert.equal(result.entries.length, 3);
  assert.equal(mara.summary, local.summary);
  assert.equal(mara.fields.role, "Captain");
  assert.equal(mara.fields.fear, "Losing the ship");
  assert.equal(mara.fields.emotion, "Decisive");
  assert.match(mara.fields.importNotes, /An alarm\.docx[\s\S]*Mara took command[\s\S]*Acting captain/u);
  assert.match(theo.fields.aliases, /Theo Lark/u);
  assert.match(theo.fields.importNotes, /Signals twice/u);
  assert.equal(result.chapters[0].summary, "The crew gathers.\n\nThe crew signals.");
  assert.equal(result.chapters[0].locationId, shared.id);
  assert.deepEqual(result.chapters[0].characterIds, [theo.id, local.id]);
  assert.deepEqual(series.entries, [shared]);
  assert.deepEqual(applyImportPreview(result, series, preview), result);
  assert.ok(LibrarySchema.safeParse({ books: [result], series: [series] }).success);
});

test("source-backed scene links resolve to imported and matching saved chapters only", () => {
  const book = bookIn();
  const saved = { ...makeChapter(1), title: "The old pier", body: "The ship sank at dawn." };
  book.chapters = [saved];
  const original = canon("plot", "The warning", "", { chapterId: saved.id });
  book.entries = [original];
  const repeated = draft("Different chapter label", saved.body, [analysis({}, [
    record("timeline", "The ship sinks", "", { time: "dawn" }, "The ship sank at dawn."),
  ])]);
  const accepted = draft("The lighthouse", "The warning bell chimed twice. It would ring again at sunset.", [analysis({}, [
    record("plot", "The warning", "", { stakes: "Crew danger" }, "The warning bell chimed twice."),
    record("plot", "The second bell", "", { act: "Act II" }, "The warning bell chimed twice."),
    record("foreshadowing", "A bell at sunset", "", { clue: "Another bell", setup: "Promised at sunset" }, "It would ring again at sunset."),
  ])]);
  const altered = draft(saved.title, "A sailor appeared near the old pier.", [analysis({}, [
    record("timeline", "Sailor appears", "", {}, "A sailor appeared near the old pier."),
  ])]);
  const reference = draft("World notes", "A magic pearl can grant passage.", [analysis({}, [
    record("magic", "Pearl magic", "", { rules: "Grants passage" }, "A magic pearl can grant passage."),
    record("character", "Made up", "", {}, "Quote absent from document."),
  ])], "reference");
  const preview = buildImportPreview(book, null, [repeated, accepted, altered, reference]);
  const result = applyImportPreview(book, null, preview);
  const fields = (title) => result.entries.find((entry) => entry.title === title).fields;
  assert.deepEqual(result.chapters.map(({ title }) => title), [saved.title, accepted.title]);
  assert.equal(fields(original.title).chapterId, saved.id);
  assert.equal(fields("The ship sinks").chapterId, saved.id);
  assert.equal(fields("The second bell").chapterId, result.chapters[1].id);
  assert.equal(fields("A bell at sunset").setupChapterId, result.chapters[1].id);
  assert.equal(fields("Sailor appears").chapterId, undefined);
  assert.equal(fields("Pearl magic").chapterId, undefined);
  assert.equal(result.entries.some((entry) => entry.title === "Made up"), false);
  assert.match(preview.warnings.join("\n"), /1 suggestion lacked a matching source excerpt/u);
});

test("ambiguous aliases do not select a canonical link and excluded records are not created", () => {
  const book = bookIn();
  const one = canon("character", "Sera", "", { alias: "The Captain" });
  const two = canon("character", "Anna", "", { alias: "The Captain" });
  book.entries = [one, two];
  const source = draft("Orders", "The Captain lowered the lantern.", [analysis({ pov: "The Captain" }, [
    record("character", "The Captain", "", { role: "Commander" }, "The Captain lowered the lantern."),
    record("item", "Lantern", "", {}, "the lantern"),
  ])]);
  const preview = buildImportPreview(book, null, [source]);
  const ambiguous = preview.entries.find((entry) => entry.kind === "character");
  const lantern = preview.entries.find((entry) => entry.kind === "item");
  assert.equal(ambiguous.suggestedAction, "skip");
  assert.match(ambiguous.reason, /Several story records/u);
  const result = applyImportPreview(book, null, preview, { excludedEntryIds: [lantern.id] });
  assert.deepEqual(result.entries, [one, two]);
  assert.equal(result.chapters[0].povId, null);
});
