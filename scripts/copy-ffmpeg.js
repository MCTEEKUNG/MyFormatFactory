/**
 * Copies @ffmpeg/core WASM files into public/ffmpeg/ so that:
 *  - next build includes them in the static export (out/ffmpeg/)
 *  - the video worker can load them locally instead of hitting unpkg.com
 */

const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '../node_modules/@ffmpeg/core/dist/esm');
const dest = path.join(__dirname, '../public/ffmpeg');

if (!fs.existsSync(dest)) {
  fs.mkdirSync(dest, { recursive: true });
}

const files = fs.readdirSync(src);
for (const file of files) {
  fs.copyFileSync(path.join(src, file), path.join(dest, file));
  console.log(`Copied ${file} → public/ffmpeg/`);
}

console.log('FFmpeg WASM files ready in public/ffmpeg/');
