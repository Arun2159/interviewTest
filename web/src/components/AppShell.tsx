import type { ReactNode } from 'react';
import { FlaskConical, LayoutDashboard, Plus, ShieldCheck } from 'lucide-react';
import { paths, type Route } from '../lib/router';
import { cn } from './ui';

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const nav = [
    { href: paths.dashboard(), label: 'Cases', icon: LayoutDashboard, active: route.name === 'dashboard' || route.name === 'case' },
    { href: paths.newCase(), label: 'New case', icon: Plus, active: route.name === 'new' },
  ];
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <a href={paths.dashboard()} className="flex min-w-0 items-center gap-2 rounded-lg">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm" aria-hidden>
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <span className="truncate text-sm font-semibold text-slate-900 sm:text-base">Onboarding Case Reviewer</span>
          </a>
          <span
            className="hidden items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-800 ring-1 ring-inset ring-amber-300 sm:inline-flex"
            title="All data in this application is synthetic. Do not enter real personal data."
          >
            <FlaskConical className="h-3 w-3" aria-hidden /> SYNTHETIC DATA ONLY
          </span>
          <nav className="ml-auto flex items-center gap-1" aria-label="Main">
            {nav.map((n) => (
              <a
                key={n.label}
                href={n.href}
                aria-current={n.active ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
                  n.active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                <n.icon className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">{n.label}</span>
              </a>
            ))}
          </nav>
        </div>
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-1 text-center text-[11px] font-bold tracking-wide text-amber-800 sm:hidden">
          SYNTHETIC DATA ONLY
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
