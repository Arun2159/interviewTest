import { useState } from 'react';
import type { TraceEvent, TraceEventType } from '@ocr/shared';
import {
  AlertOctagon, ArrowRightLeft, Bot, CheckCircle2, ChevronDown, Flag, Gavel, History, Link2, Loader2, Play, RotateCw,
  Scale, ShieldCheck, ShieldX, UserCheck, XCircle,
} from 'lucide-react';
import { api, errorMessage, type AuditResult } from '../api';
import { AGENT_LABELS, formatTime, humanize } from '../lib/format';
import { useToast } from './Toast';
import { Button, Card, CardHeader, cn } from './ui';

const EVENT_META: Record<TraceEventType, { icon: typeof Play; tone: string }> = {
  RUN_STARTED: { icon: Play, tone: 'bg-indigo-100 text-indigo-700' },
  AGENT_STARTED: { icon: Loader2, tone: 'bg-sky-100 text-sky-700' },
  AGENT_RETRY: { icon: RotateCw, tone: 'bg-amber-100 text-amber-700' },
  AGENT_SUCCEEDED: { icon: CheckCircle2, tone: 'bg-emerald-100 text-emerald-700' },
  AGENT_FAILED: { icon: XCircle, tone: 'bg-rose-100 text-rose-700' },
  HANDOFF: { icon: ArrowRightLeft, tone: 'bg-violet-100 text-violet-700' },
  POLICY_EVALUATED: { icon: Scale, tone: 'bg-slate-200 text-slate-700' },
  AWAITING_HUMAN: { icon: UserCheck, tone: 'bg-amber-100 text-amber-700' },
  AUTO_FINALISED: { icon: Bot, tone: 'bg-emerald-100 text-emerald-700' },
  HUMAN_DECISION: { icon: Gavel, tone: 'bg-indigo-100 text-indigo-700' },
  RUN_COMPLETED: { icon: Flag, tone: 'bg-emerald-100 text-emerald-700' },
  RUN_FAILED: { icon: AlertOctagon, tone: 'bg-rose-100 text-rose-700' },
};

function EventRow({ ev, last }: { ev: TraceEvent; last: boolean }) {
  const [open, setOpen] = useState(false);
  const meta = EVENT_META[ev.type] ?? { icon: History, tone: 'bg-slate-100 text-slate-600' };
  const Icon = meta.icon;
  const hasData = ev.data != null && Object.keys(ev.data).length > 0;
  return (
    <li className="animate-fade-in relative flex gap-3 pb-4">
      {!last && <span className="absolute left-3.5 top-8 -bottom-0 w-px bg-slate-200" aria-hidden />}
      <span className={cn('relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', meta.tone)} aria-hidden>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-xs font-semibold text-slate-900">{humanize(ev.type)}</span>
          {ev.agent && <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">{AGENT_LABELS[ev.agent]}</span>}
          <span className="ml-auto font-mono text-[11px] text-slate-400">#{ev.seq} · {formatTime(ev.createdAt)}</span>
        </div>
        <p className="mt-0.5 break-words text-sm text-slate-700">{ev.message}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400" title={`hash ${ev.hash}\nprev ${ev.prevHash}`}>
            <Link2 className="h-3 w-3" aria-hidden />{ev.hash.slice(0, 10)}
          </span>
          {hasData && (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="inline-flex items-center gap-0.5 rounded text-[11px] font-medium text-indigo-600 hover:text-indigo-800"
            >
              <ChevronDown className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} aria-hidden />
              {open ? 'Hide data' : 'Show data'}
            </button>
          )}
        </div>
        {open && hasData && (
          <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
            {JSON.stringify(ev.data, null, 2)}
          </pre>
        )}
      </div>
    </li>
  );
}

export function TraceTimeline({ runId, events, live }: { runId: string; events: TraceEvent[]; live: boolean }) {
  const toast = useToast();
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const verify = async () => {
    setVerifying(true);
    try {
      const res = await api.audit(runId);
      setAudit(res);
      if (res.valid) toast.success('Audit chain valid', `${res.eventCount} events verified.`);
      else toast.error('Audit chain broken', `Tampering detected at event #${res.brokenAtSeq ?? '?'}.`);
    } catch (e) {
      toast.error('Audit verification failed', errorMessage(e));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Execution trace"
        icon={<History className="h-4 w-4" />}
        subtitle={<>{events.length} events · hash-chained{live && <span className="ml-2 inline-flex items-center gap-1 text-indigo-600"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-500" aria-hidden />live</span>}</>}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void verify()} loading={verifying} icon={<ShieldCheck className="h-3.5 w-3.5" />}>
            Verify audit chain
          </Button>
        }
      />
      {audit && (
        <div
          role="status"
          className={cn('mx-5 mt-4 flex items-center gap-2 rounded-lg p-3 text-sm', audit.valid ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800')}
        >
          {audit.valid ? <ShieldCheck className="h-4 w-4" aria-hidden /> : <ShieldX className="h-4 w-4" aria-hidden />}
          {audit.valid
            ? `Chain valid — ${audit.eventCount} events, every hash links to its predecessor.`
            : `Chain INVALID — broken at event #${audit.brokenAtSeq ?? '?'} (${audit.eventCount} events checked).`}
        </div>
      )}
      <div className="p-5">
        {events.length === 0 ? (
          <p className="text-sm text-slate-500">No events yet.</p>
        ) : (
          <ol aria-label="Trace events">
            {events.map((ev, i) => <EventRow key={ev.id} ev={ev} last={i === events.length - 1} />)}
          </ol>
        )}
      </div>
    </Card>
  );
}
