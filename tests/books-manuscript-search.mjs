import test from "node:test";
import assert from "node:assert/strict";
import { findManuscriptMatches } from "../lib/books/manuscript-search.ts";

test("finds case-insensitive occurrences in manuscript order", () => {
  assert.deepEqual(findManuscriptMatches("Elora elora ELORA", "elora"), [
    {start:0,end:5}, {start:6,end:11}, {start:12,end:17},
  ]);
});
test("finds phrases across manuscript line and paragraph breaks", () => {
  const body = "She turned.\n\nThe door opened.";
  const matches = findManuscriptMatches(body, "turned. The door");
  assert.deepEqual(matches, [{start:4,end:21}]);
  assert.equal(body.slice(matches[0].start, matches[0].end), "turned.\n\nThe door");
});
test("treats punctuation and regex characters literally", () => {
  assert.deepEqual(findManuscriptMatches("a.b aXb [note]", "a.b"), [{start:0,end:3}]);
  assert.deepEqual(findManuscriptMatches("A [note] and a note.", "[note]"), [{start:2,end:8}]);
  assert.deepEqual(findManuscriptMatches("{x} {x}", "{x}"), [{start:0,end:3},{start:4,end:7}]);
});
test("preserves UTF-16 positions and handles empty or absent matches", () => {
  assert.deepEqual(findManuscriptMatches("😀 Elora", "Elora"), [{start:3,end:8}]);
  assert.deepEqual(findManuscriptMatches("Elora", "  "), []);
  assert.deepEqual(findManuscriptMatches("Elora", "Nuvian"), []);
});
