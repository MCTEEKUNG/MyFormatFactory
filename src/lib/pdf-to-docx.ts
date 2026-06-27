// High-fidelity, fully client-side PDF -> DOCX conversion engine.
//
// "Fidelity" here means flow-based reconstruction that preserves font family,
// size and bold/italic per text run AND the document's paragraph structure --
// NOT pixel-perfect absolute positioning. The pipeline is:
//   glyphs  ->  lines (group by baseline Y)
//           ->  paragraphs (merge wrapped lines, detect alignment + indent)
//           ->  docx Paragraph/TextRun (Thai-aware line joining)
//
// Everything runs in the browser: pdf.js extracts text + geometry, the `docx`
// library packs an OOXML .docx Blob. No server, no network (other than the pdf.js
// worker CDN, matching the rest of the app).
//
// Known limitations (deferred, much harder client-side): tables are emitted as
// flowing text, and raster images / vector graphics are not extracted.

import { Document, Packer, Paragraph, TextRun, PageBreak, AlignmentType } from "docx";
import { normalizeFontName } from "./font-utils";

export interface ConvertOptions {
  /** 1-based page numbers to convert. undefined or empty = ALL pages. */
  pageNumbers?: number[];
  /** Progress callback, 0..100. */
  onProgress?: (pct: number) => void;
}

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// 1 PDF point = 20 twips (docx unit). PDF user-space units are points (1/72").
const PT_TO_TWIP = 20;

// ---------------------------------------------------------------------------
// pdf.js loading
// ---------------------------------------------------------------------------

// Cache the imported module so repeated calls don't re-import / re-set the worker.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pdfjsModule: any = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadPdfjs(): Promise<any> {
  if (pdfjsModule) return pdfjsModule;
  const pdfjs = await import("pdfjs-dist");
  // Match the worker setup used elsewhere in the app (pdf-converter page).
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  pdfjsModule = pdfjs;
  return pdfjs;
}

async function readFileBytes(file: File): Promise<ArrayBuffer> {
  // File.arrayBuffer is widely supported; fall back to FileReader if absent.
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadDocument(file: File): Promise<any> {
  const pdfjs = await loadPdfjs();
  const data = await readFileBytes(file);
  return pdfjs.getDocument({
    data,
    useSystemFonts: true,
    stopAtErrors: false,
  }).promise;
}

// ---------------------------------------------------------------------------
// Public: page count
// ---------------------------------------------------------------------------

export async function getPdfPageCount(file: File): Promise<number> {
  const pdf = await loadDocument(file);
  try {
    return pdf.numPages;
  } finally {
    try {
      await pdf.cleanup?.();
      pdf.destroy?.();
    } catch {
      /* ignore cleanup errors */
    }
  }
}

// ---------------------------------------------------------------------------
// Internal text model
// ---------------------------------------------------------------------------

interface Glyph {
  text: string;
  x: number; // left edge (transform[4])
  y: number; // baseline Y (transform[5])
  width: number; // advance width in page units
  height: number; // glyph height in page units (font size proxy)
  fontSizePt: number; // derived point size
  family: string;
  bold: boolean;
  italic: boolean;
}

// A line is a horizontal run of glyphs sharing (almost) the same baseline.
interface Line {
  glyphs: Glyph[];
  left: number; // min x
  right: number; // max (x + width)
  y: number; // representative baseline
  size: number; // dominant font size
  align: "left" | "center" | "right";
}

// A styled span of text destined for a single docx TextRun.
interface Seg {
  text: string;
  style: Glyph;
}

// Resolve the real font name from the page's commonObjs, falling back to the raw
// fontName key. commonObjs may not have the entry loaded -> guard everything.
function resolveFontName(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  item: any,
): string {
  const raw: string = item?.fontName || "";
  try {
    const obj = page.commonObjs?.get?.(raw);
    if (obj?.name) return obj.name as string;
  } catch {
    /* commonObjs not ready for this key -- fall through */
  }
  return raw;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toGlyph(page: any, item: any): Glyph | null {
  const text: string = typeof item?.str === "string" ? item.str : "";
  if (!text) return null; // skip empty / marked-content items

  const transform: number[] = Array.isArray(item.transform)
    ? item.transform
    : [1, 0, 0, 1, 0, 0];
  const x = transform[4] || 0;
  const y = transform[5] || 0;

  // Font size from the transform scale; |(c,d)| (vertical scale) is the most
  // reliable proxy for the rendered point size. Fall back to item.height.
  const scaleY = Math.hypot(transform[2] || 0, transform[3] || 0);
  const fontSizePt = scaleY || item.height || 0;
  const height = item.height || fontSizePt || 0;
  const width = typeof item.width === "number" ? item.width : 0;

  const rawName = resolveFontName(page, item);
  const norm = normalizeFontName(rawName);

  return {
    text,
    x,
    y,
    width,
    height,
    fontSizePt,
    family: norm.family,
    bold: norm.bold,
    italic: norm.italic,
  };
}

// Group glyphs that share (almost) the same baseline Y into lines.
function groupIntoLines(glyphs: Glyph[]): Glyph[][] {
  if (glyphs.length === 0) return [];

  // Sort top-to-bottom (PDF Y grows upward, so descending), tie-break left->right.
  const sorted = [...glyphs].sort((a, b) => {
    if (Math.abs(a.y - b.y) > lineTolerance(a, b)) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: Glyph[][] = [];
  let current: Glyph[] = [];
  let currentY = sorted[0].y;

  for (const g of sorted) {
    if (current.length === 0) {
      current.push(g);
      currentY = g.y;
      continue;
    }
    const tol = Math.max(2, (g.fontSizePt || 10) * 0.5);
    if (Math.abs(g.y - currentY) <= tol) {
      current.push(g);
      // Track the running baseline as a simple average so drift doesn't split lines.
      currentY = (currentY * (current.length - 1) + g.y) / current.length;
    } else {
      lines.push(current);
      current = [g];
      currentY = g.y;
    }
  }
  if (current.length) lines.push(current);

  // Ensure each line is ordered left-to-right.
  for (const line of lines) line.sort((a, b) => a.x - b.x);
  return lines;
}

function lineTolerance(a: Glyph, b: Glyph): number {
  return Math.max(2, ((a.fontSizePt || 10) + (b.fontSizePt || 10)) * 0.25);
}

function sameStyle(a: Glyph, b: Glyph): boolean {
  return (
    a.family === b.family &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    Math.round(a.fontSizePt) === Math.round(b.fontSizePt)
  );
}

// ---------------------------------------------------------------------------
// Lines: metrics + alignment
// ---------------------------------------------------------------------------

function buildLine(
  glyphs: Glyph[],
  pageLeft: number,
  pageRight: number,
): Line {
  let left = Infinity;
  let right = -Infinity;
  let ySum = 0;
  let size = 0;
  for (const g of glyphs) {
    left = Math.min(left, g.x);
    right = Math.max(right, g.x + g.width);
    ySum += g.y;
    size = Math.max(size, g.fontSizePt);
  }
  const y = ySum / glyphs.length;
  const align = classifyAlign(left, right, pageLeft, pageRight);
  return { glyphs, left, right, y, size, align };
}

function classifyAlign(
  left: number,
  right: number,
  x0: number,
  x1: number,
): "left" | "center" | "right" {
  const w = x1 - x0;
  if (w <= 0) return "left";
  const lm = left - x0; // left margin
  const rm = x1 - right; // right margin
  // Centered: both margins substantial and roughly symmetric.
  if (lm > 0.15 * w && rm > 0.15 * w && Math.abs(lm - rm) < 0.1 * w) {
    return "center";
  }
  // Right-aligned: hugs the right edge, large left margin.
  if (rm < 0.12 * w && lm > 0.3 * w) return "right";
  // Everything else (small left margin, or asymmetric indents) is left/justify.
  return "left";
}

// Does a line reach close enough to the right margin to be a *wrapped* (not final)
// line of a justified/left paragraph?
function reachesRight(line: Line, x1: number, pageWidth: number): boolean {
  return x1 - line.right <= 0.1 * pageWidth;
}

// List / heading markers that should always start a new paragraph. Covers Arabic
// numerals (1. 1) 1.1 (1) ), bullets, dashes, and Thai numerals (๑ ๒ ...).
const MARKER_RE =
  /^\s*(?:\(?\d{1,2}(?:\.\d{1,2})*[.)]?|\([0-9]+\)|[•·▪◦●○]|[-–—]\s|\(?[๐-๙]+[.)]|[๐-๙]+\.)/;

function lineText(line: Line): string {
  return line.glyphs.map((g) => g.text).join("");
}

// ---------------------------------------------------------------------------
// Paragraph assembly
// ---------------------------------------------------------------------------

interface Paragraphish {
  lines: Line[];
  align: "left" | "center" | "right";
}

function medianLeading(lines: Line[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const g = lines[i - 1].y - lines[i].y; // descending Y
    if (g > 0) gaps.push(g);
  }
  if (gaps.length === 0) return 14;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] || 14;
}

// Merge wrapped lines into paragraphs. The primary wrap signal is "the previous
// line reached the right margin" (true for every non-final line of a justified
// paragraph). Breaks on: alignment change, a list/heading marker, an unusually
// large vertical gap, or a previous line that ended short (ragged = paragraph end).
function assembleParagraphs(
  lines: Line[],
  x1: number,
  pageWidth: number,
): Paragraphish[] {
  const paras: Paragraphish[] = [];
  if (lines.length === 0) return paras;

  const leading = medianLeading(lines);
  let cur: Line[] = [lines[0]];

  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const line = lines[i];
    const gap = prev.y - line.y;

    const continues =
      prev.align === "left" &&
      line.align === "left" &&
      reachesRight(prev, x1, pageWidth) && // prev wrapped
      !MARKER_RE.test(lineText(line)) && // not a new list item
      gap <= leading * 1.8 && // normal line spacing
      gap > 0;

    if (continues) {
      cur.push(line);
    } else {
      paras.push(finishParagraph(cur));
      cur = [line];
    }
  }
  paras.push(finishParagraph(cur));
  return paras;
}

function finishParagraph(lines: Line[]): Paragraphish {
  // Paragraph alignment comes from its first line.
  return { lines, align: lines[0].align };
}

// ---------------------------------------------------------------------------
// Text joining (Thai-aware) + run building
// ---------------------------------------------------------------------------

function isThai(ch: string): boolean {
  return ch >= "฀" && ch <= "๿";
}

// pdf.js spuriously inserts a space after Thai combining marks (upper/lower vowels
// and tone marks), splitting words: "ขึ้น" -> "ขึ้ น", "เพื่อ" -> "เพื่ อ".
// Remove a space that sits immediately after such a mark and before another Thai
// character. Real Thai phrase spaces follow base consonants, not floating marks.
const THAI_SPURIOUS_SPACE =
  /([ัำ-ฺ็-๎]) +([฀-๿])/g;
function cleanThaiSpaces(s: string): string {
  return s.replace(THAI_SPURIOUS_SPACE, "$1$2");
}

// Decide what (if anything) joins the end of one wrapped line to the start of the
// next. Thai has no inter-word spaces, so never insert a space adjacent to a Thai
// character; for Latin text a wrap is a word boundary, so join with a space.
function lineJoiner(a: string, b: string): string {
  if (!a || !b) return "";
  if (isThai(a) || isThai(b)) return "";
  return " ";
}

// Build the styled segments for ONE line, merging adjacent same-style glyphs and
// inserting spaces where there is a meaningful horizontal gap within the line.
function lineSegments(line: Line): Seg[] {
  const glyphs = line.glyphs;
  const segs: Seg[] = [];
  if (glyphs.length === 0) return segs;

  let text = glyphs[0].text;
  let style = glyphs[0];
  let prev = glyphs[0];

  for (let i = 1; i < glyphs.length; i++) {
    const g = glyphs[i];
    const gap = g.x - (prev.x + prev.width);
    const spaceWidth = (prev.fontSizePt || 10) * 0.25;
    // Never infer a space from a horizontal gap next to a Thai character: Thai
    // combining marks (vowels/tones) report quirky advances that would otherwise
    // split a word, e.g. "ขึ้น" -> "ขึ้ น". Real Thai spaces are explicit chars.
    const lastChar = text.charAt(text.length - 1);
    const firstChar = g.text.charAt(0);
    const thaiAdjacent = isThai(lastChar) || isThai(firstChar);
    const needSpace =
      gap > spaceWidth &&
      !thaiAdjacent &&
      !/\s$/.test(text) &&
      !/^\s/.test(g.text);

    if (sameStyle(prev, g)) {
      if (needSpace) text += " ";
      text += g.text;
    } else {
      if (needSpace) text += " ";
      if (text) segs.push({ text, style });
      text = g.text;
      style = g;
    }
    prev = g;
  }
  if (text) segs.push({ text, style });
  return segs;
}

// Join a paragraph's lines (Thai-aware) and merge into style runs.
function paragraphRuns(lines: Line[]): TextRun[] {
  const all: Seg[] = [];
  for (let i = 0; i < lines.length; i++) {
    const segs = lineSegments(lines[i]);
    if (segs.length === 0) continue;
    if (all.length > 0) {
      const prevText = all[all.length - 1].text;
      const a = prevText.charAt(prevText.length - 1);
      const b = segs[0].text.charAt(0);
      const joiner = lineJoiner(a, b);
      if (joiner) all[all.length - 1].text += joiner;
    }
    all.push(...segs);
  }

  // Merge adjacent segments that share a style into single runs.
  const merged: Seg[] = [];
  for (const seg of all) {
    const last = merged[merged.length - 1];
    if (last && sameStyle(last.style, seg.style)) {
      last.text += seg.text;
    } else {
      merged.push({ text: seg.text, style: seg.style });
    }
  }

  return merged.map((seg) => {
    const sizeHalfPt = Math.max(2, Math.round((seg.style.fontSizePt || 10) * 2));
    return new TextRun({
      text: cleanThaiSpaces(seg.text),
      font: seg.style.family || "Arial",
      size: sizeHalfPt,
      bold: seg.style.bold,
      italics: seg.style.italic,
    });
  });
}

// ---------------------------------------------------------------------------
// Paragraph -> docx
// ---------------------------------------------------------------------------

const DOCX_ALIGN = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function toDocxParagraph(
  para: Paragraphish,
  baseLeft: number,
  x1: number,
  pageWidth: number,
  spaceBefore: number,
): Paragraph {
  const runs = paragraphRuns(para.lines);
  const first = para.lines[0];

  // Alignment: justify multi-line left paragraphs whose inner lines fill the width.
  let alignment: (typeof AlignmentType)[keyof typeof AlignmentType];
  if (para.align === "left") {
    const multi = para.lines.length > 1;
    const innerFill = para.lines
      .slice(0, -1)
      .every((l) => reachesRight(l, x1, pageWidth));
    alignment = multi && innerFill ? AlignmentType.JUSTIFIED : AlignmentType.LEFT;
  } else {
    alignment = DOCX_ALIGN[para.align];
  }

  // Indentation (left/justify only): measure relative to the document's base text
  // column so we don't double-count Word's own page margin.
  let indent: { left?: number; firstLine?: number; hanging?: number } | undefined;
  if (para.align === "left") {
    // Continuation column = leftmost of the wrapped lines (or the single line).
    const bodyLeft =
      para.lines.length > 1
        ? Math.min(...para.lines.slice(1).map((l) => l.left))
        : first.left;
    const relLeftPt = Math.max(0, bodyLeft - baseLeft);
    const leftTw = Math.round(relLeftPt * PT_TO_TWIP);
    const firstDeltaPt = first.left - bodyLeft;
    const firstTw = Math.round(firstDeltaPt * PT_TO_TWIP);

    indent = {};
    if (leftTw > 8) indent.left = leftTw;
    if (firstTw > 12) indent.firstLine = firstTw;
    else if (firstTw < -12) indent.hanging = -firstTw;
    if (indent.left === undefined && indent.firstLine === undefined && indent.hanging === undefined) {
      indent = undefined;
    }
  }

  return new Paragraph({
    children: runs,
    alignment,
    ...(indent ? { indent } : {}),
    spacing: { before: spaceBefore, after: 0 },
  });
}

// ---------------------------------------------------------------------------
// Public: conversion
// ---------------------------------------------------------------------------

export async function convertPdfToDocx(
  file: File,
  options?: ConvertOptions,
): Promise<Blob> {
  const onProgress = options?.onProgress;
  const pdf = await loadDocument(file);

  try {
    const numPages: number = pdf.numPages;

    // Resolve & sanitize the requested page list (1-based, in range, unique, sorted).
    let pages = options?.pageNumbers;
    if (!pages || pages.length === 0) {
      pages = Array.from({ length: numPages }, (_, i) => i + 1);
    } else {
      pages = Array.from(
        new Set(
          pages.filter((p) => Number.isInteger(p) && p >= 1 && p <= numPages),
        ),
      ).sort((a, b) => a - b);
    }
    if (pages.length === 0) {
      pages = Array.from({ length: numPages }, (_, i) => i + 1);
    }

    onProgress?.(0);

    // Phase 1: extract every page's paragraphs and accumulate document geometry,
    // so the DOCX page size + margins can be matched to the source PDF. Using the
    // PDF's real (often asymmetric) margins is what stops borderline lines from
    // wrapping into spurious extra lines in Word.
    interface PageData {
      paras: Paragraphish[];
      pageRight: number;
      pageWidth: number;
      leading: number;
    }
    const pageDatas: PageData[] = [];
    let gMinLeft = Infinity;
    let gMaxRight = -Infinity;
    let gMaxTop = -Infinity;
    let gMinBottom = Infinity;
    let pageWpt = 595; // A4 fallback
    let pageHpt = 842;

    for (let i = 0; i < pages.length; i++) {
      const pageNum = pages[i];
      let glyphs: Glyph[] = [];
      let pageLeft = 0;
      let pageRight = 612;

      try {
        const page = await pdf.getPage(pageNum);
        // Force pdf.js to parse the page's resources so the real font objects are
        // registered in commonObjs. Without this, getTextContent alone leaves
        // commonObjs empty and font resolution falls back to internal keys
        // (e.g. "g_d8_f1"), which would mangle every font in the output.
        try {
          await page.getOperatorList();
        } catch {
          /* non-fatal: resolution will fall back to raw keys */
        }

        const view = Array.isArray(page.view) ? page.view : [0, 0, 612, 792];
        pageLeft = view[0];
        pageRight = view[2];
        if (i === 0) {
          pageWpt = view[2] - view[0] || 595;
          pageHpt = view[3] - view[1] || 842;
        }

        const textContent = await page.getTextContent();
        const items: unknown[] = Array.isArray(textContent?.items)
          ? textContent.items
          : [];

        for (const item of items) {
          try {
            const g = toGlyph(page, item);
            if (g) glyphs.push(g);
          } catch {
            /* skip a single malformed item */
          }
        }

        try {
          page.cleanup?.();
        } catch {
          /* ignore */
        }
      } catch {
        // Whole page failed to render text; emit nothing for it but keep going.
        glyphs = [];
      }

      const pageWidth = pageRight - pageLeft || 612;
      const rawLines = groupIntoLines(glyphs);
      const lines: Line[] = rawLines
        .filter((l) => l.length > 0)
        .map((l) => buildLine(l, pageLeft, pageRight));

      // Accumulate the document-wide text bounding box for margin computation.
      for (const l of lines) {
        gMinLeft = Math.min(gMinLeft, l.left);
        gMaxRight = Math.max(gMaxRight, l.right);
        gMaxTop = Math.max(gMaxTop, l.y + l.size);
        gMinBottom = Math.min(gMinBottom, l.y);
      }

      pageDatas.push({
        paras: assembleParagraphs(lines, pageRight, pageWidth),
        pageRight,
        pageWidth,
        leading: medianLeading(lines),
      });

      onProgress?.(Math.round(((i + 1) / pages.length) * 70));
    }

    // Derive page margins from the PDF text box. A small right-side buffer gives
    // lines a little slack to absorb font-metric differences (the converted DOCX
    // can't embed the PDF's font) without distorting the layout.
    const FLOOR = 18; // pt
    const BUFFER = 8; // pt
    const baseLeftPt = Number.isFinite(gMinLeft) ? gMinLeft : 72;
    const leftMarginPt = Math.max(FLOOR, baseLeftPt);
    const rightMarginPt = Math.max(
      FLOOR,
      (Number.isFinite(gMaxRight) ? pageWpt - gMaxRight : 72) - BUFFER,
    );
    const topMarginPt = clamp(
      Number.isFinite(gMaxTop) ? pageHpt - gMaxTop : 56,
      FLOOR,
      120,
    );
    const bottomMarginPt = clamp(
      Number.isFinite(gMinBottom) ? gMinBottom : 56,
      FLOOR,
      120,
    );

    // Phase 2: build docx paragraphs, indenting relative to the section's left
    // margin so positions match the PDF without double-counting the margin.
    const docChildren: Paragraph[] = [];
    for (let i = 0; i < pageDatas.length; i++) {
      const { paras, pageRight, pageWidth, leading } = pageDatas[i];
      for (let p = 0; p < paras.length; p++) {
        let spaceBefore = 0;
        if (p > 0) {
          const prevLast = paras[p - 1].lines[paras[p - 1].lines.length - 1];
          const curFirst = paras[p].lines[0];
          const gap = prevLast.y - curFirst.y;
          if (gap > leading * 1.6) {
            spaceBefore = Math.min(400, Math.round((gap - leading) * PT_TO_TWIP));
          }
        }
        const para = paras[p];
        if (para.lines.every((l) => l.glyphs.length === 0)) continue;
        docChildren.push(
          toDocxParagraph(para, baseLeftPt, pageRight, pageWidth, spaceBefore),
        );
      }
      if (i < pageDatas.length - 1) {
        docChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }

    // docx requires at least one child in a section.
    if (docChildren.length === 0) {
      docChildren.push(new Paragraph({ children: [] }));
    }

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: {
                width: Math.round(pageWpt * PT_TO_TWIP),
                height: Math.round(pageHpt * PT_TO_TWIP),
              },
              margin: {
                top: Math.round(topMarginPt * PT_TO_TWIP),
                right: Math.round(rightMarginPt * PT_TO_TWIP),
                bottom: Math.round(bottomMarginPt * PT_TO_TWIP),
                left: Math.round(leftMarginPt * PT_TO_TWIP),
              },
            },
          },
          children: docChildren,
        },
      ],
    });
    onProgress?.(95);

    const blob = await Packer.toBlob(doc);
    onProgress?.(100);

    // Ensure the correct OOXML MIME type regardless of what Packer returns.
    if (blob.type === DOCX_MIME) return blob;
    return new Blob([blob], { type: DOCX_MIME });
  } finally {
    try {
      await pdf.cleanup?.();
      pdf.destroy?.();
    } catch {
      /* ignore cleanup errors */
    }
  }
}
