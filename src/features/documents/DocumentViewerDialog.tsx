import { useEffect, useMemo, useRef, useState } from 'react'
import type { CaseDocument, SourceBlock } from '../../domain/documents/document'
import { Button } from '../../shared/ui/button'
import { Dialog } from '../../shared/ui/dialog'
import { Select } from '../../shared/ui/input'

export interface DocumentViewerDialogProps {
  document: CaseDocument
  /** Optional verified source block to focus when opened from a cited fact. */
  sourceReference?: { blockId: string; charStart: number; charEnd: number; pageNumber: number | null } | null
  /** Loads the blocks + canonical text for the document. */
  open: () => Promise<{ blocks: SourceBlock[]; text: string }>
  onClose: () => void
}

const PAGE_SIZE = 5

/**
 * Read-only extracted-text viewer with source mapping.
 *
 * Shows the document's blocks in order, grouped by page (PDFs) with exact
 * line ranges, so the user can verify what was extracted and where each
 * piece of text came from. This is the "inspectable source" foundation the
 * later evidence-review phase cites.
 */
export function DocumentViewerDialog({ document, open, onClose, sourceReference = null }: DocumentViewerDialogProps) {
  const [blocks, setBlocks] = useState<SourceBlock[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [sourceDismissed, setSourceDismissed] = useState(false)
  const sourceExcerpt = useMemo(() => sourceReference && !sourceDismissed ? { blockId: sourceReference.blockId, charStart: sourceReference.charStart, charEnd: sourceReference.charEnd } : null, [sourceReference, sourceDismissed])
  const blockRefs = useRef(new Map<string, HTMLLIElement>())
  const [pageFilter, setPageFilter] = useState<number | 'all'>(sourceReference?.pageNumber ?? 'all')
  const [rangeOffset, setRangeOffset] = useState(0)

  // Loading IndexedDB is external-system synchronization: the async work
  // happens in the microtask, and the reset is derived in the async path
  // rather than set synchronously in the effect body.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      setBlocks(null)
      setLoadError(false)
      try {
        const result = await open()
        if (cancelled) return
        setBlocks(result.blocks)
      } catch {
        if (!cancelled) setLoadError(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, document.id])

  const pages =
    blocks && blocks.length > 0
      ? Array.from(new Set(blocks.map((block) => block.pageNumber).filter((p): p is number => p !== null))).sort((a, b) => a - b)
      : []

  const targetIndex = sourceExcerpt && blocks ? blocks.findIndex((block) => block.id === sourceExcerpt.blockId) : -1
  const sourcePage = targetIndex >= 0 ? blocks?.[targetIndex]?.pageNumber ?? null : null
  const effectivePageFilter = targetIndex >= 0 && sourcePage !== null ? sourcePage : pageFilter
  const visible = effectivePageFilter === 'all'
    ? blocks ?? []
    : (blocks ?? []).filter((block) => block.pageNumber === effectivePageFilter)
  const rangeStart = targetIndex >= 0 ? Math.floor(targetIndex / PAGE_SIZE) * PAGE_SIZE : rangeOffset

  useEffect(() => {
    if (!sourceExcerpt) return
    const frame = requestAnimationFrame(() => {
      const node = blockRefs.current.get(sourceExcerpt.blockId)
      node?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [sourceExcerpt, blocks, rangeStart, pageFilter])
  const rangeEnd = Math.min(rangeStart + PAGE_SIZE, visible.length)
  const windowed = visible.slice(rangeStart, rangeEnd)

  return (
    <Dialog
      onClose={onClose}
      title={`Extracted text — ${document.displayName}`}
      description="Review the extracted text and its original page or image location. OCR lines are approximate."
      size="wide"
    >
      <div className="flex max-h-[70vh] flex-col gap-3">
        {sourceExcerpt && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/5 px-3 py-2 text-xs text-ink"><span>Opening cited source excerpt · characters {sourceExcerpt.charStart}–{sourceExcerpt.charEnd}</span><Button variant="ghost" size="sm" onClick={() => { setSourceDismissed(true); setPageFilter('all') }}>Clear highlight</Button></div>}
        {blocks === null && !loadError && (
          <p className="text-sm text-slate-500" role="status">
            Loading extracted text…
          </p>
        )}

        {loadError && (
          <p className="text-sm text-red-600" role="alert">
            Opening the extracted text failed. Close and try again.
          </p>
        )}

        {blocks !== null && blocks.length === 0 && (
          <p className="text-sm text-slate-600">
            No readable text was extracted. Try a clearer image or add facts manually.
          </p>
        )}

        {blocks !== null && blocks.length > 0 && (
          <>
            <p className="text-xs text-slate-500">{document.kind === 'image' ? 'OCR text from this image; exact pixel coordinates are not available.' : 'Text with source page and line references. OCR line numbers are approximate.'}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {pages.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  Page
                  <Select
                    aria-label="Filter blocks by page"
                    className="w-auto"
                    value={String(effectivePageFilter)}
                    onChange={(event) => {
                      const value = event.target.value
                      setSourceDismissed(true)
                      setPageFilter(value === 'all' ? 'all' : Number(value))
                      setRangeOffset(0)
                    }}
                  >
                    <option value="all">All pages</option>
                    {pages.map((page) => (
                      <option key={page} value={String(page)}>
                        Page {page}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <p className="text-xs text-slate-500">
                {visible.length} block{visible.length === 1 ? '' : 's'} · {document.kind === 'image' ? 'image source' : document.kind === 'pdf' ? `${document.pageCount ?? 0} PDF page(s)` : 'text source'}
              </p>
            </div>

            <div className="grid min-h-0 gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
            <ol className="flex max-h-[48vh] flex-col gap-2 overflow-y-auto pr-1">
              {windowed.map((block) => {
                const start = sourceExcerpt?.blockId === block.id ? Math.max(0, sourceExcerpt.charStart) : -1
                const end = sourceExcerpt?.blockId === block.id ? Math.max(start, sourceExcerpt.charEnd) : -1
                return <li key={block.id} ref={(node) => { if (node) blockRefs.current.set(block.id, node); else blockRefs.current.delete(block.id) }} className={`rounded-md border px-3 py-2 transition-colors ${sourceExcerpt?.blockId === block.id ? 'border-accent bg-accent/5 ring-2 ring-accent/20' : 'border-line bg-surface-muted'}`}>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    {block.pageNumber !== null ? `Page ${block.pageNumber} · ` : document.kind === 'image' ? 'Image · ' : ''}
                    {block.extraction === 'ocr' ? 'OCR text · ' : ''}Lines {block.lineStart}–{block.lineEnd}
                  </p>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-sm text-slate-800">{start >= 0 && end > start ? <>{block.text.slice(0, start)}<mark className="rounded bg-yellow-200 px-0.5 text-inherit">{block.text.slice(start, end)}</mark>{block.text.slice(end)}</> : block.text}</pre>
                </li>
              })}
            </ol>
            <aside className="rounded-xl border border-line bg-surface-muted p-4 text-xs leading-relaxed text-muted-ink" aria-label="Source information"><p className="font-semibold text-ink">Source details</p><dl className="mt-4 space-y-3"><div><dt>File</dt><dd className="mt-0.5 break-words font-medium text-ink">{document.displayName}</dd></div><div><dt>Format</dt><dd className="mt-0.5 font-medium uppercase text-ink">{document.kind}</dd></div><div><dt>Text blocks</dt><dd className="mt-0.5 font-medium text-ink">{blocks.length}</dd></div>{document.kind === 'pdf' && <div><dt>Pages</dt><dd className="mt-0.5 font-medium text-ink">{document.pageCount ?? 'Unknown'}</dd></div>}</dl><p className="mt-5 border-t border-line pt-4">This view shows extracted text, not a rendering of the original file. Check ambiguous amounts and dates against the original before relying on them.</p></aside>
            </div>

            {visible.length > PAGE_SIZE && (
              <div className="flex items-center justify-between">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={rangeStart === 0}
                  onClick={() => setRangeOffset(Math.max(0, rangeStart - PAGE_SIZE))}
                >
                  Previous
                </Button>
                <p className="text-xs text-slate-500">
                  {rangeStart + 1}–{rangeEnd} of {visible.length}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={rangeEnd >= visible.length}
                  onClick={() => setRangeOffset(rangeStart + PAGE_SIZE)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}
