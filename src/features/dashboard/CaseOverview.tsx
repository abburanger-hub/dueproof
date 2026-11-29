import { useMemo } from 'react'
import { ArrowRight, CheckCircle2, CircleDashed, FileText, ShieldCheck, ArrowUpRight, Clock3 } from 'lucide-react'
import type { PaymentCase } from '../../domain/cases/case'
import type { EvidenceFact } from '../../domain/evidence'
import { formatMinorUnits } from '../../domain/evidence'
import { Badge } from '../../shared/ui/badge'
import { Button } from '../../shared/ui/button'
import { useCaseAccount } from '../timeline/useCaseAccount'
import { useDocuments } from '../documents/useDocuments'

const kinds: { kind: EvidenceFact['kind']; title: string; detail: string }[] = [
  { kind: 'agreement', title: 'Agreement', detail: 'The terms and scope you agreed to' },
  { kind: 'approval', title: 'Approval', detail: 'Evidence that the work was accepted' },
  { kind: 'delivery', title: 'Delivery', detail: 'Records of what you delivered' },
  { kind: 'payment', title: 'Payment', detail: 'Payments in the supplied records' },
]

export function CaseOverview({ paymentCase, onNavigate }: { paymentCase: PaymentCase; onNavigate: (view: 'documents' | 'facts' | 'account' | 'analysis' | 'report') => void }) {
  const account = useCaseAccount(paymentCase)
  const documents = useDocuments(paymentCase)
  const factKinds = useMemo(() => new Set(account.facts.filter((f) => f.status !== 'rejected' && f.status !== 'proposed').map((f) => f.kind)), [account.facts])
  const totals = account.status === 'ready' ? account.ledger?.totals : null
  const pendingFacts = account.facts.filter((f) => f.status === 'proposed').length
  const recentEvents = account.timeline?.groups.flatMap((group) => group.entries.map((fact) => ({ group, fact }))).slice(-4).reverse() ?? []
  return (
    <div className="space-y-6">
      {paymentCase.isDemo && <section className="rounded-xl border border-accent/20 bg-accent/5 p-5" aria-label="Fictional demo guide"><Badge tone="accent">SYNTHETIC DEMO CASE</Badge><h2 className="mt-3 font-semibold text-ink">Explore the evidence, not a pre-filled verdict</h2><p className="mt-2 text-sm text-ink">The six fictional records follow a $300 website project and a $125 partial payment. Files are processed through the same local PDF and image OCR paths as your own records. Text extraction may still be running; inspect each document before continuing.</p><ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted-ink"><li>Open Documents and inspect the quotation, approval, invoice, conversation, receipt and delivery confirmation.</li><li>Open Evidence facts, prepare the on-device model in supported desktop Chrome, and extract suggestions from ready documents. Confirm or correct source-linked facts; other browsers can add facts manually.</li><li>Review one $300 invoice and one $125 payment in Account & timeline. Quotation amounts are agreement evidence, not additional invoice charges. The recorded balance is calculated from reviewed facts.</li><li>Optionally choose facts in Cloud analysis, inspect the exact payload, and approve before running it. Then compose a report.</li></ol><div className="mt-4 flex flex-wrap gap-2"><Button variant="secondary" size="sm" onClick={() => onNavigate('documents')}>Explore documents</Button><Button variant="secondary" size="sm" onClick={() => onNavigate('facts')}>Review facts</Button></div></section>}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: 'Recorded charges', value: totals ? formatMinorUnits(totals.charges, totals.currency) : '—' },
          { label: 'Recorded payments', value: totals ? formatMinorUnits(totals.payments, totals.currency) : '—' },
          { label: 'Recorded balance', value: totals ? formatMinorUnits(totals.recordedBalance, totals.currency) : '—' },
        ].map((metric, index) => (
          <div key={metric.label} className={`rounded-xl border p-5 shadow-card ${index === 2 ? 'border-accent/20 bg-[#f4f3ff]' : 'border-line bg-white'}`}>
            <p className="text-xs font-medium text-muted-ink">{metric.label}</p>
            <p className="mt-4 text-2xl font-semibold tracking-tight tabular-nums text-ink">{metric.value}</p>
            {index === 2 && <p className="mt-2 text-xs text-slate-500">Based on reviewed supplied records, not a legal claim.</p>}
          </div>
        ))}
      </div>
      <section className="rounded-xl border border-line bg-white p-5 shadow-card sm:p-6" aria-labelledby="overview-evidence">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 id="overview-evidence" className="text-lg font-semibold text-slate-900">Evidence at a glance</h2><p className="mt-1 text-sm text-slate-500">Only reviewed facts count as available. Missing means not found in your records.</p></div>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('facts')}>Review facts <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
        {account.status === 'loading' ? <p role="status" className="mt-5 text-sm text-slate-500">Loading the evidence account…</p> : account.status === 'error' ? <p role="alert" className="mt-5 text-sm text-amber-700">{account.errorMessage}</p> : (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {kinds.map(({ kind, title, detail }) => { const available = factKinds.has(kind); return <div key={kind} className="flex items-start gap-3 rounded-xl border border-line bg-surface-muted/60 p-4">
              {available ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> : <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />}
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-slate-900">{title}</h3><Badge tone={available ? 'positive' : 'neutral'}>{available ? 'In reviewed facts' : 'Not found'}</Badge></div><p className="mt-1 text-xs text-slate-500">{detail}</p></div>
            </div> })}
          </div>
        )}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-line bg-white p-5 shadow-card"><FileText className="h-5 w-5 text-accent" aria-hidden="true" /><h2 className="mt-3 font-semibold">Your documents</h2><p className="mt-1 text-sm text-slate-600">{documents.status === 'ready' ? `${documents.documents.length} document${documents.documents.length === 1 ? '' : 's'} stored on this device.` : 'Checking local documents…'}</p><Button className="mt-4" size="sm" variant="secondary" onClick={() => onNavigate('documents')}>Open documents <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button></section>
        <section className="rounded-xl border border-line bg-white p-5 shadow-card"><ShieldCheck className="h-5 w-5 text-accent" aria-hidden="true" /><h2 className="mt-3 font-semibold">Ready for the next step?</h2><p className="mt-1 text-sm text-slate-600">Review your facts before choosing what, if anything, to share for cloud analysis.</p><Button className="mt-4" size="sm" variant="secondary" onClick={() => onNavigate('analysis')}>Review cloud analysis <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button></section>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(250px,1fr)]">
        <section className="rounded-xl border border-line bg-white p-5 shadow-card" aria-label="Recent evidence events"><div className="flex items-center justify-between"><div><h2 className="text-sm font-semibold text-ink">Recent evidence events</h2><p className="mt-1 text-xs text-muted-ink">From records you supplied; dates may be uncertain.</p></div><Clock3 className="h-4 w-4 text-accent" aria-hidden="true"/></div>{recentEvents.length ? <ol className="mt-5 space-y-4 border-l border-line pl-4">{recentEvents.map(({ group, fact }) => <li key={fact.id} className="relative"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-accent bg-white"/><p className="text-xs font-medium text-muted-ink">{group.label} · {fact.kind}</p><p className="mt-1 line-clamp-2 text-sm text-ink">{fact.statement}</p></li>)}</ol> : <p className="mt-5 text-sm text-muted-ink">No events yet. Add and review facts to build a timeline.</p>}<Button className="mt-5" variant="secondary" size="sm" onClick={() => onNavigate('account')}>View full timeline <ArrowUpRight className="h-4 w-4" aria-hidden="true"/></Button></section>
        <section className="rounded-xl border border-line bg-white p-5 shadow-card"><h2 className="text-sm font-semibold text-ink">Next steps</h2><p className="mt-1 text-xs text-muted-ink">Based on this case’s local record.</p><div className="mt-5 space-y-3"><p className="text-sm text-ink">{documents.status === 'ready' && documents.documents.length === 0 ? 'Import your agreement, messages, invoice or payment record to begin.' : pendingFacts > 0 ? `${pendingFacts} fact${pendingFacts === 1 ? '' : 's'} awaiting review before they count.` : account.status === 'ready' && account.facts.length === 0 ? 'Extract or add a fact to start building the evidence account.' : 'Inspect your reviewed facts and decide whether deeper cloud analysis is useful.'}</p><Button variant="secondary" size="sm" onClick={() => onNavigate(documents.status === 'ready' && documents.documents.length === 0 ? 'documents' : 'facts')}>{documents.status === 'ready' && documents.documents.length === 0 ? 'Add documents' : 'Review evidence'} <ArrowRight className="h-4 w-4" aria-hidden="true"/></Button></div></section>
      </div>
      <p className="text-xs text-muted-ink">Amounts and evidence reflect only the records you have supplied. DueProof cannot verify authenticity or determine legal entitlement.</p>
    </div>
  )
}
