import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { DueProofDatabase, setDbForTests } from '../../src/infrastructure/storage/db'
import { saveNewCase } from '../../src/infrastructure/storage/case-repository'
import { deleteDocument, getOriginal, importDocument } from '../../src/infrastructure/storage/document-repository'

let sequence = 0
beforeEach(() => {
  setDbForTests(new DueProofDatabase(`original-document-test-${++sequence}`))
})

async function makeCase() {
  const result = await saveNewCase({ title: 'Original source test', description: '', currency: 'USD' })
  if (!result.ok) throw new Error('Could not create test case')
  return result.case
}

describe('original attachment availability', () => {
  it('retrieves unchanged PDF bytes even before text extraction', async () => {
    const paymentCase = await makeCase()
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
    const imported = await importDocument({ caseId: paymentCase.id, fileName: 'quote.pdf', mimeType: 'application/pdf', bytes })
    expect(imported.ok).toBe(true)
    if (!imported.ok) return
    expect(imported.document.processingState).toBe('pending')
    expect((await getOriginal(imported.document.id))?.bytes).toEqual(bytes)
    await deleteDocument(imported.document.id)
    expect(await getOriginal(imported.document.id)).toBeNull()
  })

  it('retrieves the original text bytes without using extracted blocks', async () => {
    const paymentCase = await makeCase()
    const bytes = new TextEncoder().encode('The original agreement: $300.')
    const imported = await importDocument({ caseId: paymentCase.id, fileName: 'agreement.txt', mimeType: 'text/plain', bytes })
    expect(imported.ok).toBe(true)
    if (!imported.ok) return
    expect((await getOriginal(imported.document.id))?.bytes).toEqual(bytes)
  })
})
