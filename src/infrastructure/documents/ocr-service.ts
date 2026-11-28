import { createWorker } from 'tesseract.js'
import { MAX_IMAGE_PIXELS } from '../../domain/documents/document'

/** OCR resources are served from this application's origin. Tesseract's CDN defaults must never be used. */
const assetBase = `${import.meta.env.BASE_URL}ocr/`
export type OcrProgress = (progress: number | null) => void
export interface OcrReader {
  recognize(image: Blob, signal?: AbortSignal, onProgress?: OcrProgress): Promise<string>
  close(): Promise<void>
}

export async function openLocalOcr(signal?: AbortSignal, onProgress?: OcrProgress): Promise<OcrReader> {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  // Initialization cannot be interrupted by Tesseract; terminate promptly
  // after it resolves if the user cancelled while language assets loaded.
  const worker = await createWorker('eng', undefined, {
    workerPath: `${assetBase}worker.min.js`,
    corePath: `${assetBase}core`,
    langPath: `${assetBase}lang`,
    workerBlobURL: false,
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress?.(message.progress)
    },
  })
  if (signal?.aborted) {
    await worker.terminate()
    throw new DOMException('Cancelled', 'AbortError')
  }
  let closed = false
  return {
    async recognize(image, currentSignal, progress) {
      if (closed || currentSignal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      // A worker cannot interrupt recognize(); terminating it stops work, and
      // the coordinator must dispose this reader and never reuse it.
      let rejectCancelled: ((reason: DOMException) => void) | undefined
      const cancellation = new Promise<never>((_, reject: (reason: DOMException) => void) => { rejectCancelled = reject })
      const abort = () => {
        closed = true
        void worker.terminate().catch(() => undefined)
        rejectCancelled?.(new DOMException('Cancelled', 'AbortError'))
      }
      currentSignal?.addEventListener('abort', abort, { once: true })
      try {
        progress?.(null)
        const result = await Promise.race([worker.recognize(image), cancellation])
        if (currentSignal?.aborted) throw new DOMException('Cancelled', 'AbortError')
        return result.data.text
      } finally {
        currentSignal?.removeEventListener('abort', abort)
      }
    },
    async close() {
      if (!closed) { closed = true; await worker.terminate() }
    },
  }
}

/** Browser decoding validates truncated/corrupt files and dimensions before OCR. */
export async function validatedImageBlob(bytes: Uint8Array, mimeType: string, signal?: AbortSignal): Promise<Blob> {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  const blob = new Blob([new Uint8Array(bytes)], { type: mimeType })
  const bitmap = await createImageBitmap(blob)
  try {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    if (!bitmap.width || !bitmap.height) throw new Error('Invalid image')
    if (bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) throw new RangeError('Image dimensions exceed limit')
  } finally {
    bitmap.close()
  }
  return blob
}
