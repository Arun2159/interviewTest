import type { CaseDetail } from '@ocr/shared';
import { ChevronRight, History } from 'lucide-react';
import { formatDateTime, humanize } from '../lib/format';
import { paths } from '../lib/router';
import { DecisionPill, RunStatusPill } from './StatusPills';
import { Card, CardHeader, cn } from './ui';

export function RunHistory({ caseId, runs, selectedRunId }: { caseId: string; runs: CaseDetail['runs']; selectedRunId: string | null }) {
  const sorted = [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Card>
      <CardHeader title="Run history" icon={<History className="h-4 w-4" />} subtitle={`${runs.length} run${runs.length === 1 ? '' : 's'}`} />
      {sorted.length === 0 ? (
        <p className="p-5 text-sm text-slate-500">No reviews yet. Start one above.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {sorted.map((r, i) => {
            const selected = r.id === selectedRunId;
            return (
              <li key={r.id}>
                <a
                  href={paths.caseDetail(caseId, r.id)}
                  aria-current={selected ? 'true' : undefined}
                  className={cn(
                    'flex items-center gap-3 px-5 py-3 transition-colors',
                    selected ? 'bg-indigo-50/70' : 'hover:bg-slate-50',
                  )}
                >
                  <span className={cn('h-8 w-1 rounded-full', selected ? 'bg-indigo-500' : 'bg-transparent')} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-slate-900">Run {sorted.length - i}</span>
                      <RunStatusPill status={r.status} />
                      {r.decision && <DecisionPill decision={r.decision} />}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {humanize(r.autonomyMode)} · {formatDateTime(r.createdAt)}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
