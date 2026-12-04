import type { EntryKind } from "./model";

export type ImportMode = "chapters" | "reference";

export type ParsedImportDocument = {
  filename: string;
  format: "txt" | "md" | "docx" | "pdf";
  text: string;
  warnings?: string[];
};

export type ImportEntry = {
  kind: EntryKind;
  title: string;
  summary: string;
  fields: Record<string, string>;
  evidence: string;
};

export type ImportAnalysis = {
  chapter: {
    summary: string;
    date: string;
    time: string;
    weather: string;
    pov: string;
    location: string;
    characters: string[];
  };
  entries: ImportEntry[];
  warnings: string[];
};

export type ImportSource = {
  id: string;
  filename: string;
  title: string;
  body: string;
  mode: ImportMode;
  analysis: ImportAnalysis[];
};

const chapterHeading = /^(?:chapter\s+(?:\d{1,4}|[ivxlcdm]{1,10}|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?=$|[\s:.,—–-])|(?:chapter|prologue|epilogue|interlude)(?=$|\s*[:.—–-]))/i;
const titledBreak = /^(?:prologue|epilogue|interlude)\s+(?:[ivxlcdm]+|\d+)(?=$|[\s:.,—–-])/i;
const markdownHeading = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*$/;
const maxAnalysisCharacters = 42_000;

function sourceTitle(value: string) {
  return value.trim().slice(0, 180) || "Untitled chapter";
}

function filenameTitle(filename: string) {
  return sourceTitle(filename.replace(/\.[^.]+$/, "").replace(/_/g, " "));
}

function removeBlankEdges(text: string) {
  return text.replace(/^(?:[ \t]*\n)+/, "").replace(/(?:\n[ \t]*)+$/, "");
}

export function splitImportFile(file: ParsedImportDocument, mode: ImportMode): ImportSource[] {
  const text = file.text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const makeSource = (title: string, body: string): ImportSource => ({
    id: crypto.randomUUID(), filename: file.filename, title: sourceTitle(title), body, mode, analysis: [],
  });

  if (mode === "reference") return text.trim() ? [makeSource(filenameTitle(file.filename), text)] : [];

  const lines = text.split("\n");
  const headings: { line: number; title: string; level: number; chapter: boolean }[] = [];
  let fence: { character: string; length: number } | null = null;
  for (const [line, raw] of lines.entries()) {
    if (file.format === "md") {
      const marker = raw.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (marker && !fence) {
        fence = { character: marker[1][0], length: marker[1].length };
        continue;
      }
      if (marker && fence && marker[1][0] === fence.character && marker[1].length >= fence.length && !marker[2].trim()) {
        fence = null;
        continue;
      }
      if (fence) continue;
    }
    const marked = markdownHeading.exec(raw);
    const title = (marked ? marked[2].replace(/[ \t]+#+$/, "") : raw).trim();
    const chapter = title.length <= 150 && (chapterHeading.test(title) || titledBreak.test(title));
    if (chapter || (marked && (file.format === "md" || file.format === "docx"))) {
      headings.push({ line, title, level: marked?.[1].length ?? 0, chapter });
    }
  }

  const explicit = headings.filter(heading => heading.chapter);
  const levels = [...new Set(headings.map(heading => heading.level))].sort((a, b) => a - b);
  const atLevel = (level: number) => headings.filter(heading => heading.level === level);
  const topHeadings = atLevel(levels[0]);
  const subHeadings = atLevel(levels[1]);
  const chapterHeadings = explicit.length
    ? explicit
    : topHeadings.length === 1 && topHeadings[0].line === 0 && subHeadings.length > 1
      ? subHeadings
      : topHeadings;
  if (!chapterHeadings.length) return text.trim() ? [makeSource(filenameTitle(file.filename), removeBlankEdges(text))] : [];

  const first = chapterHeadings[0];
  const beforeFirst = lines.slice(0, first.line);
  const prefix = beforeFirst.findIndex(line => line.trim());
  const hasCoverHeading = prefix >= 0 && headings.some(heading => heading.line === prefix && !heading.chapter);
  const prefixText = removeBlankEdges((hasCoverHeading ? beforeFirst.slice(prefix + 1) : beforeFirst).join("\n"));
  const sources = prefixText.trim()
    ? [makeSource(hasCoverHeading ? lines[prefix].replace(markdownHeading, "$2") : "Opening pages", prefixText)]
    : [];
  for (const [index, heading] of chapterHeadings.entries()) {
    const body = removeBlankEdges(lines.slice(heading.line + 1, chapterHeadings[index + 1]?.line).join("\n"));
    if (body.trim() || heading.chapter) sources.push(makeSource(heading.title, body));
  }
  return sources;
}

export function segmentImportText(text: string): string[] {
  const segments: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + maxAnalysisCharacters, text.length);
    if (end < text.length) {
      const floor = start + Math.floor(maxAnalysisCharacters * 0.75);
      const paragraph = text.lastIndexOf("\n\n", end - 2);
      const space = text.lastIndexOf(" ", end - 1);
      if (paragraph >= floor) end = paragraph + 2;
      else if (space >= floor) end = space + 1;
      const previous = text.charCodeAt(end - 1);
      if (previous >= 0xd800 && previous <= 0xdbff) end -= 1;
    }
    segments.push(text.slice(start, end));
    start = end;
  }
  return segments;
}
