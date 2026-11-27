import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { PrivateMeeting } from "@/lib/private-meeting-markdown";

export type PrivateRecordBlock = { kind: "meta" | "section" | "topic" | "paragraph" | "bullet" | "muted"; text: string };

const colors = {
  ink: rgb(32 / 255, 38 / 255, 37 / 255),
  muted: rgb(101 / 255, 112 / 255, 108 / 255),
  line: rgb(217 / 255, 222 / 255, 216 / 255),
  accent: rgb(182 / 255, 76 / 255, 55 / 255),
  green: rgb(39 / 255, 92 / 255, 72 / 255),
  paper: rgb(248 / 255, 246 / 255, 241 / 255),
};

export async function renderPrivatePdf(meeting: PrivateMeeting, blocks: PrivateRecordBlock[]): Promise<Blob> {
  const document = await PDFDocument.create();
  document.setTitle(meeting.title || "Untitled meeting");
  document.setAuthor("Agenduhs");
  document.registerFontkit(fontkit);
  async function loadFont(name: string) {
    const response = await fetch(`/fonts/${name}.ttf`);
    if (!response.ok) throw new Error("The record font could not load. Please try again while connected.");
    return response.arrayBuffer();
  }
  const [regularBytes, boldBytes, displayBytes] = await Promise.all([loadFont("DejaVuSans"), loadFont("DejaVuSans-Bold"), loadFont("DejaVuSerif")]);
  const [regular, bold, display] = await Promise.all([
    document.embedFont(regularBytes, { subset: true }),
    document.embedFont(boldBytes, { subset: true }),
    document.embedFont(displayBytes, { subset: true }),
  ]);
  const left = 54;
  const width = 504;
  const bottom = 84;
  let page: PDFPage = document.addPage([612, 792]);
  let y = 696;

  function safe(value: string, font: PDFFont) {
    return Array.from(value, (character) => { try { font.encodeText(character); return character; } catch { return "?"; } }).join("");
  }

  function wrap(value: string, font: PDFFont, size: number, maxWidth: number) {
    const lines: string[] = [];
    for (const rawLine of safe(value, font).split(/\r?\n/)) {
      let line = "";
      for (const word of rawLine.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= maxWidth) { line = candidate; continue; }
        if (line) { lines.push(line); line = ""; }
        if (font.widthOfTextAtSize(word, size) <= maxWidth) { line = word; continue; }
        for (const character of word) {
          if (line && font.widthOfTextAtSize(line + character, size) > maxWidth) { lines.push(line); line = ""; }
          line += character;
        }
      }
      lines.push(line || " ");
    }
    return lines;
  }

  function newPage() { page = document.addPage([612, 792]); y = 696; }
  function ensure(height: number) { if (y - height < bottom) newPage(); }
  function lines(value: string, font: PDFFont, size: number, color: ReturnType<typeof rgb>, x = left, maxWidth = width, lineHeight = size + 5, after = 7) {
    for (const line of wrap(value, font, size, maxWidth)) {
      ensure(lineHeight);
      page.drawText(line, { x, y, font, size, color });
      y -= lineHeight;
    }
    y -= after;
  }

  lines(meeting.title || "Untitled meeting", display, 28, colors.ink, left, width, 32, 14);
  for (const [index, block] of blocks.entries()) {
    if (block.kind === "meta") {
      const metaLines = wrap(block.text, regular, 9.5, width - 28);
      const height = metaLines.length * 14 + 20;
      ensure(height + 14);
      page.drawRectangle({ x: left, y: y - height + 10, width, height, color: colors.paper });
      page.drawRectangle({ x: left, y: y - height + 10, width: 3, height, color: colors.accent });
      metaLines.forEach((line, lineIndex) => page.drawText(line, { x: left + 14, y: y - 8 - lineIndex * 14, font: regular, size: 9.5, color: colors.muted }));
      y -= height + 8;
    } else if (block.kind === "section") {
      ensure(66);
      y -= 15;
      page.drawText(safe(block.text.toLocaleUpperCase("en"), bold), { x: left, y, font: bold, size: 8, color: colors.accent });
      y -= 20;
      page.drawText(safe(block.text, display), { x: left, y, font: display, size: 17, color: colors.ink });
      y -= 12;
      page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: 0.6, color: colors.line });
      y -= 17;
    } else if (block.kind === "topic") {
      const topicLines = wrap(block.text, display, 14, width);
      ensure(topicLines.length * 19 + 20);
      y -= index === 0 ? 0 : 8;
      topicLines.forEach((line) => { page.drawText(line, { x: left, y, font: display, size: 14, color: colors.green }); y -= 19; });
    } else {
      const muted = block.kind === "muted";
      const bullet = block.kind === "bullet";
      lines(`${bullet ? "•  " : ""}${block.text}`, regular, muted ? 9.5 : 10.5, muted ? colors.muted : colors.ink, left + (bullet ? 16 : 0), width - (bullet ? 16 : 0), muted ? 14 : 15, bullet ? 4 : 7);
    }
  }

  document.getPages().forEach((recordPage, index) => {
    recordPage.drawText("agenduhs", { x: left, y: 749, font: bold, size: 14, color: colors.ink });
    recordPage.drawText(".", { x: left + bold.widthOfTextAtSize("agenduhs", 14), y: 749, font: bold, size: 14, color: colors.accent });
    const label = "MEETING RECORD";
    recordPage.drawText(label, { x: left + width - bold.widthOfTextAtSize(label, 8), y: 754, font: bold, size: 8, color: colors.accent });
    recordPage.drawLine({ start: { x: left, y: 730 }, end: { x: left + width, y: 730 }, thickness: 0.7, color: colors.line });
    recordPage.drawLine({ start: { x: left, y: 44 }, end: { x: left + width, y: 44 }, thickness: 0.6, color: colors.line });
    recordPage.drawText("obviously simple meetings", { x: left, y: 30, font: regular, size: 8, color: colors.muted });
    const footer = `Page ${index + 1}`;
    recordPage.drawText(footer, { x: left + width - regular.widthOfTextAtSize(footer, 8), y: 30, font: regular, size: 8, color: colors.muted });
  });
  const bytes = await document.save();
  return new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
}
