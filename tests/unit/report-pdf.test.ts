import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { composeReport } from '../../src/domain/reports/report'
import { renderReportPdf } from '../../src/infrastructure/export/report-pdf'
import type { PaymentCase } from '../../src/domain/cases/case'
import type { EvidenceFact } from '../../src/domain/evidence'

const now = Date.UTC(2026, 9, 18)
const paymentCase: PaymentCase = {
  id: 'case-synthetic', title: 'Meridian Traders — final delivery',
  description: '', currency: 'INR', status: 'active', revision: 2,
  createdAt: now, updatedAt: now,
}

const usdCase: PaymentCase = {
  id: 'case-usd', title: 'Northstar Studio — project closeout',
  description: 'Synthetic sample case', currency: 'USD', status: 'active', isDemo: true,
  revision: 7, createdAt: now, updatedAt: now,
}

const usdFacts: EvidenceFact[] = [
  { ...{
    id: 'usd-invoice', caseId: usdCase.id, documentId: 'invoice-doc', blockId: 'invoice-block',
    kind: 'invoice' as const, statement: 'Invoice issued for $300.00.', quote: 'Invoice issued for $300.00.', charStart: 0, charEnd: 26,
    normalizedMatch: false, amount: { minorUnits: 30000, currency: 'USD', ambiguous: false, currencyMismatch: false },
    date: { text: '18 October 2026', iso: '2026-10-18', precision: 'day' as const }, status: 'user_reviewed' as const,
    sourceVersion: 1, manual: false, createdAt: now, updatedAt: now,
  } },
  {
    id: 'usd-payment', caseId: usdCase.id, documentId: 'payment-doc', blockId: 'payment-block',
    kind: 'payment', statement: 'A partial payment of $125.00 was received.', quote: 'Partial payment of $125.00 received.', charStart: 0, charEnd: 35,
    normalizedMatch: false, amount: { minorUnits: 12500, currency: 'USD', ambiguous: false, currencyMismatch: false },
    date: { text: '28 October 2026', iso: '2026-10-28', precision: 'day' as const }, status: 'user_reviewed',
    sourceVersion: 1, manual: false, createdAt: now + 1, updatedAt: now + 1,
  },
]

const invoice: EvidenceFact = {
  id: 'invoice-1', caseId: paymentCase.id, documentId: 'doc-1', blockId: 'block-1',
  kind: 'invoice', statement: 'Invoice for ₹24,000 — final delivery approved.',
  quote: 'Invoice for ₹24,000 — final delivery approved.',
  charStart: 0, charEnd: 46, normalizedMatch: false,
  amount: { minorUnits: 2_400_000, currency: 'INR', ambiguous: false, currencyMismatch: false },
  date: { text: '18 October 2026', iso: '2026-10-18', precision: 'day' },
  status: 'user_reviewed', sourceVersion: 1, manual: false,
  createdAt: now, updatedAt: now,
}

/** Exercise the actual renderer and the bundled font assets, not just report composition. */
describe('client-side PDF export', () => {
  it('exports an INR case with Unicode punctuation, source labels, and the editable letter', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const name = String(url).split('/').pop()
      if (name !== 'NotoSans-Regular.ttf' && name !== 'NotoSans-Bold.ttf') {
        throw new Error('Unexpected font request')
      }
      const bytes = await readFile(new URL(`../../public/fonts/${name}`, import.meta.url))
      return new Response(bytes, { status: 200 })
    })
    try {
      const result = composeReport({
        paymentCase: { ...paymentCase, description: 'Client: Meridian Traders\nProject: Website Design & Development' },
        facts: [invoice, { ...invoice, id: 'agreement-1', kind: 'agreement', statement: 'Agreement for ₹24,000', quote: 'Agreement for ₹24,000' }],
        findings: [], sourceMetaById: new Map([
          ['invoice-1', { factId: 'invoice-1', documentName: 'invoice.pdf', pageNumber: 1,
            lineStart: 10, lineEnd: 12, sourceMissing: false }],
        ]),
        letter: 'Hello,\n\nPlease confirm ₹24,000 — the approved amount.\n\nThank you.',
        now,
      })
      if (!result.ok) throw new Error(result.error.message)
      const bytes = await renderReportPdf(result.report)
      const pdf = await PDFDocument.load(bytes)
      expect(pdf.getPageCount()).toBeGreaterThan(0)
      expect(pdf.getTitle()).toContain('Meridian Traders')
      expect(bytes.length).toBeGreaterThan(1000)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      const reader = getDocument({ data: bytes, useSystemFonts: true, disableFontFace: true })
      try {
        const document = await reader.promise
        const pages: string[] = []
        for (let i = 1; i <= document.numPages; i++) {
          const content = await (await document.getPage(i)).getTextContent()
          pages.push(content.items.filter((item): item is typeof item & { str: string } => 'str' in item).map((item) => item.str).join(' '))
        }
        expect(pages.join(' ')).toContain('₹24,000')
        expect(pages.join(' ')).toContain('invoice.pdf')
        expect(pages.join(' ')).toContain('Payment request')
        expect(pages.every((page) => page.length > 80)).toBe(true)
      } finally { await reader.destroy() }
    } finally {
      fetchMock.mockRestore()
    }
  })

  it('exports a USD synthetic report with net balance, indexed sources, and pagination', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const name = String(url).split('/').pop()
      const bytes = await readFile(new URL(`../../public/fonts/${name}`, import.meta.url))
      return new Response(bytes, { status: 200 })
    })
    try {
      const result = composeReport({
        paymentCase: usdCase,
        facts: usdFacts,
        findings: [],
        sourceMetaById: new Map([
        ['usd-invoice', { factId: 'usd-invoice', documentName: 'invoice.pdf', pageNumber: 1, lineStart: 2, lineEnd: 4, sourceMissing: false }],
        ['usd-payment', { factId: 'usd-payment', documentName: 'payment-receipt.png', pageNumber: null, lineStart: 1, lineEnd: 2, sourceMissing: false }],
        ]),
        letter: 'Subject: Confirm the recorded balance\\n\\nPlease confirm the $175.00 remaining balance from these reviewed records.\\n\\nThank you.',
        now,
      })
      if (!result.ok) throw new Error(result.error.message)
      expect(result.report.ledger.totals?.recordedBalance).toBe(17500)
      expect(result.report.isDemo).toBe(true)
      const bytes = await renderReportPdf(result.report)
      const reader = getDocument({ data: bytes, useSystemFonts: true, disableFontFace: true })
      try {
        const document = await reader.promise
        const pageTexts: string[] = []
        for (let index = 1; index <= document.numPages; index += 1) {
          const content = await (await document.getPage(index)).getTextContent()
          pageTexts.push(content.items.filter((item): item is typeof item & { str: string } => 'str' in item).map((item) => item.str).join(' '))
        }
        const allText = pageTexts.join(' ')
        expect(allText).toContain('$300.00')
        expect(allText).toContain('$125.00')
        expect(allText).toContain('$175.00')
        expect(allText).toContain('SYNTHETIC DEMO CASE')
        expect(allText).toContain('[S1]')
        expect(allText).toContain('[S2]')
        expect(allText).toContain('Source index')
        expect(pageTexts.every((pageText) => pageText.length > 80)).toBe(true)
      } finally { await reader.destroy() }
    } finally { fetchMock.mockRestore() }
  })

  it('includes source index references on reviewed reconciliation findings', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const name = String(url).split('/').pop()
      const bytes = await readFile(new URL(`../../public/fonts/${name}`, import.meta.url))
      return new Response(bytes, { status: 200 })
    })
    try {
      const result = composeReport({
        paymentCase,
        facts: [invoice],
        findings: [{
          id: 'finding-1', caseId: paymentCase.id, caseRevision: paymentCase.revision,
          type: 'clarification', evidenceStatus: 'supported', explanation: 'The reviewed invoice records a charge.',
          unresolvedQuestion: null, draftText: null, supportingFactIds: ['invoice-1'], conflictingFactIds: [],
          status: 'user_reviewed', snapshotId: 'snapshot', model: 'test', promptVersion: 'test',
          inferenceSource: 'in_cloud', createdAt: now, updatedAt: now,
        }],
        sourceMetaById: new Map([['invoice-1', { factId: 'invoice-1', documentName: 'invoice.pdf', pageNumber: 1, lineStart: 10, lineEnd: 12, sourceMissing: false }]]),
        letter: 'Please confirm the recorded invoice amount.',
        now,
      })
      if (!result.ok) throw new Error(result.error.message)
      const bytes = await renderReportPdf(result.report)
      const reader = getDocument({ data: bytes, useSystemFonts: true, disableFontFace: true })
      try {
        const document = await reader.promise
        const text: string[] = []
        for (let index = 1; index <= document.numPages; index += 1) {
          const content = await (await document.getPage(index)).getTextContent()
          text.push(content.items.filter((item): item is typeof item & { str: string } => 'str' in item).map((item) => item.str).join(' '))
        }
        expect(text.join(' ')).toContain('[S1]')
        expect(text.join(' ')).toContain('Sources: [S1]')
        expect(text.join(' ')).toContain('invoice.pdf')
      } finally { await reader.destroy() }
    } finally { fetchMock.mockRestore() }
  })
})
