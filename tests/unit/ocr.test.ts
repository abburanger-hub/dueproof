import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { DueProofDatabase, setDbForTests } from '../../src/infrastructure/storage/db'
import { importDocument, getBlocks, saveExtraction } from '../../src/infrastructure/storage/document-repository'
import { saveNewCase } from '../../src/infrastructure/storage/case-repository'
import { extractDocumentFacts } from '../../src/application/evidence/extraction-service'
import { listCaseFacts } from '../../src/infrastructure/storage/fact-repository'
import { extractImageBlocks } from '../../src/infrastructure/documents/image-extractor'
import { imageFormatFromBytes, needsPageOcr, validateImageHeader } from '../../src/domain/documents/image'
import type { OcrReader } from '../../src/infrastructure/documents/ocr-service'

let counter = 0
beforeEach(() => { setDbForTests(new DueProofDatabase(`ocr-test-${++counter}`)) })
const png = new Uint8Array(readFileSync('tests/fixtures/ocr-sample.png'))
const jpg = new Uint8Array(readFileSync('tests/fixtures/ocr-sample.jpg'))
const webp = new Uint8Array(readFileSync('tests/fixtures/ocr-sample.webp'))

async function makeCase() {
  const created = await saveNewCase({ title: 'Synthetic OCR', description: '', currency: 'INR' })
  if (!created.ok) throw Error('setup failed')
  return created.case
}

function fakeReader(text: string, close = vi.fn(), progress?: (value: number | null) => void): OcrReader {
  return { recognize: async () => { progress?.(0.5); return text }, close: async () => { close() } }
}

describe('image validation and source-aware OCR', () => {
  it.each([['png', 'image/png', png], ['jpg', 'image/jpeg', jpg], ['webp', 'image/webp', webp]] as const)('imports a real %s with matching MIME and header', async (suffix, mimeType, bytes) => {
    const testCase = await makeCase()
    expect(imageFormatFromBytes(bytes)).toBe(mimeType)
    expect(validateImageHeader(bytes, `receipt.${suffix}`, mimeType)).toBeNull()
    const imported = await importDocument({ caseId: testCase.id, fileName: `receipt.${suffix}`, mimeType, bytes })
    expect(imported.ok).toBe(true)
    if (imported.ok) expect(imported.document.kind).toBe('image')
  })

  it('rejects empty, unsupported, corrupt, mismatched or oversized headers', async () => {
    const testCase = await makeCase()
    const upload = (fileName: string, mimeType: string, bytes: Uint8Array) => importDocument({ caseId: testCase.id, fileName, mimeType, bytes })
    for (const [file, mime, bytes, code] of [
      ['a.png', 'image/png', new Uint8Array(), 'empty_file'],
      ['a.gif', 'image/gif', png, 'unsupported_type'],
      ['a.png', 'image/png', new Uint8Array([0x89, 0x50]), 'image_invalid'],
      ['a.jpg', 'image/jpeg', png, 'image_invalid'],
      ['a.png', 'image/jpeg', png, 'image_invalid'],
    ] as const) {
      const result = await upload(file, mime, bytes)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.code).toBe(code)
    }
    const huge = new Uint8Array(png)
    new DataView(huge.buffer).setUint32(16, 10_000)
    new DataView(huge.buffer).setUint32(20, 10_000)
    expect(validateImageHeader(huge, 'huge.png', 'image/png')?.code).toBe('image_too_large')
  })

  it('builds source-linked OCR blocks consumed unchanged by the existing local fact extractor', async () => {
    const testCase = await makeCase()
    const imported = await importDocument({ caseId: testCase.id, fileName: 'receipt.png', mimeType: 'image/png', bytes: png })
    if (!imported.ok) throw Error('setup failed')
    const close = vi.fn()
    const progress = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 960, height: 280, close: vi.fn() })))
    const result = await extractImageBlocks(png, 'image/png', async () => fakeReader('Invoice for Rs 24,000.\nPayment due on 1 November.', close), undefined, progress)
    vi.unstubAllGlobals()
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(close).toHaveBeenCalledOnce()
    expect(result.blocks[0]).toMatchObject({ pageNumber: null, extraction: 'ocr', lineStart: 1, lineEnd: 2 })
    const saved = await saveExtraction(imported.document.id, result.blocks, { pageCount: null, pagesWithNoText: 0, charCount: result.charCount, ocrPages: 1 })
    expect(saved.ok).toBe(true)
    expect((await getBlocks(imported.document.id))[0]?.extraction).toBe('ocr')
    const local = vi.fn(async () => ({ ok: true as const, rawProposals: [{ kind: 'invoice', quote: 'Invoice for Rs 24,000.', statement: 'Invoice for Rs 24,000.' }] }))
    expect(await extractDocumentFacts(imported.document.id, { extract: local })).toMatchObject({ ok: true, savedFacts: 1 })
    expect(local).toHaveBeenCalledOnce()
    const facts = await listCaseFacts(testCase.id)
    expect(facts[0]?.documentName).toBe('receipt.png')
    expect(facts[0]?.block?.lineStart).toBe(1)
    expect(facts[0]?.fact.quote).toBe('Invoice for Rs 24,000.')
  })

  it('does not accept empty OCR output as success and releases its worker', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 960, height: 280, close: vi.fn() })))
    const result = await extractImageBlocks(png, 'image/png', async () => fakeReader('   \n ', close))
    vi.unstubAllGlobals()
    expect(result).toMatchObject({ ok: false, error: { code: 'ocr_no_text' } })
    expect(close).toHaveBeenCalledOnce()
  })

  it('cancels before OCR and never opens a worker', async () => {
    const controller = new AbortController()
    controller.abort()
    const open = vi.fn()
    expect(await extractImageBlocks(png, 'image/png', open, controller.signal)).toMatchObject({ ok: false, error: { code: 'not_resumable' } })
    expect(open).not.toHaveBeenCalled()
  })
})

describe('mixed PDF page policy', () => {
  it('OCRs only pages with insufficient selectable text', () => {
    expect(needsPageOcr('Invoice Rs 24,000 issued on 1 November 2026')).toBe(false)
    expect(needsPageOcr(' 2026 ')).toBe(true)
    expect(needsPageOcr('   ')).toBe(true)
    expect(needsPageOcr('short', 3)).toBe(false)
  })
})
