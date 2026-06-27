"use client";

import { useState, useCallback, useRef } from "react";
import { Upload, X, FileImage, FileType, ArrowRightLeft, Download, Loader2 } from "lucide-react";
import * as pdfLib from "pdf-lib";
import JSZip from "jszip";
import { saveAs } from "file-saver";

type Mode = "pdf-to-image" | "image-to-pdf";

/**
 * Re-encode any browser-supported image blob to JPEG via canvas.
 * pdf-lib only supports PNG and JPEG natively; this handles WEBP, BMP, etc.
 * A white background is composited first so transparent images don't go black.
 */
async function reencodeToJpeg(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob(
        (jpegBlob) => {
          if (!jpegBlob) { reject(new Error("Canvas toBlob failed")); return; }
          jpegBlob.arrayBuffer().then(resolve, reject);
        },
        "image/jpeg",
        0.92
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image for re-encoding"));
    };
    img.src = url;
  });
}

interface PageItem {
  id: string;
  file: File;
  preview?: string;
  imageData?: ImageData;
}

export default function PDFConverterPage() {
  const [mode, setMode] = useState<Mode>("pdf-to-image");
  const [pages, setPages] = useState<PageItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [outputFormat, setOutputFormat] = useState<"png" | "jpg">("png");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetState = useCallback(() => {
    setPages([]);
    setProgress(0);
  }, []);

  const handleModeChange = (newMode: Mode) => {
    setMode(newMode);
    resetState();
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (mode === "pdf-to-image") {
      const pdfFile = files[0];
      if (pdfFile.type !== "application/pdf") {
        alert("Please select a PDF file");
        return;
      }
      await loadPDFPages(pdfFile);
    } else {
      const imageFiles = files.filter((f) =>
        f.type.startsWith("image/")
      );
      if (imageFiles.length === 0) {
        alert("Please select image files (PNG, JPG, JPEG, WEBP, BMP)");
        return;
      }
      const pageItems: PageItem[] = imageFiles.map((file, index) => ({
        id: `img-${Date.now()}-${index}`,
        file,
      }));
      setPages(pageItems);
      // Generate previews
      for (const item of pageItems) {
        const preview = await generateImagePreview(item.file);
        setPages((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, preview } : p))
        );
      }
    }
  };

  const loadPDFPages = async (file: File) => {
    setIsProcessing(true);
    setProgress(0);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdfDoc = await pdfLib.PDFDocument.load(arrayBuffer);
      const pageCount = pdfDoc.getPageCount();

      const pageItems: PageItem[] = [];
      for (let i = 0; i < pageCount; i++) {
        pageItems.push({
          id: `pdf-page-${i}`,
          file: file,
        });
      }
      setPages(pageItems);
      setProgress(30);

      // Generate canvas previews for each page
      await generatePDFThumbnails(pageItems, pageCount);
    } catch (error) {
      console.error("PDF Load Error:", error);
      alert(`Error loading PDF: ${error instanceof Error ? error.message : "Possible file corruption or encryption"}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const generatePDFThumbnails = async (pageItems: PageItem[], totalPages: number) => {
    // Dynamic import of pdfjs-dist
    const pdfjs = await import("pdfjs-dist");
    
    // Set worker - using unpkg for better reliability across versions
    const workerUrl = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

    const file = pageItems[0].file;
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ 
      data: arrayBuffer,
      useSystemFonts: true,
      stopAtErrors: false
    }).promise;

    const updatedPages = [...pageItems];

    for (let i = 0; i < totalPages; i++) {
      const page = await pdf.getPage(i + 1);
      const viewport = page.getViewport({ scale: 0.5 });
      
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      if (context) {
        await page.render({ canvasContext: context, viewport }).promise;
        const preview = canvas.toDataURL("image/png");
        updatedPages[i] = { ...updatedPages[i], preview };
        setPages([...updatedPages]);
      }
      setProgress(30 + (i / totalPages) * 40);
    }
  };

  const generateImagePreview = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.readAsDataURL(file);
    });
  };

  const deletePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const reorderPages = (fromIndex: number, toIndex: number) => {
    const newPages = [...pages];
    const [moved] = newPages.splice(fromIndex, 1);
    newPages.splice(toIndex, 0, moved);
    setPages(newPages);
  };

  const handleDrop = useCallback((e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const fromIndex = parseInt(e.dataTransfer.getData("text/plain"));
    if (!isNaN(fromIndex) && fromIndex !== targetIndex) {
      reorderPages(fromIndex, targetIndex);
    }
  }, [pages]);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.setData("text/plain", index.toString());
  };

  const convertPDFToImages = async () => {
    if (pages.length === 0) return;

    setIsProcessing(true);
    setProgress(0);

    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

      const file = pages[0].file;
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;

      const zip = new JSZip();
      const totalPages = pdf.numPages;

      for (let i = 0; i < totalPages; i++) {
        const page = await pdf.getPage(i + 1);
        const scale = 2;
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        if (context) {
          await page.render({ canvasContext: context, viewport }).promise;
          
          const blob = await new Promise<Blob>((resolve) => {
            canvas.toBlob(
              (b) => resolve(b!),
              outputFormat === "png" ? "image/png" : "image/jpeg",
              0.9
            );
          });

          const pageNum = i + 1;
          const filename = `page-${pageNum}.${outputFormat}`;
          zip.file(filename, blob);
        }
        setProgress(30 + (i / totalPages) * 60);
      }

      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, "converted-images.zip");
      setProgress(100);
    } catch (error) {
      console.error("Error converting PDF:", error);
      alert("Error converting PDF");
    } finally {
      setIsProcessing(false);
    }
  };

  const convertImagesToPDF = async () => {
    if (pages.length === 0) return;

    setIsProcessing(true);
    setProgress(0);

    try {
      const pdfDoc = await pdfLib.PDFDocument.create();
      const totalPages = pages.length;

      for (let i = 0; i < totalPages; i++) {
        const page = pages[i];
        const imageData = await fetch(page.preview!).then((r) => r.blob());
        const imageBytes = await imageData.arrayBuffer();

        let image;
        const isPng = page.file.type === "image/png" || page.preview?.startsWith("data:image/png");
        if (isPng) {
          image = await pdfDoc.embedPng(imageBytes);
        } else if (page.file.type === "image/jpeg" || page.file.type === "image/jpg") {
          // Native JPEG — embed directly
          image = await pdfDoc.embedJpg(imageBytes);
        } else {
          // WEBP, BMP, GIF, or any other format pdf-lib can't embed directly —
          // re-encode through canvas to JPEG first
          const jpegBytes = await reencodeToJpeg(imageData);
          image = await pdfDoc.embedJpg(jpegBytes);
        }

        const pdfPage = pdfDoc.addPage([image.width, image.height]);
        pdfPage.drawImage(image, {
          x: 0,
          y: 0,
          width: image.width,
          height: image.height,
        });

        setProgress(30 + (i / totalPages) * 60);
      }

      const pdfBytes: Uint8Array = await pdfDoc.save();
      const blob = new Blob([pdfBytes.slice(0)], { type: "application/pdf" });
      saveAs(blob, "converted-document.pdf");
      setProgress(100);
    } catch (error) {
      console.error("Error creating PDF:", error);
      alert("Error creating PDF");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConvert = () => {
    if (mode === "pdf-to-image") {
      convertPDFToImages();
    } else {
      convertImagesToPDF();
    }
  };

  return (
    <div className="max-w-4xl mx-auto animate-m3-fade">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-medium text-m3-on-surface mb-3 tracking-tight">
          PDF Architect
        </h1>
        <p className="text-lg text-m3-on-surface-variant">
          Professional PDF to Image and Image to PDF conversion
        </p>
      </div>

      {/* Mode Selector */}
      <div className="flex justify-center gap-4 mb-10">
        <button
          onClick={() => handleModeChange("pdf-to-image")}
          className={`px-8 py-3 rounded-full font-medium transition-all flex items-center gap-2 border-none cursor-pointer ${
            mode === "pdf-to-image" 
            ? "bg-m3-primary text-white shadow-md" 
            : "bg-m3-surface-variant text-m3-on-surface-variant hover:bg-m3-outline-variant"
          }`}
        >
          <FileType size={18} />
          PDF to Image
        </button>
        <button
          onClick={() => handleModeChange("image-to-pdf")}
          className={`px-8 py-3 rounded-full font-medium transition-all flex items-center gap-2 border-none cursor-pointer ${
            mode === "image-to-pdf" 
            ? "bg-m3-primary text-white shadow-md" 
            : "bg-m3-surface-variant text-m3-on-surface-variant hover:bg-m3-outline-variant"
          }`}
        >
          <FileImage size={18} />
          Image to PDF
        </button>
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
          {mode === "pdf-to-image"
            ? "Select a PDF to extract images"
            : "Select images to build a PDF"}
        </p>
        <p className="text-m3-on-surface-variant">
          {mode === "pdf-to-image"
            ? "or drag and drop your file here"
            : "PNG, JPG, WEBP, and more"}
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept={mode === "pdf-to-image" ? ".pdf" : "image/*"}
          multiple={mode === "image-to-pdf"}
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {/* Output Format Selector (PDF to Image only) */}
      {mode === "pdf-to-image" && pages.length > 0 && (
        <div className="mb-8 flex items-center gap-6 justify-center bg-white p-4 rounded-3xl border border-m3-outline-variant shadow-sm w-fit mx-auto">
          <span className="text-m3-on-surface-variant font-medium">Export as:</span>
          <div className="flex gap-2">
            {["png", "jpg"].map((format) => (
              <button
                key={format}
                onClick={() => setOutputFormat(format as "png" | "jpg")}
                className={`px-5 py-2 rounded-full text-sm font-medium transition-all border-none cursor-pointer ${
                  outputFormat === format 
                  ? "bg-m3-secondary text-white" 
                  : "bg-m3-surface-variant text-m3-on-surface-variant"
                }`}
              >
                {format.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Progress Bar */}
      {isProcessing && (
        <div className="mb-10 max-w-md mx-auto">
          <div className="progress-bar mb-3">
            <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-center text-m3-on-surface-variant text-sm font-medium">
            Generating... {Math.round(progress)}%
          </p>
        </div>
      )}

      {/* Page Thumbnails */}
      {pages.length > 0 && (
        <div className="mb-10">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl font-medium text-m3-on-surface">
              {mode === "pdf-to-image" ? `Items for extraction (${pages.length})` : `Images for compilation (${pages.length})`}
            </h3>
            <p className="text-sm text-m3-on-surface-variant bg-m3-surface-variant px-4 py-1.5 rounded-full">
              Drag tiles to reorder
            </p>
          </div>
          <div className="thumbnail-grid">
            {pages.map((page, index) => (
              <div
                key={page.id}
                className="thumbnail-item m3-card-elevated"
                draggable
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, index)}
              >
                {page.preview ? (
                  <img src={page.preview} alt={`Page ${index + 1}`} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-m3-surface-variant">
                    <Loader2 className="animate-spin text-m3-on-surface-variant" size={32} />
                  </div>
                )}
                <div className="absolute bottom-2 left-2 bg-black/60 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                  {index + 1}
                </div>
                <button
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-m3-error text-white border-none cursor-pointer flex items-center justify-center shadow-md hover:scale-110 opacity-0 group-hover:opacity-100 transition-all sm:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    deletePage(page.id);
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Convert Button */}
      {pages.length > 0 && !isProcessing && (
        <div className="text-center mt-6">
          <button
            className="m3-btn m3-btn-primary h-14 px-12 text-lg shadow-lg hover:shadow-xl active:scale-95 transition-all"
            onClick={handleConvert}
          >
            <Download size={22} />
            Finalize and Download
          </button>
        </div>
      )}
    </div>
  );
}
