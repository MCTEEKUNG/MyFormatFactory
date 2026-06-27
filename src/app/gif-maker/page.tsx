"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Upload, X, Download, Images, Check, GripVertical, AlertCircle } from "lucide-react";
import { saveAs } from "file-saver";

interface Frame {
  id: string;
  file: File;
  preview: string;
  duration: number;
}

export default function GifMakerPage() {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [frameDuration, setFrameDuration] = useState(200);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);

  // Terminate any running worker on unmount to prevent leaks
  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const imageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      alert("Please select image files");
      return;
    }

    const newFrames: Frame[] = imageFiles.map((file, index) => ({
      id: `frame-${Date.now()}-${index}`,
      file,
      preview: "",
      duration: frameDuration,
    }));

    // Generate previews
    for (let i = 0; i < newFrames.length; i++) {
      const preview = await generatePreview(newFrames[i].file);
      newFrames[i].preview = preview;
    }

    setFrames((prev) => [...prev, ...newFrames]);
    setIsDone(false);
  };

  const generatePreview = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.readAsDataURL(file);
    });
  };

  const deleteFrame = (id: string) => {
    setFrames((prev) => prev.filter((f) => f.id !== id));
  };

  const updateFrameDuration = (id: string, duration: number) => {
    setFrames((prev) =>
      prev.map((f) => (f.id === id ? { ...f, duration } : f))
    );
  };

  // Drag and drop handlers
  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDragOverIndex(index);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDrop = useCallback((targetIndex: number) => {
    if (draggedIndex === null || draggedIndex === targetIndex) return;

    const newFrames = [...frames];
    const [movedFrame] = newFrames.splice(draggedIndex, 1);
    newFrames.splice(targetIndex, 0, movedFrame);
    setFrames(newFrames);
    setDraggedIndex(null);
    setDragOverIndex(null);
  }, [draggedIndex, frames]);

  const createGif = async () => {
    if (frames.length === 0) return;

    setIsProcessing(true);
    setProgress(0);
    setIsDone(false);
    setError(null);

    try {
      // Load all images
      const images: HTMLImageElement[] = [];
      
      for (let i = 0; i < frames.length; i++) {
        const img = new Image();
        img.src = frames[i].preview;
        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
        });
        images.push(img);
        setProgress(10 + (i / frames.length) * 30);
      }

      // Set canvas size to first image
      const canvas = document.createElement("canvas");
      const maxWidth = 600;
      const scale = maxWidth / images[0].width;
      canvas.width = maxWidth;
      canvas.height = images[0].height * scale;
      const ctx = canvas.getContext("2d")!;

      // Create Worker
      const worker = new Worker(new URL('./gif.worker.ts', import.meta.url));
      
      // Prepare data for worker
      const frameData = [];
      for (let i = 0; i < images.length; i++) {
        ctx.drawImage(images[i], 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        frameData.push({
          data: imageData.data,
          delay: frames[i].duration
        });
      }

      worker.postMessage({
        frames: frameData,
        width: canvas.width,
        height: canvas.height
      });

      workerRef.current = worker;

      worker.onmessage = (e) => {
        if (e.data.type === 'progress') {
          setProgress(e.data.value);
        } else if (e.data.type === 'done') {
          const blob = new Blob([e.data.data], { type: "image/gif" });
          saveAs(blob, "animated.gif");
          setProgress(100);
          setIsDone(true);
          setIsProcessing(false);
          worker.terminate();
          workerRef.current = null;
        } else if (e.data.type === 'error') {
          // Don't throw inside an async callback — it's unhandled and leaks the worker
          setError(e.data.message || "Error creating GIF");
          setIsProcessing(false);
          worker.terminate();
          workerRef.current = null;
        }
      };

      // Catch low-level worker crashes so they don't silently leak
      worker.onerror = (e) => {
        setError(e.message ?? "Worker error");
        setIsProcessing(false);
        worker.terminate();
        workerRef.current = null;
      };
    } catch (error) {
      console.error("Error creating GIF:", error);
      setError("Error creating GIF");
      setIsProcessing(false);
      // Note: isProcessing is cleared here (not in finally) so the worker's
      // async messages can control it after postMessage returns
    }
  };

  const clearAll = () => {
    setFrames([]);
    setIsDone(false);
    setError(null);
    setProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="max-w-4xl mx-auto animate-m3-fade">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-medium text-m3-on-surface mb-3 tracking-tight">
          GIF Studio
        </h1>
        <p className="text-lg text-m3-on-surface-variant">
          Create high-quality animated GIFs from your images
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-8 flex items-center gap-3 text-red-700 animate-m3-fade">
          <AlertCircle size={20} />
          <span className="text-sm font-medium">{error}</span>
        </div>
      )}

      {/* Add Images / Drop Zone */}
      {frames.length === 0 && (
        <div
          className="m3-drop-zone mb-10 group"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = e.dataTransfer.files;
            if (files.length > 0) {
              const dt = new DataTransfer();
              Array.from(files).forEach((f) => {
                if (f.type.startsWith("image/")) dt.items.add(f);
              });
              if (fileInputRef.current && dt.files.length > 0) {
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
            Drop images to create a GIF
          </p>
          <p className="text-m3-on-surface-variant">
            Select multiple frames for your animation
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>
      )}

      {/* Frame Duration Settings Card */}
      {frames.length > 0 && (
        <div className="m3-card mb-8">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-6">
            <div className="flex items-center gap-6 w-full sm:w-auto">
              <label className="text-m3-on-surface-variant font-medium whitespace-nowrap">
                Default Delay:
              </label>
              <input
                type="range"
                min="50"
                max="1000"
                step="50"
                value={frameDuration}
                onChange={(e) => {
                  const value = parseInt(e.target.value);
                  setFrameDuration(value);
                  setFrames((prev) =>
                    prev.map((f) => ({ ...f, duration: value }))
                  );
                }}
                className="accent-m3-primary h-2 bg-m3-surface-variant rounded-lg appearance-none cursor-pointer flex-1 sm:w-40"
              />
              <span className="text-m3-on-surface font-medium bg-m3-secondary-container px-3 py-1 rounded-full text-sm">
                {frameDuration}ms
              </span>
            </div>
            <div className="flex gap-3 w-full sm:w-auto justify-end">
              <button
                className="m3-btn m3-btn-outline"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                Add Frames
              </button>
              <button
                className="m3-btn m3-btn-outline border-m3-error text-m3-error hover:bg-red-50"
                onClick={clearAll}
              >
                <X size={16} />
                Clear All
              </button>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>
      )}

      {/* Frame Sequence */}
      {frames.length > 0 && (
        <div className="mb-10">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl font-medium text-m3-on-surface flex items-center gap-3">
              <Images size={20} className="text-m3-primary" />
              Animation Sequence ({frames.length})
            </h3>
            <p className="text-sm text-m3-on-surface-variant bg-m3-surface-variant px-4 py-1.5 rounded-full">
              Reorder or set timing per frame
            </p>
          </div>
          
          <div className="thumbnail-grid">
            {frames.map((frame, index) => (
              <div
                key={frame.id}
                draggable
                onDragStart={() => handleDragStart(index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragEnd={handleDragEnd}
                onDrop={() => handleDrop(index)}
                className={`thumbnail-item m3-card-elevated group cursor-grab active:cursor-grabbing ${
                  dragOverIndex === index ? 'ring-2 ring-m3-primary' : ''
                } ${draggedIndex === index ? 'opacity-40' : 'opacity-100'}`}
              >
                <div className="relative aspect-square">
                  <img
                    src={frame.preview}
                    alt={`Frame ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-2 left-2 bg-black/60 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                    {index + 1}
                  </div>
                  <button
                    onClick={() => deleteFrame(frame.id)}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-m3-error text-white border-none cursor-pointer flex items-center justify-center shadow-md hover:scale-110 opacity-0 group-hover:opacity-100 transition-all sm:opacity-100"
                  >
                    <X size={14} />
                  </button>
                  <div className="absolute top-2 left-2 w-7 h-7 rounded-md bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all sm:opacity-100">
                    <GripVertical size={14} />
                  </div>
                </div>
                {/* Duration Input Tooltip style */}
                <div className="p-3 flex items-center gap-2 border-t border-m3-outline-variant bg-m3-surface">
                  <input
                    type="number"
                    value={frame.duration}
                    onChange={(e) => updateFrameDuration(frame.id, parseInt(e.target.value) || 200)}
                    className="w-full bg-transparent border-none text-xs font-medium text-m3-on-surface focus:ring-0 text-center"
                  />
                  <span className="text-[10px] text-m3-on-surface-variant font-bold">MS</span>
                </div>
              </div>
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
            Stitching animation... {Math.round(progress)}%
          </p>
        </div>
      )}

      {/* Action Button */}
      {frames.length > 0 && !isProcessing && (
        <div className="text-center mt-6">
          <button
            className={`m3-btn m3-btn-primary h-14 px-12 text-lg shadow-lg hover:shadow-xl active:scale-95 transition-all ${
              isDone ? 'bg-m3-secondary' : ''
            }`}
            onClick={createGif}
          >
            {isDone ? (
              <>
                <Check size={22} />
                Animation Generated!
              </>
            ) : (
              <>
                <Download size={22} />
                Generate GIF
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
