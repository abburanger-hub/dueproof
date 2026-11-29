import type { PaymentCase } from '../../domain/cases/case'
import { deleteCase, DEMO_CASE_ID, getCase, saveNewCase } from '../../infrastructure/storage/case-repository'
import { cancelCaseProcessing, importAndProcess } from '../documents/processing-service'
import { listDocuments } from '../../infrastructure/storage/document-repository'

/** Assets are fictional. Never ship customer records through this public directory. */
export const DEMO_FILES = [
  { name: 'quotation.pdf', mime: 'application/pdf' },
  { name: 'client-approval.pdf', mime: 'application/pdf' },
  { name: 'whatsapp-conversation.png', mime: 'image/png' },
  { name: 'invoice.pdf', mime: 'application/pdf' },
  { name: 'payment-receipt.png', mime: 'image/png' },
  { name: 'delivery-confirmation.pdf', mime: 'application/pdf' },
] as const

export interface DemoLoadProgress {
  completed: number
  total: number
  fileName: string
}

export type DemoResult =
  | { ok: true; paymentCase: PaymentCase; imported: number; existing: boolean }
  | { ok: false; message: string; paymentCase?: PaymentCase }

let loadInFlight: Promise<DemoResult> | null = null

export async function findDemoCase(): Promise<PaymentCase | null> {
  const record = await getCase(DEMO_CASE_ID)
  // The marker prevents an ordinary case with the same title from being treated as a demo.
  return record?.isDemo ? record : null
}

/** Idempotent local import; never creates AI facts, findings or an automatic cloud request. */
export function loadDemoCase(onProgress?: (progress: DemoLoadProgress) => void): Promise<DemoResult> {
  if (loadInFlight) return loadInFlight
  loadInFlight = loadDemo(onProgress).finally(() => { loadInFlight = null })
  return loadInFlight
}

async function loadDemo(onProgress?: (progress: DemoLoadProgress) => void): Promise<DemoResult> {
  try {
    let paymentCase = await findDemoCase()
    const existing = Boolean(paymentCase)
    if (!paymentCase) {
      const created = await saveNewCase({
        title: 'Meridian Traders · Website Design & Development',
        description: 'SYNTHETIC DEMO CASE · Fictional project for Morgan Digital Studio.\nClient: Meridian Traders · Contact: Daniel Carter\nProject: Website Design & Development · Freelancer: Alex Morgan',
        currency: 'USD',
        demo: true,
      })
      if (!created.ok) return { ok: false, message: created.error.message }
      paymentCase = created.case
      if (!paymentCase.isDemo) return { ok: false, message: 'The reserved demo case ID is already in use.' }
    }
    const currentDocuments = await listDocuments(paymentCase.id)
    // A failed processing job is retained for a user-visible retry in Documents.
    // Do not create a duplicate copy just because OCR or PDF extraction failed.
    const importedNames = new Set(currentDocuments.map((document) => document.displayName))
    let imported = 0
    for (const [index, file] of DEMO_FILES.entries()) {
      onProgress?.({ completed: index, total: DEMO_FILES.length, fileName: file.name })
      if (importedNames.has(file.name)) continue
      // Same-origin, static fictional assets. This fetch does not transmit any case data.
      const response = await fetch(`${import.meta.env.BASE_URL}demo-assets/${file.name}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('asset_unavailable')
      const bytes = new Uint8Array(await response.arrayBuffer())
      const result = await importAndProcess({ caseId: paymentCase.id, fileName: file.name, mimeType: file.mime, bytes })
      if (!result.ok) return { ok: false, paymentCase, message: `Could not import ${file.name}: ${result.error?.message ?? 'Try again.'}` }
      importedNames.add(file.name)
      imported += 1
    }
    onProgress?.({ completed: DEMO_FILES.length, total: DEMO_FILES.length, fileName: '' })
    return { ok: true, paymentCase, imported, existing }
  } catch {
    return { ok: false, message: 'Demo files could not be loaded. Check your connection and try again; files already imported remain local.' }
  }
}

/** Deletes only the marked demo through the existing atomic case cascade. */
export async function resetDemoCase(): Promise<{ ok: boolean; message?: string }> {
  try {
    const record = await findDemoCase()
    if (!record) return { ok: false, message: 'The demo case is no longer on this device.' }
    await cancelCaseProcessing(record.id)
    const deleted = await deleteCase(record.id)
    return deleted.ok ? { ok: true } : { ok: false, message: deleted.error.message }
  } catch {
    return { ok: false, message: 'Could not remove the demo case from local storage. Try again.' }
  }
}
