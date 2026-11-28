import { ArrowRight, ArrowUpRight, FileCheck2, FolderOpen, Plus, ShieldCheck, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PaymentCase } from '../../domain/cases/case'
import { formatMinorUnits } from '../../domain/evidence'
import { buildLedger } from '../../domain/ledger/ledger'
import { listCaseFacts } from '../../infrastructure/storage/fact-repository'
import { listDocuments } from '../../infrastructure/storage/document-repository'
import { Badge } from '../../shared/ui/badge'
import { Button } from '../../shared/ui/button'

type Summary = { id: string; charges: number; payments: number; balance: number; reviewed: number; pending: number; documents: number }

/** Read-only portfolio summary. Never combines amounts in different currencies. */
export function PortfolioOverview({ cases, onOpen, onCreate, onCases }: {
  cases: PaymentCase[]
  onOpen: (paymentCase: PaymentCase) => void
  onCreate: () => void
  onCases: () => void
}) {
  const [summaries, setSummaries] = useState<Summary[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const result = await Promise.all(cases.filter((c) => c.status === 'active').map(async (c) => {
          const [rows, documents] = await Promise.all([listCaseFacts(c.id), listDocuments(c.id)])
          const facts = rows.map((row) => row.fact)
          const totals = buildLedger(facts, c.currency).totals
          return { id: c.id, charges: totals?.charges ?? 0, payments: totals?.payments ?? 0, balance: totals?.recordedBalance ?? 0,
            reviewed: facts.filter((f) => f.status === 'user_reviewed').length,
            pending: facts.filter((f) => f.status === 'proposed' || f.status === 'unresolved' || f.status === 'disputed').length,
            documents: documents.length }
        }))
        if (!cancelled) { setSummaries(result); setState('ready') }
      } catch {
        if (!cancelled) setState('error')
      }
    })()
    return () => { cancelled = true }
  }, [cases])

  const active = cases.filter((c) => c.status === 'active')
  const currencies = [...new Set(active.map((c) => c.currency))]
  const total = (currency: string, field: 'charges' | 'payments' | 'balance') => active
    .filter((c) => c.currency === currency)
    .reduce((sum, c) => sum + (summaries.find((s) => s.id === c.id)?.[field] ?? 0), 0)
  const pending = summaries.reduce((sum, s) => sum + s.pending, 0)
  const docs = summaries.reduce((sum, s) => sum + s.documents, 0)
  return <div className="space-y-7">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-[11px] font-semibold uppercase tracking-[.16em] text-accent">Workspace overview</p><h2 className="mt-2 text-xl font-semibold tracking-tight text-ink">A clearer view of your cases</h2><p className="mt-1 text-sm text-muted-ink">Recorded amounts reflect reviewed evidence, not a legal determination.</p></div>
      <Button onClick={onCreate}><Plus className="h-4 w-4" aria-hidden="true"/>New case</Button>
    </div>
    {state === 'loading' && <div role="status" className="grid gap-4 sm:grid-cols-3" aria-label="Loading case summaries">{[1, 2, 3].map((n) => <div key={n} className="h-36 animate-pulse rounded-xl bg-surface-inset"/>)}</div>}
    {state === 'error' && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Could not load case summaries. Your cases are still available under All Cases. <button type="button" className="font-semibold underline" onClick={onCases}>Open cases</button></div>}
    {state === 'ready' && <div className="grid gap-4 md:grid-cols-3">
      {([{ label: 'Recorded charges', field: 'charges', icon: Wallet }, { label: 'Recorded payments', field: 'payments', icon: FileCheck2 }, { label: 'Recorded balance', field: 'balance', icon: ArrowUpRight }] as const).map(({ label, field, icon: Icon }) => <section key={field} className={`rounded-xl border p-5 shadow-card ${field === 'balance' ? 'border-accent/20 bg-[#f4f3ff]' : 'border-line bg-white'}`}><div className="flex items-center justify-between"><p className="text-xs font-medium text-muted-ink">{label}</p><Icon className="h-4 w-4 text-accent" aria-hidden="true"/></div><div className="mt-5 space-y-1">{currencies.length ? currencies.map((currency) => <p key={currency} className="text-2xl font-semibold tracking-tight tabular-nums text-ink">{formatMinorUnits(total(currency, field), currency)}</p>) : <p className="text-2xl font-semibold text-ink">—</p>}</div><p className="mt-3 text-xs text-muted-ink">{currencies.length > 1 ? 'Separated by currency · ' : ''}Reviewed supplied records only</p></section>)}
    </div>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
      <section className="rounded-xl border border-line bg-white shadow-card"><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h3 className="text-sm font-semibold text-ink">Recent cases</h3><p className="mt-0.5 text-xs text-muted-ink">Continue where you left off</p></div><Button variant="ghost" size="sm" onClick={onCases}>All cases <ArrowRight className="h-3.5 w-3.5" aria-hidden="true"/></Button></div>
        {active.length ? <ul className="divide-y divide-line">{active.slice(0, 5).map((c) => { const info = summaries.find((s) => s.id === c.id); return <li key={c.id}><button type="button" className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted" onClick={() => onOpen(c)}><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/8 text-accent"><FolderOpen className="h-4 w-4" aria-hidden="true"/></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink">{c.title}</span><span className="text-xs text-muted-ink">{info ? `${info.documents} documents · ${info.reviewed} reviewed facts` : c.currency}</span></span><span className="text-right"><span className="block text-sm font-semibold tabular-nums text-ink">{info ? formatMinorUnits(info.balance, c.currency) : '—'}</span><span className="text-[11px] text-muted-ink">Recorded balance</span></span><ArrowRight className="ml-2 h-4 w-4 text-muted-ink" aria-hidden="true"/></button></li> })}</ul> : <div className="px-5 py-12 text-center"><FolderOpen className="mx-auto h-7 w-7 text-accent" aria-hidden="true"/><p className="mt-3 text-sm font-semibold text-ink">No active cases yet</p><p className="mt-1 text-xs text-muted-ink">Create a case to start organizing your evidence.</p><Button className="mt-4" size="sm" onClick={onCreate}>Create your first case</Button></div>}
      </section>
      <div className="space-y-5"><section className="rounded-xl border border-line bg-white p-5 shadow-card"><h3 className="text-sm font-semibold text-ink">Evidence status</h3><p className="mt-1 text-xs text-muted-ink">Across active cases on this device</p><dl className="mt-5 space-y-4"><div className="flex justify-between text-sm"><dt className="text-muted-ink">Cases</dt><dd className="font-semibold text-ink">{active.length}</dd></div><div className="flex justify-between text-sm"><dt className="text-muted-ink">Documents</dt><dd className="font-semibold text-ink">{state === 'ready' ? docs : '—'}</dd></div><div className="flex justify-between text-sm"><dt className="text-muted-ink">Facts needing attention</dt><dd><Badge tone={pending > 0 ? 'caution' : 'neutral'}>{state === 'ready' ? pending : '—'}</Badge></dd></div></dl></section><section className="rounded-xl border border-line bg-white p-5 shadow-card"><ShieldCheck className="h-5 w-5 text-accent" aria-hidden="true"/><h3 className="mt-3 text-sm font-semibold text-ink">Private by design</h3><p className="mt-1 text-xs leading-relaxed text-muted-ink">Original documents stay in this browser. Cloud analysis runs only after you review and approve the exact information shared.</p></section></div>
    </div>
  </div>
}
