import type { CaseStatus, Decision, RunStatus, Severity } from '@ocr/shared';
import { CASE_STATUS_STYLE, DECISION_STYLE, RUN_STATUS_STYLE, SEVERITY_STYLE, humanize } from '../lib/format';
import { Pill } from './ui';

export function CaseStatusPill({ status }: { status: CaseStatus }) {
  return <Pill className={CASE_STATUS_STYLE[status]}>{humanize(status)}</Pill>;
}

export function RunStatusPill({ status }: { status: RunStatus }) {
  return (
    <Pill className={RUN_STATUS_STYLE[status]}>
      {(status === 'RUNNING' || status === 'PENDING') && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden />
      )}
      {humanize(status)}
    </Pill>
  );
}

export function DecisionPill({ decision, large }: { decision: Decision; large?: boolean }) {
  return <Pill className={`${DECISION_STYLE[decision]} ${large ? 'px-3 py-1 text-sm font-semibold' : ''}`}>{decision}</Pill>;
}

export function SeverityChip({ severity }: { severity: Severity }) {
  return <Pill className={SEVERITY_STYLE[severity]}>{severity}</Pill>;
}
