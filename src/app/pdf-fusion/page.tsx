"use client";

import { useState, useCallback, useRef } from "react";
import { Upload, X, FileText, FileType, Save, Loader2, Plus, GripVertical } from "lucide-react";
import * as pdfLib from "pdf-lib";
import { saveAs } from "file-saver";
import * as docxPreview from "docx-preview";
import html2canvas from "html2canvas";

interface FileItem {
  id: string;
  file: File;
  type: "pdf" | "docx";
  preview?: string;
  status: "idle" | "processing" | "completed" | "error";
}

export default function PDFFusionPage() {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hiddenRenderRef = useRef<HTMLDivElement>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    const newItems: FileItem[] = selectedFiles.map((file, index) => {
      const type = file.name.toLowerCase().endsWith(".docx") ? "docx" : "pdf";
      return {
        id: `file-${Date.now()}-${index}`,
        file,
        type: type as "pdf" | "docx",
        status: "idle",
      };
    });

    setFiles((prev) => [...prev, ...newItems]);
    
    // Set status to idle (previews are just icons for speed)
    setFiles((prev) => 
      prev.map(f => ({ ...f, preview: f.type === 'docx' ? 'docx-icon' : 'pdf-icon' }))
    );
    
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const deleteFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const moveFile = (dragIndex: number, hoverIndex: number) => {
    const newFiles = [...files];
    const draggedItem = newFiles[dragIndex];
    newFiles.splice(dragIndex, 1);
    newFiles.splice(hoverIndex, 0, draggedItem);
    setFiles(newFiles);
  };

  const mergeFiles = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setProgress(0);

    try {
      const mergedPdf = await pdfLib.PDFDocument.create();
      const totalSteps = files.length;
      
      for (let i = 0; i < files.length; i++) {
        const item = files[i];
        
        if (item.type === "pdf") {
          const pdfBytes = await item.file.arrayBuffer();
          const pdfDoc = await pdfLib.PDFDocument.load(pdfBytes);
          const pages = await mergedPdf.copyPages(pdfDoc, pdfDoc.getPageIndices());
          pages.forEach((page) => mergedPdf.addPage(page));
        } else {
          // Convert DOCX to PDF page(s) using High-Fidelity Rendering
          const arrayBuffer = await item.file.arrayBuffer();
          
          if (hiddenRenderRef.current) {
            hiddenRenderRef.current.innerHTML = "";
            // docx-preview rendering
            await docxPreview.renderAsync(arrayBuffer, hiddenRenderRef.current, undefined, {
              ignoreLastRenderedPageBreak: false,
            });

            // Let it settle for a moment for images
            await new Promise(r => setTimeout(r, 800));
            
            // Capture as Image - Optimized for Size vs Quality
            // We use a decent scale but JPEG compression to keep it compact
            const canvas = await html2canvas(hiddenRenderRef.current, {
              scale: 1.5, // 1.5 is the "sweet spot" for size/clarity
              useCORS: true,
              logging: false,
              backgroundColor: "#ffffff",
            });
            
            // USE JPEG with 0.75 compression for significant size optimization
            const imgData = canvas.toDataURL("image/jpeg", 0.75);
            const imgBytes = await fetch(imgData).then(res => res.arrayBuffer());
            const embeddedImg = await mergedPdf.embedJpg(imgBytes);
            
            // PDF page sizing (A4 roughly)
            const pageWidth = embeddedImg.width / 1.5;
            const pageHeight = embeddedImg.height / 1.5;
            
            const page = mergedPdf.addPage([pageWidth, pageHeight]);
            page.drawImage(embeddedImg, {
              x: 0,
              y: 0,
              width: pageWidth,
              height: pageHeight,
            });
            
            hiddenRenderRef.current.innerHTML = "";
          }
        }
        
        setProgress(((i + 1) / totalSteps) * 100);
      }

      const mergedPdfBytes = await mergedPdf.save();
      const blob = new Blob([mergedPdfBytes as any], { type: "application/pdf" });
      saveAs(blob, "fused-document.pdf");
      
    } catch (error) {
      console.error("Merge Error:", error);
      alert("An error occurred during merging. Please ensure files are not corrupted.");
    } finally {
      setIsProcessing(false);
      setProgress(100);
    }
  };

  return (
    <div className="max-w-4xl mx-auto animate-m3-fade">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-medium text-m3-on-surface mb-3 tracking-tight">
          PDF Fusion
        </h1>
        <p className="text-lg text-m3-on-surface-variant">
          Merge DOCX and PDF files into a single master document
        </p>
      </div>

      {/* Hidden container for high-fidelity rendering */}
      <div 
        ref={hiddenRenderRef} 
        className="fixed top-[-10000px] left-[-10000px] bg-white pointer-events-none w-[816px] min-h-[1056px] p-0 overflow-visible"
        style={{ width: '816px', backgroundColor: 'white' }}
      />

      {/* File Input */}
      <div
        className="m3-drop-zone mb-8 group"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const droppedFiles = Array.from(e.dataTransfer.files);
          const validFiles = droppedFiles.filter(f => 
            f.name.toLowerCase().endsWith(".pdf") || f.name.toLowerCase().endsWith(".docx")
          );
          if (validFiles.length > 0) {
            const dt = new DataTransfer();
            validFiles.forEach((f) => dt.items.add(f));
            if (fileInputRef.current) {
               fileInputRef.current.files = dt.files;
               const event = new Event("change", { bubbles: true });
               fileInputRef.current.dispatchEvent(event);
            }
          }
        }}
      >
        <div className="w-16 h-16 rounded-full bg-m3-primary-container flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
          <Plus size={32} className="text-m3-on-primary-container" />
        </div>
        <p className="text-2xl font-medium text-m3-on-surface mb-3">
          Drop PDF or DOCX files here
        </p>
        <p className="text-m3-on-surface-variant">
          Click to browse or drag and drop to start fusing
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx"
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {/* Progress Bar */}
      {isProcessing && (
        <div className="mb-10 max-w-md mx-auto">
          <div className="progress-bar mb-3">
            <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-center text-m3-on-surface-variant text-sm font-medium">
            Fusing documents... {Math.round(progress)}%
          </p>
        </div>
      )}

      {/* File List */}
      {files.length > 0 && (
        <div className="mb-10 space-y-3">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-xl font-medium text-m3-on-surface">
              Document Queue ({files.length})
            </h3>
            <span className="text-xs text-m3-on-surface-variant bg-m3-surface-variant px-3 py-1 rounded-full">
              The order below will be the order in the final PDF
            </span>
          </div>
          
          <div className="space-y-2">
            {files.map((item, index) => (
              <div 
                key={item.id}
                className="flex items-center gap-4 bg-white p-4 rounded-2xl border border-m3-outline-variant hover:shadow-sm transition-shadow group"
              >
                <div className="cursor-grab active:cursor-grabbing text-m3-outline">
                  <GripVertical size={20} />
                </div>
                
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${item.type === 'pdf' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                  {item.type === 'pdf' ? <FileType size={24} /> : <FileText size={24} />}
                </div>
                
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-m3-on-surface truncate">
                    {item.file.name}
                  </p>
                  <p className="text-xs text-m3-on-surface-variant">
                    {(item.file.size / 1024 / 1024).toFixed(2)} MB • {item.type.toUpperCase()}
                  </p>
                </div>

                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                   <button
                    onClick={() => index > 0 && moveFile(index, index - 1)}
                    disabled={index === 0}
                    className="p-2 rounded-full hover:bg-m3-surface-variant text-m3-on-surface-variant disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => index < files.length - 1 && moveFile(index, index + 1)}
                    disabled={index === files.length - 1}
                    className="p-2 rounded-full hover:bg-m3-surface-variant text-m3-on-surface-variant disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    onClick={() => deleteFile(item.id)}
                    className="p-2 rounded-full hover:bg-m3-error/10 text-m3-error"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      {files.length > 0 && !isProcessing && (
        <div className="flex flex-col items-center gap-4 mt-8">
          <button
            className="m3-btn m3-btn-primary h-14 px-12 text-lg shadow-lg hover:shadow-xl active:scale-95 transition-all"
            onClick={mergeFiles}
          >
            <Save size={22} />
            Fuse into PDF
          </button>
          <button 
            className="text-sm text-m3-on-surface-variant hover:text-m3-primary transition-colors"
            onClick={() => setFiles([])}
          >
            Clear all
          </button>
        </div>
      )}

      {files.length === 0 && !isProcessing && (
         <div className="mt-12 text-center text-m3-on-surface-variant">
            <p>Combine multiple reports, resumes, or documents instantly.</p>
            <div className="flex justify-center gap-8 mt-6 opacity-30">
               <div className="flex flex-col items-center gap-2">
                  <FileText size={48} />
                  <span className="text-xs font-bold font-mono">DOCX</span>
               </div>
               <div className="flex flex-col items-center justify-center">
                  <Plus size={24} />
               </div>
               <div className="flex flex-col items-center gap-2">
                  <FileType size={48} />
                  <span className="text-xs font-bold font-mono">PDF</span>
               </div>
            </div>
         </div>
      )}
    </div>
  );
}
