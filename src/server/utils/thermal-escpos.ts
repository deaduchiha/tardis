import { Buffer } from 'node:buffer'
import { PNG } from 'pngjs'

/** GAINSCHA GA-E200: 576 dots/line at 203dpi (72mm printable width). */
export const THERMAL_DOTS_PER_LINE = 576

/** Convert PNG buffer to ESC/POS raster stream with feed + auto-cut. */
export function pngToEscPosRaster(pngBuffer: Buffer): Buffer {
  const png = PNG.sync.read(pngBuffer)
  const { width, height, data } = png

  const bytesPerLine = Math.ceil(width / 8)
  const bitmap = Buffer.alloc(bytesPerLine * height)

  for (let y = 0; y < height; y++) {
    for (let byteX = 0; byteX < bytesPerLine; byteX++) {
      let byte = 0
      for (let bit = 0; bit < 8; bit++) {
        const x = byteX * 8 + bit
        if (x < width) {
          const idx = (y * width + x) << 2
          const r = data[idx] ?? 255
          const g = data[idx + 1] ?? 255
          const b = data[idx + 2] ?? 255
          const a = data[idx + 3] ?? 255
          const lum = 0.299 * r + 0.587 * g + 0.114 * b
          if (a > 128 && lum < 210)
            byte |= (0x80 >> bit)
        }
      }
      bitmap[byteX + y * bytesPerLine] = byte
    }
  }

  const xL = bytesPerLine & 0xFF
  const xH = (bytesPerLine >> 8) & 0xFF
  const yL = height & 0xFF
  const yH = (height >> 8) & 0xFF

  const header = Buffer.from([
    0x1B,
    0x40, // ESC @ initialize
    0x1B,
    0x61,
    0x00, // ESC a 0 left align
    0x1D,
    0x76,
    0x30,
    0x00, // GS v 0 raster bit image
    xL,
    xH,
    yL,
    yH,
  ])

  const footer = Buffer.from([
    0x1B,
    0x64,
    0x0A, // ESC d 10 — feed 10 lines before cut
    0x1D,
    0x56,
    0x00, // GS V 0 — full cut
  ])

  return Buffer.concat([header, bitmap, footer])
}
