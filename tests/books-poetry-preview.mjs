import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepareParagraphs } from "../lib/books/interior-design.ts";

test("verse line breaks and stanza spacing survive manuscript preparation", () => {
  const body = "First line\nSecond line\n\nThird line\nFourth line";
  assert.deepEqual(prepareParagraphs(body, false), [
    { text: "First line\nSecond line", scene: false },
    { text: "Third line\nFourth line", scene: false },
  ]);
});

test("poetry-specific preview keeps prose behavior scoped and uses measured folios", () => {
  const source = readFileSync(new URL("../components/books/book-preview.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(!isPoetry\(book\)\) return undefined/);
  assert.match(source, /publicationRole \? \(\) => null : createDropCapTypesetter\(probe\)/);
  assert.match(source, /publicationRole \? false : design\.autoFormat/);
  assert.match(source, /publicationRole === "poem" && start === 0 && page\.text\.length/);
  assert.match(source, /tocNumbers\.get\(line\.trim\(\)\)/);
  assert.match(source, /pages\.filter\(item=>item\.poetryRole!=="back"\)/);
});
