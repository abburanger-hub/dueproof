import { buildBlocksFromLines, type BlockDraft } from '../../domain/documents/blocks'
import { documentError, MAX_TEXT_CHARS, type DocumentError } from '../../domain/documents/document'
import type { OcrReader, OcrProgress } from './ocr-service'
import { validatedImageBlob } from './ocr-service'

export async function extractImageBlocks(
  bytes: Uint8Array,
  mimeType: string,
  openOcr: (signal?: AbortSignal, progress?: OcrProgress) => Promise<OcrReader>,
  signal?: AbortSignal,
  onProgress?: OcrProgress,
): Promise<{ ok: true; blocks: BlockDraft[]; charCount: number } | { ok: false; error: DocumentError }> {
  let reader: OcrReader | null = null
  try {
    const image = await validatedImageBlob(bytes, mimeType, signal)
    reader = await openOcr(signal)
    const text = await reader.recognize(image, signal, onProgress)
    if (signal?.aborted) return { ok: false, error: documentError('not_resumable') }
    if (text.length > MAX_TEXT_CHARS) return { ok: false, error: documentError('text_too_large') }
    const lines = text.split(/\r\n|\r|\n/).map((value, index) => ({ text: value.trim(), lineNo: index + 1 })).filter((line) => line.text.length > 0)
      if (!lines.length) return { ok: false, error: documentError('ocr_no_text') }
    const blocks = buildBlocksFromLines(lines, null).map((block) => ({ ...block, extraction: 'ocr' as const }))
    return { ok: true, blocks, charCount: text.length }
  } catch (error) {
    if (signal?.aborted) return { ok: false, error: documentError('not_resumable') }
    return { ok: false, error: documentError(error instanceof RangeError ? 'image_too_large' : 'ocr_failed') }
  } finally {
    if (reader) await reader.close()
  }
}
