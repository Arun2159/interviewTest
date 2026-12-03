import { useState } from 'react';
import type { AgentName, AutonomyMode, StartRunRequest } from '@ocr/shared';
import { Bug, Play, ShieldCheck, UserCheck } from 'lucide-react';
import { AGENT_LABELS } from '../lib/format';
import { Button, Card, CardHeader, cn, inputClass } from './ui';

const MODES: Array<{ id: AutonomyMode; title: string; icon: typeof UserCheck; description: string }> = [
  {
    id: 'HUMAN_APPROVAL_REQUIRED',
    title: 'Human approval required',
    icon: UserCheck,
    description: 'A human reviewer approves or rejects every AI recommendation. Nothing is finalised automatically.',
  },
  {
    id: 'EXCEPTION_ONLY',
    title: 'Exception only',
    icon: ShieldCheck,
    description:
      'A clean APPROVE with confidence ≥ 85% (all agents succeeded, no high/critical findings) is auto-finalised. Everything else — and every REJECT — goes to a human.',
  },
];

const AGENTS: AgentName[] = ['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR', 'RECOMMENDATION'];

export function RunReviewPanel({ onStart, starting, disabledReason }: { onStart: (req: StartRunRequest) => void; starting: boolean; disabledReason: string | null }) {
  const [mode, setMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED');
  const [fault, setFault] = useState('none');

  const start = () => {
    const req: StartRunRequest = { autonomyMode: mode };
    if (fault !== 'none') {
      const [agent, faultMode] = fault.split(':') as [AgentName, 'TRANSIENT' | 'PERMANENT'];
      req.faultInjection = { agent, mode: faultMode };
    }
    onStart(req);
  };

  const active = MODES.find((m) => m.id === mode);

  return (
    <Card>
      <CardHeader title="Run review" icon={<Play className="h-4 w-4" />} subtitle="Launch the multi-agent pipeline on this case" />
      <div className="space-y-4 p-5">
        <fieldset>
          <legend className="text-xs font-medium text-slate-700">Autonomy mode</legend>
          <div role="radiogroup" className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                onClick={() => setMode(m.id)}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all',
                  mode === m.id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <m.icon className="h-3.5 w-3.5" aria-hidden />
                {m.title}
              </button>
            ))}
          </div>
          {active && (
            <p key={active.id} className="animate-fade-in mt-2 rounded-lg bg-indigo-50/60 p-3 text-xs leading-relaxed text-slate-700">
              {active.description}
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor="fault" className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <Bug className="h-3.5 w-3.5 text-slate-500" aria-hidden /> Inject fault (demo)
          </label>
          <select id="fault" value={fault} onChange={(e) => setFault(e.target.value)} className={cn(inputClass, 'mt-1')}>
            <option value="none">None</option>
            {AGENTS.map((a) => (
              <optgroup key={a} label={AGENT_LABELS[a]}>
                <option value={`${a}:TRANSIENT`}>{AGENT_LABELS[a]} — transient (fails once, then retries)</option>
                <option value={`${a}:PERMANENT`}>{AGENT_LABELS[a]} — permanent (all attempts fail)</option>
              </optgroup>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">Demonstrates retry with backoff and fail-safe REFER behaviour.</p>
        </div>

        <Button className="w-full" onClick={start} loading={starting} disabled={!!disabledReason} icon={<Play className="h-4 w-4" />}>
          Start review
        </Button>
        {disabledReason && <p className="text-center text-xs text-slate-500">{disabledReason}</p>}
      </div>
    </Card>
  );
}
