import { Buffer } from "node:buffer";
import type { Readable } from "node:stream";
import { crc32 } from "node:zlib";
import { SaxesParser, type SaxesTagNS } from "saxes";
import { fromBufferPromise, type Entry } from "yauzl";

export const maxInkfoxImportBytes = 3.5 * 1024 * 1024;
const maxContentCharacters = 2_000_000;
const maxOutputBytes = 2_800_000;
const maxWordXmlBytes = 24 * 1024 * 1024;
const maxStyleXmlBytes = 4 * 1024 * 1024;
const maxPdfPages = 800;
const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const strictWordNamespace = "http://purl.oclc.org/ooxml/wordprocessingml/main";

const extensions = { txt: "txt", md: "md", markdown: "md", docx: "docx", pdf: "pdf" } as const;
type DocumentFormat = (typeof extensions)[keyof typeof extensions];

export class ImportDocumentError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fileSizeError() {
  return new ImportDocumentError(413, "INKFOX_IMPORT_FILE_TOO_LARGE", "Choose a file up to 3.5 MiB or split the document into smaller files.");
}

function contentSizeError() {
  return new ImportDocumentError(413, "INKFOX_IMPORT_TEXT_TOO_LARGE", "This document has too much text for one import. Split it into smaller files and import them in order.");
}

function documentFormat(filename: string): DocumentFormat {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  if (!filename.includes(".") || !Object.hasOwn(extensions, extension)) {
    throw new ImportDocumentError(415, "INKFOX_IMPORT_FORMAT", "Choose a Word (.docx), text (.txt), Markdown (.md), or PDF document.");
  }
  return extensions[extension as keyof typeof extensions];
}

export function readImportFilename(header: string | null) {
  let filename: string;
  try {
    filename = decodeURIComponent(header ?? "").trim();
  } catch {
    filename = "";
  }
  if (!filename || filename.length > 255 || /[\\/\p{Cc}]/u.test(filename)) {
    throw new ImportDocumentError(400, "INKFOX_IMPORT_FILENAME", "Choose a file with a valid filename.");
  }
  documentFormat(filename);
  return filename;
}

export async function readImportBody(request: Request) {
  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > maxInkfoxImportBytes) throw fileSizeError();
  const reader = request.body?.getReader();
  if (!reader) throw new ImportDocumentError(400, "INKFOX_IMPORT_EMPTY_FILE", "Choose a file that contains your manuscript.");

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxInkfoxImportBytes) {
        await reader.cancel().catch(() => {});
        throw fileSizeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

function readPlainText(bytes: Uint8Array) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new ImportDocumentError(422, "INKFOX_IMPORT_ENCODING", "Save the document as UTF-8 text or Markdown and import it again.");
  }
  if (/[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f]/u.test(text)) {
    throw new ImportDocumentError(422, "INKFOX_IMPORT_ENCODING", "This file contains binary data. Save it as UTF-8 text or choose its original document format.");
  }
  return text.replace(/\f/g, "\n\n");
}

function isWordNamespace(namespace: string) {
  return namespace === wordNamespace || namespace === strictWordNamespace;
}

function wordAttribute(tag: SaxesTagNS, name = "val") {
  return Object.values(tag.attributes).find((attr) => attr.local === name && isWordNamespace(attr.uri))?.value ?? "";
}

function outlineLevel(value: string) {
  if (value === "9") return 0;
  return /^[0-8]$/.test(value) ? Number(value) + 1 : undefined;
}

function headingStyleName(name: string) {
  const level = /^heading\s*([1-9])$/i.exec(name);
  return level ? Number(level[1]) : undefined;
}

function wordParser(root: "document" | "styles") {
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0;
  parser.on("doctype", () => { throw new Error("Word documents cannot contain XML document type declarations."); });
  return {
    parser,
    onOpen(handler: (tag: SaxesTagNS, depth: number) => void) {
      parser.on("opentag", (tag) => {
        depth++;
        if (depth > 256) throw contentSizeError();
        if (depth === 1 && (tag.local !== root || !isWordNamespace(tag.uri))) throw new Error("Unexpected Word document root.");
        handler(tag, depth);
      });
    },
    onClose(handler: (depth: number) => void) {
      parser.on("closetag", () => handler(depth--));
    },
  };
}

async function readWordPart(
  stream: Readable, checksum: number, parser: SaxesParser<{ xmlns: true }>, limit: number, signal?: AbortSignal,
) {
  let size = 0;
  let actualChecksum = 0;
  let decoder: TextDecoder | undefined;
  for await (const chunk of stream) {
    signal?.throwIfAborted();
    size += chunk.byteLength;
    if (size > limit) throw contentSizeError();
    actualChecksum = crc32(chunk, actualChecksum);
    if (!decoder) {
      const encoding = chunk[0] === 0xff && chunk[1] === 0xfe ? "utf-16le"
        : chunk[0] === 0xfe && chunk[1] === 0xff ? "utf-16be" : "utf-8";
      decoder = new TextDecoder(encoding, { fatal: true });
    }
    parser.write(decoder.decode(chunk, { stream: true }));
  }
  parser.write(decoder?.decode() ?? "").close();
  if (actualChecksum !== checksum) throw new Error("Invalid Word document checksum.");
}

type WordStyle = { heading?: number; parent?: string };

async function readWordStyles(stream: Readable, checksum: number, signal?: AbortSignal) {
  const xml = wordParser("styles");
  const styles = new Map<string, WordStyle>();
  let style: WordStyle | undefined;
  xml.onOpen((tag, depth) => {
    if (!isWordNamespace(tag.uri)) return;
    if (depth === 2 && tag.local === "style" && wordAttribute(tag, "type") === "paragraph") {
      const id = wordAttribute(tag, "styleId");
      if (id) {
        style = {};
        styles.set(id, style);
      }
    }
    if (!style || depth < 3 || depth > 4) return;
    const value = wordAttribute(tag);
    if (tag.local === "basedOn") style.parent = value;
    if (tag.local === "name") style.heading ??= headingStyleName(value);
    if (tag.local === "outlineLvl") style.heading = outlineLevel(value) ?? style.heading;
  });
  xml.onClose((depth) => { if (depth === 2) style = undefined; });
  await readWordPart(stream, checksum, xml.parser, maxStyleXmlBytes, signal);
  return styles;
}

function styleOutline(styles: Map<string, WordStyle>, cached: Map<string, number>, id: string) {
  const seen = new Set<string>();
  let current: string | undefined = id;
  let heading = 0;
  while (current && !seen.has(current)) {
    seen.add(current);
    const style = styles.get(current);
    const level = cached.get(current) ?? style?.heading ?? headingStyleName(current);
    if (level !== undefined) {
      heading = level;
      break;
    }
    current = style?.parent;
  }
  for (const visited of seen) cached.set(visited, heading);
  return heading;
}

type WordParagraph = { parts: string[]; heading: number };

async function readWordXml(stream: Readable, checksum: number, styles: Map<string, WordStyle>, signal?: AbortSignal) {
  const xml = wordParser("document");
  const paragraphs: string[] = [];
  const headingsByStyle = new Map<string, number>();
  let bodyDepth = 0;
  let skipDepth = 0;
  let paragraphDepth = 0;
  let textDepth = 0;
  let outputSize = 0;
  let foundBody = false;
  let paragraph: WordParagraph | undefined;

  function append(value: string) {
    if (!paragraph) return;
    outputSize += value.length;
    if (outputSize > maxContentCharacters) throw contentSizeError();
    paragraph.parts.push(value);
  }

  xml.onOpen((tag, depth) => {
    if (!isWordNamespace(tag.uri) || skipDepth) return;
    if (depth === 2 && tag.local === "body") {
      if (foundBody) throw new Error("Unexpected second Word document body.");
      bodyDepth = depth;
      foundBody = true;
    }
    if (!bodyDepth) return;
    if (tag.local === "del" || tag.local === "moveFrom" || tag.local === "txbxContent") {
      skipDepth = depth;
      return;
    }
    if (tag.local === "p" && !paragraph) {
      paragraphDepth = depth;
      paragraph = { parts: [], heading: 0 };
    }
    if (!paragraph) return;
    if (tag.local === "t") textDepth = depth;
    if (tag.local === "tab") append("\t");
    if (tag.local === "br" || tag.local === "cr") append("\n");
    if (tag.local === "noBreakHyphen") append("\u2011");
    if (tag.local === "softHyphen") append("\u00ad");
    if (depth !== paragraphDepth + 2) return;
    if (tag.local === "pStyle") {
      const id = wordAttribute(tag);
      paragraph.heading = headingsByStyle.get(id) ?? styleOutline(styles, headingsByStyle, id);
    }
    if (tag.local === "outlineLvl") paragraph.heading = outlineLevel(wordAttribute(tag)) ?? paragraph.heading;
  });
  const appendText = (value: string) => { if (textDepth && !skipDepth) append(value); };
  xml.parser.on("text", appendText);
  xml.parser.on("cdata", appendText);
  xml.onClose((depth) => {
    if (depth === textDepth) textDepth = 0;
    if (depth === paragraphDepth && paragraph) {
      const value = paragraph.parts.join("");
      if (value.trim()) {
        const prefix = paragraph.heading ? `${"#".repeat(Math.min(paragraph.heading, 6))} ` : "";
        outputSize += prefix.length + 2;
        if (outputSize > maxContentCharacters) throw contentSizeError();
        paragraphs.push(prefix + value);
      }
      paragraph = undefined;
      paragraphDepth = 0;
    }
    if (depth === skipDepth) skipDepth = 0;
    if (depth === bodyDepth) bodyDepth = 0;
  });

  await readWordPart(stream, checksum, xml.parser, maxWordXmlBytes, signal);
  if (!foundBody) throw new Error("Missing Word document body.");
  return paragraphs.join("\n\n");
}

async function readWordDocument(bytes: Uint8Array, signal?: AbortSignal) {
  try {
    const zip = await fromBufferPromise(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), { strictFileNames: true, validateEntrySizes: true });
    try {
      if (zip.entryCount > 4_096) throw contentSizeError();
      let document: Entry | undefined;
      let styles: Entry | undefined;
      let hasContentTypes = false;
      for await (const entry of zip.eachEntry()) {
        signal?.throwIfAborted();
        if (entry.fileName === "[Content_Types].xml") hasContentTypes = true;
        if (entry.fileName === "word/document.xml") {
          if (document) throw new Error("Duplicate Word document part.");
          document = entry;
        }
        if (entry.fileName === "word/styles.xml") {
          if (styles) throw new Error("Duplicate Word styles part.");
          styles = entry;
        }
      }
      if (!document || !hasContentTypes) throw new Error("Missing Word document part.");
      if (document.uncompressedSize > maxWordXmlBytes || (styles && styles.uncompressedSize > maxStyleXmlBytes)) throw contentSizeError();
      const styleLevels = styles ? await readWordStyles(await zip.openReadStreamPromise(styles), styles.crc32, signal) : new Map();
      return await readWordXml(await zip.openReadStreamPromise(document), document.crc32, styleLevels, signal);
    } finally {
      zip.close();
    }
  } catch (error) {
    if (error instanceof ImportDocumentError) throw error;
    signal?.throwIfAborted();
    throw new ImportDocumentError(422, "INKFOX_IMPORT_DOCX_UNREADABLE", "Inkfox could not read this Word file. Open it in Word and save a fresh, unlocked .docx or .txt copy.");
  }
}

type PdfText = { str: string; hasEOL: boolean };
type PdfTextChunk = { items: PdfText[] };

async function readPdf(bytes: Uint8Array, signal?: AbortSignal) {
  if (!Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-")) {
    throw new ImportDocumentError(422, "INKFOX_IMPORT_PDF_UNREADABLE", "This file does not have a readable PDF header. Save a new copy or export the manuscript as Word or text.");
  }
  const { getDocument } = await import("unpdf/pdfjs");
  signal?.throwIfAborted();
  const task = getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    enableXfa: false,
    useWasm: false,
    stopAtErrors: true,
    verbosity: 0,
  });
  let stopped = false;
  const stop = () => {
    stopped = true;
    void task.destroy().catch(() => {});
  };
  const timer = setTimeout(stop, 20_000);
  signal?.addEventListener("abort", stop, { once: true });

  try {
    const pdf = await task.promise;
    if (pdf.numPages > maxPdfPages) {
      throw new ImportDocumentError(413, "INKFOX_IMPORT_PDF_TOO_LONG", "Split this PDF into files of 800 pages or fewer and import them in order.");
    }
    const pages: string[] = [];
    let size = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const reader = (page.streamTextContent() as ReadableStream<PdfTextChunk>).getReader();
      const parts: string[] = [];
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const item of value.items) {
            size += item.str.length + Number(item.hasEOL);
            if (size > maxContentCharacters) throw contentSizeError();
            if (item.str) parts.push(item.str);
            if (item.hasEOL) parts.push("\n");
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
        page.cleanup();
      }
      const text = parts.join("").trim();
      if (text) pages.push(text);
    }
    if (!pages.length) {
      throw new ImportDocumentError(422, "INKFOX_IMPORT_PDF_NO_TEXT", "This PDF has no selectable text. Run text recognition (OCR) first, or upload the original Word or text file.");
    }
    const warnings = pages.length < pdf.numPages
      ? ["Some PDF pages had no selectable text. Check the preview for any missing scanned pages."]
      : [];
    return { text: pages.join("\n\n"), warnings };
  } catch (error) {
    if (error instanceof ImportDocumentError) throw error;
    signal?.throwIfAborted();
    if (stopped) throw new ImportDocumentError(422, "INKFOX_IMPORT_PDF_TIMEOUT", "Inkfox could not extract this PDF in time. Split it into smaller files or upload a Word or text copy.");
    if (error instanceof Error && error.name === "PasswordException") {
      throw new ImportDocumentError(422, "INKFOX_IMPORT_PDF_LOCKED", "Open the password-protected PDF and save an unlocked copy before importing.");
    }
    throw new ImportDocumentError(422, "INKFOX_IMPORT_PDF_UNREADABLE", "Inkfox could not extract text from this PDF. Save a fresh copy or upload the original Word or text file.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    if (!stopped) await task.destroy().catch(() => {});
  }
}

export async function extractImportDocument(filename: string, bytes: Uint8Array, signal?: AbortSignal) {
  const format = documentFormat(filename);
  if (!bytes.byteLength) throw new ImportDocumentError(400, "INKFOX_IMPORT_EMPTY_FILE", "Choose a file that contains your manuscript.");
  if (bytes.byteLength > maxInkfoxImportBytes) throw fileSizeError();
  signal?.throwIfAborted();

  const content = format === "pdf" ? await readPdf(bytes, signal) : {
    text: format === "docx" ? await readWordDocument(bytes, signal) : readPlainText(bytes),
    warnings: [],
  };
  const text = content.text.replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new ImportDocumentError(422, "INKFOX_IMPORT_NO_TEXT", "This file contains no readable manuscript text.");
  if (text.length > maxContentCharacters || Buffer.byteLength(JSON.stringify(text)) > maxOutputBytes) throw contentSizeError();
  return { filename, format, text, warnings: content.warnings };
}
