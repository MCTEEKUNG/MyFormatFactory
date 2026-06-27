declare module "gifenc" {
  export function GIFEncoder(): {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: {
        delay?: number;
        palette?: number[][];
        repeat?: number;
        dispose?: number;
        transparent?: boolean;
      }
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  };

  export function quantize(
    rgba: Uint8ClampedArray | Uint8Array | number[],
    maxColors: number,
    options?: {
      format?: number[][];
      oneBitAlpha?: boolean;
    }
  ): number[][];

  export function applyPalette(
    rgba: Uint8ClampedArray | Uint8Array | number[],
    palette: number[][],
    options?: {
      format?: number[][];
      oneBitAlpha?: boolean;
    }
  ): Uint8Array;
}
