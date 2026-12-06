import test from "node:test";
import assert from "node:assert/strict";
import { dropCapRange } from "../lib/books/drop-cap.ts";
import { styleRun } from "../lib/books/text-styles.ts";

test("drop caps use the first letter after opening punctuation and whitespace", () => {
  for (const [text, expected] of [
    ["The door opened.", "T"],
    ["“After the rain,” she said.", "A"],
    ["  ‘“Wait for me!”’ she called.", "W"],
    ["\n\t— The door opened.", "T"],
    ["(Beyond the wall, something moved.)", "B"],
  ]) {
    const range = dropCapRange(text);
    assert.ok(range, text);
    assert.equal(text.slice(range.start, range.end), expected);
    assert.equal(text.slice(0, range.start) + text.slice(range.start, range.end) + text.slice(range.end), text);
  }
});

test("an accented initial stays intact", () => {
  for (const initial of ["É", "E\u0301", "A\u0308\u0301", "Ω", "Я"]) {
    const text = `“${initial}lan waited at the gate.`;
    const range = dropCapRange(text);
    assert.equal(text.slice(range.start, range.end), initial);
  }
});

test("standalone initials, scene symbols, numbers and joining scripts stay at text size", () => {
  for (const text of ["", "  ", "A.", "“I!”", "◇", "***", "123 years ago.", "🌙 The night fell.", "العالم ينتظر"]) {
    assert.equal(dropCapRange(text), null, text);
  }
});


test("native text runs preserve the selected book font unless explicitly styled as a message", () => {
  for (const kinds of [[], ["bold"], ["italic"], ["underline"], ["bold", "italic", "underline"]]) {
    const inherited = { fontFamily: "Book serif" };
    const style = styleRun(kinds, "An ordinary paragraph.");
    assert.ok(Object.values(style).every(value => value !== undefined));
    Object.assign(inherited, style);
    assert.equal(inherited.fontFamily, "Book serif");
  }
  assert.equal(styleRun(["italic"]).fontStyle, "italic");
  assert.equal(styleRun(["message"], "Meet me at the gate.").fontFamily, "Arial, sans-serif");
  assert.equal(styleRun(["message"], "Mara — 8:15 PM").fontWeight, "600");
});
