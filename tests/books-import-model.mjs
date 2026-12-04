import test from "node:test";
import assert from "node:assert/strict";
import { segmentImportText, splitImportFile } from "../lib/books/import-model.ts";

test("a bundle of manuscript chapters keeps prose, indenting, and an unnumbered prologue", () => {
  const source = "Prologue\r\n\r\n    First line.\r\n\r\nChapter 01: A Door\r\n\r\nA sentence.\r\n\r\n  Another.\r\n";
  const chapters = splitImportFile({ filename: "Manuscript.txt", format: "txt", text: source }, "chapters");
  assert.deepEqual(chapters.map(({ title, body }) => [title, body]), [
    ["Prologue", "    First line."],
    ["Chapter 01: A Door", "A sentence.\n\n  Another."],
  ]);
});

test("Word headings work alongside a cover heading and preserve genuine opening text", () => {
  const manuscript = "# A book\n\nFor all the travelers.\n\n## The gate\n\nOpen.\n\n## The road\n\nLong.";
  const chapters = splitImportFile({ filename: "Draft.docx", format: "docx", text: manuscript }, "chapters");
  assert.deepEqual(chapters.map(({ title, body }) => [title, body]), [
    ["A book", "For all the travelers."], ["The gate", "Open."], ["The road", "Long."],
  ]);
});

test("reference mode keeps the document together and Markdown examples do not start chapters", () => {
  const text = "# Chapter 1\n\n```txt\nChapter 6\nKept as text.\n```\n\n# Chapter 2\n\nNext.";
  const file = { filename: "Book.md", format: "md", text };
  assert.equal(splitImportFile(file, "reference")[0].body, text);
  const chapters = splitImportFile(file, "chapters");
  assert.deepEqual(chapters.map(chapter => chapter.title), ["Chapter 1", "Chapter 2"]);
  assert.match(chapters[0].body, /Chapter 6/);
});

test("an explicit empty chapter remains available as a manuscript placeholder", () => {
  const chapters = splitImportFile({ filename: "Chapter 6.txt", format: "txt", text: "Chapter 6: The bridge\n" }, "chapters");
  assert.deepEqual(chapters.map(({ title, body }) => [title, body]), [["Chapter 6: The bridge", ""]]);
});

test("analysis segments preserve the full text and never divide a surrogate pair", () => {
  const text = "a".repeat(41_999) + "🦊" + "bb ".repeat(22_000);
  const segments = segmentImportText(text);
  assert.ok(segments.every(part => part.length <= 42_000));
  assert.equal(segments.join(""), text);
  assert.ok(segments[1].startsWith("🦊"));
});
