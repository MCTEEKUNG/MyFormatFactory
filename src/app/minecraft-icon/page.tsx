"use client";

import { useState, useRef } from "react";
import { Upload, Download, Image, Check, X } from "lucide-react";
import { saveAs } from "file-saver";

export default function MinecraftIconPage() {
  const [image, setImage] = useState<{
    preview: string;
    file: File;
  } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      setImage({
        preview: e.target?.result as string,
        file,
      });
      setIsDone(false);
    };
    reader.readAsDataURL(file);
  };

  const generateIcon = async () => {
    if (!image) return;

    setIsProcessing(true);

    try {
      const img = new window.Image();
      img.src = image.preview;

      await new Promise((resolve) => {
        img.onload = resolve;
      });

      // Create 64x64 canvas
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d")!;

      // Enable image smoothing for better quality
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // Draw image scaled to 64x64
      ctx.drawImage(img, 0, 0, 64, 64);

      // Convert to blob
      const blob = await new Promise<Blob>((resolve) => {
        canvas.toBlob((b) => resolve(b!), "image/png");
      });

      // Download as server-icon.png
      saveAs(blob, "server-icon.png");
      setIsDone(true);
    } catch (error) {
      console.error("Error generating icon:", error);
      alert("Error generating icon");
    } finally {
      setIsProcessing(false);
    }
  };

  const reset = () => {
    setImage(null);
    setIsDone(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="max-w-2xl mx-auto animate-m3-fade">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-medium text-m3-on-surface mb-3 tracking-tight">
          Minecraft Icon Maker
        </h1>
        <p className="text-lg text-m3-on-surface-variant">
          Craft perfect 64×64 PNG icons for your server
        </p>
      </div>

      {!image ? (
        <div
          className="m3-drop-zone transition-all group"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith("image/")) {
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
            Drop your image here
          </p>
          <p className="text-m3-on-surface-variant">
            Accepts any format and automatically resizes
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>
      ) : (
        <div className="m3-card relative">
          <button 
            onClick={reset}
            className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center bg-m3-surface-variant text-m3-on-surface-variant hover:bg-m3-outline-variant transition-colors border-none cursor-pointer"
            title="Choose different image"
          >
            <X size={18} />
          </button>

          <div className="flex flex-col md:flex-row items-center justify-center gap-12 py-8 border-b border-m3-outline-variant mb-8">
            {/* Original Image */}
            <div className="text-center">
              <p className="text-xs font-bold text-m3-on-surface-variant mb-4 uppercase tracking-wider">
                Original
              </p>
              <div className="w-32 h-32 rounded-2xl overflow-hidden border-2 border-m3-outline-variant shadow-sm">
                <img
                  src={image.preview}
                  alt="Original"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Transform Indicator */}
            <div className="bg-m3-primary-container w-12 h-12 rounded-full flex items-center justify-center shadow-inner">
              <Image size={24} className="text-m3-on-primary-container" />
            </div>

            {/* Generated Icon */}
            <div className="text-center">
              <p className="text-xs font-bold text-m3-on-surface-variant mb-4 uppercase tracking-wider">
                64px PNG
              </p>
              <div className="w-20 h-20 rounded-lg overflow-hidden border-2 border-m3-on-surface shadow-md bg-black p-1">
                <img
                  src={image.preview}
                  alt="Preview"
                  className="w-full h-full object-cover rounded-sm"
                />
              </div>
            </div>
          </div>

          {/* Details Box */}
          <div className="grid grid-cols-3 gap-4 mb-8">
             {[
               { label: 'FILENAME', val: 'server-icon.png' },
               { label: 'DIMENSIONS', val: '64 × 64px' },
               { label: 'ENCODING', val: 'Lossless PNG' }
             ].map(stat => (
               <div key={stat.label} className="bg-m3-surface-variant p-4 rounded-2xl text-center">
                 <p className="text-[10px] font-bold text-m3-on-surface-variant uppercase mb-1">{stat.label}</p>
                 <p className="text-sm font-medium text-m3-on-surface leading-tight">{stat.val}</p>
               </div>
             ))}
          </div>

          <div className="text-center">
            <button
              className="m3-btn m3-btn-primary h-14 px-12 text-lg shadow-lg hover:shadow-xl active:scale-95 transition-all w-full md:w-auto"
              onClick={generateIcon}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <>Processing...</>
              ) : isDone ? (
                <>
                  <Check size={22} />
                  Icon Secured!
                </>
              ) : (
                <>
                  <Download size={22} />
                  Export Minecraft Icon
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
