import assert from "node:assert/strict";
import test from "node:test";
import { importCanon, importModelOutput, reviewImportOutput } from "../lib/books/import-analysis-evidence.ts";

function emptyChapter() {
  return { summary: null, date: null, time: null, weather: null, pov: null, location: null, characters: [] };
}

test("import analysis keeps exact evidence, canonical aliases, and only supported UI fields", () => {
  const text = "On 19 Frostfall, the heavy rain continued. Sol carried an iron key across the yard.";
  const evidence = "Sol carried an iron key across the yard.";
  const canon = [{ kind: "character", title: "Solenne Vale", summary: "Known as Sol", fields: { aliases: "Sol; Vale" }, collection: "series" }];
  const output = importModelOutput.parse({
    chapter: {
      ...emptyChapter(),
      date: { value: "19 Frostfall", evidence: "On 19 Frostfall, the heavy rain continued." },
      time: { value: "At noon", evidence: "On 19 Frostfall, the heavy rain continued." },
      pov: { value: "Sol", evidence },
      characters: [{ value: "Sol", evidence }, { value: "Solenne Vale", evidence }],
    },
    entries: [
      { kind: "character", title: "Sol", summary: "Carried a key.", evidence, fields: [
        { key: "role", value: "Keeper of the gate", evidence: "Sol served as the keeper of the gate." },
        { key: "setupChapterId", value: "falsified-reference", evidence },
      ] },
      { kind: "item", title: "Iron key", summary: "Carried through the yard.", evidence, fields: [{ key: "owner", value: "Sol", evidence }] },
      { kind: "item", title: "Golden wand", summary: "Glowed orange.", evidence: "A golden wand glowed orange.", fields: [] },
    ],
  });
  const result = reviewImportOutput(output, text, canon);
  assert.equal(result.chapter.date, "19 Frostfall");
  assert.equal(result.chapter.time, "");
  assert.equal(result.chapter.pov, "Solenne Vale");
  assert.deepEqual(result.chapter.characters, ["Solenne Vale"]);
  assert.deepEqual(result.entries.map((item) => item.title), ["Solenne Vale", "Iron key"]);
  assert.deepEqual(result.entries[0].fields, {});
  assert.equal(result.entries[1].fields.owner, "Sol");
  assert.equal(result.entries[1].evidence, evidence);
  assert.equal(result.discarded, 3);
});

test("canon context reserves space for named existing records without copying the full story bible", () => {
  const canon = Array.from({ length: 2_000 }, (_, index) => ({
    kind: "character", title: `Named person ${index}`, summary: "Private cross-reference", fields: {}, collection: "book",
  }));
  canon.push({ kind: "character", title: "Mina Vale", summary: "Lives in the lighthouse.", fields: { aliases: "Kit" }, collection: "series" });
  const index = importCanon(canon, "Kit put the map on the wall.");
  assert.equal(index.entries[0].title, "Mina Vale");
  assert.equal(index.entries[0].summary, "Lives in the lighthouse.");
  assert.equal(index.entries[1].summary, undefined);
  assert.ok(index.omitted > 0);
  assert.ok(JSON.stringify(index.entries).length <= 16_001);
});
