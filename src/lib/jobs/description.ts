/**
 * Job descriptions: plain text with a few simple marks, so HR can write a
 * professional, structured advert without an HTML editor.
 *
 *   ## Heading          - bullet point        1. numbered point        **bold**
 *
 * Older plain-text descriptions (no marks) are structured automatically: a
 * short line ending in ":" (e.g. "Key Responsibilities:") or a common section
 * name becomes a heading, and the one-line items under a "…:" heading become
 * bullets. Rendering never uses raw HTML from the description.
 */

export type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] };

const SECTION_NAMES = [
  "about us", "about the company", "about the role", "job description", "job summary", "the role", "role overview",
  "key responsibilities", "responsibilities", "duties", "requirements", "qualifications", "skills", "experience",
  "nice to have", "preferred qualifications", "what we offer", "benefits", "perks", "working hours", "working hours & location",
  "location", "how to apply", "tentang kami", "tanggungjawab", "keperluan", "kelayakan", "faedah", "kemahiran",
];

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,3}\s+(.*)$/;

export const hasMarkup = (text: string) => /^\s*#{1,3}\s+\S/m.test(text) || /^\s*[-*•]\s+\S/m.test(text) || /^\s*\d+[.)]\s+\S/m.test(text);

function isLegacyHeading(line: string) {
  const t = line.trim();
  if (!t || t.length > 60 || t.endsWith(".") || t.split(/\s+/).length > 8) return false;
  return t.endsWith(":") || SECTION_NAMES.includes(t.toLowerCase());
}

export function parseDescription(raw: string): Block[] {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  return hasMarkup(text) ? parseMarked(text) : parseLegacy(text);
}

function parseMarked(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) blocks.push({ type: "paragraph", lines: para }); para = []; };
  for (const line of text.split("\n")) {
    const h = line.match(HEADING), b = line.match(BULLET), n = line.match(NUMBERED);
    if (h) { flush(); blocks.push({ type: "heading", text: h[1].trim() }); continue; }
    if (b || n) {
      flush();
      const ordered = !!n && !b;
      const item = (b ?? n)![1].trim();
      const last = blocks[blocks.length - 1];
      if (last?.type === "list" && last.ordered === ordered) last.items.push(item);
      else blocks.push({ type: "list", ordered, items: [item] });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    para.push(line.trim());
  }
  flush();
  return blocks.filter((b) => b.type !== "list" || b.items.some(Boolean));
}

function parseLegacy(text: string): Block[] {
  const blocks: Block[] = [];
  let listMode = false;
  for (const chunk of text.split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (isLegacyHeading(lines[0])) {
      blocks.push({ type: "heading", text: lines[0].replace(/:\s*$/, "") });
      listMode = lines[0].endsWith(":");
      const rest = lines.slice(1);
      if (rest.length) {
        if (listMode && rest.every((l) => l.length <= 400)) blocks.push({ type: "list", ordered: false, items: rest });
        else blocks.push({ type: "paragraph", lines: rest });
      }
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (listMode && lines.length === 1 && lines[0].length <= 400) {
      if (last?.type === "list") last.items.push(lines[0]);
      else blocks.push({ type: "list", ordered: false, items: [lines[0]] });
      continue;
    }
    blocks.push({ type: "paragraph", lines });
  }
  return blocks;
}

/** Splits **bold** runs. */
export function inlineParts(text: string): { text: string; bold: boolean }[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean)
    .map((p) => (p.startsWith("**") && p.endsWith("**") && p.length > 4 ? { text: p.slice(2, -2), bold: true } : { text: p, bold: false }));
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inlineHtml = (t: string) => inlineParts(t).map((p) => (p.bold ? `<strong>${esc(p.text)}</strong>` : esc(p.text))).join("");

/** HTML for Google Jobs' `description` (escaped; only our own tags). */
export function descriptionToHtml(raw: string): string {
  return parseDescription(raw).map((b) => {
    if (b.type === "heading") return `<h3>${inlineHtml(b.text)}</h3>`;
    if (b.type === "list") return `<${b.ordered ? "ol" : "ul"}>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join("")}</${b.ordered ? "ol" : "ul"}>`;
    return `<p>${b.lines.map(inlineHtml).join("<br>")}</p>`;
  }).join("");
}

/** Plain text for meta descriptions and previews. */
export function descriptionToText(raw: string): string {
  return parseDescription(raw).map((b) =>
    b.type === "heading" ? `${b.text}.` : b.type === "list" ? b.items.join("; ") + "." : b.lines.join(" "),
  ).join(" ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

/** Turns any description (including old plain text) into the marked format, for the editor's "Tidy up". */
export function toMarked(raw: string): string {
  return parseDescription(raw).map((b) =>
    b.type === "heading" ? `## ${b.text}`
      : b.type === "list" ? b.items.map((i, n) => (b.ordered ? `${n + 1}. ${i}` : `- ${i}`)).join("\n")
      : b.lines.join("\n"),
  ).join("\n\n");
}

/** A professional recruiter layout HR can start from. */
export const RECRUITER_TEMPLATE = `## About us
One or two sentences about your organisation and what makes it a good place to work.

## About the role
What the person will do, who they will work with and why the role matters.

## Key responsibilities
-
-
-

## Requirements
- Qualification, e.g. Diploma or Degree in …
- Experience, e.g. at least 2 years in …
- Key skills or licences

## Nice to have
-

## What we offer
- Competitive salary and annual increment
- EPF, SOCSO and medical benefits
- Annual leave and training

## Working hours & location
Monday to Friday, 9am to 6pm, at our office in …`;
