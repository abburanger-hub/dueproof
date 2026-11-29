import { useState } from 'react'
import { AlertTriangle, Archive, ChevronDown, ChevronRight, FileText, FolderClosed, LayoutDashboard, LockKeyhole, Menu, Plus, RotateCcw, Scale, Settings2, Sparkles, Timeline, Wallet, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PaymentCase } from '../../domain/cases/case'
import { Badge } from '../../shared/ui/badge'
import { Button } from '../../shared/ui/button'
import { Dialog } from '../../shared/ui/dialog'
import { CaseCard } from '../cases/CaseCard'
import { CaseFormDialog } from '../cases/CaseFormDialog'
import { DeleteCaseDialog } from '../cases/DeleteCaseDialog'
import { useCases } from '../cases/useCases'
import { DocumentsPanel } from '../documents/DocumentsPanel'
import { EvidencePanelWithDocuments } from '../evidence/EvidencePanelWithDocuments'
import { TimelineLedgerPanel } from '../timeline/TimelineLedgerPanel'
import { ReconciliationPanel } from '../reconciliation/ReconciliationPanel'
import { PrivacyPanel } from '../privacy/PrivacyPanel'
import { ReportPanel } from '../reports/ReportPanel'
import { CloudGeminiReconciler } from '../../infrastructure/ai/cloud/reconciler'
import { CasesEmptyState } from './CasesEmptyState'
import { HowItWorks } from './HowItWorks'
import { CaseOverview } from './CaseOverview'
import { PortfolioOverview } from './PortfolioOverview'
import { SettingsPage } from './SettingsPage'
import { DemoCaseDialog } from '../demo/DemoCaseDialog'
import { findDemoCase, resetDemoCase } from '../../application/demo/demo-case-service'

type View = 'home' | 'overview' | 'cases' | 'documents' | 'facts' | 'account' | 'analysis' | 'report' | 'privacy' | 'settings'
type DialogState = { kind: 'create' } | { kind: 'rename' | 'delete'; paymentCase: PaymentCase } | null
const cloudReconciler = new CloudGeminiReconciler()

const caseNav: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Case overview', icon: LayoutDashboard },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'facts', label: 'Evidence facts', icon: Sparkles },
  { id: 'account', label: 'Account & timeline', icon: Timeline },
  { id: 'analysis', label: 'Cloud analysis', icon: Scale },
  { id: 'report', label: 'Report', icon: Wallet },
  { id: 'privacy', label: 'Privacy & data', icon: LockKeyhole },
]

/** The case remains in the same shell while the presentation view changes. */
export function DashboardPage() {
  const { cases, status, errorMessage, actionError, pending, refresh, create, rename, archive, restore, remove, dismissActionError } = useCases()
  const [dialog, setDialog] = useState<DialogState>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [view, setView] = useState<View>('home')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [demoDialog, setDemoDialog] = useState<'intro' | 'reset' | null>(null)
  const [demoPending, setDemoPending] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)
  const selectedCase = cases.find((item) => item.id === selectedId) ?? null
  const activeCases = cases.filter((item) => item.status === 'active')
  const archivedCases = cases.filter((item) => item.status === 'archived')
  const activeView: View = !selectedCase && !['home', 'cases', 'settings'].includes(view) ? 'cases' : view

  const navigate = (next: View) => { setView(next); setMobileNavOpen(false) }
  const openDemo = async () => {
    setDemoError(null)
    try {
      const existing = await findDemoCase()
      if (existing) { await refresh(); openCase(existing) }
      else setDemoDialog('intro')
    } catch { setDemoError('Could not check local demo storage. Try again.') }
  }
  const afterDemoLoad = (paymentCase: PaymentCase) => { void refresh(); openCase(paymentCase) }
  const resetDemo = async () => {
    if (demoPending) return
    setDemoPending(true)
    const result = await resetDemoCase()
    setDemoPending(false)
    if (!result.ok) { setDemoError(result.message ?? 'Could not remove the demo case.'); return }
    setDemoDialog(null)
    setSelectedId(null)
    navigate('cases')
    await refresh()
  }
  const openCase = (paymentCase: PaymentCase) => { setSelectedId(paymentCase.id); navigate('overview') }
  const renderCases = () => (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold text-ink">Active cases</h2><p className="mt-1 text-sm text-muted-ink">Choose a case to see its evidence and recorded balance.</p></div><Badge>{activeCases.length} active</Badge></div>
      {activeCases.length === 0 ? <CasesEmptyState /> : <ul className="grid gap-3 xl:grid-cols-2">{activeCases.map((paymentCase) => <CaseCard key={paymentCase.id} paymentCase={paymentCase} pending={pending} onRename={() => setDialog({ kind: 'rename', paymentCase })} onArchive={() => void archive(paymentCase.id)} onRestore={() => void restore(paymentCase.id)} onDeleteRequest={() => setDialog({ kind: 'delete', paymentCase })} onOpen={() => openCase(paymentCase)} isOpen={selectedId === paymentCase.id} />)}</ul>}
      {archivedCases.length > 0 && <section aria-label="Archived cases"><div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold"><Archive className="h-4 w-4" aria-hidden="true" /> Archived cases</h2><Button variant="ghost" size="sm" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide' : 'Show'} ({archivedCases.length})</Button></div>{showArchived && <ul className="mt-3 grid gap-3 xl:grid-cols-2">{archivedCases.map((paymentCase) => <CaseCard key={paymentCase.id} paymentCase={paymentCase} pending={pending} onRename={() => setDialog({ kind: 'rename', paymentCase })} onArchive={() => void archive(paymentCase.id)} onRestore={() => void restore(paymentCase.id)} onDeleteRequest={() => setDialog({ kind: 'delete', paymentCase })} onOpen={() => openCase(paymentCase)} isOpen={selectedId === paymentCase.id} />)}</ul>}</section>}
      {cases.length === 0 && <HowItWorks />}
      <div className="rounded-xl border border-accent/20 bg-accent/5 p-5"><Badge tone="accent">SYNTHETIC DEMO CASE</Badge><p className="mt-2 text-sm text-ink">Explore a fictional $300 website project with six original evidence files. No real client data is needed.</p><Button className="mt-3" variant="secondary" size="sm" onClick={() => void openDemo()}>Try Demo Case</Button></div>
    </div>
  )

  return (
    <div className="flex w-full min-w-0 flex-col lg:min-h-[calc(100vh-4.25rem)] lg:flex-row">
      <div className="flex items-center justify-between border-b border-line bg-white px-4 py-3 lg:hidden">
        <span className="text-sm font-semibold text-ink">{selectedCase ? selectedCase.title : 'Workspace'}</span>
        <Button variant="ghost" size="sm" aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(!mobileNavOpen)}>{mobileNavOpen ? <X className="h-5 w-5" aria-hidden="true"/> : <Menu className="h-5 w-5" aria-hidden="true"/>}</Button>
      </div>
      <aside className={`${mobileNavOpen ? 'block' : 'hidden'} border-b border-line bg-white lg:sticky lg:top-[4.25rem] lg:block lg:h-[calc(100vh-4.25rem)] lg:w-[248px] lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r`} aria-label="Workspace navigation">
        <nav className="flex flex-col gap-0.5 px-3 py-5 lg:px-4" aria-label="Main navigation">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[.17em] text-muted-ink">Workspace</p>
          <button type="button" onClick={() => navigate('home')} aria-current={activeView === 'home' ? 'page' : undefined} className={`workspace-nav-item ${activeView === 'home' ? 'workspace-nav-active' : ''}`}><LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true"/> Overview</button>
          <button type="button" onClick={() => navigate('cases')} aria-current={activeView === 'cases' ? 'page' : undefined} className={`workspace-nav-item ${activeView === 'cases' ? 'workspace-nav-active' : ''}`}><FolderClosed className="h-4 w-4 shrink-0" aria-hidden="true"/> All cases <span className="ml-auto text-xs text-muted-ink">{activeCases.length}</span></button>
          <button type="button" onClick={() => { setMobileNavOpen(false); setDialog({ kind: 'create' }) }} className="workspace-nav-item"><Plus className="h-4 w-4 shrink-0" aria-hidden="true"/> New case</button>
          {selectedCase && <><div className="my-4 border-t border-line"/><p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[.17em] text-muted-ink">Current case</p><button type="button" className="workspace-nav-item mb-2 justify-between truncate font-semibold text-ink" onClick={() => navigate('overview')}><span className="truncate">{selectedCase.title}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-ink" aria-hidden="true"/></button>{caseNav.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => navigate(id)} aria-current={activeView === id ? 'page' : undefined} className={`workspace-nav-item ${activeView === id ? 'workspace-nav-active' : ''}`}><Icon className="h-4 w-4 shrink-0" aria-hidden="true"/> {label}</button>)}</>}
          <div className="mt-4 border-t border-line pt-4"><button type="button" onClick={() => { setMobileNavOpen(false); void openDemo() }} className="workspace-nav-item"><Sparkles className="h-4 w-4 shrink-0" aria-hidden="true"/> Try Demo Case</button><button type="button" onClick={() => navigate('settings')} aria-current={activeView === 'settings' ? 'page' : undefined} className={`workspace-nav-item ${activeView === 'settings' ? 'workspace-nav-active' : ''}`}><Settings2 className="h-4 w-4 shrink-0" aria-hidden="true"/> Settings</button></div>
        </nav>
        <div className="mx-4 mt-4 hidden rounded-lg border border-line bg-surface-muted p-4 text-xs leading-relaxed text-muted-ink lg:block"><LockKeyhole className="mb-2 h-4 w-4 text-accent" aria-hidden="true"/>Originals stay in this browser. Cloud analysis needs your approval.</div>
      </aside>
      <div className="min-w-0 flex-1 px-4 py-6 sm:px-7 lg:px-9 lg:py-9 xl:px-12">
        <div className="mx-auto max-w-[1300px]">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
            <div className="min-w-0">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.14em] text-muted-ink">DueProof <ChevronRight className="h-3 w-3" aria-hidden="true"/> {activeView === 'home' ? 'Overview' : activeView === 'cases' ? 'All cases' : activeView === 'settings' ? 'Settings' : selectedCase?.title}</p>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{activeView === 'home' ? 'Overview' : activeView === 'cases' ? 'All cases' : activeView === 'settings' ? 'Settings' : activeView === 'overview' ? selectedCase?.title : caseNav.find((nav) => nav.id === activeView)?.label}</h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-ink">{activeView === 'home' ? 'Your evidence workspace, at a glance.' : activeView === 'cases' ? 'Every engagement in one place. Open a case to review its record.' : activeView === 'settings' ? 'Local data and privacy controls for your workspace.' : selectedCase?.description || 'Review the supplied evidence for this case.'}</p>
              {selectedCase && !['home', 'cases', 'settings'].includes(activeView) && <div className="mt-3 flex items-center gap-2">{selectedCase.isDemo && <Badge tone="accent">SYNTHETIC DEMO CASE</Badge>}<Badge tone={selectedCase.status === 'archived' ? 'caution' : 'positive'}>{selectedCase.status}</Badge><Badge>{selectedCase.currency}</Badge><span className="text-xs text-muted-ink">Revision {selectedCase.revision}</span></div>}
            </div>
            {activeView !== 'home' && <Button onClick={() => setDialog({ kind: 'create' })} disabled={pending}><Plus className="h-4 w-4" aria-hidden="true"/> New case</Button>}
          </div>
          {demoError && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{demoError}</div>}
          {selectedCase?.isDemo && !demoDialog && !['home', 'cases', 'settings'].includes(activeView) && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/5 p-4"><span className="text-sm text-ink"><Badge tone="accent">SYNTHETIC DEMO CASE</Badge> Fictional documents; reset removes only this case from this browser.</span><Button variant="ghost" size="sm" onClick={() => setDemoDialog('reset')}><RotateCcw className="h-4 w-4" aria-hidden="true"/>Reset Demo Case</Button></div>}
          {actionError && <div role="alert" className="mb-5 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"><span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" aria-hidden="true"/>{actionError}</span><Button size="sm" variant="ghost" onClick={dismissActionError}>Dismiss</Button></div>}
          {status === 'error' && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5"><p>{errorMessage}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => void refresh()}>Try again</Button></div>}
          {status === 'loading' && <div role="status" className="grid gap-4 md:grid-cols-3" aria-label="Loading local cases">{[1, 2, 3].map((n) => <div key={n} className="h-36 animate-pulse rounded-xl bg-surface-inset"/>)}<span className="sr-only">Opening local case storage…</span></div>}
          {status === 'ready' && <div key={`${selectedCase?.id ?? 'all'}-${activeView}`} className="workspace-enter">
            {activeView === 'home' && <><PortfolioOverview cases={cases} onOpen={openCase} onCreate={() => setDialog({ kind: 'create' })} onCases={() => navigate('cases')}/><div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/5 p-5"><div><Badge tone="accent">SYNTHETIC DEMO CASE</Badge><p className="mt-2 text-sm text-ink">Explore a fictional payment case using six source documents, local OCR and reviewable facts.</p></div><Button variant="secondary" onClick={() => void openDemo()}>Try Demo Case</Button></div></>}
            {activeView === 'cases' && renderCases()}
            {activeView === 'settings' && <SettingsPage paymentCase={selectedCase} onCases={() => navigate('cases')}/>}
            {selectedCase && activeView === 'overview' && <CaseOverview paymentCase={selectedCase} onNavigate={navigate}/>}
            {selectedCase && activeView === 'documents' && <DocumentsPanel paymentCase={selectedCase}/>}
            {selectedCase && activeView === 'facts' && <EvidencePanelWithDocuments paymentCase={selectedCase}/>}
            {selectedCase && activeView === 'account' && <TimelineLedgerPanel paymentCase={selectedCase}/>}
            {selectedCase && activeView === 'analysis' && <ReconciliationPanel paymentCase={selectedCase} reconciler={cloudReconciler}/>}
            {selectedCase && activeView === 'report' && <ReportPanel paymentCase={selectedCase}/>}
            {selectedCase && activeView === 'privacy' && <PrivacyPanel paymentCase={selectedCase}/>}
          </div>}
        </div>
      </div>
      {demoDialog === 'intro' && <DemoCaseDialog onClose={() => setDemoDialog(null)} onLoaded={afterDemoLoad}/>}
      {demoDialog === 'reset' && <Dialog title="Reset fictional demo case?" description="This permanently removes only the synthetic demo case, its six imported documents and any facts and findings you created for it. Your other cases remain untouched." onClose={demoPending ? () => undefined : () => setDemoDialog(null)} footer={<><Button variant="secondary" disabled={demoPending} onClick={() => setDemoDialog(null)}>Cancel</Button><Button disabled={demoPending} className="bg-red-600 text-white hover:bg-red-700" onClick={() => void resetDemo()}>{demoPending ? 'Removing demo…' : 'Reset Demo Case'}</Button></>}> <p className="text-sm text-muted-ink">This action cannot be undone. It does not erase your workspace or any other cases.</p></Dialog>}
      {dialog?.kind === 'create' && <CaseFormDialog mode="create" submit={create} onClose={() => setDialog(null)} onCreated={openCase}/>}
      {dialog?.kind === 'rename' && <CaseFormDialog mode="rename" initial={{ title: dialog.paymentCase.title, description: dialog.paymentCase.description, currency: dialog.paymentCase.currency }} submit={async (input) => rename(dialog.paymentCase.id, input)} onClose={() => setDialog(null)}/>}
      {dialog?.kind === 'delete' && <DeleteCaseDialog paymentCase={dialog.paymentCase} confirm={async () => { const result = await remove(dialog.paymentCase.id); if (result.ok && selectedId === dialog.paymentCase.id) { setSelectedId(null); navigate('cases') } return result }} onClose={() => setDialog(null)}/>}
    </div>
  )
}
