import { documentError, MAX_IMAGE_PIXELS, type DocumentError } from './document'

export type ImageFormat = 'image/png' | 'image/jpeg' | 'image/webp'

export function imageFormatFromName(name: string): ImageFormat | null {
  const lower = name.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'
  return null
}

/** Header validation prevents mislabeled input from reaching the browser decoder. */
export function imageFormatFromBytes(bytes: Uint8Array): ImageFormat | null {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png'
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 16 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return 'image/webp'
  return null
}

/** Reject obviously oversized images before decoding them into a canvas. */
export function validateImageHeader(bytes: Uint8Array, filename: string, mimeType: string): DocumentError | null {
  const expected = imageFormatFromName(filename)
  const actual = imageFormatFromBytes(bytes)
  if (!expected || actual !== expected || (mimeType && mimeType !== 'application/octet-stream' && mimeType !== expected)) return documentError('image_invalid')
  if (actual === 'image/png') {
    if (bytes.length < 24) return documentError('image_invalid')
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const pixels = view.getUint32(16) * view.getUint32(20)
    if (!pixels) return documentError('image_invalid')
    if (pixels > MAX_IMAGE_PIXELS) return documentError('image_too_large')
  }
  if (actual === 'image/webp' && bytes.length >= 30) {
    const tag = String.fromCharCode(...bytes.subarray(12, 16))
    let width = 0
    let height = 0
    if (tag === 'VP8X') {
      width = 1 + bytes[24]! + (bytes[25]! << 8) + (bytes[26]! << 16)
      height = 1 + bytes[27]! + (bytes[28]! << 8) + (bytes[29]! << 16)
    }
    if (width * height > MAX_IMAGE_PIXELS) return documentError('image_too_large')
  }
  return null
}

/** Text-quality check is deliberately page-local so mixed PDFs retain page ordering. */
export function needsPageOcr(text: string, minimumCharacters = 24): boolean {
  const meaningful = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0
  return meaningful < minimumCharacters
}
