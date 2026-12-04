import test from "node:test";
import assert from "node:assert/strict";
import { facingWindow } from "../lib/books/preview-spreads.ts";

test("the first page is a right-hand recto", () => {
  assert.deepEqual(facingWindow([1, 2, 3, 4], 0, true), { left: 0, right: 1, previous: -1, next: 1 });
});
test("facing-page navigation never repeats a spread", () => {
  assert.deepEqual(facingWindow([1, 2, 3, 4, 5], 1, true), { left: 2, right: 3, previous: 0, next: 3 });
  assert.deepEqual(facingWindow([1, 2, 3, 4, 5], 2, true), { left: 2, right: 3, previous: 0, next: 3 });
  assert.deepEqual(facingWindow([1, 2, 3, 4], 3, true), { left: 4, right: 5, previous: 2, next: -1 });
});
test("chapter scope may display a neighboring page, but only navigates through spreads intersecting that chapter", () => {
  assert.deepEqual(facingWindow([3, 4, 5, 6], 0, true), { left: 2, right: 3, previous: -1, next: 1 });
  assert.deepEqual(facingWindow([3, 4, 5, 6], 3, true), { left: 6, right: 7, previous: 2, next: -1 });
});
test("single-page and empty layouts remain usable", () => {
  assert.deepEqual(facingWindow([3, 4, 5, 6], 1, false), { left: 4, right: 4, previous: 0, next: 2 });
  assert.deepEqual(facingWindow([], 0, true), { left: 0, right: 0, previous: -1, next: -1 });
});
