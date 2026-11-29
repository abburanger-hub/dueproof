import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  Quote,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import type { CaseDocument } from '../../domain/documents/document'
import type { PaymentCase } from '../../domain/cases/case'
import type { EvidenceFact, FactKind } from '../../domain/evidence'
import { FACT_KINDS, formatMinorUnits, supportedMinorUnitDigits } from '../../domain/evidence'
import { createManualFact } from '../../domain/evidence/fact'
import { parseDateFromQuote } from '../../domain/evidence/parse'
import { putFact } from '../../infrastructure/storage/fact-repository'
import { Badge } from '../../shared/ui/badge'
import { Button } from '../../shared/ui/button'
import { Dialog } from '../../shared/ui/dialog'
import { Field } from '../../shared/ui/field'
import { Select, TextArea, TextInput } from '../../shared/ui/input'
import { useEvidence, type ExtractionRunState, type FactWithSourceState } from './useEvidence'
import type { LocalFactExtractor } from '../../application/ports/local-fact-extractor'
import type { EvidenceError } from '../../domain/evidence'
import { extractDocumentFacts } from '../../application/evidence/extraction-service'
import { ProcessingSteps } from '../documents/ProcessingSteps'

export interface EvidencePanelProps {
  paymentCase: PaymentCase
  documents: CaseDocument[]
  extractor: LocalFactExtractor
}

const STATUS_LABELS: Record<EvidenceFact['status'], string> = {
  proposed: 'Needs review',
  user_reviewed: 'Reviewed',
  rejected: 'Rejected',
  disputed: 'Disputed',
  unresolved: 'Unresolved',
}

/**
 * Evidence review workspace for one case.
 *
 * Everything here is local and privacy-preserving: extraction runs through
 * the injected on-device extractor, facts are stored locally, and the user's
 * review is the only path from `proposed` to `user_reviewed`.
 */
export function EvidencePanel({ paymentCase, documents, extractor }: EvidencePanelProps) {
  const evidence = useEvidence(paymentCase, extractor, extractDocumentFacts)

  const [editing, setEditing] = useState<FactWithSourceState | null>(null)
  const [viewing, setViewing] = useState<FactWithSourceState | null>(null)

  const readyDocuments = useMemo(
    () => documents.filter((document) => document.processingState === 'ready'),
    [documents],
  )

  const proposedCount = evidence.facts.filter((f) => f.fact.status === 'proposed').length
  const reviewedCount = evidence.facts.filter((f) => f.fact.status === 'user_reviewed').length

  const runFor = (documentId: string): ExtractionRunState | null =>
    evidence.runs[documentId]?.phase === 'running' ? evidence.runs[documentId] : null

  return (
    <section
      aria-labelledby="evidence-facts-heading"
      className="rounded-xl border border-line bg-white p-5 shadow-card sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">02 / Understand</p>
          <h2 id="evidence-facts-heading" className="mt-1 text-xl font-semibold text-slate-900">
            Evidence facts
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Candidate facts are extracted <strong>on this device only</strong>. Nothing is
            uploaded. You review each suggestion before it counts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {proposedCount > 0 && <Badge tone="accent">{proposedCount} to review</Badge>}
          {reviewedCount > 0 && <Badge tone="positive">{reviewedCount} reviewed</Badge>}
          {evidence.modelReadiness === 'unsupported' ? (
            <Badge tone="caution">Local AI not supported here</Badge>
          ) : evidence.modelReadiness === 'unavailable' ? (
            <Badge tone="caution">On-device model unavailable</Badge>
          ) : evidence.modelReadiness === 'ready' ? (
            <Badge tone="positive">Model ready</Badge>
          ) : (
            <Badge tone="neutral">Model not checked</Badge>
          )}
        </div>
      </div>

      {evidence.modelReadiness === 'unsupported' && (
        <p role="status" className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This browser cannot run DueProof’s on-device AI. Use supported desktop Chrome with the Prompt API enabled, or add facts manually here. Your private document text will not fall back to the cloud.
        </p>
      )}
      {evidence.modelReadiness !== 'ready' && evidence.modelReadiness !== 'unsupported' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-muted px-4 py-3">
          <p className="text-sm text-slate-700">
            On-device extraction needs the local model prepared once (Chrome downloads it on
            first use — a user click is required).
          </p>
          <Button
            onClick={() => void evidence.prepareModel()}
            disabled={evidence.preparing}
          >
            {evidence.preparing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Preparing… {evidence.prepareProgress !== null
                  ? `${Math.round(evidence.prepareProgress * 100)}%`
                  : ''}
              </>
            ) : (
              'Prepare on-device model'
            )}
          </Button>
        </div>
      )}

      {evidence.actionError && (
        <p
          role="alert"
          className="mt-3 flex items-start justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {evidence.actionError}
          </span>
          <Button variant="ghost" size="sm" onClick={evidence.dismissActionError}>
            Dismiss
          </Button>
        </p>
      )}

      {documents.length === 0 && (
        <p className="mt-4 text-sm text-slate-600">
          Import documents for this case first — facts are extracted from their text.
        </p>
      )}

      {readyDocuments.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Extract with on-device AI
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {readyDocuments.map((document) => {
              const run = runFor(document.id)
              const isRunning = run !== null
              return (
                <li
                  key={document.id}
                  className="rounded-xl border border-line bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-semibold text-slate-800">{document.displayName}</span>
                  {isRunning && run ? (
                    <span className="flex items-center gap-3 text-xs text-slate-600">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      {run.processedBlocks}/{run.totalBlocks} blocks · {run.savedFacts} facts
                      <Button variant="ghost" size="sm" onClick={() => evidence.cancel(document.id)}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={evidence.modelReadiness === 'unsupported'}
                      onClick={() => void evidence.extract(document)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Extract facts
                    </Button>
                  )}
                  </div>
                  <ProcessingSteps
                    document={document}
                    run={evidence.runs[document.id]}
                    factsCount={evidence.facts.filter(({ fact }) => fact.documentId === document.id).length}
                  />
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {evidence.status === 'loading' && (
        <div className="mt-4 space-y-2" role="status" aria-label="Loading this case's facts">
          <div className="h-20 animate-pulse rounded-xl bg-surface-muted" />
          <div className="h-20 animate-pulse rounded-xl bg-surface-muted" />
          <span className="sr-only">Loading this case’s facts…</span>
        </div>
      )}

      {evidence.status === 'error' && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2">
          <p className="text-sm text-amber-800">{evidence.errorMessage}</p>
          <Button variant="secondary" size="sm" onClick={() => void evidence.refresh()}>
            Try again
          </Button>
        </div>
      )}

      {evidence.status === 'ready' && evidence.facts.length === 0 && (
        <p className="mt-4 text-sm text-slate-600">
          No facts yet. Extract suggestions on-device, or add facts manually — manual entry
          always works, even without the model.
        </p>
      )}

      <div className="mt-6 rounded-md border border-line bg-surface-muted px-4 py-4">
        <p className="text-sm font-semibold text-slate-800">Add a fact manually</p>
        <p className="mt-1 text-xs text-slate-600">
          Manual facts count as reviewed immediately — they are your own record of what
          happened. Amounts are optional; dates are read from the date phrase.
        </p>
        <ManualFactForm caseId={paymentCase.id} currency={paymentCase.currency} onSaved={evidence.refresh} />
      </div>

      {evidence.status === 'ready' && evidence.facts.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3">
          {evidence.facts.map((entry) => {
            const { fact, source, documentName } = entry
            const isProposed = fact.status === 'proposed'
            return (
              <li
                key={fact.id}
                className={
                  'rounded-xl border px-4 py-4 transition-colors duration-150 ' +
                  (isProposed ? 'border-accent/40 bg-accent/5' : 'border-line')
                }
                data-fact-status={fact.status}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={isProposed ? 'accent' : 'neutral'}>{fact.kind}</Badge>
                      <Badge
                        tone={
                          fact.status === 'user_reviewed'
                            ? 'positive'
                            : fact.status === 'disputed'
                              ? 'caution'
                              : 'neutral'
                        }
                      >
                        {STATUS_LABELS[fact.status]}
                      </Badge>
                      {fact.amount && (
                        <Badge tone={fact.amount.currencyMismatch ? 'caution' : 'neutral'}>
                          {formatMinorUnits(fact.amount.minorUnits, fact.amount.currency)}
                          {fact.amount.ambiguous ? ' · ambiguous' : ''}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-medium text-slate-900">{fact.statement}</p>
                    {fact.date && (
                      <p className="mt-1 text-xs text-slate-600">
                        Date phrase: “{fact.date.text}”
                        {fact.date.iso ? ` (≈ ${fact.date.iso})` : ''} · precision: {fact.date.precision}
                      </p>
                    )}
                    {source ? (
                      <p className="mt-2 text-xs text-slate-500">
                        Source: {documentName ?? 'document'}
                        {source.pageNumber !== null ? ` · page ${source.pageNumber}` : ''} · lines{' '}
                        {source.lineStart}–{source.lineEnd}
                        {fact.sourceVersion !== null ? ` · text v${fact.sourceVersion}` : ''}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">
                        {fact.manual ? 'Added manually' : 'Source no longer available'}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {fact.quote && (
                      <Button variant="ghost" size="sm" onClick={() => setViewing(entry)}>
                        <Quote className="h-3.5 w-3.5" aria-hidden="true" />
                        Quote
                      </Button>
                    )}
                    {isProposed && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void evidence.review(fact.id, 'confirm')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Confirm
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void evidence.review(fact.id, 'reject')}
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </Button>
                      </>
                    )}
                    {fact.status !== 'proposed' && (
                      <Button variant="ghost" size="sm" onClick={() => setEditing(entry)}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
                </li>
              )
            })}
          </ul>
      )}

      {viewing && (
        <Dialog
          onClose={() => setViewing(null)}
          title="Source quote"
          description="The exact excerpt this fact was extracted from, verified against the document text on this device."
        >
          <pre className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface-muted p-3 text-sm text-slate-800">
            {viewing.fact.quote}
          </pre>
          {viewing.source && (
            <p className="mt-2 text-xs text-slate-500">
              Matched at characters {viewing.fact.charStart}–{viewing.fact.charEnd} of the block
              {viewing.fact.normalizedMatch ? ' (whitespace-normalized match)' : ' (exact match)'}.
            </p>
          )}
        </Dialog>
      )}

      {editing && (
        <EditFactDialog
          entry={editing}
          onSave={async (input) => {
            const result = await evidence.edit(editing.fact.id, input)
            if (result.ok) setEditing(null)
            return result
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  )
}

function ManualFactForm({
  caseId,
  currency,
  onSaved,
}: {
  caseId: string
  currency: string
  onSaved: () => Promise<void>
}) {
  const [kind, setKind] = useState<EvidenceFact['kind']>('commitment')
  const [statement, setStatement] = useState('')
  const [amountText, setAmountText] = useState('')
  const [dateText, setDateText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const KIND_LABELS: Record<string, string> = {
    agreement: 'Agreement',
    deliverable: 'Deliverable',
    commitment: 'Commitment',
    deadline: 'Deadline',
    delivery: 'Delivery',
    approval: 'Approval',
    invoice: 'Invoice',
    payment: 'Payment',
    credit: 'Credit / discount',
    dispute: 'Dispute',
    scope_change: 'Scope change',
    other: 'Other',
  }

  const submit = async () => {
    setError(null)
    const trimmed = statement.trim()
    if (trimmed.length === 0) {
      setError('Write a short statement first.')
      return
    }
    let amount: EvidenceFact['amount'] = null
    const trimmedAmount = amountText.trim()
    if (trimmedAmount.length > 0) {
      const numeric = Number(trimmedAmount)
      if (!Number.isFinite(numeric) || numeric < 0) {
        setError('Amount must be a positive number, or leave it empty.')
        return
      }
      const digits = supportedMinorUnitDigits(currency)
      amount = {
        minorUnits: Math.round(numeric * 10 ** digits),
        currency,
        ambiguous: false,
        currencyMismatch: false,
      }
    }
    let date: EvidenceFact['date'] = null
    const trimmedDate = dateText.trim()
    if (trimmedDate.length > 0) {
      const parsed = parseDateFromQuote(trimmedDate)
      if (!parsed || parsed.precision === 'unresolved') {
        setError('Could not read that date. Try a form like “12 March 2026” or “2026-03-12”.')
        return
      }
      date = parsed
    }
    setSaving(true)
    try {
      const created = createManualFact({
        id: crypto.randomUUID(),
        caseId,
        kind,
        statement: trimmed,
        amount,
        date,
        createdAt: Date.now(),
      })
      if (!created.ok) {
        setError(created.error.message)
        return
      }
      const saved = await putFact(created.fact)
      if (!saved.ok) {
        setError(saved.error.message)
        return
      }
      setStatement('')
      setAmountText('')
      setDateText('')
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Fact type" htmlFor="manual-fact-kind">
          {(control) => (
            <Select
              {...control}
              value={kind}
              onChange={(event) => setKind(event.target.value as EvidenceFact['kind'])}
            >
              {FACT_KINDS.map((option) => (
                <option key={option} value={option}>
                  {KIND_LABELS[option] ?? option}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Date phrase (optional)" htmlFor="manual-fact-date" hint="e.g. “12 March 2026”.">
          {(control) => (
            <TextInput
              {...control}
              value={dateText}
              onChange={(event) => setDateText(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Statement" htmlFor="manual-fact-statement" hint="One short, neutral sentence.">
        {(control) => (
          <TextInput
            {...control}
            value={statement}
            maxLength={200}
            placeholder="Client confirmed the final milestone by email"
            onChange={(event) => setStatement(event.target.value)}
          />
        )}
      </Field>
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto]">
        <Field label={`Amount in ${currency} (optional)`} htmlFor="manual-fact-amount">
          {(control) => (
            <TextInput
              {...control}
              inputMode="decimal"
              placeholder="24000"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
            />
          )}
        </Field>
        <Button onClick={() => void submit()} disabled={saving}>
          Add fact
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

function EditFactDialog({
  entry,
  onSave,
  onClose,
}: {
  entry: FactWithSourceState
  onSave: (input: {
    statement: string
    amount: EvidenceFact['amount']
    date: EvidenceFact['date']
  }) => Promise<{ ok: boolean; error?: EvidenceError }>
  onClose: () => void
}) {
  const [statement, setStatement] = useState(entry.fact.statement)
  const [amountText, setAmountText] = useState(
    entry.fact.amount ? String(entry.fact.amount.minorUnits / 100) : '',
  )
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const amount = entry.fact.amount
    const parsedAmount = amountText.trim().length > 0 ? Number(amountText) : null
    if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
      setError('Enter a valid amount or leave it empty.')
      return
    }
    const result = await onSave({
      statement,
      amount:
        amount && parsedAmount !== null
          ? { ...amount, minorUnits: Math.round(parsedAmount * 100) }
          : amount,
      date: entry.fact.date,
    })
    if (!result.ok) setError(result.error?.message ?? 'Saving the fact failed.')
  }

  return (
    <Dialog
      onClose={onClose}
      title="Review fact"
      description="Editing a fact marks it as reviewed by you. The source quote stays unchanged."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Statement" htmlFor="edit-statement" hint="A short neutral restatement.">
          {(control) => (
            <TextArea
              {...control}
              rows={2}
              value={statement}
              maxLength={200}
              onChange={(event) => setStatement(event.target.value)}
            />
          )}
        </Field>
        {entry.fact.amount && (
          <Field
            label={`Amount (${entry.fact.amount.currency})`}
            htmlFor="edit-amount"
            hint="Correct the figure if the extraction read it wrong."
          >
            {(control) => (
              <TextInput
                {...control}
                inputMode="decimal"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
              />
            )}
          </Field>
        )}
        {entry.fact.kind as FactKind}
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}

