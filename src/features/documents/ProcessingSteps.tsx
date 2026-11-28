import { Check, Circle, FileCheck2, FileText, Loader2, ScanText, Sparkles, XCircle } from 'lucide-react'
import type { CaseDocument } from '../../domain/documents/document'
import type { ExtractionRunState } from '../evidence/useEvidence'
import { cn } from '../../shared/ui/lib/cn'

/** Six user-facing milestones; the AI milestones are never presented as completed until a real run finishes. */
const stages = [
  { label: 'Document uploaded', icon: FileCheck2 },
  { label: 'Reading document', icon: FileText },
  { label: 'Extracting text / running local OCR', icon: ScanText },
  { label: 'Analysing on-device', icon: Sparkles },
  { label: 'Identifying facts', icon: ScanText },
  { label: 'Extraction completed', icon: Check },
] as const

export function ProcessingSteps({ document, progress, run, factsCount = 0 }: {
  document: CaseDocument
  progress?: { phase: 'preparing' | 'extracting' | 'rendering' | 'ocr' | 'saving'; percent: number | null; pageNumber?: number }
  run?: ExtractionRunState | null
  factsCount?: number
}) {
  const docReady = document.processingState === 'ready'
  const docFailed = document.processingState === 'failed' || document.processingState === 'cancelled'
  const extracting = run?.documentId === document.id ? run : null
  const textStage = docReady ? 3 : progress && progress.phase !== 'preparing' ? 3 : 2
  const current = docReady ? extracting?.phase === 'running' ? 4 : extracting?.phase === 'done' ? 6 : 4 : textStage
  const errorStage = docFailed ? 3 : extracting?.phase === 'failed' ? 4 : extracting?.phase === 'cancelled' ? 4 : -1
  const ocrNeeded = document.kind === 'image' || (document.kind === 'pdf' && (document.ocrPages ?? 0) > 0) || progress?.phase === 'ocr' || progress?.phase === 'rendering'
  return <div className="mt-4 rounded-xl border border-line bg-surface-muted/60 p-4" aria-label={`Processing stages for ${document.displayName}`}>
    <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{stages.map(({ label, icon: Icon }, index) => {
      const step = index + 1
      const failed = step === errorStage
      const completed = (step < current && !failed && errorStage === -1) || (step < errorStage) || (step === 6 && current === 6)
      const awaiting = docReady && !extracting && step >= 4
      const active = !failed && step === current && !awaiting && document.processingState !== 'pending'
      return <li key={label} className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs', failed ? 'text-red-700' : completed ? 'text-emerald-700' : active ? 'font-semibold text-accent' : 'text-slate-500')}>
        {failed ? <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> : completed ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : active ? <Loader2 className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" /> : awaiting ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Circle className="h-4 w-4 shrink-0" aria-hidden="true" />}
        <span>{step === 3 ? ocrNeeded ? 'Running local OCR' : 'Extracting selectable text' : label}{awaiting && step === 4 && !extracting ? ' · start separately' : ''}</span>
      </li>
    })}</ol>
    {document.processingState === 'processing' && <p role="status" className="mt-3 text-xs text-slate-600">{progress ? `${progress.phase === 'preparing' ? 'Preparing local document' : progress.phase === 'extracting' ? 'Reading pages and extracting selectable text' : progress.phase === 'rendering' ? 'Rendering scanned page locally' : progress.phase === 'ocr' ? 'Running local English OCR' : 'Saving extracted text'}${progress.pageNumber ? ` · page ${progress.pageNumber}` : ''}${progress.percent !== null ? ` · ${progress.percent}%` : ' · working…'}` : 'Processing started; waiting for an update…'}</p>}
    {docReady && !extracting && <p className="mt-3 text-xs text-slate-600">Text extraction finished. On-device AI is a separate step: open Evidence facts and select “Extract facts” to run it. {factsCount > 0 ? `${factsCount} fact${factsCount === 1 ? '' : 's'} currently linked to this document.` : 'Fact counts are shown in Evidence facts.'}</p>}
    {extracting?.phase === 'running' && <p role="status" className="mt-3 text-xs text-slate-600">On-device model processed {extracting.processedBlocks} of {extracting.totalBlocks} text blocks · {extracting.savedFacts} fact suggestions saved. Results may be partial until it finishes.</p>}
    {extracting?.phase === 'done' && <p role="status" className={`mt-3 text-xs ${extracting.savedFacts > 0 ? 'text-emerald-700' : 'text-amber-800'}`}>On-device extraction finished · {extracting.savedFacts} fact suggestions saved, {extracting.proposedFacts} proposed, {extracting.invalidFacts} invalid, {extracting.unmatchedQuotes} unmatched quotes, {extracting.skippedBlocks} blocks skipped. {extracting.savedFacts > 0 ? 'Review them before using them.' : extracting.proposedFacts === 0 && extracting.skippedBlocks === 0 ? 'The model returned no candidates; inspect the text or retry.' : 'Inspect the run and retry or add facts manually.'}</p>}
    {extracting?.phase === 'failed' && <p role="alert" className="mt-3 text-xs text-red-700">On-device extraction stopped. Check Evidence facts for details; your document remains on this device.</p>}
    {docFailed && <p role="alert" className="mt-3 text-xs text-red-700">Document processing {document.processingState}. Retry or inspect the error below.</p>}
  </div>
}
