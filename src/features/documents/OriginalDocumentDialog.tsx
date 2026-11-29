import { useEffect, useState } from 'react'
import type { CaseDocument } from '../../domain/documents/document'
import { Button } from '../../shared/ui/button'
import { Dialog } from '../../shared/ui/dialog'
import { getOriginal } from '../../infrastructure/storage/document-repository'

/** Use only known-safe types for previews; never render user-supplied HTML. */
function originalMimeType(document: Pick<CaseDocument, 'kind' | 'displayName'>): string {
  if (document.kind === 'pdf') return 'application/pdf'
  if (document.kind === 'text') return 'text/plain;charset=utf-8'
  const extension = document.displayName.toLowerCase().split('.').pop()
  if (extension === 'png') return 'image/png'
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  if (extension === 'webp') return 'image/webp'
  return 'application/octet-stream'
}

export function OriginalDocumentDialog({ document, onClose }: { document: CaseDocument; onClose: () => void }) {
  const [source, setSource] = useState<{ url: string; text?: string } | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    let url: string | undefined
    void (async () => {
      try {
        const original = await getOriginal(document.id)
        if (cancelled) return
        if (!original) {
          setError(true)
          return
        }
        // Blob takes a copy so the IndexedDB-owned Uint8Array is never modified.
        const bytes = new Uint8Array(original.bytes)
        url = URL.createObjectURL(new Blob([bytes], { type: originalMimeType(document) }))
        setSource({ url, text: document.kind === 'text' ? new TextDecoder('utf-8').decode(bytes) : undefined })
      } catch {
        if (!cancelled) setError(true)
      }
    })()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [document])

  return <Dialog title={`Original document — ${document.displayName}`} description="The original file is stored on this device. Compare it with the extracted text before relying on AI suggestions." size="wide" onClose={onClose}>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">The original file could not be opened from local storage. Your extracted text may still be available.</p>}
    {!source && !error && <p role="status" className="text-sm text-slate-600">Opening the original file from this browser…</p>}
    {source && <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <span>{document.kind.toUpperCase()} · {Math.max(1, Math.round(document.byteSize / 1024))} KB · Local file</span>
        <a href={source.url} download={document.displayName} className="inline-flex items-center rounded-xl border border-line-strong px-3 py-2 font-semibold text-ink hover:bg-surface-muted">Download original</a>
      </div>
      {document.kind === 'pdf' && <iframe title={`Original PDF: ${document.displayName}`} src={source.url} className="h-[65vh] min-h-80 w-full rounded-xl border border-line bg-white" />}
      {document.kind === 'image' && <div className="flex max-h-[65vh] min-h-56 items-center justify-center overflow-auto rounded-xl border border-line bg-surface-muted p-3"><img src={source.url} alt={`Original image: ${document.displayName}`} className="max-h-[60vh] max-w-full object-contain" /></div>}
      {document.kind === 'text' && <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-muted p-4 text-sm text-ink">{source.text}</pre>}
      <p className="mt-3 text-xs text-slate-500">If your browser cannot preview this file, download it to inspect the original. No file is uploaded by opening this view.</p>
    </>}
    <div className="mt-4 flex justify-end"><Button variant="secondary" onClick={onClose}>Close</Button></div>
  </Dialog>
}
