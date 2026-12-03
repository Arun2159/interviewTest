import { useState } from 'react';
import type { CaseOutcome, PolicyEvaluation, RecommendationOutput, ReviewRun } from '@ocr/shared';
import { Bot, CheckCircle2, Gavel, Lock, Scale, ThumbsDown, ThumbsUp, User, XCircle } from 'lucide-react';
import { api, errorMessage } from '../api';
import { formatDateTime, humanize } from '../lib/format';
import { ConfirmDialog } from './ConfirmDialog';
import { DecisionPill } from './StatusPills';
import { useToast } from './Toast';
import { Button, Card, CardHeader, KeyValue, Pill, cn, inputClass } from './ui';

export function PolicyPanel({ policy }: { policy: PolicyEvaluation }) {
  return (
    <Card className="animate-fade-in">
      <CardHeader title="Policy gate" icon={<Scale className="h-4 w-4" />} subtitle="Deterministic rules — not AI" />
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap gap-4">
          <KeyValue label="Autonomy mode" value={humanize(policy.autonomyMode)} />
          <KeyValue
            label="Auto-finalise"
            value={
              policy.autoFinalise ? (
                <Pill className="bg-emerald-50 text-emerald-700 ring-emerald-200"><CheckCircle2 className="h-3 w-3" aria-hidden />Yes</Pill>
              ) : (
                <Pill className="bg-amber-50 text-amber-800 ring-amber-200"><User className="h-3 w-3" aria-hidden />No — human required</Pill>
              )
            }
          />
        </div>
        {policy.reasons.length > 0 && (
          <ul className="space-y-1 text-sm text-slate-700">
            {policy.reasons.map((r, i) => (
              <li key={i} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-slate-400" aria-hidden />{r}</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

export function HumanDecisionPanel({ run, onDecided }: { run: ReviewRun; onDecided: (run: ReviewRun) => void }) {
  const toast = useToast();
  const rec: RecommendationOutput | null = run.recommendation;
  const [reviewer, setReviewer] = useState('');
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState(false);

  const differs = (d: 'APPROVE' | 'REJECT') => !rec || rec.decision !== d;
  const reviewerError = reviewer.trim().length < 2 ? 'Enter your name (at least 2 characters).' : null;
  const notesRequiredFor = (d: 'APPROVE' | 'REJECT') => differs(d) && notes.trim().length === 0;

  const request = (d: 'APPROVE' | 'REJECT') => {
    setTouched(true);
    if (reviewerError) return;
    if (notesRequiredFor(d)) {
      toast.error('Notes required', `Your decision (${d}) differs from the AI recommendation (${rec?.decision ?? 'none'}). Please explain why.`);
      return;
    }
    setPending(d);
  };

  const confirm = async () => {
    if (!pending) return;
    setSubmitting(true);
    try {
      const updated = await api.decide(run.id, { decision: pending, reviewer: reviewer.trim(), ...(notes.trim() ? { notes: notes.trim() } : {}) });
      toast.success('Decision recorded', `Case ${pending === 'APPROVE' ? 'approved' : 'rejected'} by ${reviewer.trim()}.`);
      setPending(null);
      onDecided(updated);
    } catch (e) {
      toast.error('Decision failed', errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="animate-fade-in border-amber-300 ring-4 ring-amber-100">
      <CardHeader
        title="Human decision required"
        icon={<Gavel className="h-4 w-4" />}
        subtitle={rec ? <>AI recommends <strong>{rec.decision}</strong> at {Math.round(rec.confidence * 100)}% confidence</> : 'No AI recommendation available'}
      />
      <div className="space-y-4 p-5">
        <div>
          <label htmlFor="reviewer" className="block text-xs font-medium text-slate-700">Reviewer name<span className="text-rose-500" aria-hidden>*</span></label>
          <input
            id="reviewer"
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
            maxLength={100}
            autoComplete="name"
            aria-invalid={touched && reviewerError ? true : undefined}
            className={cn(inputClass, 'mt-1', touched && reviewerError && 'ring-rose-400')}
          />
          {touched && reviewerError && <p className="mt-1 text-xs text-rose-600">{reviewerError}</p>}
        </div>
        <div>
          <label htmlFor="notes" className="block text-xs font-medium text-slate-700">
            Notes <span className="font-normal text-slate-500">— required if your decision differs from the AI recommendation</span>
          </label>
          <textarea
            id="notes"
            rows={3}
            value={notes}
            maxLength={2000}
            onChange={(e) => setNotes(e.target.value)}
            className={cn(inputClass, 'mt-1 resize-y')}
            placeholder="Rationale for your decision…"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400">{notes.length}/2000</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="success" onClick={() => request('APPROVE')} icon={<ThumbsUp className="h-4 w-4" />}>
            Approve
          </Button>
          <Button variant="danger" onClick={() => request('REJECT')} icon={<ThumbsDown className="h-4 w-4" />}>
            Reject
          </Button>
        </div>
        {rec?.decision === 'REFER' && <p className="text-xs text-slate-500">The AI referred this case, so notes are required for either decision.</p>}
      </div>
      <ConfirmDialog
        open={pending !== null}
        title={pending === 'APPROVE' ? 'Approve this case?' : 'Reject this case?'}
        confirmLabel={pending === 'APPROVE' ? 'Confirm approval' : 'Confirm rejection'}
        confirmVariant={pending === 'APPROVE' ? 'success' : 'danger'}
        loading={submitting}
        onCancel={() => setPending(null)}
        onConfirm={() => void confirm()}
      >
        <p>This decision is <strong>final and immutable</strong>. It will be written to the append-only outcome log and the audit trail, and cannot be changed afterwards.</p>
        {pending && rec && rec.decision !== pending && (
          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-800">You are overriding the AI recommendation ({rec.decision}).</p>
        )}
      </ConfirmDialog>
    </Card>
  );
}

export function OutcomeCard({ outcome }: { outcome: CaseOutcome }) {
  const approved = outcome.decision === 'APPROVE';
  const overridden = outcome.aiDecision !== outcome.decision;
  return (
    <Card className={cn('animate-fade-in overflow-hidden', approved ? 'border-emerald-200' : 'border-rose-200')}>
      <div className={cn('flex items-center gap-3 px-5 py-4', approved ? 'bg-emerald-50' : 'bg-rose-50')}>
        {approved ? <CheckCircle2 className="h-7 w-7 text-emerald-600" aria-hidden /> : <XCircle className="h-7 w-7 text-rose-600" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">Final outcome</p>
          <p className={cn('text-lg font-semibold', approved ? 'text-emerald-800' : 'text-rose-800')}>{approved ? 'Approved' : 'Rejected'}</p>
        </div>
        <Pill className="bg-white text-slate-600 ring-slate-200"><Lock className="h-3 w-3" aria-hidden />Immutable</Pill>
      </div>
      <dl className="grid gap-4 p-5 sm:grid-cols-2">
        <KeyValue
          label="Decided by"
          value={
            <span className="inline-flex items-center gap-1.5">
              {outcome.decidedBy === 'HUMAN' ? <User className="h-4 w-4 text-slate-500" aria-hidden /> : <Bot className="h-4 w-4 text-slate-500" aria-hidden />}
              {outcome.decidedBy === 'HUMAN' ? `Human — ${outcome.reviewer ?? 'unknown'}` : 'System (auto-finalised)'}
            </span>
          }
        />
        <KeyValue label="Decided at" value={formatDateTime(outcome.createdAt)} />
        <KeyValue
          label="AI recommendation → final"
          value={
            <span className="inline-flex items-center gap-1.5">
              <DecisionPill decision={outcome.aiDecision} /> → <DecisionPill decision={outcome.decision} />
              {overridden && <span className="text-xs text-amber-700">(override)</span>}
            </span>
          }
        />
        {outcome.notes && <div className="sm:col-span-2"><KeyValue label="Reviewer notes" value={<span className="whitespace-pre-wrap">{outcome.notes}</span>} /></div>}
      </dl>
    </Card>
  );
}
