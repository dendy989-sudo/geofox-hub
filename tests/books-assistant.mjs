import assert from "node:assert/strict";
import test from "node:test";
import { buildStoryContext } from "../lib/books/assistant-context.ts";
import { makeBook, makeChapter, makeEntry, makeSeries } from "../lib/books/model.ts";

function request(book, options = {}) {
  return { bookId: book.id, scope: "book", question: "What changed?", history: [], ...options };
}

function evidenceText(project) {
  return [...project.passages, ...project.batches.flat()].map((passage) => passage.text).join("\n");
}

test("a book request includes shared canon and excludes other volumes and projects", () => {
  const series = makeSeries("The Road");
  series.summary = "Northern Road has no winter ferry.";
  const active = makeBook("Volume Two", series.id, 2, "forest");
  const first = makeBook("Volume One", series.id, 1, "gold");
  const unrelated = makeBook("Unrelated", null, 1, "tide");
  active.summary = "Lin seeks the ferry.";
  first.summary = "The compass went missing in Volume One.";
  unrelated.summary = "Unrelated secret detail";
  const library = { books: [active, unrelated, first], series: [series] };

  const oneBook = buildStoryContext(library, request(active));
  assert.equal(oneBook.coverage.books, 1);
  assert.match(evidenceText(oneBook), /Northern Road has no winter ferry/);
  assert.match(evidenceText(oneBook), /Lin seeks the ferry/);
  assert.doesNotMatch(evidenceText(oneBook), /compass went missing|Unrelated secret detail/);

  const wholeSeries = buildStoryContext(library, request(active, { scope: "series" }));
  assert.equal(wholeSeries.coverage.books, 2);
  assert.match(evidenceText(wholeSeries), /compass went missing/);
  assert.doesNotMatch(evidenceText(wholeSeries), /Unrelated secret detail/);
  assert.deepEqual(wholeSeries.index.filter((brief) => brief.kind === "book").map((brief) => brief.title), ["Volume One", "Volume Two"]);
  assert.equal(buildStoryContext(library, request(unrelated, { scope: "series" })), null);
});

test("full context includes late chapter text, exact story details, notes and board captions", () => {
  const book = makeBook("The Lighthouse", null, 1, "dusk");
  const earlier = makeChapter(1);
  const late = makeChapter(2);
  const character = makeEntry("character");
  character.title = "Lin Harrow";
  character.fields = { fear: "Being left behind.", arc: "Learns that leaving can be an act of care." };
  late.povId = character.id;
  late.date = "Third Moon, day 8";
  late.time = "before first light";
  late.weather = "freezing rain";
  late.body = `Before dawn. ${"Sea foam collected beneath the steps. ".repeat(600)} Lin tucked the silver compass into her coat.`;
  book.chapters = [earlier, late];
  book.entries = [character];
  book.notes = [{ id: crypto.randomUUID(), title: "Ending options", body: "Maybe Lin destroys the ferry key." }];
  book.images = [{ id: crypto.randomUUID(), title: "Lantern", caption: "Blue light follows the ferryman", url: "/private-asset-url", entryId: character.id }];
  const library = { books: [book], series: [] };

  const context = buildStoryContext(library, request(book, { chapterId: late.id }));
  assert.equal(context.chapterPosition, 2);
  assert.equal(context.coverage.strategy, "full");
  assert.equal(context.coverage.fullDocuments, context.coverage.documents);
  assert.equal(context.coverage.fullPassages, context.coverage.passages);
  const text = evidenceText(context);
  assert.match(text, /Third Moon, day 8/);
  assert.match(text, /before first light/);
  assert.match(text, /freezing rain/);
  assert.match(text, /Lin tucked the silver compass into her coat/);
  assert.match(text, /Learns that leaving can be an act of care/);
  assert.match(text, /Maybe Lin destroys the ferry key/);
  assert.match(text, /Blue light follows the ferryman/);
  assert.doesNotMatch(text, /private-asset-url/);
  assert.equal(buildStoryContext(library, request(book, { chapterId: crypto.randomUUID() })), null);
});

test("large projects report segmented full coverage or a relevant partial review", () => {
  const book = makeBook("The Islands", null, 1, "tide");
  for (let index = 0; index < 2; index++) {
    const chapter = makeChapter(index + 1);
    chapter.body = "The tide falls below the seawall. ".repeat(11_000);
    book.chapters.push(chapter);
  }
  const chapter = makeChapter(3);
  chapter.body = "Wind brushes the island. ".repeat(9_000) + "Lin hid the jade compass under a blackthorn.";
  book.chapters.push(chapter);
  const library = { books: [book], series: [] };
  const segmented = buildStoryContext(library, request(book));
  assert.equal(segmented.coverage.strategy, "segmented");
  assert.ok(segmented.batches.length >= 2);
  assert.equal(segmented.coverage.fullPassages, segmented.coverage.passages);
  assert.match(evidenceText(segmented), /jade compass/);

  for (let index = 0; index < 6; index++) {
    const next = makeChapter(index + 4);
    next.body = "The fog hangs over the harbor. ".repeat(11_000);
    book.chapters.push(next);
  }
  const focused = buildStoryContext(library, request(book, { question: "Who found the jade compass under the blackthorn?" }));
  assert.equal(focused.coverage.strategy, "focused");
  assert.ok(focused.coverage.fullPassages < focused.coverage.passages);
  assert.ok(focused.coverage.fullDocuments < focused.coverage.documents);
  assert.match(evidenceText(focused), /Lin hid the jade compass under a blackthorn/);
});
