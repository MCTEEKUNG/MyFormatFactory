import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpeg: FFmpeg | null = null;

self.onmessage = async (e: MessageEvent) => {
  const { file, outputFormat, action, ffmpegBaseURL } = e.data;

  if (action === 'convert') {
    try {
      if (!ffmpeg) {
        ffmpeg = new FFmpeg();
        // Use the base URL passed from the main thread so the worker loads
        // FFmpeg from the local static files (public/ffmpeg/) instead of unpkg.
        const baseURL: string = ffmpegBaseURL ?? '/ffmpeg';
        await ffmpeg.load({
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        });
      }

      await ffmpeg.writeFile('input', await fetchFile(file));
      await ffmpeg.exec(['-i', 'input', `output.${outputFormat}`]);

      const data = await ffmpeg.readFile(`output.${outputFormat}`);

      (self as unknown as Worker).postMessage(
        { type: 'done', data: (data as Uint8Array).buffer, format: outputFormat },
        [(data as Uint8Array).buffer]
      );
    } catch (error: unknown) {
      (self as unknown as Worker).postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
};
