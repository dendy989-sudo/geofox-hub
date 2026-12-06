import test from "node:test";
import assert from "node:assert/strict";
import { summarizePages, estimateFinalPages } from "../lib/books/page-estimates.ts";

test("chapter page totals exclude blank facing pages", () => {
  const result = summarizePages([
    { chapterId: "prologue" },
    { chapterId: "", blank: true },
    { chapterId: "chapter-1" },
    { chapterId: "chapter-1" },
    { chapterId: "chapter-2", blank: true },
    { chapterId: "chapter-2" },
  ]);
  assert.equal(result.total, 6);
  assert.deepEqual([...result.byChapter], [["prologue", 1], ["chapter-1", 2], ["chapter-2", 1]]);
  assert.equal(result.byChapter.get("unwritten") ?? 0, 0);
});
test("empty books have no pages", () => {
  const result = summarizePages([]);
  assert.equal(result.total, 0);
  assert.equal(result.byChapter.size, 0);
  assert.equal(estimateFinalPages(result.total, 0, 0, 10), null);
});
