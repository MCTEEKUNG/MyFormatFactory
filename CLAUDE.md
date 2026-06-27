# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Web development
bun run dev              # Next.js dev server (http://localhost:3000)
bun run build            # Static export → out/
bun run lint             # ESLint
bun run typecheck        # TypeScript check (no emit)

# Electron desktop app
bun run electron:dev     # Next.js dev server + Electron (hot reload)
bun run electron:build   # Full production build for current platform → dist/
bun run electron:build:win    # Windows NSIS installer (x64 + arm64)
bun run electron:build:mac    # macOS DMG (x64 + Apple Silicon)
bun run electron:build:linux  # AppImage + .deb (x64)

# Build prerequisites (run before next build or electron:build)
bun run copy-ffmpeg      # Copies @ffmpeg/core WASM files to public/ffmpeg/

# Compile Electron TypeScript separately
bun run electron:compile # tsc -p electron/tsconfig.json → electron/main.js + preload.js
```

`electron:build` automatically runs `copy-ffmpeg → next build → electron:compile → electron-builder` in sequence.

## Architecture

### Dual-target app
The project builds as both a **Next.js PWA** (deployed to web) and a **native Electron desktop app** (Windows/macOS/Linux). The web app uses a service worker; the Electron build skips it and uses `app://localhost/` instead.

### Next.js static export
`next.config.ts` sets `output: "export"` with `trailingSlash: true`. Every page becomes `out/<route>/index.html`. There is no server — all processing is client-side. The `out/` directory is what Electron ships.

### Electron integration
- `electron/main.ts` — main process. Registers the `app://` custom protocol that serves files from `out/` with COOP/COEP headers (enabling `crossOriginIsolated` for SharedArrayBuffer/FFmpeg MT). In development (`!app.isPackaged`), it loads `http://localhost:3000` instead.
- `electron/preload.ts` — exposes `window.electron.platform` (`win32` | `darwin` | `linux`) and `window.electron.isElectron` to the renderer via `contextBridge`.
- `electron/tsconfig.json` — separate TypeScript config that compiles to CommonJS; does not inherit the root config.
- `electron-builder` config lives in `package.json` under `"build"`. The compiled `electron/*.js` files go into the ASAR; the `out/` directory is copied to `resources/out/` via `extraResources` (accessible with regular `fs.readFileSync`).

### Platform detection
`src/lib/platform.ts` — returns `"windows" | "mac" | "linux" | "unknown"`. In Electron it reads `window.electron.platform`; in a browser it falls back to user-agent sniffing. `PlatformInitializer` applies `platform-<name>` and `standalone-mode` CSS classes to `<html>`.

### Styling — Material 3
All UI uses a custom Material 3 design system defined entirely in `src/app/globals.css` via Tailwind v4 `@utility` blocks. Key utility classes:
- `m3-card`, `m3-card-elevated` — white rounded-[24px] cards
- `m3-btn`, `m3-btn-primary`, `m3-btn-tonal`, `m3-btn-outline` — pill-shaped buttons
- `m3-*` color tokens (`m3-primary`, `m3-on-surface`, `m3-surface-variant`, etc.) map to CSS variables defined in `@theme {}`.

### Tool pages
Each tool is a self-contained Next.js page under `src/app/<tool>/page.tsx`. All pages are `"use client"` components. Heavy work happens in-browser:

| Route | What it does | Key libraries |
|---|---|---|
| `/pdf-converter` | PDF ↔ images (drag-sortable pages) | `pdfjs-dist`, `pdf-lib`, `jszip` |
| `/pdf-fusion` | Merge DOCX + PDF into one PDF | `pdf-lib`, `docx-preview`, `html2canvas` |
| `/video-converter` | MP4/MOV/GIF conversion | `@ffmpeg/ffmpeg` (WASM, via Web Worker) |
| `/gif-maker` | Images → animated GIF (drag-sortable frames) | `gifenc` (via Web Worker), `@dnd-kit` |
| `/minecraft-icon` | Any image → 64×64 PNG | Canvas API |

### FFmpeg WASM
`src/app/video-converter/video.worker.ts` runs in a Web Worker and loads `ffmpeg-core.js` / `ffmpeg-core.wasm` from a URL passed by the page (`${window.location.origin}/ffmpeg`). This resolves to:
- `http://localhost:3000/ffmpeg/` in dev (Next.js serves `public/ffmpeg/`)
- `app://localhost/ffmpeg/` in production Electron

The `copy-ffmpeg` script copies `node_modules/@ffmpeg/core/dist/esm/` → `public/ffmpeg/` so Next.js includes them in the static export.

### Keyboard shortcuts
`src/hooks/useKeyboardShortcuts.ts` registers global `Cmd/Ctrl+O` (open file input) and `Cmd/Ctrl+S` (click `.m3-btn-primary`). These work in both web and Electron.

### Type declarations
`src/types/gifenc.d.ts` — module shim for `gifenc`.  
`src/types/electron.d.ts` — `Window.electron` interface for TypeScript.
