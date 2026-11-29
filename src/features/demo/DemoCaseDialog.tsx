import { useState } from 'react'
import { FileText, ShieldCheck } from 'lucide-react'
import { DEMO_FILES, loadDemoCase, type DemoLoadProgress } from '../../application/demo/demo-case-service'
import type { PaymentCase } from '../../domain/cases/case'
import { Badge } from '../../shared/ui/badge'
import { Button } from '../../shared/ui/button'
import { Dialog } from '../../shared/ui/dialog'

export function DemoCaseDialog({ onClose, onLoaded }: { onClose: () => void; onLoaded: (paymentCase: PaymentCase) => void }) {
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState<DemoLoadProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = async () => {
    if (loading) return
    setLoading(true)
    setError(null)
    try {
      const result = await loadDemoCase(setProgress)
      if (!result.ok) { setError(result.message); return }
      onLoaded(result.paymentCase)
      onClose()
    } finally { setLoading(false) }
  }
  return <Dialog title="Explore a fictional payment case" description="See how DueProof turns scattered records into a source-linked account." onClose={loading ? () => undefined : onClose} footer={<><Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button><Button onClick={() => void load()} disabled={loading}>{loading ? 'Importing files…' : 'Load Demo Case'}</Button></>}>
    <Badge tone="accent">SYNTHETIC DEMO CASE</Badge>
    <p className="mt-4 text-sm leading-relaxed text-muted-ink">Explore a fictional $300 website project for Meridian Traders. The records include a $125 partial payment. The displayed balance will only be calculated from facts you review—not pre-filled by the demo.</p>
    <div className="mt-4 rounded-xl border border-line bg-surface-muted p-4"><div className="flex items-center gap-2 text-sm font-semibold text-ink"><FileText className="h-4 w-4 text-accent" aria-hidden="true"/>Six original evidence files</div><p className="mt-1 text-xs text-muted-ink">Quotation, approval, conversation, invoice, payment receipt, and delivery confirmation. PDFs use local text extraction; images use local OCR.</p></div>
    <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted-ink"><ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true"/>AI fact suggestions are a separate, optional on-device step. Nothing is sent to cloud analysis without your approval. The six files are bundled, fictional, and downloaded from this site into this browser.</p>
    {progress && <p role="status" className="mt-4 text-sm text-ink">Importing {progress.completed} of {DEMO_FILES.length} files{progress.fileName ? ` · ${progress.fileName}` : ''}. Local PDF reading and OCR may continue after import.</p>}
    {error && <p role="alert" className="mt-4 text-sm text-red-700">{error} You can retry to import remaining files.</p>}
  </Dialog>
}
