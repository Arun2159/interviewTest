import type { ReactNode } from 'react';
import type { AgentExecution, AgentName, ReviewRun, TraceEvent } from '@ocr/shared';
import { Brain, CheckCircle2, Circle, FileSearch, Fingerprint, Flag, Gauge, Loader2, RotateCw, Scale, UserCheck, XCircle } from 'lucide-react';
import { AGENT_LABELS, STAGE1_AGENTS, formatDuration } from '../lib/format';
import { DecisionPill, RunStatusPill } from './StatusPills';
import { Card, CardHeader, cn } from './ui';

type NodeState = 'pending' | 'running' | 'retrying' | 'succeeded' | 'failed' | 'waiting';

const AGENT_ICONS: Record<AgentName, typeof Brain> = {
  DOCUMENT_COMPLETENESS: FileSearch,
  IDENTITY_CONSISTENCY: Fingerprint,
  RISK_INDICATOR: Gauge,
  RECOMMENDATION: Brain,
};

const STATE_STYLE: Record<NodeState, string> = {
  pending: 'border-slate-200 bg-white text-slate-500',
  running: 'border-indigo-300 bg-indigo-50/60 text-indigo-700 shadow-[0_0_0_4px_rgba(99,102,241,0.12)]',
  retrying: 'border-amber-300 bg-amber-50 text-amber-800 shadow-[0_0_0_4px_rgba(245,158,11,0.12)]',
  succeeded: 'border-emerald-200 bg-emerald-50/50 text-emerald-700',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
  waiting: 'border-amber-200 bg-amber-50 text-amber-800',
};

function StateIcon({ state }: { state: NodeState }) {
  switch (state) {
    case 'running': return <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;
    case 'retrying': return <RotateCw className="h-4 w-4 animate-spin [animation-duration:1.6s]" aria-hidden />;
    case 'succeeded': return <CheckCircle2 className="h-4 w-4" aria-hidden />;
    case 'failed': return <XCircle className="h-4 w-4" aria-hidden />;
    case 'waiting': return <UserCheck className="h-4 w-4 animate-pulse" aria-hidden />;
    default: return <Circle className="h-4 w-4" aria-hidden />;
  }
}

const STATE_LABEL: Record<NodeState, string> = {
  pending: 'Pending', running: 'Running', retrying: 'Retrying', succeeded: 'Succeeded', failed: 'Failed', waiting: 'Awaiting human',
};

function agentState(exec: AgentExecution | undefined, events: TraceEvent[], agent: AgentName): { state: NodeState; attempts: number } {
  const retries = events.filter((e) => e.type === 'AGENT_RETRY' && e.agent === agent).length;
  if (!exec) {
    const started = events.some((e) => e.type === 'AGENT_STARTED' && e.agent === agent);
    const done = [...events].reverse().find((e) => e.agent === agent && (e.type === 'AGENT_SUCCEEDED' || e.type === 'AGENT_FAILED'));
    if (done) return { state: done.type === 'AGENT_SUCCEEDED' ? 'succeeded' : 'failed', attempts: retries + 1 };
    if (started) return { state: retries > 0 ? 'retrying' : 'running', attempts: retries + 1 };
    return { state: 'pending', attempts: 0 };
  }
  const attempts = Math.max(exec.attempts, retries + (exec.status === 'PENDING' ? 0 : 1));
  if (exec.status === 'SUCCEEDED') return { state: 'succeeded', attempts };
  if (exec.status === 'FAILED') return { state: 'failed', attempts };
  if (exec.status === 'RUNNING') return { state: attempts > 1 || retries > 0 ? 'retrying' : 'running', attempts };
  return { state: 'pending', attempts };
}

function Node({ icon, title, state, detail, children }: { icon: ReactNode; title: string; state: NodeState; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn('relative rounded-xl border p-3 transition-all duration-500', STATE_STYLE[state])}>
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/80 ring-1 ring-black/5" aria-hidden>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{title}</p>
          <p className="flex items-center gap-1 text-xs font-medium">
            <StateIcon state={state} />
            <span>{STATE_LABEL[state]}</span>
            {detail && <span className="truncate font-normal text-slate-500">· {detail}</span>}
          </p>
        </div>
      </div>
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

function Connector({ active }: { active: boolean }) {
  return (
    <div className="flex items-center justify-center py-1 lg:px-1 lg:py-0" aria-hidden>
      <div className={cn('h-5 w-0.5 rounded-full transition-colors duration-500 lg:h-0.5 lg:w-6', active ? 'bg-indigo-400' : 'bg-slate-200')} />
    </div>
  );
}

export function PipelineView({ run, events }: { run: ReviewRun; events: TraceEvent[] }) {
  const byAgent = new Map(run.agentExecutions.map((e) => [e.agent, e] as const));
  const nodeFor = (agent: AgentName) => {
    const exec = byAgent.get(agent);
    const { state, attempts } = agentState(exec, events, agent);
    const parts: string[] = [];
    if (attempts > 1) parts.push(`attempt ${attempts}`);
    if (exec?.durationMs != null) parts.push(formatDuration(exec.durationMs));
    return { state, detail: parts.join(' · ') || undefined, error: exec?.error ?? null };
  };

  const stage1 = STAGE1_AGENTS.map((a) => ({ agent: a, ...nodeFor(a) }));
  const rec = nodeFor('RECOMMENDATION');
  const stage1Done = stage1.every((s) => s.state === 'succeeded' || s.state === 'failed');
  const recDone = rec.state === 'succeeded' || rec.state === 'failed' || run.recommendation != null;

  const policyState: NodeState = run.policy
    ? 'succeeded'
    : run.status === 'FAILED' ? 'failed' : recDone ? 'running' : 'pending';
  const outcomeState: NodeState = run.outcome
    ? 'succeeded'
    : run.status === 'AWAITING_HUMAN' ? 'waiting' : run.status === 'FAILED' ? 'failed' : 'pending';

  return (
    <Card>
      <CardHeader
        title="Agent pipeline"
        icon={<Scale className="h-4 w-4" />}
        subtitle="Supervisor-orchestrated DAG — agents never call each other"
        actions={<RunStatusPill status={run.status} />}
      />
      <div className="flex flex-col p-5 lg:flex-row lg:items-center">
        <div className="lg:flex-[1.4]">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Stage 1 · parallel</p>
          <div className="space-y-2">
            {stage1.map((s) => {
              const Icon = AGENT_ICONS[s.agent];
              return (
                <Node key={s.agent} icon={<Icon className="h-4 w-4" />} title={AGENT_LABELS[s.agent]} state={s.state} detail={s.detail}>
                  {s.error && s.state === 'failed' && <p className="line-clamp-2 text-xs text-rose-700">{s.error}</p>}
                </Node>
              );
            })}
          </div>
        </div>
        <Connector active={stage1Done} />
        <div className="lg:flex-1">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Stage 2</p>
          <Node icon={<Brain className="h-4 w-4" />} title="Recommendation" state={rec.state} detail={rec.detail}>
            {run.recommendation && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <DecisionPill decision={run.recommendation.decision} />
                {Math.round(run.recommendation.confidence * 100)}% confidence
              </div>
            )}
          </Node>
        </div>
        <Connector active={recDone} />
        <div className="lg:flex-1">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Policy gate</p>
          <Node icon={<Scale className="h-4 w-4" />} title="Policy gate" state={policyState}>
            {run.policy && (
              <p className="text-xs text-slate-600">{run.policy.autoFinalise ? 'Auto-finalise' : 'Route to human'}</p>
            )}
          </Node>
        </div>
        <Connector active={run.policy != null} />
        <div className="lg:flex-1">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Outcome</p>
          <Node icon={<Flag className="h-4 w-4" />} title="Outcome" state={outcomeState}>
            {run.outcome && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <DecisionPill decision={run.outcome.decision} /> by {run.outcome.decidedBy === 'HUMAN' ? 'human' : 'system'}
              </div>
            )}
          </Node>
        </div>
      </div>
    </Card>
  );
}
