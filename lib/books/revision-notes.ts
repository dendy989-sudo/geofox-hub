export type RevisionSection = {
  title: string;
  id: string;
  reviewKey: string;
  kind: "decision" | "context" | "note";
  body: string;
  start: number;
  end: number;
};

function hashText(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

function headingTitle(text: string) {
  const markdown = /^#{2,4}\s+(.+)$/.exec(text);
  if (markdown) return markdown[1].trim();
  const upper = text.toLocaleUpperCase();
  if (text === upper && text.length <= 130 && /\p{L}/u.test(text) && !/[.!?]$/.test(text)) {
    return text.toLocaleLowerCase().replace(/(^|[\s/—–-])(\p{L})/gu, (_, lead: string, letter: string) => lead + letter.toLocaleUpperCase());
  }
  return null;
}

export function parseRevisionNotes(source: string): RevisionSection[] {
  if (!source.trim()) return [];
  const headings: { title: string; start: number; bodyStart: number }[] = [];
  const imported = /^PLOTTR REVISION PLAN\b/i.test(source.trimStart());
  for (const match of source.matchAll(/^([^\r\n]+)(?:\r?\n|$)/gm)) {
    const start = match.index ?? 0;
    const text = match[1].trim();
    if (start !== 0 && !/\r?\n[ \t]*\r?\n$/.test(source.slice(Math.max(0, start - 256), start))) continue;
    // Plain-text notes remain intact. Imported headings and explicit Markdown headings
    // are the only structural boundaries; no source data is rewritten by parsing.
    if (!imported && !/^#{2,4}\s+/.test(text)) continue;
    const title = headingTitle(text);
    if (title) headings.push({ title, start, bodyStart: start + match[0].length });
  }
  if (!headings.length || headings[0].start > 0) {
    headings.unshift({ title: "General notes", start: 0, bodyStart: 0 });
  }
  const occurrences = new Map<string, number>();
  return headings.flatMap((heading, index) => {
    const boundary = headings[index + 1]?.start ?? source.length;
    const raw = source.slice(heading.bodyStart, boundary);
    const body = raw.trim();
    // Keep exact offsets so an edit replaces only the selected section.
    const start = heading.bodyStart + (body ? raw.indexOf(body) : 0);
    const end = start + body.length;
    if (!body && heading.title === "General notes") return [];
    const normalized = heading.title.toLocaleLowerCase();
    const order = (occurrences.get(normalized) ?? 0) + 1;
    occurrences.set(normalized, order);
    const id = normalized + ":" + order;
    const kind = /^needs author decision\b/i.test(heading.title) ? "decision"
      : /^plottr revision plan\b/i.test(heading.title) ? "context" : "note";
    return [{ title: heading.title, id, reviewKey: hashText(id + "\n" + body) + "-" + body.length, kind, body, start, end }];
  });
}

export function revisionItems(body: string): string[] {
  return body.split(/(?:^|\r?\n)[ \t]*•[ \t]+/).map(item => item.trim()).filter(Boolean);
}

export function replaceRevisionSection(source: string, section: RevisionSection, body: string): string {
  const prefix = source.slice(0, section.start);
  const suffix = source.slice(section.end);
  const next = body.trim();
  if (next && section.start === section.end) {
    return prefix + (prefix && !prefix.endsWith("\n") ? "\n" : "") + next + (suffix.trim() ? "\n\n" : "") + suffix;
  }
  return prefix + next + suffix;
}

export function appendRevisionNote(source: string, title: string, body: string): string {
  const heading = title.replace(/[\r\n]+/g, " ").trim();
  return [source, "## " + heading + "\n" + body.trim()].filter(value => value.trim()).join("\n\n");
}

export function revisionStats(source: string, reviewed: readonly string[] = []) {
  const sections = parseRevisionNotes(source);
  const notes = sections.filter(section => section.kind === "note");
  const decisions = sections.filter(section => section.kind === "decision").flatMap(section => revisionItems(section.body));
  const done = new Set(reviewed);
  return { sections, notes: notes.length, reviewed: notes.filter(section => done.has(section.reviewKey)).length, decisions };
}
