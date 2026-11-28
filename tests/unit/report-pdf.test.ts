import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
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
        paymentCase, facts: [invoice], findings: [], sourceMetaById: new Map([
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
    } finally {
      fetchMock.mockRestore()
    }
  })
})
