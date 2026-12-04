import test from "node:test";
import assert from "node:assert/strict";
import { LibrarySchema, makeBook, makeChapter } from "../lib/books/model.ts";
import { applyInteriorPreset, bookTrims, defaultArt, fitPageScale, hasCornerArt, hasHeadingArt, hasWatermark, interiorPresets, prepareParagraphs, resolveChapterArt, resolveDesign } from "../lib/books/interior-design.ts";

test("fit screen constrains both dimensions, while fit width is independent of height", () => {
  assert.equal(fitPageScale(900, 432, 1156, 864, "screen"), .5);
  assert.equal(fitPageScale(900, 432, 1156, 864, "width"), 900 / 1156);
  assert.equal(fitPageScale(1200, 500, 576, 864, "screen"), 500 / 864);
  assert.equal(fitPageScale(2400, 2000, 1156, 864, "screen"), 1);
  assert.equal(fitPageScale(480, 700, 1156, 864, "screen"), 480 / 1156);
});
test("legacy books and every interior preset validate; presets preserve art and manuscript", () => {
  const book = makeBook("Fiction", null, 1, "dusk");
  const chapter = { ...makeChapter(1), body: "The morning came.\n\nA second paragraph." };
  book.chapters.push(chapter);
  assert.ok(LibrarySchema.safeParse({ books: [book], series: [] }).success);
  const original = resolveDesign(book.format);
  book.format = { ...book.format, design: { ...original, art: { ...defaultArt, motif: "crescent" }, chapterArt: { [chapter.id]: { ...defaultArt, motif: "dragon", hint: "The mountain waited." } } } };
  for (const id of Object.keys(interiorPresets)) {
    const next = applyInteriorPreset(book.format, id);
    assert.ok(LibrarySchema.safeParse({ books: [{ ...book, format: next }], series: [] }).success, id);
    assert.equal(next.design.art.motif, "crescent");
    assert.equal(next.design.chapterArt[chapter.id].hint, "The mountain waited.");
    const trim = bookTrims[next.trim];
    assert.ok(trim.width > next.design.marginInside + next.design.marginOutside);
    assert.ok(trim.height > next.design.marginTop + next.design.marginBottom);
    assert.equal(book.chapters[0].body, chapter.body);
  }
});
test("chapter art inherits by default and overrides placement independently", () => {
  const design = resolveDesign({ trim: "trade", font: "georgia", size: 11, leading: 1.45 });
  design.art = { ...defaultArt, motif: "crescent", placement: "heading-watermark" };
  design.chapterArt["chapter"] = { ...defaultArt, motif: "vines", placement: "heading-corners" };
  assert.ok(hasHeadingArt(resolveChapterArt(design, "other")));
  assert.ok(hasWatermark(resolveChapterArt(design, "other")));
  assert.ok(hasCornerArt(resolveChapterArt(design, "chapter")));
  assert.equal(hasWatermark(resolveChapterArt(design, "chapter")), false);
  assert.equal(hasHeadingArt(defaultArt), false);
});
test("automatic formatting detects scene breaks and never changes its input", () => {
  const source = "  The    door opened.\r\nA second line.\r\n\r\n***\r\n\r\nThen silence.";
  const automatic = prepareParagraphs(source, true);
  assert.deepEqual(automatic.map(p => p.text), ["The door opened.", "A second line.", "***", "Then silence."]);
  assert.equal(automatic[2].scene, true);
  const manual = prepareParagraphs(source, false);
  assert.equal(manual[0].text, "  The    door opened.\nA second line.");
  assert.equal(manual[1].scene, true);
  assert.equal(source, "  The    door opened.\r\nA second line.\r\n\r\n***\r\n\r\nThen silence.");
});
