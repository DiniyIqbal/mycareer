import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RESUME_TYPES, type ResumeKind } from "@/lib/applications/validate";

/**
 * Reads the plain text of an uploaded resume so HR can search and highlight
 * keywords. Files come from the public, so this is defensive: PDFs are read
 * by PDF.js (text only: nothing is rendered or run), at most MAX_PAGES pages; Word
 * files are checked for "zip bombs" before they are unpacked; everything has
 * a time limit and the stored text is capped.
 */

const MAX_PAGES = 30;
const MAX_CHARS = 100_000;
const MAX_UNZIPPED_BYTES = 40 * 1024 * 1024;
const TIME_LIMIT_MS = 20_000;

export type Extracted = { status: "done" | "empty" | "failed"; body: string; pages: number | null };

export async function extractResumeText(bytes: Uint8Array, kind: ResumeKind): Promise<Extracted> {
  try {
    const run = kind === "pdf" ? pdfText(bytes) : docxText(bytes);
    const { text, pages } = await withTimeout(run, TIME_LIMIT_MS);
    const body = tidy(text);
    return { status: body.length >= 20 ? "done" : "empty", body, pages };
  } catch (e) {
    console.warn("[resume] text extraction failed:", e instanceof Error ? e.message : e);
    return { status: "failed", body: "", pages: null };
  }
}

async function pdfText(bytes: Uint8Array): Promise<{ text: string; pages: number | null }> {
  const { getDocumentProxy } = await import("unpdf");
  // PDF.js may take ownership of the buffer, so give it a copy.
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { stopAtErrors: false });
  try {
    const pages = Math.min(pdf.numPages, MAX_PAGES);
    let text = "";
    for (let i = 1; i <= pages && text.length < MAX_CHARS; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      }
      text += "\n\n";
      page.cleanup();
    }
    return { text, pages: pdf.numPages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

async function docxText(bytes: Uint8Array): Promise<{ text: string; pages: number | null }> {
  const unzipped = zipUncompressedSize(bytes);
  if (unzipped === null || unzipped > MAX_UNZIPPED_BYTES) throw new Error(`refusing Word file (unpacked size ${unzipped ?? "unknown"})`);
  const mammoth = (await import("mammoth")).default;
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return { text: value, pages: null };
}

/**
 * Total unpacked size declared in the ZIP's central directory, or null if the
 * directory cannot be read. ZIP64 archives (sizes 0xFFFFFFFF) are refused: a
 * real resume never needs them.
 */
export function zipUncompressedSize(b: Uint8Array): number | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // End of central directory: signature 0x06054b50, within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const entries = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (at + 46 > b.length || view.getUint32(at, true) !== 0x02014b50) return null;
    const size = view.getUint32(at + 24, true);
    if (size === 0xffffffff) return null;
    total += size;
    at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return total;
}

function tidy(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f­​-‍﻿]/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_CHARS);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p.finally(() => clearTimeout(timer)),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms); }),
  ]);
}

/** Reads a file's text and stores it (service-role client). */
export async function storeResumeText(db: SupabaseClient, file: { id: string; org_id: string }, bytes: Uint8Array, kind: ResumeKind) {
  const result = await extractResumeText(bytes, kind);
  const { error } = await db.from("resume_texts").upsert({
    file_id: file.id, org_id: file.org_id, status: result.status, body: result.body, pages: result.pages,
    extracted_at: new Date().toISOString(),
  });
  if (error) console.error("[resume] storing text failed:", error);
  return result.status;
}

/**
 * Reads resumes that have no text yet (uploaded before this feature, or a
 * read that was cut short). Downloads from private storage with the service
 * role; callers must have checked the user may see these candidates.
 */
export async function readPendingResumes(db: SupabaseClient, orgId: string, fileIds: string[], budgetMs = 45_000) {
  const started = Date.now();
  let read = 0;
  if (!fileIds.length) return { read, left: 0 };
  const { data: files } = await db.from("candidate_files")
    .select("id, org_id, storage_path, mime_type, scan_status, resume_texts(file_id)")
    .eq("org_id", orgId).in("id", fileIds);
  const hasText = (r: unknown) => (Array.isArray(r) ? r.length > 0 : !!r);
  const todo = (files ?? []).filter((f) => !hasText(f.resume_texts) && f.scan_status !== "infected");
  for (const f of todo) {
    if (Date.now() - started > budgetMs) break;
    const kind = (Object.entries(RESUME_TYPES).find(([, mime]) => mime === f.mime_type)?.[0] ?? null) as ResumeKind | null;
    if (!kind) continue;
    const { data: blob, error } = await db.storage.from("resumes").download(f.storage_path);
    if (error || !blob) { console.warn("[resume] download failed:", f.id, error?.message); continue; }
    await storeResumeText(db, f, new Uint8Array(await blob.arrayBuffer()), kind);
    read++;
  }
  return { read, left: todo.length - read };
}
