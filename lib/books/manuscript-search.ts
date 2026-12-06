export type ManuscriptMatch = { start: number; end: number };

/** Search literal words/phrases, preserving UTF-16 offsets used by manuscript formatting. */
export function findManuscriptMatches(body: string, query: string): ManuscriptMatch[] {
  const term = query.trim().slice(0, 200);
  if (!term) return [];
  const pattern = term.split(/\s+/u).map(word => word.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&")).join("\\s+");
  return Array.from(body.matchAll(new RegExp(pattern, "giu")), match => ({
    start: match.index, end: match.index + match[0].length,
  }));
}

type TextSegment = { node: Text; start: number; end: number };

/** Match rendered text to stored source positions without rewriting the editable DOM. */
export function manuscriptRangeMap(root: HTMLElement, body: string) {
  const segments: TextSegment[] = [];
  function collect(element: Element, offset: number) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const value = node.textContent ?? "";
      if (value.length) {
        segments.push({ node: node as Text, start: offset, end: offset + value.length });
        offset += value.length;
      }
    }
  }
  const editor = root.querySelector('[contenteditable="true"][aria-label="Chapter draft"]');
  if (editor) {
    if (editor.textContent === body) collect(editor, 0);
  } else {
    root.querySelectorAll<HTMLElement>("[data-find-start]").forEach(paragraph => {
      const start = Number(paragraph.dataset.findStart);
      const value = paragraph.textContent ?? "";
      if (Number.isSafeInteger(start) && start >= 0 && body.slice(start, start + value.length) === value) collect(paragraph, start);
    });
  }
  function segmentAt(position: number): TextSegment | undefined {
    let lo = 0, hi = segments.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (segments[mid].end <= position) lo = mid + 1;
      else hi = mid;
    }
    const segment = segments[lo];
    return segment && segment.start <= position && position < segment.end ? segment : undefined;
  }
  return (match: ManuscriptMatch): Range | undefined => {
    if (match.end <= match.start) return;
    const first = segmentAt(match.start), last = segmentAt(match.end - 1);
    if (!first || !last) return;
    const range = document.createRange();
    range.setStart(first.node, match.start - first.start);
    range.setEnd(last.node, match.end - last.start);
    return range;
  };
}
