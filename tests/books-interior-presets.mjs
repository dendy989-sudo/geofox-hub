import test from "node:test";
import assert from "node:assert/strict";
import { applyInteriorPreset, defaultArt, findInteriorPreset, interiorPresets, resolveDesign } from "../lib/books/interior-design.ts";

const original = { trim: "trade", font: "georgia", size: 11, leading: 1.45 };

test("the current preset is recovered from a saved book without UI state", () => {
  for (const id of Object.keys(interiorPresets)) {
    const saved = JSON.parse(JSON.stringify(applyInteriorPreset(original, id)));
    assert.equal(findInteriorPreset(saved), id);
    const reordered = Object.fromEntries(Object.entries(saved).reverse());
    reordered.design = Object.fromEntries(Object.entries(saved.design).reverse());
    assert.equal(findInteriorPreset(reordered), id, "persisted key order must not change selection");
  }
});

test("artwork and chapter overrides are independent of the current layout preset", () => {
  const format = applyInteriorPreset(original, "fantasy");
  format.design.art = { ...defaultArt, motif: "crescent", placement: "heading-watermark" };
  format.design.chapterArt = { chapter: { ...defaultArt, motif: "vines", hint: "A quiet clue" } };
  assert.equal(findInteriorPreset(format), "fantasy");
  const changed = applyInteriorPreset(format, "airy");
  assert.deepEqual(changed.design.art, format.design.art);
  assert.deepEqual(changed.design.chapterArt, format.design.chapterArt);
  assert.equal(findInteriorPreset(changed), "airy");
});

test("customized typography, margins and page settings are identified as custom", () => {
  const preset = applyInteriorPreset(original, "fantasy");
  for (const [key, value] of Object.entries({ trim: "digest", font: "georgia", size: 12, leading: 1.5 })) {
    assert.equal(findInteriorPreset({ ...preset, [key]: value }), null, key);
  }
  const changes = {
    headingFont: "georgia", headingSize: 22, chapterDrop: .1, indent: .3, openingIndent: true,
    paragraphGap: 3, alignment: "left", autoFormat: false, sceneBreaks: "original", rectoStart: true,
    paper: "white", marginTop: .8, marginBottom: .8, marginInside: 1, marginOutside: .7,
  };
  for (const [key, value] of Object.entries(changes)) {
    assert.equal(findInteriorPreset({ ...preset, design: { ...preset.design, [key]: value } }), null, key);
  }
  assert.equal(findInteriorPreset(original), null);
  assert.equal(findInteriorPreset({ ...original, design: resolveDesign(original) }), null);
});
