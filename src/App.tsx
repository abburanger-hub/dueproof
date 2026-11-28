import { AppShell } from './app/layout/AppShell'
import { Logo, LocalOnlyBadge } from './app/layout/Logo'
import { DashboardPage } from './features/dashboard/DashboardPage'

/** Main application layout and dashboard. */
export default function App() {
  return (
    <AppShell
      header={
        <div className="flex h-[4.25rem] w-full items-center justify-between gap-4 px-4 sm:px-7 lg:px-9">
          <Logo />
          <div className="flex items-center gap-3">
            <LocalOnlyBadge />
          </div>
        </div>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-ink sm:px-7 lg:px-9">
          <p>
            DueProof organizes evidence you supply. It does not provide legal
            advice or guarantee payment.
          </p>
          <p>Early development build</p>
        </div>
      }
    >
      <DashboardPage />
    </AppShell>
  )
}
