/**
 * Evidence extraction service — orchestrates local-only fact extraction.
 *
 * One job per document at a time. The flow per block:
 *   port.extract (on-device) → domain validation → quote verification →
 *   dedupe → cap → save as `proposed`.
 *
 * Privacy guarantees enforced here:
 * - The only extractor implementation is the on-device adapter. There is no
 *   cloud branch anywhere in this service.
 * - A block that fails validation is SKIPPED (counted), never guessed.
 * - Cancellation stops between blocks; already-saved facts persist.
 * - Every failure maps to a safe error code; raw driver text never surfaces.
 */

import type { EvidenceError, EvidenceFact } from '../../domain/evidence'
import { evidenceError } from '../../domain/evidence'
import { applyFactStatus, applyFactEdit } from '../../domain/evidence'
import {
  capProposals,
  createFactFromProposal,
  dedupeProposals,
  toCandidateProposal,
} from '../../domain/evidence'
import type { LocalFactExtractor } from '../ports/local-fact-extractor'
import {
  applyReview,
  reviewSelectedFacts as reviewSelectedFactsFromStorage,
  getCaseCurrency,
  listCaseFacts,
  putFact,
  saveProposedFacts,
  type FactWithSource,
} from '../../infrastructure/storage/fact-repository'
import { getDocument, getBlocks } from '../../infrastructure/storage/document-repository'

export interface ExtractionProgress {
  documentId: string
  processedBlocks: number
  totalBlocks: number
  /** Facts saved so far in this run. */
  savedFacts: number
  /** Model candidates returned, including those rejected by verification. */
  proposedFacts: number
  /** Candidates with invalid fields or kind. */
  invalidFacts: number
  /** Candidates without a verifiable source quote. */
  unmatchedQuotes: number
  /** Blocks whose model request or storage write failed. */
  skippedBlocks: number
  phase: 'running' | 'done' | 'failed' | 'cancelled'
}

type Listener = (event: ExtractionProgress) => void

const listeners = new Set<Listener>()
const latestProgress = new Map<string, ExtractionProgress>()

export function onExtractionProgress(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getExtractionProgressSnapshot(): ExtractionProgress[] {
  return [...latestProgress.values()]
}

export function getExtractionProgress(documentId: string): ExtractionProgress | null {
  return latestProgress.get(documentId) ?? null
}

function emit(event: ExtractionProgress): void {
  latestProgress.set(event.documentId, event)
  for (const listener of listeners) listener(event)
}

const active = new Map<string, { controller: AbortController }>()

export interface ExtractionOutcome {
  ok: boolean
  savedFacts?: number
  skippedBlocks?: number
  proposedFacts?: number
  invalidFacts?: number
  unmatchedQuotes?: number
  error?: EvidenceError
}

/** Whether extraction is currently running for a document. */
export function isExtractionRunning(documentId: string): boolean {
  return active.has(documentId)
}

/**
 * Runs on-device extraction for every block of a document.
 * The document must be in `ready` state with extracted blocks.
 */
export async function extractDocumentFacts(
  documentId: string,
  extractor: LocalFactExtractor,
): Promise<ExtractionOutcome> {
  if (active.has(documentId)) return { ok: false, error: evidenceError('already_running') }

  const document = await getDocument(documentId)
  if (!document) return { ok: false, error: evidenceError('not_found') }
  if (document.processingState !== 'ready') return { ok: false, error: evidenceError('not_ready') }

  const caseCurrency = (await getCaseCurrency(document.caseId)) ?? 'INR'

  const blocks = await getBlocks(documentId)
  const totalBlocks = blocks.length
  const controller = new AbortController()
  active.set(documentId, { controller })
  // Publish immediately, before the first model request, so a remounted view
  // can show that this document is already being analyzed.
  emit({ documentId, processedBlocks: 0, totalBlocks, savedFacts: 0, proposedFacts: 0, invalidFacts: 0, unmatchedQuotes: 0, skippedBlocks: 0, phase: totalBlocks === 0 ? 'done' : 'running' })
  if (totalBlocks === 0) {
    active.delete(documentId)
    return { ok: true, savedFacts: 0, skippedBlocks: 0, proposedFacts: 0, invalidFacts: 0, unmatchedQuotes: 0 }
  }

  let processed = 0
  let savedFacts = 0
  let proposedFacts = 0
  let invalidFacts = 0
  let unmatchedQuotes = 0
  let skipped = 0

  const progress = (phase: ExtractionProgress['phase']): ExtractionProgress => ({
    documentId, processedBlocks: processed, totalBlocks, savedFacts,
    proposedFacts, invalidFacts, unmatchedQuotes, skippedBlocks: skipped, phase,
  })
  const emitRunning = () => emit(progress('running'))

  try {
    for (const block of blocks) {
      if (controller.signal.aborted) break

      const extraction = await extractor.extract(
        { block: { id: block.id, text: block.text }, caseCurrency },
        controller.signal,
      )

      if (!extraction.ok) {
        if (extraction.error.code === 'cancelled') break
        // A failed block is skipped, not fatal: partial extraction is still
        // useful, and the user can retry or add facts manually.
        skipped += 1
        processed += 1
        emitRunning()
        continue
      }

      proposedFacts += extraction.rawProposals.length
      const validated = extraction.rawProposals.map((raw) => toCandidateProposal(raw))
      invalidFacts += validated.filter((outcome) => !outcome.ok).length

      const proposals = dedupeProposals(
        validated.flatMap((outcome) => (outcome.ok ? [outcome.proposal] : [])),
      )
      const capped = capProposals(proposals)

      const created: Array<Omit<EvidenceFact, 'id'>> = []
      for (const proposal of capped) {
        const fact = createFactFromProposal(proposal, {
          caseId: document.caseId,
          documentId,
          blockId: block.id,
          blockText: block.text,
          sourceVersion: document.textVersion,
          now: Date.now(),
          caseCurrency,
        }, 'pending')
        if (fact.ok) created.push(fact.fact)
        else unmatchedQuotes += 1
      }

      if (created.length > 0) {
        const saved = await saveProposedFacts(created)
        if (saved.ok) savedFacts += saved.value.length
        else skipped += 1
      }

      processed += 1
      emitRunning()
    }

    const cancelled = controller.signal.aborted
    emit(progress(cancelled ? 'cancelled' : 'done'))
    const counts = { savedFacts, skippedBlocks: skipped, proposedFacts, invalidFacts, unmatchedQuotes }
    return cancelled
      ? { ok: false, error: evidenceError('cancelled'), ...counts }
      : { ok: true, ...counts }
  } catch {
    emit(progress('failed'))
    return { ok: false, error: evidenceError('extraction_failed') }
  } finally {
    active.delete(documentId)
  }
}

/** Cancels a running extraction; completed facts remain saved. */
export function cancelExtraction(documentId: string): void {
  active.get(documentId)?.controller.abort()
}

/* ------------------------------------------------------------------ */
/* Review operations (called by the UI)                               */
/* ------------------------------------------------------------------ */

export type ReviewAction = 'confirm' | 'reject' | 'dispute' | 'restore'

export async function reviewSelectedFacts(
  factIds: readonly string[],
  action: 'confirm' | 'reject',
) {
  return reviewSelectedFactsFromStorage(factIds, action)
}

export async function reviewFact(
  factId: string,
  action: ReviewAction,
): Promise<{ ok: true; fact: EvidenceFact } | { ok: false; error: EvidenceError }> {
  const result = await applyReview(factId, (fact, now) => applyFactStatus(fact, action, now))
  if (!result.ok) return result
  return { ok: true, fact: result.value }
}

export async function editFact(
  factId: string,
  input: { statement: string; amount: EvidenceFact['amount']; date: EvidenceFact['date'] },
): Promise<{ ok: true; fact: EvidenceFact } | { ok: false; error: EvidenceError }> {
  const result = await applyReview(factId, (fact) => fact)
  if (!result.ok) return result
  const next = applyFactEdit(result.value, input, Date.now())
  if (!next.ok) return next
  const saved = await putFact(next.fact)
  if (!saved.ok) return saved
  return { ok: true, fact: saved.value }
}

export { listCaseFacts }
export type { FactWithSource }

