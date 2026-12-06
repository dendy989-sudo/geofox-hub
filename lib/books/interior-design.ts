import type { BookFormat, ChapterArt, InteriorDesign } from "./model.ts";

export const bookTrims = {
  trade: { label: "Trade paperback", width: 6, height: 9, margin: .72 },
  digest: { label: "Digest paperback", width: 5, height: 8, margin: .6 },
  compact: { label: "Compact paperback", width: 5.5, height: 8.5, margin: .68 },
  manuscript: { label: "US Letter manuscript", width: 8.5, height: 11, margin: 1 },
  hardcover: { label: "Royal hardcover", width: 6.25, height: 9.25, margin: .8 },
} satisfies Record<BookFormat["trim"], { label: string; width: number; height: number; margin: number }>;

export const defaultArt: ChapterArt = { motif: "none", placement: "heading", opacity: .16, everyPage: false, hint: "" };

export function resolveDesign(format: BookFormat): InteriorDesign {
  if (format.design) return format.design;
  const margin = bookTrims[format.trim].margin;
  return {
    headingFont: format.font, headingSize: Math.min(36, Math.max(10, format.size * 1.65)),
    chapterDrop: .13, indent: 0, openingIndent: false, paragraphGap: Math.min(18, format.size * .78),
    alignment: "left", autoFormat: false, sceneBreaks: "original", rectoStart: false, paper: "cream",
    marginTop: margin, marginBottom: margin, marginInside: margin + 7 / 96, marginOutside: margin - 7 / 96,
    art: { ...defaultArt }, chapterArt: {},
  };
}

type Preset = { label: string; description: string; trim: BookFormat["trim"]; font: BookFormat["font"]; size: number; leading: number; design: Partial<InteriorDesign> };

export const interiorPresets = {
  fantasy: { label: "Classic fantasy", description: "6 × 9 · Garamond · 11 pt / 1.25", trim: "trade", font: "garamond", size: 11, leading: 1.25,
    design: { headingSize: 23, indent: .23, chapterDrop: .14, marginInside: .9, marginOutside: .65, marginTop: .72, marginBottom: .72 } },
  airy: { label: "Airy romantasy", description: "6 × 9 · Baskerville · 12 pt / 1.4", trim: "trade", font: "baskerville", size: 12, leading: 1.4,
    design: { headingSize: 25, indent: .22, chapterDrop: .14, marginInside: .9, marginOutside: .67, marginTop: .75, marginBottom: .75 } },
  compact: { label: "Compact novel", description: "5.5 × 8.5 · Baskerville · 10.5 pt / 1.3", trim: "compact", font: "baskerville", size: 10.5, leading: 1.3,
    design: { headingSize: 21, indent: .2, chapterDrop: .12, marginInside: .85, marginOutside: .6, marginTop: .7, marginBottom: .7 } },
  digest: { label: "Pocket fantasy", description: "5 × 8 · Garamond · 10.5 pt / 1.25", trim: "digest", font: "garamond", size: 10.5, leading: 1.25,
    design: { headingSize: 19, indent: .19, chapterDrop: .12, marginInside: .82, marginOutside: .55, marginTop: .65, marginBottom: .65 } },
  hardcover: { label: "Collector's hardcover", description: "6.25 × 9.25 · Palatino · 11.5 pt / 1.3", trim: "hardcover", font: "palatino", size: 11.5, leading: 1.3,
    design: { headingSize: 25, indent: .24, chapterDrop: .15, marginInside: .95, marginOutside: .7, marginTop: .8, marginBottom: .8, rectoStart: true } },
  manuscript: { label: "Editorial manuscript", description: "8.5 × 11 · Times · 12 pt / double-spaced", trim: "manuscript", font: "times", size: 12, leading: 2,
    design: { headingSize: 16, indent: .5, openingIndent: true, chapterDrop: .05, alignment: "left", paper: "white", marginInside: 1, marginOutside: 1, marginTop: 1, marginBottom: 1 } },
} satisfies Record<string, Preset>;

export type PresetId = keyof typeof interiorPresets;

export function applyInteriorPreset(format: BookFormat, presetId: PresetId): BookFormat {
  const preset: Preset = interiorPresets[presetId];
  const previous = resolveDesign(format);
  const next: BookFormat = { trim: preset.trim, font: preset.font, size: preset.size, leading: preset.leading };
  return { ...next, design: {
    ...resolveDesign(next), autoFormat: true, alignment: "justify", paragraphGap: 0, openingIndent: false, sceneBreaks: "diamond",
    ...preset.design, headingFont: preset.font,
    art: previous.art, chapterArt: previous.chapterArt,
  } };
}

/** Match the saved layout, independently of artwork and object property order. */
export function findInteriorPreset(format: BookFormat): PresetId | null {
  const currentDesign = resolveDesign(format);
  for (const id of Object.keys(interiorPresets) as PresetId[]) {
    const preset = applyInteriorPreset(format, id);
    if (format.trim !== preset.trim || format.font !== preset.font || format.size !== preset.size || format.leading !== preset.leading) continue;
    const { art: _art, chapterArt: _chapterArt, ...layout } = resolveDesign(preset);
    if ((Object.keys(layout) as (keyof typeof layout)[]).every(key => currentDesign[key] === layout[key])) return id;
  }
  return null;
}

export function resolveChapterArt(design: InteriorDesign, chapterId: string): ChapterArt {
  return design.chapterArt[chapterId] ?? design.art;
}

export function hasHeadingArt(art: ChapterArt) {
  return art.motif !== "none" && ["heading", "heading-corners", "heading-watermark"].includes(art.placement);
}
export function hasCornerArt(art: ChapterArt) {
  return art.motif !== "none" && ["corners", "heading-corners"].includes(art.placement);
}
export function hasWatermark(art: ChapterArt) {
  return art.motif !== "none" && ["watermark", "heading-watermark"].includes(art.placement);
}

export function fitPageScale(width: number, height: number, spreadWidth: number, pageHeight: number, fit: "screen" | "width"): number {
  return Math.max(.025, Math.min(1, Math.max(1, width) / spreadWidth, fit === "screen" ? Math.max(1, height) / pageHeight : 1));
}

export function isSceneBreak(text: string) {
  return /^\s*(?:(?:\*\s*){3,}|(?:[-—]\s*){3,}|(?:#\s*){1,}|(?:[•·]\s*){3,}|◇|◆)\s*$/.test(text);
}

export function sceneBreakText(text: string, style: InteriorDesign["sceneBreaks"]) {
  return style === "diamond" ? "◇" : style === "stars" ? "✦  ✦  ✦" : text.trim();
}

export function prepareParagraphs(body: string, autoFormat: boolean) {
  const normalized = body.replace(/\r\n?/g, "\n");
  return (autoFormat ? normalized.split(/\n+/) : normalized.split(/\n[ \t]*\n/))
    .filter(part => part.trim()).map(part => {
      const text = autoFormat ? part.trim().replace(/[ \t]+/g, " ") : part;
      const scene = isSceneBreak(text);
      return { text, scene };
    });
}

