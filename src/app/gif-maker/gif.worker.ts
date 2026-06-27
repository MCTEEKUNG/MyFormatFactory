import { GIFEncoder, quantize, applyPalette } from "gifenc";

self.onmessage = async (e: MessageEvent) => {
  const { frames, width, height } = e.data;
  
  try {
    const gif = GIFEncoder();
    
    for (let i = 0; i < frames.length; i++) {
      const { data, delay } = frames[i];
      
      // The data is a Uint8ClampedArray from getImageData
      const palette = quantize(data, 256);
      const indexed = applyPalette(data, palette);
      
      gif.writeFrame(indexed, width, height, {
        delay,
        palette,
      });
      
      // Report progress
      (self as any).postMessage({ 
        type: 'progress', 
        value: 40 + (i / frames.length) * 50 
      });
    }
    
    gif.finish();
    const bytes = gif.bytes();
    
    (self as any).postMessage({ 
      type: 'done', 
      data: bytes 
    }, [bytes.buffer]);
    
  } catch (error: any) {
    (self as any).postMessage({ 
      type: 'error', 
      message: error.message 
    });
  }
};
