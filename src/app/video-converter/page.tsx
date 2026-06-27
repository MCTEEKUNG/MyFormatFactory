"use client";

import { useState, useRef, useEffect } from "react";
import { Upload, Download, X, AlertCircle, Check } from "lucide-react";
import { saveAs } from "file-saver";

type InputFormat = "mov" | "mp4";
type OutputFormat = "mp4" | "mov" | "gif";

export default function VideoConverterPage() {
  const [video, setVideo] = useState<{
    preview: string;
    file: File;
    duration: number;
  } | null>(null);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("mp4");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoUrlRef = useRef<string | null>(null);
  const workerRef = useRef<Worker | null>(null);

  // Revoke the current blob URL and terminate any running worker on unmount
  useEffect(() => {
    return () => {
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
      }
      workerRef.current?.terminate();
    };
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ["video/quicktime", "video/mp4"];
    if (!validTypes.includes(file.type)) {
      setError("Please select a .mov or .mp4 file");
      return;
    }

    setError(null);
    setIsDone(false);

    // Revoke any previous blob URL before creating a new one
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    videoUrlRef.current = url;
    const videoEl = document.createElement("video");
    videoEl.src = url;

    videoEl.onloadedmetadata = () => {
      setVideo({
        preview: url,
        file,
        duration: videoEl.duration,
      });
    };

    videoEl.onerror = () => {
      setError("Error loading video file");
    };
  };

  const convertVideo = async () => {
    if (!video) return;

    setIsProcessing(true);
    setProgress(0);
    setError(null);

    try {
      if (outputFormat === "gif") {
        await convertToGif();
      } else {
        await convertWithFFmpeg();
      }
      setIsDone(true);
    } catch (err) {
      console.error("Conversion error:", err);
      setError("Error converting video");
    } finally {
      setIsProcessing(false);
    }
  };

  const convertToGif = async () => {
    if (!videoRef.current || !video) return;

    const videoEl = videoRef.current;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;

    // Set canvas size (smaller for GIF)
    const maxWidth = 480;
    const scale = maxWidth / videoEl.videoWidth;
    canvas.width = maxWidth;
    canvas.height = videoEl.videoHeight * scale;

    // We'll sample frames from the video
    const frames: ImageData[] = [];
    const fps = 10;
    const duration = Math.min(video.duration, 10); // Max 10 seconds for GIF
    const totalFrames = Math.floor(duration * fps);
    const frameDelay = 1000 / fps;

    // Capture frames.
    // Assign onseeked BEFORE setting currentTime to avoid missing a seek event
    // that resolves synchronously. Skip the seek if we're already at the target
    // (re-assigning currentTime to its current value doesn't fire 'seeked').
    for (let i = 0; i < totalFrames; i++) {
      const targetTime = i / fps;
      if (videoEl.currentTime !== targetTime) {
        await new Promise<void>((resolve) => {
          videoEl.onseeked = () => resolve();
          videoEl.currentTime = targetTime;
        });
      }
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      frames.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      setProgress((i / totalFrames) * 70);
    }

    if (frames.length === 0) {
      throw new Error("No frames captured — the video may be too short to convert to GIF");
    }

    setProgress(70);

    // Create GIF using gifenc
    const { GIFEncoder, quantize, applyPalette } = await import("gifenc");

    const gif = GIFEncoder();
    const palette = quantize(frames[0].data, 256);
    
    for (let i = 0; i < frames.length; i++) {
      const index = applyPalette(frames[i].data, palette);
      gif.writeFrame(index, canvas.width, canvas.height, {
        delay: frameDelay,
        palette,
      });
      setProgress(70 + (i / frames.length) * 30);
    }

    gif.finish();
    const gifBytes = gif.bytes();
    const blob = new Blob([new Uint8Array(gifBytes)], { type: "image/gif" });
    saveAs(blob, "converted-video.gif");
  };

  const convertWithFFmpeg = async () => {
    if (!video) return;

    return new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('./video.worker.ts', import.meta.url));
      workerRef.current = worker;

      // Pass the local FFmpeg base URL so the worker loads WASM from bundled files
      const ffmpegBaseURL = `${window.location.origin}/ffmpeg`;
      worker.postMessage({
        action: 'convert',
        file: video.file,
        outputFormat: outputFormat,
        ffmpegBaseURL,
      });

      worker.onmessage = (e) => {
        if (e.data.type === 'done') {
          const blob = new Blob([e.data.data], { type: `video/${outputFormat}` });
          const newName = video.file.name.replace(/\.[^/.]+$/, "") + "." + outputFormat;
          saveAs(blob, newName);
          setProgress(100);
          worker.terminate();
          workerRef.current = null;
          resolve();
        } else if (e.data.type === 'error') {
          worker.terminate();
          workerRef.current = null;
          reject(new Error(e.data.message));
        }
      };

      // Catch low-level worker crashes (e.g. WASM OOM) so they don't silently leak
      worker.onerror = (e) => {
        worker.terminate();
        workerRef.current = null;
        reject(new Error(e.message ?? 'Worker error'));
      };
    });
  };

  const reset = () => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideo(null);
    setIsDone(false);
    setError(null);
    setProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="max-w-3xl mx-auto animate-m3-fade">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-medium text-m3-on-surface mb-3 tracking-tight">
          Video Forge
        </h1>
        <p className="text-lg text-m3-on-surface-variant">
          Convert and optimize your video content effortlessly
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-8 flex items-center gap-3 text-red-700 animate-m3-fade">
          <AlertCircle size={20} />
          <span className="text-sm font-medium">{error}</span>
        </div>
      )}

      {!video ? (
        <div
          className="m3-drop-zone transition-all group"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith("video/")) {
              const dt = new DataTransfer();
              dt.items.add(file);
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
            Drop your video here
          </p>
          <p className="text-m3-on-surface-variant">
            Accepts .MOV and .MP4 files
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mov,.mp4,video/quicktime,video/mp4"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>
      ) : (
        <div className="m3-card shadow-md">
          <video
            ref={videoRef}
            src={video.preview}
            className="hidden"
            crossOrigin="anonymous"
          />

          {/* Video Preview with Overlay style */}
          <div className="bg-black rounded-[20px] overflow-hidden mb-8 aspect-video flex items-center justify-center shadow-inner relative group">
            <video
              src={video.preview}
              controls
              className="max-w-full max-h-full"
            />
            <div className="absolute top-4 right-4 flex gap-2">
               <button 
                 onClick={reset}
                 className="w-10 h-10 rounded-full bg-white/20 backdrop-blur-md text-white border-none cursor-pointer flex items-center justify-center hover:bg-white/40 transition-all opacity-0 group-hover:opacity-100"
               >
                 <X size={18} />
               </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8 px-2">
            <div>
              <p className="text-xs font-bold text-m3-on-surface-variant mb-1 uppercase tracking-wider">Source Content</p>
              <p className="text-lg font-medium text-m3-on-surface truncate max-w-[200px] md:max-w-md">
                {video.file.name}
              </p>
              <p className="text-sm text-m3-on-surface-variant bg-m3-surface-variant px-3 py-1 rounded-full w-fit mt-2 font-medium">
                {Math.floor(video.duration / 60)}:{Math.floor(video.duration % 60).toString().padStart(2, '0')} duration
              </p>
            </div>

            <div className="flex flex-col items-end gap-2 w-full md:w-auto">
              <p className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">Target Format</p>
              <div className="flex gap-2">
                {["mp4", "mov", "gif"].map(fmt => (
                   <button
                    key={fmt}
                    onClick={() => setOutputFormat(fmt as OutputFormat)}
                    className={`px-6 py-2 rounded-full text-sm font-medium transition-all border-none cursor-pointer ${
                      outputFormat === fmt 
                      ? "bg-m3-primary text-white shadow-sm" 
                      : "bg-m3-surface-variant text-m3-on-surface-variant"
                    }`}
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Warning Banner */}
          {outputFormat !== "gif" && (
            <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 mb-8 flex items-start gap-3 text-amber-800 text-sm leading-relaxed">
              <AlertCircle size={20} className="flex-shrink-0 mt-0.5" />
              <p>
                <strong>Encoder Note:</strong> Browser-based re-encoding is limited for high-res video. 
                GIF conversion works fully, while video formats will be exported as direct high-quality containers.
              </p>
            </div>
          )}

          {/* Progress Bar */}
          {isProcessing && (
            <div className="mb-8 max-w-sm mx-auto">
              <div className="progress-bar mb-2">
                <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-center text-m3-on-surface-variant text-xs font-medium">
                Optimizing stream... {Math.round(progress)}%
              </p>
            </div>
          )}

          {/* Global Actions */}
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button className="m3-btn m3-btn-outline h-14 px-8" onClick={reset}>
              Choose Another File
            </button>
            <button
              className="m3-btn m3-btn-primary h-14 px-12 text-lg shadow-lg hover:shadow-xl active:scale-95 transition-all flex-1 sm:flex-none"
              onClick={convertVideo}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <>Enforcing parameters...</>
              ) : isDone ? (
                <>
                  <Check size={22} className="mr-2" />
                  Files Transferred
                </>
              ) : (
                <>
                  <Download size={22} className="mr-2" />
                  Process & Export
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
