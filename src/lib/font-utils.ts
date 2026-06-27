// Canonical font-name normalization shared by the PDF→DOCX engine (pdf-to-docx.ts)
// and the font detector (font-detect.ts). Keeping ONE source of truth here guarantees
// that the family name written into each DOCX TextRun matches the family name we tell
// the user to install — otherwise Word substitutes and "fonts get mangled".

export interface NormalizedFont {
  /** Clean family name, e.g. "Calibri" (no subset prefix, no weight/style suffix). */
  family: string;
  bold: boolean;
  italic: boolean;
}

/** The 14 standard PDF fonts — always available, never need to be downloaded/installed. */
const STANDARD_14 = new Set([
  "Helvetica",
  "Arial",
  "Times New Roman",
  "Times",
  "Courier",
  "Courier New",
  "Symbol",
  "ZapfDingbats",
]);

/**
 * Normalize a raw font name from pdf.js into a clean family name plus bold/italic flags.
 *
 * Handles:
 *  - Subset prefixes:  "ABCDEE+Calibri"      -> "Calibri"
 *  - PostScript style: "Calibri-BoldItalic"  -> family "Calibri", bold, italic
 *  - Space styles:     "Arial Bold"          -> family "Arial", bold
 *  - MT/PS suffixes:   "ArialMT", "TimesNewRomanPSMT" -> "Arial", "Times New Roman"
 */
// pdf.js sometimes returns font names whose UTF-8 bytes were decoded as Latin-1,
// e.g. the Thai digit "๙" (UTF-8 E0 B9 99) surfaces as "à¹™". Re-decode such
// names, but only keep the result when it recovers real Thai text cleanly.
function repairMojibake(name: string): string {
  if (!/[À-ÿ]/.test(name)) return name;
  try {
    const bytes = Uint8Array.from(Array.from(name, (c) => c.charCodeAt(0) & 0xff));
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (/[฀-๿]/.test(decoded) && !decoded.includes("�")) {
      return decoded;
    }
  } catch {
    /* keep original */
  }
  return name;
}

export function normalizeFontName(raw: string): NormalizedFont {
  let name = repairMojibake((raw || "").trim());

  // Strip subset prefix "XXXXXX+" (six uppercase letters + plus).
  name = name.replace(/^[A-Z]{6}\+/, "");

  const lower = name.toLowerCase();
  const bold = /bold|black|heavy|semibold|demibold/.test(lower);
  const italic = /italic|oblique/.test(lower);

  // Remove the style descriptor (after a "-" or ",") and any leading separators.
  let family = name.split(/[-,]/)[0];

  // Drop trailing PostScript artifacts and weight/style words.
  family = family
    .replace(/(MT|PS|PSMT)$/i, "")
    .replace(/\b(Bold|Italic|Oblique|Black|Heavy|Regular|Light|Medium|SemiBold|DemiBold|Thin|Condensed)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Re-expand common compacted PostScript family names.
  const expansions: Record<string, string> = {
    timesnewroman: "Times New Roman",
    couriernew: "Courier New",
    arial: "Arial",
    calibri: "Calibri",
    cambria: "Cambria",
    verdana: "Verdana",
    georgia: "Georgia",
    tahoma: "Tahoma",
  };
  const compact = family.toLowerCase().replace(/\s+/g, "");
  if (expansions[compact]) family = expansions[compact];

  if (!family) family = "Arial";

  return { family, bold, italic };
}

/** True when the family is one of the standard PDF fonts (no download needed). */
export function isStandardFont(family: string): boolean {
  return STANDARD_14.has(family);
}
