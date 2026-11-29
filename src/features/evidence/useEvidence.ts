import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CaseDocument } from '../../domain/documents/document'
import type { PaymentCase } from '../../domain/cases/case'
import type { EvidenceFact } from '../../domain/evidence'
import { FACT_KINDS } from '../../domain/evidence'
import type { FactWithSource } from '../../application/evidence/extraction-service'
import { listReviewFacts } from '../../infrastructure/storage/fact-repository'
import {
  cancelExtraction,
  editFact,
  reviewSelectedFacts as reviewSelectedFactsFromService,
  getExtractionProgress,
  onExtractionProgress,
  reviewFact,
} from '../../application/evidence/extraction-service'
import type { LocalFactExtractor } from '../../application/ports/local-fact-extractor'
import type { EvidenceError } from '../../domain/evidence'
import { eligibleReviewIds } from '../../domain/evidence/review-selection'
import { useModelPreparation } from './model-preparation'

export interface FactWithSourceState {
  fact: EvidenceFact
  source: { pageNumber: number | null; lineStart: number; lineEnd: number; text: string } | null
  documentName: string | null
}

/** Chrome's built-in Prompt API is the only supported Web on-device model. */
export function hasOnDevicePromptApi(browser: object): boolean {
  return 'LanguageModel' in browser && typeof browser.LanguageModel !== 'undefined'
}

export interface ExtractionRunState {
  documentId: string
  processedBlocks: number
  totalBlocks: number
  savedFacts: number
  skippedBlocks: number
  proposedFacts: number
  invalidFacts: number
  unmatchedQuotes: number
  phase: 'running' | 'done' | 'failed' | 'cancelled'
}

/**
 * The single hook owning the evidence review workflow for one case.
 *
 * The extractor instance is injected once (the on-device adapter in the app;
 * a fake in tests) — this hook itself has no Firebase import, keeping the
 * privacy boundary in infrastructure only.
 */
export function useEvidence(
  paymentCase: PaymentCase,
  extractor: LocalFactExtractor,
  importAndExtract: (documentId: string, extractor: LocalFactExtractor) => Promise<{ ok: boolean; savedFacts?: number; skippedBlocks?: number; proposedFacts?: number; invalidFacts?: number; unmatchedQuotes?: number; error?: EvidenceError }>,
  documentIds: readonly string[] = [],
) {
  const [facts, setFacts] = useState<FactWithSourceState[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [runs, setRuns] = useState<Record<string, ExtractionRunState>>({})
  const model = useModelPreparation()
  const { checkAvailability, prepare: prepareSharedModel, markUnavailable, markUnsupported } = model
  const modelReadiness = model.readiness
  const preparing = modelReadiness === 'checking' || modelReadiness === 'preparing'
  const prepareProgress = model.progress
  const [actionError, setActionError] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null)
  const documentIdKey = documentIds.join('\u0000')
  const caseDocumentIds = useMemo(() => new Set(documentIdKey ? documentIdKey.split('\u0000') : []), [documentIdKey])

  const refresh = useCallback(async () => {
    try {
      const rows: FactWithSource[] = await listReviewFacts(paymentCase.id)
      setFacts(
        rows.map((row) => ({
          fact: row.fact,
          source: row.block
            ? {
                pageNumber: row.block.pageNumber,
                lineStart: row.block.lineStart,
                lineEnd: row.block.lineEnd,
                text: row.block.text,
              }
            : null,
          documentName: row.documentName,
        })),
      )
      setStatus('ready')
      setErrorMessage(null)
    } catch {
      setStatus('error')
      setErrorMessage('Opening this case’s facts failed. Your data is not lost — try again.')
    }
  }, [paymentCase.id])

  useEffect(() => {
    const supported = typeof window !== 'undefined' && hasOnDevicePromptApi(window)
    void checkAvailability(supported)
  }, [paymentCase.id, checkAvailability])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const rows = await listReviewFacts(paymentCase.id)
        if (cancelled) return
        setFacts(
          rows.map((row) => ({
            fact: row.fact,
            source: row.block
              ? {
                  pageNumber: row.block.pageNumber,
                  lineStart: row.block.lineStart,
                  lineEnd: row.block.lineEnd,
                  text: row.block.text,
                }
              : null,
            documentName: row.documentName,
          })),
        )
        const initialRuns = Object.fromEntries(
          [...caseDocumentIds]
            .map((id) => [id, getExtractionProgress(id)] as const)
            .filter((entry): entry is readonly [string, NonNullable<ReturnType<typeof getExtractionProgress>>] => entry[1] !== null),
        )
        setRuns(initialRuns)
        setActiveDocumentId(Object.values(initialRuns).find((run) => run.phase === 'running')?.documentId ?? null)
        setStatus('ready')
      } catch {
        if (!cancelled) {
          setStatus('error')
          setErrorMessage('Opening this case’s facts failed. Your data is not lost — try again.')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [paymentCase.id, documentIdKey, caseDocumentIds])

  useEffect(() => {
    const unsubscribe = onExtractionProgress((event) => {
      if (!caseDocumentIds.has(event.documentId)) return
      const nextRun = {
        documentId: event.documentId,
        processedBlocks: event.processedBlocks,
        totalBlocks: event.totalBlocks,
        savedFacts: event.savedFacts,
        skippedBlocks: event.skippedBlocks,
        proposedFacts: event.proposedFacts,
        invalidFacts: event.invalidFacts,
        unmatchedQuotes: event.unmatchedQuotes,
        phase: event.phase,
      }
      setRuns((previous) => ({ ...previous, [event.documentId]: nextRun }))
      if (event.phase === 'running') setActiveDocumentId(event.documentId)
      else setActiveDocumentId((previous) => previous === event.documentId ? null : previous)
      if (event.phase === 'done' || event.phase === 'failed' || event.phase === 'cancelled') {
        void refresh()
      }
    })
    return unsubscribe
  }, [refresh, caseDocumentIds])

  const prepareModel = useCallback(async () => {
    if (preparing || modelReadiness === 'ready') return
    setActionError(null)
    const supported = typeof window !== 'undefined' && hasOnDevicePromptApi(window)
    await prepareSharedModel(supported)
    if (!supported) setActionError('On-device AI requires supported desktop Chrome with the Prompt API enabled. Use manual fact entry in this browser; private document text will not be sent to cloud AI.')
    else if (model.readiness === 'unavailable' || model.readiness === 'failed') setActionError(model.errorMessage)
  }, [preparing, modelReadiness, prepareSharedModel, model.readiness, model.errorMessage])

  const extract = useCallback(
    async (document: CaseDocument) => {
      setActionError(null)
      setActiveDocumentId(document.id)
      if (typeof window !== 'undefined' && !hasOnDevicePromptApi(window)) {
        setActiveDocumentId(null)
        markUnsupported()
        setActionError('On-device AI requires supported desktop Chrome with the Prompt API enabled. Use manual fact entry in this browser; private document text will not be sent to cloud AI.')
        return
      }
      let outcome: Awaited<ReturnType<typeof importAndExtract>>
      try {
        outcome = await importAndExtract(document.id, extractor)
      } catch {
        setActiveDocumentId(null)
        setActionError('Starting on-device extraction failed. Please try again; your documents remain local.')
        return
      }
      setActiveDocumentId(null)
      if (!outcome.ok) {
        setActionError(outcome.error?.message ?? 'On-device extraction failed.')
        if (outcome.error?.code === 'model_unavailable') { markUnavailable() }
        return
      }
      if ((outcome.savedFacts ?? 0) === 0) {
        setActionError(
          (outcome.skippedBlocks ?? 0) > 0
            ? 'No suggestions saved: one or more on-device requests failed. Check the run details below; you can retry or add facts manually.'
            : (outcome.proposedFacts ?? 0) === 0
              ? 'The on-device model returned no fact suggestions. The document text is still available; try again or add facts manually.'
              : 'No suggestions passed validation. Check invalid fields and unmatched quotes below; you can retry or add facts manually.',
        )
      }
    },
    [extractor, importAndExtract, markUnsupported, markUnavailable],
  )

  const cancel = useCallback((documentId: string) => {
    cancelExtraction(documentId)
  }, [])

  const reviewSelected = useCallback(async (selected: ReadonlySet<string>, action: 'confirm' | 'reject') => {
    if (reviewing) return
    const ids = eligibleReviewIds(facts.map(({ fact }) => fact), selected)
    if (ids.length === 0) return
    setReviewing(true)
    setActionError(null)
    try {
      const result = await reviewSelectedFactsFromService(ids, action)
      if (!result.ok) {
        setActionError(result.error.message)
        return
      }
      await refresh()
      const changedCount = ids.length - result.updated.length
      if (changedCount > 0) setActionError(`${changedCount} selected fact(s) changed or lost their source before review; they were not approved.`)
    } finally {
      setReviewing(false)
    }
  }, [facts, reviewing, refresh])

  const review = useCallback(
    async (factId: string, action: 'confirm' | 'reject' | 'dispute' | 'restore') => {
      setActionError(null)
      const result = await reviewFact(factId, action)
      if (!result.ok) setActionError(result.error.message)
      await refresh()
    },
    [refresh],
  )

  const edit = useCallback(
    async (
      factId: string,
      input: { statement: string; amount: EvidenceFact['amount']; date: EvidenceFact['date'] },
    ) => {
      setActionError(null)
      const result = await editFact(factId, input)
      if (!result.ok) return result
      await refresh()
      return result
    },
    [refresh],
  )

  return {
    facts,
    status,
    errorMessage,
    runs,
    model,
    modelReadiness,
    preparing,
    reviewing,
    activeDocumentId,
    reviewSelected,
    prepareProgress,
    actionError,
    factKinds: FACT_KINDS,
    refresh,
    prepareModel,
    extract,
    cancel,
    review,
    edit,
    dismissActionError: () => setActionError(null),
  }
}

