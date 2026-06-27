# Active Context: File Converter Web Application

## Current State

**Project Status**: ✅ Complete - Full-featured file converter application

## Recently Completed

- [x] Base Next.js 16 setup with App Router
- [x] TypeScript configuration with strict mode
- [x] Tailwind CSS 4 integration
- [x] ESLint configuration
- [x] Memory bank documentation
- [x] Recipe system for common features
- [x] **File Converter Application** - All core features implemented:
  - [x] PDF ↔ Image Converter with page sorting (drag-and-drop reordering)
  - [x] Minecraft Server Icon Generator (64×64 PNG auto-resize)
  - [x] Video Format Converter (MP4, MOV, GIF support)
  - [x] GIF Maker from images (with frame duration control)
  - [x] **PDF Fusion** - Merge DOCX and PDF files into a single master document
  - [x] Drag-and-drop file import
  - [x] Thumbnail preview for images and PDF pages
  - [x] Progress indicators during conversion

## Current Structure

| File/Directory | Purpose | Status |
|----------------|---------|--------|
| `src/app/page.tsx` | Home page with tool navigation | ✅ Complete |
| `src/app/layout.tsx` | Root layout with header/nav | ✅ Complete |
| `src/app/globals.css` | Global styles + design system | ✅ Complete |
| `src/app/pdf-converter/page.tsx` | PDF ↔ Image converter | ✅ Complete |
| `src/app/pdf-fusion/page.tsx` | Merge DOCX and PDF documents | ✅ Complete |
| `src/app/minecraft-icon/page.tsx` | Minecraft icon generator | ✅ Complete |
| `src/app/video-converter/page.tsx` | Video format converter | ✅ Complete |
| `src/app/gif-maker/page.tsx` | GIF maker from images | ✅ Complete |
| `src/types/gifenc.d.ts` | Type declarations for gifenc | ✅ Complete |

## Technology Stack

| Technology | Version | Purpose |
|------------|---------|---------|
| Next.js | 16.x | React framework with App Router |
| React | 19.x | UI library |
| TypeScript | 5.9.x | Type-safe JavaScript |
| Tailwind CSS | 4.x | Utility-first CSS |
| pdf-lib | 1.17.x | PDF creation/manipulation |
| pdfjs-dist | 4.x | PDF to image rendering |
| docx-preview | 0.3.x | High-fidelity DOCX rendering |
| html2canvas | 1.4.x | HTML to Image for PDF rendering |
| gifenc | 1.0.x | GIF creation |
| @dnd-kit | 10.x | Drag and drop functionality |
| jszip | 3.x | ZIP file creation for batch downloads |
| file-saver | 2.x | File download handling |
| lucide-react | 0.468.x | Icons |

## Key Features Implemented

### 1. PDF Fusion
- Merge .docx and .pdf files into a single PDF output
- High-fidelity layout preservation via `docx-preview`
- File size optimization using JPEG 0.75 compression for embedded pages
- File reordering via priority movement buttons
- Clean, Material 3 document management UI

### 2. PDF ↔ Image Converter
- PDF → Image: Converts PDF pages to PNG/JPG images (downloads as ZIP)
- Image → PDF: Combines images into a single PDF document
- Page sorting: Drag-and-drop thumbnails to reorder pages
- Page deletion: Remove unwanted pages before conversion

### 3. Minecraft Server Icon Generator
- Accepts any image format and resolution
- Auto-resizes to 64×64 pixels
- Downloads as server-icon.png (ready for Minecraft)

### 4. Video Format Converter
- Input: .mov, .mp4
- Output: .mp4, .mov, .gif
- GIF conversion works fully in browser using canvas frame extraction

### 5. GIF Maker
- Import multiple images as frames
- Drag-and-drop frame reordering
- Individual frame duration setting (50-2000ms)
- Creates optimized animated GIFs

## User Experience

- Clean, modern interface with consistent design
- Drag-and-drop file importing
- Thumbnail previews for all content
- Progress indicators during conversion
- Simple workflow: Import → Arrange → Convert → Download

## Development Commands

```bash
bun install        # Install dependencies
bun run dev        # Start dev server (http://localhost:3000)
bun run build      # Production build
bun run lint       # Run ESLint
bun run typecheck  # Run TypeScript type checking
```

## Session History

| Date | Changes |
|------|---------|
| Initial | Template created with base setup |
| Mar 25 | **Added PDF Fusion feature** - Merges DOCX and PDF files. Integrated mammoth and html2canvas for client-side processing. |
| Current | File Converter Application - Now with 6 core features for document, image, and video processing. |
