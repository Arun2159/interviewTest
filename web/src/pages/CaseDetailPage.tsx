import { useCallback, useEffect, useState } from 'react';
import type { CaseDetail, StartRunRequest } from '@ocr/shared';
import { ArrowLeft, Briefcase, Calendar, FolderX, Radio, User, Workflow } from 'lucide-react';
import { ApiError, api, errorMessage } from '../api';
import { AgentFindings } from '../components/AgentFindings';
import { CaseInfo } from '../components/CaseInfo';
import { HumanDecisionPanel, OutcomeCard, PolicyPanel } from '../components/DecisionPanels';
import { PipelineView } from '../components/PipelineView';
import { RunHistory } from '../components/RunHistory';
import { RunReviewPanel } from '../components/RunReviewPanel';
import { CaseStatusPill } from '../components/StatusPills';
import { useToast } from '../components/Toast';
import { TraceTimeline } from '../components/TraceTimeline';
import { Button, Card, EmptyState, Skeleton, Spinner } from '../components/ui';
import { useRunStream } from '../hooks/useRunStream';
import { formatDateTime, humanize } from '../lib/format';
import { navigate, paths } from '../lib/router';

export function CaseDetailPage({ caseId, runId }: { caseId: string; runId: string | null }) {
  const toast = useToast();
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [starting, setStarting] = useState(false);

  const loadCase = useCallback(async () => {
    try {
      setDetail(await api.getCase(caseId));
      setLoadError(null);
    } catch (e) {
      setLoadError({ message: errorMessage(e), notFound: e instanceof ApiError && e.status === 404 });
    }
  }, [caseId]);

  useEffect(() => { void loadCase(); }, [loadCase]);

  // Default to the most recent run when none is selected in the URL.
  const latestRunId = detail?.runs.length
    ? [...detail.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id ?? null
    : null;
  const selectedRunId = runId ?? latestRunId;
  const { run, events, transport, error: streamError, setRun } = useRunStream(selectedRunId);

  // Refresh case header + history whenever the run's status changes.
  const runStatus = run?.status;
  useEffect(() => {
    if (runStatus) void loadCase();
  }, [runStatus, loadCase]);

  const activeRun = detail?.runs.find((r) => r.status === 'PENDING' || r.status === 'RUNNING' || r.status === 'AWAITING_HUMAN');
  const disabledReason =
    detail?.status === 'DECIDED'
      ? null
      : activeRun
        ? activeRun.status === 'AWAITING_HUMAN'
          ? 'A run is awaiting a human decision.'
          : 'A review is already in progress.'
        : null;

  const startRun = async (req: StartRunRequest) => {
    setStarting(true);
    try {
      const created = await api.startRun(caseId, req);
      toast.success('Review started', req.faultInjection ? `Fault injected: ${humanize(req.faultInjection.agent)} (${req.faultInjection.mode.toLowerCase()})` : humanize(req.autonomyMode));
      navigate(paths.caseDetail(caseId, created.id));
      void loadCase();
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === 'RUN_IN_PROGRESS' ? 'A run is already in progress' : 'Could not start review', errorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  if (loadError && !detail) {
    return (
      <Card>
        <EmptyState
          icon={<FolderX className="h-6 w-6" />}
          title={loadError.notFound ? 'Case not found' : 'Could not load case'}
          description={loadError.message}
          action={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => navigate(paths.dashboard())}>Back to cases</Button>
              {!loadError.notFound && <Button onClick={() => void loadCase()}>Retry</Button>}
            </div>
          }
        />
      </Card>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-xl lg:col-span-2" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    );
  }

  const c = detail.data.customer;
  const live = transport === 'sse' || transport === 'polling';

  return (
    <div className="space-y-6">
      <div>
        <a href={paths.dashboard()} className="inline-flex items-center gap-1 rounded text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" aria-hidden /> All cases
        </a>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight text-slate-900">{detail.reference}</h1>
          <CaseStatusPill status={detail.status} />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1">
            {c.customerType === 'BUSINESS' ? <Briefcase className="h-4 w-4" aria-hidden /> : <User className="h-4 w-4" aria-hidden />}
            {c.fullName} · {humanize(c.customerType)}
          </span>
          <span className="inline-flex items-center gap-1"><Calendar className="h-4 w-4" aria-hidden />Created {formatDateTime(detail.createdAt)}</span>
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2"><CaseInfo data={detail.data} /></div>
        <div className="space-y-6">
          <RunReviewPanel onStart={(r) => void startRun(r)} starting={starting} disabledReason={disabledReason} />
          <RunHistory caseId={caseId} runs={detail.runs} selectedRunId={selectedRunId} />
        </div>
      </div>

      <section aria-labelledby="run-heading" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="run-heading" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Workflow className="h-5 w-5 text-indigo-600" aria-hidden /> Review run
          </h2>
          {selectedRunId && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Radio className={live ? 'h-3.5 w-3.5 text-indigo-500' : 'h-3.5 w-3.5'} aria-hidden />
              {transport === 'sse' ? 'Live (stream)' : transport === 'polling' ? 'Live (polling)' : 'Static snapshot'}
            </span>
          )}
        </div>

        {/* Screen-reader announcement of run status changes */}
        <p className="sr-only" aria-live="polite">{run ? `Run status: ${humanize(run.status)}` : ''}</p>

        {!selectedRunId ? (
          <Card>
            <EmptyState icon={<Workflow className="h-6 w-6" />} title="No review yet" description="Choose an autonomy mode and start a review to watch the agents work." />
          </Card>
        ) : !run ? (
          <Card className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            {streamError ? <span className="text-rose-600">{streamError}</span> : <><Spinner /> Loading run…</>}
          </Card>
        ) : (
          <>
            <PipelineView run={run} events={events} />

            {(run.policy || run.outcome || run.status === 'AWAITING_HUMAN' || run.status === 'FAILED') && (
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                  {run.status === 'AWAITING_HUMAN' && !run.outcome && (
                    <HumanDecisionPanel
                      run={run}
                      onDecided={(updated) => {
                        setRun(updated);
                        void loadCase();
                      }}
                    />
                  )}
                  {run.outcome && <OutcomeCard outcome={run.outcome} />}
                  {run.status === 'FAILED' && (
                    <Card className="border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
                      The run failed due to an infrastructure error or budget timeout. No outcome was recorded; you can start a new review.
                    </Card>
                  )}
                </div>
                <div className={run.outcome || run.status === 'AWAITING_HUMAN' || run.status === 'FAILED' ? '' : 'lg:col-span-3'}>
                  {run.policy && <PolicyPanel policy={run.policy} />}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Agent findings</h3>
              <AgentFindings executions={run.agentExecutions} recommendation={run.recommendation} />
            </div>

            <TraceTimeline runId={run.id} events={events} live={live} />
          </>
        )}
      </section>
    </div>
  );
}
