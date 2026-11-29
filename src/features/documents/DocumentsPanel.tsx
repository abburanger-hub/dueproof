import { useRef, useState } from 'react'
import { AlertTriangle, Eye, FileImage, FileText, FolderOpen, RefreshCw, Trash2, UploadCloud, XCircle } from 'lucide-react'
import { OriginalDocumentDialog } from './OriginalDocumentDialog'
import { documentError } from '../../domain/documents/document'
import type { CaseDocument } from '../../domain/documents/document'
import type { PaymentCase } from '../../domain/cases/case'
import { Badge } from '../../shared/ui/badge'
import { Button } from '../../shared/ui/button'
import { useDocuments } from './useDocuments'
import { DocumentViewerDialog } from './DocumentViewerDialog'
import { DeleteDocumentDialog } from './DeleteDocumentDialog'
import { ProcessingSteps } from './ProcessingSteps'

export function DocumentsPanel({ paymentCase }: { paymentCase: PaymentCase }) {
  const { documents, status, errorMessage, importError, progress, pending, refresh, importFiles, retry, cancel, remove, openViewer } = useDocuments(paymentCase)
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [viewer, setViewer] = useState<CaseDocument | null>(null)
  const [original, setOriginal] = useState<CaseDocument | null>(null)
  const [deleting, setDeleting] = useState<CaseDocument | null>(null)

  const handleFiles = async (files: FileList | null) => { if (files?.length) await importFiles(Array.from(files)) }
  return <section aria-labelledby="evidence-heading" className="rounded-xl border border-line bg-white p-5 shadow-card sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-accent">01 / Collect</p><h2 id="evidence-heading" className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Evidence documents</h2><p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-600">Import PDFs, scans, images or text. OCR runs in your browser; on-device AI starts separately in Evidence facts.</p></div><Button onClick={() => inputRef.current?.click()} disabled={pending}><UploadCloud className="h-4 w-4" aria-hidden="true" /> Import files</Button><input ref={inputRef} type="file" accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,image/png,image/jpeg,image/webp" multiple className="sr-only" aria-label="Choose PDF, text or image files" onChange={(event) => { void handleFiles(event.target.files); event.target.value = '' }} /></div>
    {importError && <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{importError}</p>}
    {status === 'loading' && <div role="status" className="mt-6 space-y-2"><div className="h-20 animate-pulse rounded-xl bg-surface-muted"/><span className="sr-only">Opening local documents…</span></div>}
    {status === 'error' && <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><span>{errorMessage}</span><Button variant="secondary" size="sm" onClick={() => void refresh()}>Try again</Button></div>}
    {status === 'ready' && <>
      <div className={`mt-6 rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${dragOver ? 'border-accent bg-accent/5' : 'border-line bg-surface-muted/50'}`} onDragOver={(event) => { event.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)} onDrop={(event) => { event.preventDefault(); setDragOver(false); void handleFiles(event.dataTransfer.files) }}>
        <FolderOpen className="mx-auto h-7 w-7 text-accent" aria-hidden="true"/><p className="mt-3 text-sm font-semibold text-slate-900">{documents.length ? 'Add more records' : 'Drop your records here'}</p><p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">Quotation, invoice, approval messages, delivery confirmation or a payment record. Or choose files using the button above.</p><p className="mt-3 text-xs text-slate-500">PDF up to 25 MB / 100 pages · PNG, JPEG, WebP · UTF-8 text · local English OCR (assets downloaded from this site once)</p>
      </div>
      {documents.length > 0 && <ul className="mt-5 space-y-3">{documents.map((document) => { const observed = progress[document.id]; const working = document.processingState === 'processing'; return <li key={document.id} className="rounded-2xl border border-line p-4 shadow-sm sm:p-5" data-document-state={document.processingState}>
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex min-w-0 items-start gap-3"><div className="rounded-xl bg-accent/10 p-2.5 text-accent">{document.kind === 'image' ? <FileImage className="h-5 w-5" aria-hidden="true"/> : <FileText className="h-5 w-5" aria-hidden="true"/>}</div><div className="min-w-0"><p className="break-words text-sm font-semibold text-slate-900">{document.displayName}</p><p className="mt-1 text-xs text-slate-500">{document.kind.toUpperCase()} · {Math.max(1, Math.round(document.byteSize / 1024))} KB{document.pageCount ? ` · ${document.pageCount} pages` : ''}{document.ocrPages ? ` · ${document.ocrPages} OCR page${document.ocrPages === 1 ? '' : 's'}` : ''}{document.processingState === 'ready' ? ` · ${document.blockCount} text blocks` : ''}</p></div></div><div className="flex flex-wrap items-center gap-1.5">{document.processingState === 'ready' && <Badge tone="positive">Text ready</Badge>}{document.processingState === 'failed' && <Badge tone="caution">Failed</Badge>}{document.processingState === 'cancelled' && <Badge>Cancelled</Badge>}<Button size="sm" variant="secondary" onClick={() => setOriginal(document)}><Eye className="h-4 w-4" aria-hidden="true"/>View original</Button>{working ? <Button variant="ghost" size="sm" onClick={() => void cancel(document.id)}><XCircle className="h-4 w-4" aria-hidden="true"/>Cancel</Button> : <>{document.processingState === 'ready' && <Button size="sm" variant="secondary" onClick={() => setViewer(document)}>View extracted text</Button>}{(document.processingState === 'failed' || document.processingState === 'cancelled' || document.processingState === 'processing' && !observed) && <Button size="sm" variant="ghost" onClick={() => void retry(document.id)}><RefreshCw className="h-4 w-4" aria-hidden="true"/>Retry</Button>}<Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDeleting(document)}><Trash2 className="h-4 w-4" aria-hidden="true"/>Remove</Button></>}</div></div>
        <ProcessingSteps document={document} progress={observed} />
        {working && observed?.percent !== null && observed?.percent !== undefined && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-inset" role="progressbar" aria-label={`Reading ${document.displayName}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={observed.percent}><div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${observed.percent}%` }} /></div>}
        {document.processingState === 'failed' && <p role="alert" className="mt-3 flex items-start gap-2 text-xs text-amber-800"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />{documentError(document.errorCode ?? 'extract_failed').message}</p>}
        {document.processingState === 'ready' && document.blockCount === 0 && <p className="mt-3 text-xs text-amber-800">No readable text was found. Try a clearer image or add facts manually.</p>}
        {document.processingState === 'ready' && document.pagesWithNoText > 0 && <p className="mt-3 text-xs text-amber-800">{document.pagesWithNoText} page(s) remain unreadable after local OCR; review the source and retry with a clearer scan if needed.</p>}
        {document.processingState === 'ready' && document.kind === 'image' && <p className="mt-2 text-xs text-slate-500">Source: original image · OCR lines are approximate; confirm amounts and dates against the image.</p>}
      </li> })}</ul>}
    </>}
    {viewer && <DocumentViewerDialog document={viewer} open={() => openViewer(viewer.id)} onClose={() => setViewer(null)} />}
    {original && <OriginalDocumentDialog document={original} onClose={() => setOriginal(null)} />}
    {deleting && <DeleteDocumentDialog document={deleting} confirm={async () => { await remove(deleting.id); return { ok: true as const } }} onClose={() => setDeleting(null)} />}
  </section>
}
