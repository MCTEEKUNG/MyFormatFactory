// Client-side PDF font detector.
//
// Scans a PDF (entirely in the browser via pdf.js), figures out which fonts are
// actually used on the requested pages, and for each distinct family reports
// whether it is one of the 14 standard PDF fonts, whether it is embedded in the
// PDF, and — when it is neither — a recommended download link so the user can
// install it and have the converted DOCX render correctly in Word.
//
// The ONLY source of truth for family-name canonicalization is font-utils.ts,
// shared with the PDF→DOCX engine, so the name we tell the user to install is
// exactly the name written into each DOCX TextRun.

import { normalizeFontName, isStandardFont } from "./font-utils";

export interface DetectedFont {
  family: string; // canonical family name (from normalizeFontName)
  isStandard: boolean; // one of the 14 standard PDF fonts -> no action needed
  isEmbedded: boolean; // font is embedded in the PDF
  needsDownload: boolean; // true when NOT standard AND NOT embedded -> user should install it
  pages: number[]; // 1-based page numbers where the font appears (sorted, deduped)
  downloadUrl?: string; // recommendation link when needsDownload
  note?: string; // short human-friendly hint
}

// Internal accumulator while we walk the pages.
interface FontAcc {
  family: string;
  isStandard: boolean;
  isEmbedded: boolean;
  pages: Set<number>;
}

// A PDF subset prefix is six uppercase letters followed by "+", e.g. "ABCDEE+Calibri".
// Such a prefix is only produced when a (subsetted) font program is embedded, so its
// presence is a very strong signal that the font IS embedded in the PDF.
const SUBSET_PREFIX = /^[A-Z]{6}\+/;

/**
 * Resolve a pdf.js fontName key (e.g. "g_d0_f1") to the underlying font object.
 * pdf.js stores these on the page's commonObjs once the page has been rendered or
 * its text content fetched. The lookup can throw if the object is not ready, so the
 * caller must guard. Returns null when unavailable.
 */
function resolveFontObject(page: unknown, fontName: string): Record<string, unknown> | null {
  try {
    const commonObjs = (page as { commonObjs?: { has?: (k: string) => boolean; get: (k: string) => unknown } })
      .commonObjs;
    if (!commonObjs) return null;
    // Some pdf.js versions expose .has(); use it to avoid throwing when missing.
    if (typeof commonObjs.has === "function" && !commonObjs.has(fontName)) return null;
    const obj = commonObjs.get(fontName);
    return obj && typeof obj === "object" ? (obj as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Decide whether a resolved font is embedded, given the raw name and the font object.
 * Heuristics (any one is sufficient):
 *  - the raw name carries a subset prefix ("ABCDEE+...")
 *  - the font object exposes embedded program data (.data / .file)
 *  - an explicit embedded-ish flag is set on the object
 */
function isEmbeddedFont(rawName: string, fontObj: Record<string, unknown> | null): boolean {
  if (SUBSET_PREFIX.test(rawName.trim())) return true;
  if (!fontObj) return false;

  // pdf.js font objects commonly hold the decoded program under .data or .file.
  const data = fontObj.data ?? fontObj.file;
  if (data) {
    if (data instanceof Uint8Array || data instanceof ArrayBuffer) return true;
    if (typeof (data as { length?: number }).length === "number" && (data as { length: number }).length > 0)
      return true;
    if (typeof data === "object") return true;
  }

  // Fallback flags some versions set.
  if (fontObj.isType3Font === true) return true; // Type3 glyphs live inside the PDF
  if (fontObj.loadedName && fontObj.data !== undefined) return true;

  return false;
}

/** Pick the best raw name available for a font (resolved object name beats the key). */
function rawNameFor(fontKey: string, fontObj: Record<string, unknown> | null): string {
  if (fontObj) {
    const n = fontObj.name;
    if (typeof n === "string" && n.trim()) return n;
  }
  return fontKey;
}

/**
 * Detect the fonts used by a PDF file.
 *
 * @param file        The PDF as a browser File.
 * @param pageNumbers 1-based page numbers to scan. Undefined or empty = all pages.
 * @returns           One entry per distinct canonical family, sorted with
 *                    needsDownload first, then alphabetically by family.
 */
export async function detectFonts(file: File, pageNumbers?: number[]): Promise<DetectedFont[]> {
  let pdfjs: typeof import("pdfjs-dist");
  try {
    pdfjs = await import("pdfjs-dist");
  } catch {
    return [];
  }

  // Worker setup — must match the rest of the app (see src/app/pdf-converter/page.tsx).
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

  let pdf: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;
  try {
    const arrayBuffer = await file.arrayBuffer();
    pdf = await pdfjs.getDocument({
      data: arrayBuffer,
      useSystemFonts: true,
      stopAtErrors: false,
    }).promise;
  } catch {
    return [];
  }

  const total = pdf.numPages;

  // Resolve the set of 1-based pages to scan.
  let scope: number[];
  if (pageNumbers && pageNumbers.length > 0) {
    scope = Array.from(new Set(pageNumbers))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= total)
      .sort((a, b) => a - b);
  } else {
    scope = Array.from({ length: total }, (_, i) => i + 1);
  }

  // Accumulate by canonical family.
  const byFamily = new Map<string, FontAcc>();

  for (const pageNum of scope) {
    let page: unknown;
    try {
      page = await pdf.getPage(pageNum);
    } catch {
      continue; // bad page — skip, keep going
    }

    // Force pdf.js to parse the page's resources so the real font objects are
    // registered in commonObjs. Without this, getTextContent alone leaves
    // commonObjs empty and we fall back to internal keys like "g_d8_f1" — which
    // also makes standard fonts look non-standard and falsely "needs install".
    try {
      await (page as { getOperatorList: () => Promise<unknown> }).getOperatorList();
    } catch {
      /* non-fatal: resolution will fall back to raw keys */
    }

    let items: Array<{ fontName?: string; str?: string }> = [];
    try {
      const content = await (page as { getTextContent: () => Promise<{ items: unknown[] }> }).getTextContent();
      items = content.items as Array<{ fontName?: string; str?: string }>;
    } catch {
      continue;
    }

    // Collect only fonts that appear on real text items, so unused fonts aren't listed.
    const fontKeysOnPage = new Set<string>();
    for (const item of items) {
      if (!item || typeof item.fontName !== "string") continue;
      // Require some actual text so we don't count phantom items.
      if (typeof item.str === "string" && item.str.length === 0) continue;
      fontKeysOnPage.add(item.fontName);
    }

    for (const fontKey of fontKeysOnPage) {
      try {
        const fontObj = resolveFontObject(page, fontKey);
        const rawName = rawNameFor(fontKey, fontObj);
        const { family } = normalizeFontName(rawName);
        const standard = isStandardFont(family);
        const embedded = isEmbeddedFont(rawName, fontObj);

        const existing = byFamily.get(family);
        if (existing) {
          existing.pages.add(pageNum);
          // Once embedded anywhere, treat as embedded.
          existing.isEmbedded = existing.isEmbedded || embedded;
        } else {
          byFamily.set(family, {
            family,
            isStandard: standard,
            isEmbedded: embedded,
            pages: new Set([pageNum]),
          });
        }
      } catch {
        // One bad font must never abort detection.
        continue;
      }
    }
  }

  // Build the public results.
  const results: DetectedFont[] = [];
  for (const acc of byFamily.values()) {
    // A font needs installing whenever it is not one of the standard fonts —
    // EVEN IF it is embedded in the PDF. The converted DOCX cannot carry the
    // PDF's embedded font, so Word will substitute a (wider) fallback and the
    // layout will break unless the user installs the real font on their system.
    const needsDownload = !acc.isStandard;

    let downloadUrl: string | undefined;
    let note: string | undefined;
    if (needsDownload) {
      downloadUrl = `https://fonts.google.com/?query=${encodeURIComponent(acc.family)}`;
      note = acc.isEmbedded
        ? "Embedded in the PDF. Install it on your system so the Word file keeps the same layout (DOCX can't embed the font)."
        : "Install this font so Word displays the document correctly.";
    } else {
      note = "Standard font — always available.";
    }

    results.push({
      family: acc.family,
      isStandard: acc.isStandard,
      isEmbedded: acc.isEmbedded,
      needsDownload,
      pages: Array.from(acc.pages).sort((a, b) => a - b),
      downloadUrl,
      note,
    });
  }

  // Sort: needsDownload first, then alphabetically by family.
  results.sort((a, b) => {
    if (a.needsDownload !== b.needsDownload) return a.needsDownload ? -1 : 1;
    return a.family.localeCompare(b.family);
  });

  return results;
}
