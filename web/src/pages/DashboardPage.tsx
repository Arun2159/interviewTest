import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CaseStatus, CaseSummary } from '@ocr/shared';
import { Briefcase, CheckCircle2, ChevronRight, Clock, FolderOpen, Plus, RefreshCw, Search, User, UserCheck } from 'lucide-react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { CaseStatusPill, DecisionPill } from '../components/StatusPills';
import { Button, Card, EmptyState, Skeleton, cn, inputClass } from '../components/ui';
import { formatDateTime, humanize } from '../lib/format';
import { navigate, paths } from '../lib/router';

const STATUS_FILTERS: Array<CaseStatus | 'ALL'> = ['ALL', 'NEW', 'IN_REVIEW', 'AWAITING_HUMAN', 'DECIDED'];

export function DashboardPage() {
  const toast = useToast();
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<CaseStatus | 'ALL'>('ALL');
  const [type, setType] = useState<'ALL' | 'INDIVIDUAL' | 'BUSINESS'>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCases(await api.listCases());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
      toast.error('Could not load cases', errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const stats = useMemo(() => {
    const list = cases ?? [];
    return {
      total: list.length,
      awaiting: list.filter((c) => c.status === 'AWAITING_HUMAN').length,
      decided: list.filter((c) => c.status === 'DECIDED').length,
      inReview: list.filter((c) => c.status === 'IN_REVIEW').length,
    };
  }, [cases]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (cases ?? [])
      .filter((c) => status === 'ALL' || c.status === status)
      .filter((c) => type === 'ALL' || c.customerType === type)
      .filter((c) => !q || c.reference.toLowerCase().includes(q) || c.customerName.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [cases, query, status, type]);

  const tiles = [
    { label: 'Total cases', value: stats.total, icon: FolderOpen, tone: 'text-indigo-600 bg-indigo-50' },
    { label: 'Awaiting human', value: stats.awaiting, icon: UserCheck, tone: 'text-amber-700 bg-amber-50' },
    { label: 'In review', value: stats.inReview, icon: Clock, tone: 'text-sky-700 bg-sky-50' },
    { label: 'Decided', value: stats.decided, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Cases</h1>
          <p className="mt-1 text-sm text-slate-500">Onboarding cases reviewed by a supervised multi-agent pipeline.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => void load()} loading={loading} icon={<RefreshCw className="h-4 w-4" />}>
            Refresh
          </Button>
          <Button onClick={() => navigate(paths.newCase())} icon={<Plus className="h-4 w-4" />}>New case</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">{t.label}</p>
              <span className={cn('rounded-lg p-1.5', t.tone)} aria-hidden><t.icon className="h-4 w-4" /></span>
            </div>
            {cases === null ? (
              <Skeleton className="mt-2 h-8 w-12" />
            ) : (
              <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{t.value}</p>
            )}
          </Card>
        ))}
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <label htmlFor="case-search" className="sr-only">Search cases</label>
            <input
              id="case-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by reference or customer…"
              className={cn(inputClass, 'pl-9')}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
              {STATUS_FILTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={status === s}
                  onClick={() => setStatus(s)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    status === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  {s === 'ALL' ? 'All' : humanize(s)}
                </button>
              ))}
            </div>
            <label htmlFor="type-filter" className="sr-only">Customer type</label>
            <select id="type-filter" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={cn(inputClass, 'w-auto py-1.5')}>
              <option value="ALL">All types</option>
              <option value="INDIVIDUAL">Individual</option>
              <option value="BUSINESS">Business</option>
            </select>
          </div>
        </div>

        {cases === null && !error ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : error && cases === null ? (
          <EmptyState
            icon={<FolderOpen className="h-6 w-6" />}
            title="Cases could not be loaded"
            description={error}
            action={<Button variant="secondary" onClick={() => void load()}>Try again</Button>}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="h-6 w-6" />}
            title={cases && cases.length > 0 ? 'No matching cases' : 'No cases yet'}
            description={cases && cases.length > 0 ? 'Try a different search or filter.' : 'Create a case from a synthetic template to see the agents at work.'}
            action={
              cases && cases.length > 0 ? undefined : (
                <Button onClick={() => navigate(paths.newCase())} icon={<Plus className="h-4 w-4" />}>Create first case</Button>
              )
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                    <th scope="col" className="px-5 py-3">Reference</th>
                    <th scope="col" className="px-5 py-3">Customer</th>
                    <th scope="col" className="px-5 py-3">Type</th>
                    <th scope="col" className="px-5 py-3">Status</th>
                    <th scope="col" className="px-5 py-3">Latest decision</th>
                    <th scope="col" className="px-5 py-3">Created</th>
                    <th scope="col" className="px-5 py-3"><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => (
                    <tr
                      key={c.id}
                      className="cursor-pointer transition-colors hover:bg-slate-50"
                      onClick={() => navigate(paths.caseDetail(c.id))}
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-900">
                        <a href={paths.caseDetail(c.id)} className="rounded hover:text-indigo-600" onClick={(e) => e.stopPropagation()}>
                          {c.reference}
                        </a>
                      </td>
                      <td className="px-5 py-3.5 text-slate-900">{c.customerName}</td>
                      <td className="px-5 py-3.5 text-slate-600"><TypeLabel type={c.customerType} /></td>
                      <td className="px-5 py-3.5"><CaseStatusPill status={c.status} /></td>
                      <td className="px-5 py-3.5">{c.latestDecision ? <DecisionPill decision={c.latestDecision} /> : <span className="text-slate-400">—</span>}</td>
                      <td className="px-5 py-3.5 text-slate-500">{formatDateTime(c.createdAt)}</td>
                      <td className="px-5 py-3.5 text-right text-slate-400"><ChevronRight className="inline h-4 w-4" aria-hidden /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {filtered.map((c) => (
                <li key={c.id}>
                  <a href={paths.caseDetail(c.id)} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium text-slate-900">{c.reference}</span>
                        <CaseStatusPill status={c.status} />
                      </div>
                      <p className="mt-1 truncate text-sm text-slate-700">{c.customerName}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                        <TypeLabel type={c.customerType} /> · {formatDateTime(c.createdAt)}
                      </p>
                    </div>
                    {c.latestDecision && <DecisionPill decision={c.latestDecision} />}
                    <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

function TypeLabel({ type }: { type: 'INDIVIDUAL' | 'BUSINESS' }) {
  const Icon = type === 'BUSINESS' ? Briefcase : User;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="h-3.5 w-3.5" aria-hidden /> {humanize(type)}
    </span>
  );
}

