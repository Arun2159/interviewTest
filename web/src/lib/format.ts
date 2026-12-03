import type { AgentName, CaseStatus, Decision, RunStatus, Severity } from '@ocr/shared';

export const AGENT_LABELS: Record<AgentName, string> = {
  DOCUMENT_COMPLETENESS: 'Document Completeness',
  IDENTITY_CONSISTENCY: 'Identity Consistency',
  RISK_INDICATOR: 'Risk Indicator',
  RECOMMENDATION: 'Recommendation',
};

export const STAGE1_AGENTS: AgentName[] = ['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR'];

export function humanize(s: string): string {
  return s
    .toLowerCase()
    .split('_')
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
    `.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export function formatMoney(n: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n);
}

export const CASE_STATUS_STYLE: Record<CaseStatus, string> = {
  NEW: 'bg-slate-100 text-slate-700 ring-slate-200',
  IN_REVIEW: 'bg-sky-50 text-sky-700 ring-sky-200',
  AWAITING_HUMAN: 'bg-amber-50 text-amber-800 ring-amber-200',
  DECIDED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
};

export const RUN_STATUS_STYLE: Record<RunStatus, string> = {
  PENDING: 'bg-slate-100 text-slate-700 ring-slate-200',
  RUNNING: 'bg-sky-50 text-sky-700 ring-sky-200',
  AWAITING_HUMAN: 'bg-amber-50 text-amber-800 ring-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  FAILED: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export const DECISION_STYLE: Record<Decision, string> = {
  APPROVE: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  REJECT: 'bg-rose-50 text-rose-700 ring-rose-200',
  REFER: 'bg-amber-50 text-amber-800 ring-amber-200',
};

export const SEVERITY_STYLE: Record<Severity, string> = {
  INFO: 'bg-slate-100 text-slate-600 ring-slate-200',
  LOW: 'bg-sky-50 text-sky-700 ring-sky-200',
  MEDIUM: 'bg-amber-50 text-amber-800 ring-amber-200',
  HIGH: 'bg-orange-50 text-orange-700 ring-orange-200',
  CRITICAL: 'bg-rose-50 text-rose-700 ring-rose-200',
};
