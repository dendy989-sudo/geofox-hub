import assert from "node:assert/strict";
import test from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { extractImportDocument, maxInkfoxImportBytes, readImportBody, readImportFilename } from "../lib/books/import-documents.ts";

function zipTextFiles(files) {
  const records = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [path, source] of Object.entries(files)) {
    const filename = Buffer.from(path);
    const text = Buffer.from(source);
    const compressed = deflateRawSync(text);
    const local = Buffer.alloc(30);
    const central = Buffer.alloc(46);

    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(text), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(text.length, 22);
    local.writeUInt16LE(filename.length, 26);

    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(offset, 42);
    records.push(local, filename, compressed);
    directory.push(central, filename);
    offset += local.length + filename.length + compressed.length;
    directorySize += central.length + filename.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(records.length / 3, 8);
  end.writeUInt16LE(records.length / 3, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...records, ...directory, end]);
}

function makePdf(...pages) {
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [ ${pageIds.map((id) => `${id} 0 R`).join(" ")} ] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((source, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[index] + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(source)} >>\nstream\n${source}\nendstream`,
    ]),
  ];
  let output = "%PDF-1.7\n";
  const offsets = ["0000000000 65535 f "];
  for (const [index, object] of objects.entries()) {
    offsets.push(`${String(Buffer.byteLength(output)).padStart(10, "0")} 00000 n `);
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(output);
  output += `xref\n0 ${offsets.length}\n${offsets.join("\n")}\ntrailer\n<< /Root 1 0 R /Size ${offsets.length} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(output);
}

test("document filenames and payload sizes are checked before extraction", async () => {
  assert.equal(readImportFilename(encodeURIComponent("Volume Ⅲ.DOCX")), "Volume Ⅲ.DOCX");
  assert.throws(() => readImportFilename(encodeURIComponent("../book.docx")), { code: "INKFOX_IMPORT_FILENAME" });
  assert.throws(() => readImportFilename("invalid%xx.txt"), { code: "INKFOX_IMPORT_FILENAME" });
  assert.throws(() => readImportFilename("book.exe"), { code: "INKFOX_IMPORT_FORMAT" });
  assert.throws(() => readImportFilename("txt"), { code: "INKFOX_IMPORT_FORMAT" });

  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(maxInkfoxImportBytes + 1)); controller.close(); } });
  const request = new Request("https://example.org/import", { method: "POST", body, duplex: "half" });
  await assert.rejects(readImportBody(request), { code: "INKFOX_IMPORT_FILE_TOO_LARGE" });
});

test("text and Markdown preserve chapter headings, paragraph structure, and Unicode", async () => {
  const source = "# Chapter 1\r\n\r\n*Start here.* 🌿\r\n\r\n# Chapter 2";
  const markdown = await extractImportDocument("Book.markdown", Buffer.from(source));
  assert.equal(markdown.format, "md");
  assert.equal(markdown.text, source.replace(/\r\n/g, "\n"));
  const unicodeText = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Second café", "utf16le")]);
  assert.equal((await extractImportDocument("Book.txt", unicodeText)).text, "Second café");
  await assert.rejects(extractImportDocument("Book.txt", Buffer.from([0, 1, 2])), { code: "INKFOX_IMPORT_ENCODING" });
  await assert.rejects(extractImportDocument("Book.txt", Buffer.from(" ".repeat(2_000_000) + "end")), { code: "INKFOX_IMPORT_TEXT_TOO_LARGE" });
});

test("Word extracts native headings and paragraphs without embedded references or revisions", async () => {
  const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const source = `<w:document xmlns:w="${word}"><w:body>
  <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>The Shore</w:t></w:r></w:p>
  <w:p><w:r><w:t>Lin &amp; Jo</w:t><w:tab/><w:t>left at sunrise.</w:t><w:br/><w:t>They returned at dusk.</w:t></w:r>
  <w:del><w:r><w:delText>Off-page draft</w:delText></w:r></w:del></w:p>
  <w:p><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:r><w:t>Later</w:t></w:r></w:p>
  <w:p><w:pPr><w:pStyle w:val="ChapterStyle"/></w:pPr><w:r><w:t>Part Two</w:t></w:r></w:p>
  <w:p><w:pPr><w:pStyle w:val="ChapterStyle"/><w:outlineLvl w:val="9"/></w:pPr><w:r><w:t>Late</w:t><w:noBreakHyphen/><w:t>season storms.</w:t></w:r></w:p>
  </w:body></w:document>`;
  const styles = `<w:styles xmlns:w="${word}">
  <w:style w:type="paragraph" w:styleId="ChapterStyle"><w:basedOn w:val="NativeChapter"/></w:style>
  <w:style w:type="paragraph" w:styleId="NativeChapter"><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
  </w:styles>`;
  const bytes = zipTextFiles({ "[Content_Types].xml": "<Types/>", "word/document.xml": source, "word/styles.xml": styles, "word/comments.xml": "Unpublished note" });
  const document = await extractImportDocument("Coast.docx", bytes);
  assert.equal(document.text, "# The Shore\n\nLin & Jo\tleft at sunrise.\nThey returned at dusk.\n\n## Later\n\n# Part Two\n\nLate‑season storms.");
  const withDtd = zipTextFiles({ "[Content_Types].xml": "<Types/>", "word/document.xml": "<!DOCTYPE w:document>" + source });
  await assert.rejects(extractImportDocument("Coast.docx", withDtd), { code: "INKFOX_IMPORT_DOCX_UNREADABLE" });
});

test("PDF reads selectable text and reports pages that need OCR", async () => {
  const page = "BT /F1 16 Tf 72 720 Td (Chapter 1) Tj 0 -35 Td (Lin walked to the shore.) Tj ET";
  const emptyPage = "0 0 10 10 re f";
  const document = await extractImportDocument("Coast.pdf", makePdf(page, emptyPage));
  assert.match(document.text, /Chapter 1\nLin walked to the shore\./);
  assert.match(document.warnings[0], /no selectable text/);
  await assert.rejects(extractImportDocument("Scan.pdf", makePdf(emptyPage)), { code: "INKFOX_IMPORT_PDF_NO_TEXT" });
  await assert.rejects(extractImportDocument("Invalid.pdf", Buffer.from("No PDF header")), { code: "INKFOX_IMPORT_PDF_UNREADABLE" });
});
