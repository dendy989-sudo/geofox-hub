import { runs, sliceStyles, styleRun, type TextStyle } from "./text-styles.ts";

export type DropCapRange = { start: number; end: number };
export type DropCapLayout = DropCapRange & {
  box: { width: string; height: string };
  letter: { left: string; top: string; fontFamily: string; fontSize: string; fontWeight: string; fontStyle: string; textDecoration: string };
};

/** Keep opening punctuation at text size and never split an accented initial. */
export function dropCapRange(text: string): DropCapRange | null {
  const match = text.match(/^([\s\u200B\uFEFF]*(?:["'“‘«‹([{—–-][\s\u200B\uFEFF]*)*)([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]\p{M}*)/u);
  if (!match) return null;
  const start = match[1].length;
  const end = start + match[2].length;
  return /\p{L}/u.test(text.slice(end)) ? { start, end } : null;
}

/**
 * Measure once in the unscaled page font, after fonts have loaded. The returned
 * dimensions are carried with the page so the probe, preview and print use the
 * exact same initial instead of each browser's ::first-letter interpretation.
 */
export function createDropCapTypesetter(probe: HTMLElement) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return () => null;
  const body = getComputedStyle(probe);
  const size = Number.parseFloat(body.fontSize);
  const leading = Number.parseFloat(body.lineHeight);
  const width = Number.parseFloat(body.width);
  if (![size, leading, width].every(value => Number.isFinite(value) && value > 0)) return () => null;
  const family = body.fontFamily;
  const font = (fontSize = size, weight = "400", style = "normal") => `${style} ${weight} ${fontSize}px ${family}`;
  context.font = font();
  const bodyCapital = context.measureText("H");

  // A baseline marker also handles fonts whose CSS ascent differs from their
  // ink bounds. This sample never enters the manuscript or generated pages.
  const sample = document.createElement("div");
  Object.assign(sample.style, { font: body.font, lineHeight: body.lineHeight, margin: "0", padding: "0", border: "0", textIndent: "0" });
  const marker = document.createElement("span");
  Object.assign(marker.style, { display: "inline-block", width: "0", height: "0", padding: "0", margin: "0", verticalAlign: "baseline" });
  sample.append("H", marker);
  probe.append(sample);
  const capTop = marker.getBoundingClientRect().top - sample.getBoundingClientRect().top - bodyCapital.actualBoundingBoxAscent;
  sample.remove();

  return (text: string, formatting: TextStyle[] = []): DropCapLayout | null => {
    const range = dropCapRange(text);
    if (!range || formatting.some(mark => mark.kind === "message" && mark.start < range.end && mark.end > 0)) return null;
    const kinds = formatting.filter(mark => mark.start <= range.start && mark.end > range.start).map(mark => mark.kind);
    const emphasis = styleRun(kinds);
    const weight = emphasis.fontWeight ?? "400";
    const fontStyle = emphasis.fontStyle ?? "normal";
    const initial = text.slice(range.start, range.end);
    context.font = font(size, weight, fontStyle);
    const initialBounds = context.measureText(initial);
    const inkHeight = initialBounds.actualBoundingBoxAscent + initialBounds.actualBoundingBoxDescent;
    if (!(inkHeight > 0)) return null;
    const targetHeight = leading + bodyCapital.actualBoundingBoxAscent;
    let initialSize = size * targetHeight / inkHeight;
    context.font = font(initialSize, weight, fontStyle);
    let large = context.measureText(initial);
    // Hinting can move glyph bounds by several pixels at a new font size.
    // Refine against the actual final glyph instead of assuming linear scaling.
    let low = initialSize * .75;
    let high = initialSize * 1.25;
    let bestError = Math.abs(large.actualBoundingBoxAscent + large.actualBoundingBoxDescent - targetHeight);
    for (let attempt = 0; attempt < 9 && bestError > .5; attempt++) {
      const candidateSize = (low + high) / 2;
      context.font = font(candidateSize, weight, fontStyle);
      const candidate = context.measureText(initial);
      const height = candidate.actualBoundingBoxAscent + candidate.actualBoundingBoxDescent;
      const error = Math.abs(height - targetHeight);
      if (error < bestError) { initialSize = candidateSize; large = candidate; bestError = error; }
      if (height < targetHeight) low = candidateSize;
      else high = candidateSize;
    }
    const ascent = large.fontBoundingBoxAscent;
    const descent = large.fontBoundingBoxDescent;
    if (![ascent, descent].every(Number.isFinite)) return null;
    const baseline = (initialSize - ascent - descent) / 2 + ascent;
    const inset = Math.max(0, large.actualBoundingBoxLeft);
    const initialWidth = Math.max(large.width + inset, inset + large.actualBoundingBoxRight);
    const measure = (value: string, marks: TextStyle[] = []) => runs(value, marks).reduce((total, run) => {
      const style = styleRun(run.kinds);
      context.font = font(size, style.fontWeight ?? "400", style.fontStyle ?? "normal");
      return total + context.measureText(run.text.replace(/\s+/g, " ")).width;
    }, 0);
    const prefix = text.slice(0, range.start).trimStart();
    const prefixWidth = measure(prefix, sliceStyles(formatting, range.start - prefix.length, range.start));
    const boxWidth = prefixWidth + initialWidth + size * .18;
    // An isolated word or a short opening stays at reading size. There should
    // be enough prose to wrap beside a two-line initial, even in a wide trim.
    if (text.length - range.end < 512 && measure(text.slice(range.end), sliceStyles(formatting, range.end, text.length)) <= width - boxWidth) return null;
    return {
      ...range,
      box: { width: `${boxWidth}px`, height: `${leading * 2 - .1}px` },
      letter: {
        left: `${prefixWidth + inset}px`, top: `${capTop - (baseline - large.actualBoundingBoxAscent)}px`,
        fontFamily: family, fontSize: `${initialSize}px`, fontWeight: weight, fontStyle,
        textDecoration: emphasis.textDecoration ?? "none",
      },
    };
  };
}
