import type { ReactNode } from 'react';
import {
  DocumentCompletenessOutputSchema,
  IdentityConsistencyOutputSchema,
  RecommendationOutputSchema,
  RiskIndicatorOutputSchema,
  type AgentExecution,
  type DocumentCompletenessOutput,
  type Finding,
  type IdentityConsistencyOutput,
  type RecommendationOutput,
  type RiskIndicatorOutput,
} from '@ocr/shared';
import { Brain, CheckCircle2, FileSearch, Fingerprint, Gauge, XCircle } from 'lucide-react';
import { AGENT_LABELS, formatDuration, humanize } from '../lib/format';
import { DecisionPill, SeverityChip } from './StatusPills';
import { Card, Pill, cn } from './ui';

function AgentCard({ icon, exec, title, confidence, children }: { icon: ReactNode; exec?: AgentExecution; title: string; confidence?: number; children: ReactNode }) {
  return (
    <Card className="animate-fade-in flex flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-indigo-600" aria-hidden>{icon}</span>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          {confidence != null && <span>{Math.round(confidence * 100)}% conf.</span>}
          {exec?.durationMs != null && <span>{formatDuration(exec.durationMs)}</span>}
        </div>
      </div>
      <div className="flex-1 space-y-3 p-4">{children}</div>
    </Card>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) return <p className="text-xs text-slate-500">No findings.</p>;
  return (
    <ul className="space-y-1.5">
      {findings.map((f, i) => (
        <li key={`${f.code}-${i}`} className="flex items-start gap-2 text-xs">
          <SeverityChip severity={f.severity} />
          <span className="min-w-0 text-slate-700">
            {f.message}
            <span className="ml-1 font-mono text-[10px] text-slate-400">{f.code}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function DocList({ label, items, tone }: { label: string; items: string[]; tone: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label} ({items.length})</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {items.length === 0 ? <span className="text-xs text-slate-400">—</span> : items.map((d) => <Pill key={d} className={tone}>{humanize(d)}</Pill>)}
      </div>
    </div>
  );
}

function Unavailable({ exec }: { exec?: AgentExecution }) {
  if (!exec || exec.status === 'PENDING' || exec.status === 'RUNNING') {
    return <p className="text-xs text-slate-500">Waiting for output…</p>;
  }
  return (
    <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
      {exec.status === 'FAILED' ? `Failed after ${exec.attempts} attempt(s): ${exec.error ?? 'unknown error'}. Downstream treats this input as missing.` : 'No output available.'}
    </p>
  );
}

function DocsBody({ o }: { o: DocumentCompletenessOutput }) {
  return (
    <>
      <Pill className={o.complete ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}>
        {o.complete ? 'Complete' : 'Incomplete'}
      </Pill>
      <div className="grid gap-2">
        <DocList label="Required" items={o.requiredDocuments} tone="bg-slate-100 text-slate-700 ring-slate-200" />
        <DocList label="Present" items={o.presentDocuments} tone="bg-emerald-50 text-emerald-700 ring-emerald-200" />
        <DocList label="Missing" items={o.missingDocuments} tone="bg-rose-50 text-rose-700 ring-rose-200" />
        <DocList label="Expired" items={o.expiredDocuments} tone="bg-orange-50 text-orange-700 ring-orange-200" />
        {o.unverifiedDocuments.length > 0 && <DocList label="Unverified" items={o.unverifiedDocuments} tone="bg-amber-50 text-amber-800 ring-amber-200" />}
      </div>
      <Findings findings={o.findings} />
    </>
  );
}

function IdentityBody({ o }: { o: IdentityConsistencyOutput }) {
  return (
    <>
      <Pill className={o.consistent ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}>
        {o.consistent ? 'Consistent' : 'Inconsistent'}
      </Pill>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
        {o.checks.map((c) => (
          <li key={c.check} className="flex items-start gap-2 px-3 py-2 text-xs">
            {c.passed ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="passed" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-label="failed" />}
            <div className="min-w-0">
              <p className="font-medium text-slate-800">{humanize(c.check)}</p>
              <p className="text-slate-500">{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <Findings findings={o.findings} />
    </>
  );
}

const RISK_COLOR = { LOW: 'bg-emerald-500', MEDIUM: 'bg-amber-500', HIGH: 'bg-rose-500' } as const;
const RISK_PILL = {
  LOW: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  MEDIUM: 'bg-amber-50 text-amber-800 ring-amber-200',
  HIGH: 'bg-rose-50 text-rose-700 ring-rose-200',
} as const;

function RiskBody({ o }: { o: RiskIndicatorOutput }) {
  const score = Math.max(0, Math.min(100, o.riskScore));
  return (
    <>
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-3xl font-semibold tabular-nums text-slate-900">{Math.round(score)}<span className="text-sm font-normal text-slate-400">/100</span></span>
          <Pill className={RISK_PILL[o.riskLevel]}>{o.riskLevel} risk</Pill>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label="Risk score">
          <div className={cn('h-full rounded-full transition-all duration-700', RISK_COLOR[o.riskLevel])} style={{ width: `${score}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>0</span><span>Low</span><span>Medium</span><span>High</span><span>100</span></div>
      </div>
      {o.factors.length > 0 && (
        <ul className="space-y-1.5">
          {o.factors.map((f) => (
            <li key={f.factor} className="text-xs">
              <div className="flex justify-between gap-2">
                <span className="font-medium text-slate-800">{humanize(f.factor)}</span>
                <span className="font-mono tabular-nums text-slate-600">+{f.points}</span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-400" style={{ width: `${Math.min(100, Math.max(0, f.points))}%` }} />
              </div>
              <p className="mt-0.5 text-slate-500">{f.detail}</p>
            </li>
          ))}
        </ul>
      )}
      <Findings findings={o.findings} />
    </>
  );
}

export function RecommendationBody({ o }: { o: RecommendationOutput }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <DecisionPill decision={o.decision} large />
        <div className="flex-1">
          <div className="flex justify-between text-xs text-slate-500"><span>Confidence</span><span className="font-medium tabular-nums text-slate-800">{Math.round(o.confidence * 100)}%</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-indigo-500 transition-all duration-700" style={{ width: `${o.confidence * 100}%` }} />
          </div>
        </div>
      </div>
      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{o.rationale}</p>
      {o.keyReasons.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Key reasons</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-700">{o.keyReasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}
      {o.rulesTriggered.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Rules triggered</p>
          <div className="mt-1 flex flex-wrap gap-1">{o.rulesTriggered.map((r) => <Pill key={r} className="bg-slate-100 font-mono text-slate-700 ring-slate-200">{r}</Pill>)}</div>
        </div>
      )}
      {o.inputsConsidered.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {o.inputsConsidered.map((i) => (
            <Pill key={i.agent} className={i.status === 'AVAILABLE' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}>
              {AGENT_LABELS[i.agent]}: {i.status.toLowerCase()}
            </Pill>
          ))}
        </div>
      )}
    </>
  );
}

export function AgentFindings({ executions, recommendation }: { executions: AgentExecution[]; recommendation: RecommendationOutput | null }) {
  const get = (a: AgentExecution['agent']) => executions.find((e) => e.agent === a);
  const docsExec = get('DOCUMENT_COMPLETENESS');
  const idExec = get('IDENTITY_CONSISTENCY');
  const riskExec = get('RISK_INDICATOR');
  const recExec = get('RECOMMENDATION');
  const docs = DocumentCompletenessOutputSchema.safeParse(docsExec?.output);
  const id = IdentityConsistencyOutputSchema.safeParse(idExec?.output);
  const risk = RiskIndicatorOutputSchema.safeParse(riskExec?.output);
  const rec = recommendation ? { success: true as const, data: recommendation } : RecommendationOutputSchema.safeParse(recExec?.output);

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <AgentCard icon={<FileSearch className="h-4 w-4" />} title={AGENT_LABELS.DOCUMENT_COMPLETENESS} exec={docsExec} confidence={docs.success ? docs.data.confidence : undefined}>
        {docs.success ? <DocsBody o={docs.data} /> : <Unavailable exec={docsExec} />}
      </AgentCard>
      <AgentCard icon={<Fingerprint className="h-4 w-4" />} title={AGENT_LABELS.IDENTITY_CONSISTENCY} exec={idExec} confidence={id.success ? id.data.confidence : undefined}>
        {id.success ? <IdentityBody o={id.data} /> : <Unavailable exec={idExec} />}
      </AgentCard>
      <AgentCard icon={<Gauge className="h-4 w-4" />} title={AGENT_LABELS.RISK_INDICATOR} exec={riskExec} confidence={risk.success ? risk.data.confidence : undefined}>
        {risk.success ? <RiskBody o={risk.data} /> : <Unavailable exec={riskExec} />}
      </AgentCard>
      <div className="md:col-span-2 xl:col-span-3">
        <AgentCard icon={<Brain className="h-4 w-4" />} title={AGENT_LABELS.RECOMMENDATION} exec={recExec}>
          {rec.success ? <RecommendationBody o={rec.data} /> : <Unavailable exec={recExec} />}
        </AgentCard>
      </div>
    </div>
  );
}
