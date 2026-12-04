import test from "node:test";
import assert from "node:assert/strict";
import { parseRevisionNotes, revisionItems, replaceRevisionSection, appendRevisionNote, revisionStats } from "../lib/books/revision-notes.ts";

const source = [
  "PLOTTR REVISION PLAN — PROPOSED, NOT FINAL CANON\nChapter 3 · Spring\nOriginal source",
  "NEEDS AUTHOR DECISION\n• Date: Should the event occur sooner?\n\n• Route: Which path should the group take?",
  "CHARACTER MOTIVATION\n• A character makes a difficult choice.\n\nThe reason is still unknown.\n\n• Add a clue in the next scene.",
  "MAGIC SYSTEM\n• Establish a limit before the climax.",
].join("\n\n");

test("imported note sections are readable without altering the source", () => {
  const sections = parseRevisionNotes(source);
  assert.equal(sections.length, 4);
  assert.equal(sections[0].kind, "context");
  assert.equal(sections[1].kind, "decision");
  assert.equal(revisionItems(sections[1].body).length, 2);
  assert.equal(revisionItems(sections[2].body).length, 2);
  for (const section of sections) {
    assert.equal(source.slice(section.start, section.end), section.body);
    assert.equal(replaceRevisionSection(source, section, section.body), source);
  }
});

test("editing one topic preserves neighboring notes and resets only its review key", () => {
  const sections = parseRevisionNotes(source);
  const edited = replaceRevisionSection(source, sections[2], "• A different motivation.");
  const next = parseRevisionNotes(edited);
  assert.equal(next.length, sections.length);
  assert.equal(next[1].body, sections[1].body);
  assert.equal(next[3].body, sections[3].body);
  assert.notEqual(next[2].reviewKey, sections[2].reviewKey);
  assert.equal(next[3].reviewKey, sections[3].reviewKey);
  assert.equal(revisionStats(edited, [sections[2].reviewKey, sections[3].reviewKey]).reviewed, 1);
  assert.equal(revisionStats(edited).decisions.length, 2);
});

test("free-form notes and explicit headings are preserved", () => {
  const plain = "This is an ordinary idea.\n\nDO NOT LOSE THIS\nA second line.";
  assert.equal(parseRevisionNotes(plain).length, 1);
  assert.equal(parseRevisionNotes(plain)[0].body, plain);
  const next = appendRevisionNote(plain, "Setting detail", "A second idea.");
  assert.equal(parseRevisionNotes(next).length, 2);
  assert.ok(next.startsWith(plain));
});

test("empty sections can be filled without merging their neighbors", () => {
  const empty = "## First topic\n\n## Second topic\nSecond";
  const sections = parseRevisionNotes(empty);
  assert.equal(sections.length, 2);
  const filled = replaceRevisionSection(empty, sections[0], "First");
  assert.equal(parseRevisionNotes(filled).length, 2);
  assert.equal(parseRevisionNotes(filled)[1].body, "Second");
  const final = appendRevisionNote(filled, "Third topic", "Third");
  assert.equal(parseRevisionNotes(final).length, 3);
});
