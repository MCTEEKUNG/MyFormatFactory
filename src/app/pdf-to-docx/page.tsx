"use client";

import { useState, useCallback, useRef } from "react";
import {
  Upload,
  FileText,
  Download,
  Loader2,
  Check,
  ScanSearch,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { saveAs } from "file-saver";
import { convertPdfToDocx } from "@/lib/pdf-to-docx";
import { detectFonts, type DetectedFont } from "@/lib/font-detect";

type Mode = "all" | "selected";

interface PagePreview {
  page: number; // 1-based
  url?: string;
}

export default function PDFToDocxPage() {
  const [file, setFile] = useState<File | null>(null);
  const [previews, setPreviews] = useState<PagePreview[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>("all");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fonts, setFonts] = useState<DetectedFont[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pages that will actually be converted (1-based).
  const getTargetPages = useCallback((): number[] => {
    if (mode === "all") return previews.map((p) => p.page);
    return previews.map((p) => p.page).filter((n) => selected.has(n));
  }, [mode, previews, selected]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const pdfFile = files[0];
    if (pdfFile.type !== "application/pdf") {
      alert("Please select a PDF file");
      return;
    }

    setFile(pdfFile);
    setPreviews([]);
    setSelected(new Set());
    setFonts([]);
    setMode("all");
    setProgress(0);

    await loadPDFPages(pdfFile);
  };

  const loadPDFPages = async (pdfFile: File) => {
    setIsProcessing(true);
    setProgress(0);

    try {
      const pdfjs = await import("pdfjs-dist");
      const workerUrl = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

      const arrayBuffer = await pdfFile.arrayBuffer();
      const pdf = await pdfjs.getDocument({
        data: arrayBuffer,
        useSystemFonts: true,
        stopAtErrors: false,
      }).promise;

      const totalPages = pdf.numPages;

      // Seed previews + default to ALL pages selected.
      const initial: PagePreview[] = Array.from({ length: totalPages }, (_, i) => ({
        page: i + 1,
      }));
      setPreviews(initial);
      setSelected(new Set(initial.map((p) => p.page)));
      setProgress(20);

      const updated = [...initial];
      for (let i = 0; i < totalPages; i++) {
        const page = await pdf.getPage(i + 1);
        const viewport = page.getViewport({ scale: 0.5 });

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        if (context) {
          await page.render({ canvasContext: context, viewport }).promise;
          const url = canvas.toDataURL("image/png");
          updated[i] = { ...updated[i], url };
          setPreviews([...updated]);
        }
        setProgress(20 + (i / totalPages) * 60);
      }
      setProgress(100);
    } catch (error) {
      console.error("PDF Load Error:", error);
      alert(
        `Error loading PDF: ${
          error instanceof Error ? error.message : "Possible file corruption or encryption"
        }`
      );
    } finally {
      setIsProcessing(false);
      // Kick off font detection automatically so the warning shows early.
      void runFontDetection(pdfFile);
    }
  };

  const runFontDetection = async (pdfFile: File | null = file) => {
    if (!pdfFile) return;
    setIsDetecting(true);
    try {
      // Detect across the currently targeted pages (defaults to all on first load).
      const target = getTargetPages();
      const result = await detectFonts(pdfFile, target.length > 0 ? target : undefined);
      setFonts(result);
    } catch (error) {
      console.error("Font detection error:", error);
      alert("Error detecting fonts in this PDF");
    } finally {
      setIsDetecting(false);
    }
  };

  const togglePage = (page: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(page)) {
        next.delete(page);
      } else {
        next.add(page);
      }
      return next;
    });
    // Selecting individual pages implies "selected pages only" intent.
    setMode("selected");
  };

  const selectAll = () => {
    setSelected(new Set(previews.map((p) => p.page)));
  };

  const handleConvert = async () => {
    if (!file) return;
    const target = getTargetPages();
    if (mode === "selected" && target.length === 0) {
      alert("Please select at least one page to convert");
      return;
    }

    setIsProcessing(true);
    setProgress(0);

    try {
      // Contract: empty/undefined pageNumbers = ALL pages.
      const pageNumbers = mode === "all" ? undefined : target;
      const blob = await convertPdfToDocx(file, {
        pageNumbers,
        onProgress: setProgress,
      });

      const baseName = file.name.replace(/\.pdf$/i, "") || "converted";
      saveAs(blob, `${baseName}.docx`);
      setProgress(100);
    } catch (error) {
      console.error("Error converting PDF to DOCX:", error);
      alert("Error converting PDF to Word");
    } finally {
      setIsProcessing(false);
    }
  };

  const needsInstall = fonts.filter((f) => f.needsDownload);
  const selectedCount =
    mode === "all" ? previews.length : previews.filter((p) => selected.has(p.page)).length;

  return (
    <div className="max-w-4xl mx-auto animate-m3-fade">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-medium text-m3-on-surface mb-3 tracking-tight">
          PDF to Word
        </h1>
        <p className="text-lg text-m3-on-surface-variant">
          Editable DOCX with text, fonts, and styles preserved — plus font detection
        </p>
      </div>

      {/* File Input */}
      <div
        className="m3-drop-zone mb-8 group"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const files = e.dataTransfer.files;
          if (files.length > 0) {
            const dt = new DataTransfer();
            Array.from(files).forEach((f) => dt.items.add(f));
            if (fileInputRef.current) {
              fileInputRef.current.files = dt.files;
              const event = new Event("change", { bubbles: true });
              fileInputRef.current.dispatchEvent(event);
            }
          }
        }}
      >
        <div className="w-16 h-16 rounded-full bg-m3-primary-container flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
          <Upload size={32} className="text-m3-on-primary-container" />
        </div>
        <p className="text-2xl font-medium text-m3-on-surface mb-3">
          Select a PDF to convert to Word
        </p>
        <p className="text-m3-on-surface-variant">or drag and drop your file here</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf"
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {/* Honest framing */}
      {previews.length > 0 && (
        <p className="text-center text-sm text-m3-on-surface-variant mb-8 max-w-2xl mx-auto">
          This tool reconstructs your document&apos;s content flow into an editable Word file,
          preserving text, fonts, and styles. It reconstructs content flow — not exact page layout.
        </p>
      )}

      {/* Mode Selector */}
      {previews.length > 0 && (
        <div className="flex justify-center gap-4 mb-8">
          <button
            onClick={() => setMode("all")}
            className={`px-8 py-3 rounded-full font-medium transition-all flex items-center gap-2 border-none cursor-pointer ${
              mode === "all"
                ? "bg-m3-primary text-white shadow-md"
                : "bg-m3-surface-variant text-m3-on-surface-variant hover:bg-m3-outline-variant"
            }`}
          >
            <FileText size={18} />
            Convert all pages
          </button>
          <button
            onClick={() => setMode("selected")}
            className={`px-8 py-3 rounded-full font-medium transition-all flex items-center gap-2 border-none cursor-pointer ${
              mode === "selected"
                ? "bg-m3-primary text-white shadow-md"
                : "bg-m3-surface-variant text-m3-on-surface-variant hover:bg-m3-outline-variant"
            }`}
          >
            <Check size={18} />
            Selected pages only
          </button>
        </div>
      )}

      {/* Tools row: Select all + Detect Fonts */}
      {previews.length > 0 && (
        <div className="flex justify-center flex-wrap gap-4 mb-8">
          <button
            onClick={selectAll}
            disabled={isProcessing}
            className="m3-btn m3-btn-tonal h-12 px-6 disabled:opacity-50"
          >
            <Check size={18} />
            Select all
          </button>
          <button
            onClick={() => runFontDetection()}
            disabled={isDetecting || isProcessing}
            className="m3-btn m3-btn-outline h-12 px-6 disabled:opacity-50"
          >
            {isDetecting ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <ScanSearch size={18} />
            )}
            Detect Fonts
          </button>
        </div>
      )}

      {/* Font warning banner */}
      {needsInstall.length > 0 && (
        <div className="mb-8 flex items-start gap-3 rounded-3xl border border-amber-300 bg-amber-50 p-5">
          <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={22} />
          <div className="text-sm text-amber-900">
            <p className="font-semibold mb-1">
              Some fonts may need to be installed before opening the DOCX.
            </p>
            <p>
              {needsInstall.length} font
              {needsInstall.length > 1 ? "s" : ""} used in this PDF
              {needsInstall.length > 1 ? " are" : " is"} not standard. Install
              {needsInstall.length > 1 ? " them" : " it"} so Word renders the document correctly
              instead of substituting a different typeface.
            </p>
          </div>
        </div>
      )}

      {/* Font detection results */}
      {fonts.length > 0 && (
        <div className="m3-card p-6 mb-10">
          <h3 className="text-xl font-medium text-m3-on-surface mb-4 flex items-center gap-2">
            <ScanSearch size={20} className="text-m3-primary" />
            Detected fonts ({fonts.length})
          </h3>
          <ul className="flex flex-col gap-3">
            {fonts.map((font) => {
              const ok = !font.needsDownload;
              const chipLabel = font.isStandard
                ? "Standard"
                : font.isEmbedded
                ? "Embedded"
                : "Needs install";
              return (
                <li
                  key={font.family}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-m3-surface-variant/60 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-medium text-m3-on-surface truncate">
                      {font.family}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full ${
                        ok
                          ? "bg-green-100 text-green-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                      {chipLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    {font.pages.length > 0 && (
                      <span className="text-xs text-m3-on-surface-variant">
                        Page{font.pages.length > 1 ? "s" : ""} {font.pages.join(", ")}
                      </span>
                    )}
                    {font.needsDownload && font.downloadUrl && (
                      <a
                        href={font.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm font-medium text-m3-primary hover:underline"
                      >
                        <Download size={14} />
                        Download font
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                  {font.note && (
                    <p className="w-full text-xs text-m3-on-surface-variant">{font.note}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Progress Bar */}
      {isProcessing && (
        <div className="mb-10 max-w-md mx-auto">
          <div className="progress-bar mb-3">
            <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-center text-m3-on-surface-variant text-sm font-medium">
            Working... {Math.round(progress)}%
          </p>
        </div>
      )}

      {/* Page Thumbnails */}
      {previews.length > 0 && (
        <div className="mb-10">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl font-medium text-m3-on-surface">
              Pages ({previews.length})
            </h3>
            <p className="text-sm text-m3-on-surface-variant bg-m3-surface-variant px-4 py-1.5 rounded-full">
              {mode === "all"
                ? "All pages will be converted"
                : `${selectedCount} selected`}
            </p>
          </div>
          <div className="thumbnail-grid">
            {previews.map((p) => {
              const isSelected = mode === "all" || selected.has(p.page);
              return (
                <div
                  key={p.page}
                  onClick={() => togglePage(p.page)}
                  className={`thumbnail-item m3-card-elevated cursor-pointer transition-all ${
                    isSelected
                      ? "ring-2 ring-m3-primary"
                      : "opacity-50 hover:opacity-80"
                  }`}
                >
                  {p.url ? (
                    <img
                      src={p.url}
                      alt={`Page ${p.page}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-m3-surface-variant">
                      <Loader2 className="animate-spin text-m3-on-surface-variant" size={32} />
                    </div>
                  )}
                  <div className="absolute bottom-2 left-2 bg-black/60 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                    {p.page}
                  </div>
                  {isSelected && (
                    <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-m3-primary text-white flex items-center justify-center shadow-md">
                      <Check size={16} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Convert Button */}
      {previews.length > 0 && !isProcessing && (
        <div className="text-center mt-6">
          <button
            className="m3-btn m3-btn-primary h-14 px-12 text-lg shadow-lg hover:shadow-xl active:scale-95 transition-all"
            onClick={handleConvert}
          >
            <Download size={22} />
            Convert to Word
          </button>
        </div>
      )}
    </div>
  );
}
