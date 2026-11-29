import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { DueProofDatabase, setDbForTests } from '../../src/infrastructure/storage/db'
import { DEMO_FILES, findDemoCase, loadDemoCase, resetDemoCase } from '../../src/application/demo/demo-case-service'
import { DEMO_CASE_ID, getCase, listCases, saveNewCase } from '../../src/infrastructure/storage/case-repository'
import { getBlocks, listDocuments } from '../../src/infrastructure/storage/document-repository'
import { buildLedger } from '../../src/domain/ledger/ledger'
import { createManualFact } from '../../src/domain/evidence/fact'
import { formatMinorUnits } from '../../src/domain/evidence/format'
import { putFact, listCaseFacts } from '../../src/infrastructure/storage/fact-repository'
import { previewDisclosure } from '../../src/application/reconciliation/reconciliation-service'

let counter = 0
const assets = new Map(DEMO_FILES.map(({ name }) => [name, new Uint8Array(readFileSync(`DEMO_DOCS/${name}`))]))
beforeEach(() => {
  setDbForTests(new DueProofDatabase(`demo-test-${++counter}`))
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const name = url.split('/').pop() ?? ''
    const bytes = assets.get(name)
    return bytes ? { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer } : { ok: false }
  }))
})

async function load() {
  const result = await loadDemoCase()
  if (!result.ok) throw new Error(result.message)
  return result.paymentCase
}

describe('synthetic demo case', () => {
  it('publishes only six original, valid evidence files (four PDFs, two PNGs)', () => {
    expect(DEMO_FILES).toHaveLength(6)
    for (const file of DEMO_FILES) {
      const bytes = assets.get(file.name)
      expect(bytes?.length).toBeGreaterThan(0)
      if (file.mime === 'application/pdf') expect(new TextDecoder().decode(bytes?.slice(0, 5))).toBe('%PDF-')
      else expect(bytes?.slice(0, 4)).toEqual(new Uint8Array([137, 80, 78, 71]))
    }
  })

  it('loads once, preserving originals and routing PDFs and PNGs into normal processing', async () => {
    const first = await load()
    expect(first).toMatchObject({ id: DEMO_CASE_ID, currency: 'USD', isDemo: true })
    const documents = await listDocuments(first.id)
    expect(documents).toHaveLength(6)
    expect(documents.filter((document) => document.kind === 'pdf')).toHaveLength(4)
    expect(documents.filter((document) => document.kind === 'image')).toHaveLength(2)
    expect(documents.map((document) => document.displayName).sort()).toEqual(DEMO_FILES.map((f) => f.name).sort())
    expect((await loadDemoCase()).ok).toBe(true)
    const [parallelA, parallelB] = await Promise.all([loadDemoCase(), loadDemoCase()])
    expect(parallelA.ok && parallelB.ok).toBe(true)
    expect(await listCases()).toHaveLength(1)
    expect(await listDocuments(first.id)).toHaveLength(6)
    // No hardcoded OCR/AI output: async browser processing is not available in Node tests.
    expect(await listCaseFacts(first.id)).toHaveLength(0)
    expect(await getBlocks(documents[0]!.id)).toHaveLength(0)
  })

  it('resumes missing assets without creating a second case after a fetch failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false }))
    expect((await loadDemoCase()).ok).toBe(false)
    expect(await findDemoCase()).not.toBeNull()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => new Uint8Array(assets.get(url.split('/').pop() ?? '')!).buffer })))
    await load()
    expect(await listCases()).toHaveLength(1)
    expect(await listDocuments(DEMO_CASE_ID)).toHaveLength(6)
  })

  it('only counts reviewed USD invoice and payment facts, never the quotation as a second charge', async () => {
    const demo = await load()
    const make = async (kind: 'agreement' | 'invoice' | 'payment', minorUnits: number) => {
      const created = createManualFact({ id: crypto.randomUUID(), caseId: demo.id, kind, statement: `${kind} in fictional case`, amount: { currency: 'USD', minorUnits, ambiguous: false, currencyMismatch: false }, date: null, createdAt: Date.now() })
      if (!created.ok) throw new Error('setup failed')
      expect((await putFact(created.fact)).ok).toBe(true)
    }
    await make('agreement', 30000)
    await make('invoice', 30000)
    await make('payment', 12500)
    const facts = (await listCaseFacts(demo.id)).map(({ fact }) => fact)
    const ledger = buildLedger(facts, demo.currency)
    expect(ledger.totals).toMatchObject({ charges: 30000, payments: 12500, recordedBalance: 17500, currency: 'USD' })
    expect(formatMinorUnits(ledger.totals!.recordedBalance, 'USD', 'en-US')).toBe('$175.00')
    expect(formatMinorUnits(1400000, 'INR')).toContain('14,000')
    // No cloud call occurs on import; approved subset contains no original bytes or source references.
    const preview = await previewDisclosure(demo.id)
    expect(preview.ok).toBe(true)
    if (preview.ok) {
      expect(JSON.stringify(preview.payload)).not.toContain('quotation.pdf')
      expect(preview.payload.facts).toHaveLength(3)
    }
  })

  it('reset cascades only the marked case and leaves ordinary cases untouched', async () => {
    const normal = await saveNewCase({ title: 'Normal project', description: '', currency: 'INR' })
    expect(normal.ok).toBe(true)
    const demo = await load()
    expect((await resetDemoCase()).ok).toBe(true)
    expect(await getCase(demo.id)).toBeNull()
    expect(await listDocuments(demo.id)).toEqual([])
    expect(await listCaseFacts(demo.id)).toEqual([])
    expect((await listCases()).map((row) => row.title)).toEqual(['Normal project'])
    expect((await resetDemoCase()).ok).toBe(false)
  })
})
