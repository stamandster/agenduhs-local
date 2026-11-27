import type { PrivateMeeting } from "@/lib/private-meeting-markdown";

type RecordBlock = { kind: "meta" | "section" | "topic" | "paragraph" | "bullet" | "muted"; text: string };
const palette = { paper: "F8F6F1", ink: "202625", muted: "65706C", line: "D9DED8", accent: "B64C37", green: "275C48" };

function recordBlocks(meeting: PrivateMeeting): RecordBlock[] {
  const scheduled = meeting.scheduledAt && !Number.isNaN(Date.parse(meeting.scheduledAt))
    ? new Date(meeting.scheduledAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" }) : "Meet now";
  const status = meeting.status === "live" ? "In progress" : meeting.status === "completed" ? "Completed" : "Planned";
  const blocks: RecordBlock[] = [{ kind: "meta", text: `${scheduled}  |  Created by ${meeting.hostName || "Not recorded"}  |  ${status}` }];
  if (meeting.description.trim()) blocks.push({ kind: "paragraph", text: meeting.description });
  blocks.push({ kind: "section", text: "Agenda and minutes" });
  if (!meeting.topics.length) blocks.push({ kind: "muted", text: "No agenda topics recorded." });
  meeting.topics.forEach((topic, index) => {
    blocks.push({ kind: "topic", text: `${String(index + 1).padStart(2, "0")}. ${topic.title || "Untitled topic"}` });
    blocks.push({ kind: "muted", text: `${topic.presenter || "Presenter not assigned"}  ·  ${topic.plannedMinutes ? `${topic.plannedMinutes} min planned` : "Untimed"}` });
    if (topic.description.trim()) blocks.push({ kind: "paragraph", text: `Description: ${topic.description}` });
    blocks.push({ kind: "paragraph", text: `Minutes: ${topic.minutes.trim() || "No minutes recorded."}` });
    topic.decisions.forEach((item) => blocks.push({ kind: "bullet", text: `Decision: ${item}` }));
    topic.actions.forEach((item) => blocks.push({ kind: "bullet", text: `Action: ${item}` }));
    topic.polls.forEach((poll) => {
      blocks.push({ kind: "topic", text: `Poll: ${poll.question} (${poll.status})` });
      poll.options.forEach((option, optionIndex) => blocks.push({ kind: "bullet", text: `${option}: ${poll.responses.filter((response) => response.optionIndex === optionIndex).length}` }));
      blocks.push({ kind: "muted", text: `${poll.responses.length} ${poll.responses.length === 1 ? "response" : "responses"}. Poll results are not confirmed decisions.` });
    });
  });
  blocks.push({ kind: "section", text: "Decisions made" });
  const decisions = meeting.topics.flatMap((topic) => topic.decisions.map((item) => `${item} (${topic.title || "Untitled topic"})`));
  blocks.push(...(decisions.length ? decisions.map((text): RecordBlock => ({ kind: "bullet", text })) : [{ kind: "muted", text: "No decisions recorded." } as RecordBlock]));
  blocks.push({ kind: "section", text: "Action items" });
  const actions = meeting.topics.flatMap((topic) => topic.actions.map((item) => `${item} (${topic.title || "Untitled topic"})`));
  blocks.push(...(actions.length ? actions.map((text): RecordBlock => ({ kind: "bullet", text })) : [{ kind: "muted", text: "No action items recorded." } as RecordBlock]));
  return blocks;
}

export async function privateMeetingPdf(meeting: PrivateMeeting): Promise<Blob> {
  const { renderPrivatePdf } = await import("@/lib/private-meeting-pdf");
  return renderPrivatePdf(meeting, recordBlocks(meeting));
}

export async function privateMeetingDocx(meeting: PrivateMeeting): Promise<Blob> {
  const { BorderStyle, Document, Footer, Header, HeadingLevel, Packer, PageNumber, Paragraph, TextRun } = await import("docx");
  const paragraphs = [new Paragraph({ children: [new TextRun({ text: meeting.title || "Untitled meeting", font: "Georgia", size: 56, color: palette.ink })], spacing: { after: 260 }, keepNext: true })];
  for (const [index, block] of recordBlocks(meeting).entries()) {
    if (block.kind === "section") {
      paragraphs.push(new Paragraph({ children: [new TextRun({ text: block.text.toUpperCase(), font: "Arial", bold: true, size: 16, color: palette.accent, characterSpacing: 18 })], spacing: { before: 340, after: 50 }, keepNext: true }));
      paragraphs.push(new Paragraph({ children: [new TextRun({ text: block.text, font: "Georgia", size: 32, color: palette.ink })], heading: HeadingLevel.HEADING_1, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: palette.line, space: 6 } }, spacing: { after: 160 }, keepNext: true }));
    } else if (block.kind === "topic") paragraphs.push(new Paragraph({ children: [new TextRun({ text: block.text, font: "Georgia", size: 25, color: palette.green })], heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 }, keepNext: true }));
    else paragraphs.push(new Paragraph({ children: [new TextRun({ text: block.text, font: "Arial", size: block.kind === "muted" || block.kind === "meta" ? 19 : 21, color: block.kind === "muted" || block.kind === "meta" ? palette.muted : palette.ink })], bullet: block.kind === "bullet" ? { level: 0 } : undefined, ...(index === 0 ? { shading: { fill: palette.paper }, border: { left: { style: BorderStyle.SINGLE, size: 16, color: palette.accent, space: 12 } } } : {}), spacing: { after: index === 0 ? 230 : 130, line: 290 } }));
  }
  const header = new Header({ children: [new Paragraph({ children: [new TextRun({ text: "agenduhs", font: "Arial", bold: true, size: 26, color: palette.ink }), new TextRun({ text: ".", font: "Arial", bold: true, size: 26, color: palette.accent }), new TextRun({ text: "     MEETING RECORD", font: "Arial", bold: true, size: 15, color: palette.accent, characterSpacing: 18 })], border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: palette.line, space: 10 } } })] });
  const footer = new Footer({ children: [new Paragraph({ children: [new TextRun({ text: "obviously simple meetings", font: "Arial", size: 16, color: palette.muted }), new TextRun({ text: "     •     Page ", font: "Arial", size: 16, color: palette.muted }), new TextRun({ children: [PageNumber.CURRENT], font: "Arial", size: 16, color: palette.muted })], border: { top: { style: BorderStyle.SINGLE, size: 4, color: palette.line, space: 10 } } })] });
  const document = new Document({ sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1150, right: 900, bottom: 1000, left: 900, header: 450, footer: 450 } } }, headers: { default: header }, footers: { default: footer }, children: paragraphs }] });
  return Packer.toBlob(document);
}
