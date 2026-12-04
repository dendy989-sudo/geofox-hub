import test from "node:test";
import assert from "node:assert/strict";
import { makeBook, makeChapter, LibrarySchema, orderSections, sectionLabel } from "../lib/books/model.ts";

test("bookends stay outside numbered chapters and survive a library save", () => {
  const book = makeBook("Example", null, 1, "forest");
  const legacy = { ...makeChapter(1), kind: undefined };
  const prologue = { ...makeChapter(1, "prologue"), title: "Before the storm" };
  const epilogue = { ...makeChapter(1), kind: undefined, title: "Epilogue: Home" };
  const chapters = orderSections([epilogue, legacy, prologue, makeChapter(2)]);
  const saved = LibrarySchema.parse({ books: [{ ...book, chapters }], series: [] }).books[0];
  assert.deepEqual(saved.chapters.map((_, index) => sectionLabel(saved.chapters, index)),
    ["Prologue", "Chapter 1", "Chapter 2", "Epilogue"]);
  assert.equal(saved.chapters[0].title, "Before the storm");
});
