import { describe, expect, it } from 'vitest';
import { verifyChain } from '../src/audit/hashChain.js';
import { buildSystem, sample, samples } from './helpers.js';

async function review(sampleId: string, mode: 'HUMAN_APPROVAL_REQUIRED' | 'EXCEPTION_ONLY', faultInjection?: Parameters<ReturnType<typeof buildSystem>['supervisor']['startRun']>[1]['faultInjection']) {
  const sys = buildSystem();
  const c = await sys.repo.createCase(`T-${sampleId}`, sample(sampleId).data);
  const started = await sys.supervisor.startRun(c.id, { autonomyMode: mode, faultInjection });
  await sys.supervisor.drain();
  return { ...sys, caseId: c.id, run: (await sys.repo.getRun(started.id))! };
}

describe('supervisor workflow', () => {
  it.each(samples.map((s) => [s.id, s.expected] as const))('sample %s → recommendation %s', async (id, expected) => {
    const { run } = await review(id, 'HUMAN_APPROVAL_REQUIRED');
    expect(run.recommendation?.decision).toBe(expected);
    expect(run.status).toBe('AWAITING_HUMAN'); // human approval mode never auto-finalises
    expect(run.outcome).toBeNull();
  });

  it('EXCEPTION_ONLY auto-finalises a clean approval', async () => {
    const { run, repo, caseId } = await review('clean-individual', 'EXCEPTION_ONLY');
    expect(run.status).toBe('COMPLETED');
    expect(run.outcome).toMatchObject({ decision: 'APPROVE', decidedBy: 'SYSTEM' });
    expect((await repo.getCase(caseId))?.status).toBe('DECIDED');
  });

  it('EXCEPTION_ONLY never auto-finalises a REJECT', async () => {
    const { run } = await review('sanctions-hit', 'EXCEPTION_ONLY');
    expect(run.recommendation?.decision).toBe('REJECT');
    expect(run.status).toBe('AWAITING_HUMAN');
    expect(run.policy?.autoFinalise).toBe(false);
  });

  it('retries a transient agent failure and still succeeds', async () => {
    const { run } = await review('clean-individual', 'EXCEPTION_ONLY', { agent: 'IDENTITY_CONSISTENCY', mode: 'TRANSIENT' });
    const exec = run.agentExecutions.find((e) => e.agent === 'IDENTITY_CONSISTENCY')!;
    expect(exec).toMatchObject({ status: 'SUCCEEDED', attempts: 2 });
    expect(run.events.some((e) => e.type === 'AGENT_RETRY')).toBe(true);
    expect(run.status).toBe('COMPLETED');
  });

  it('permanent agent failure degrades gracefully to REFER and requires a human', async () => {
    const { run } = await review('clean-individual', 'EXCEPTION_ONLY', { agent: 'RISK_INDICATOR', mode: 'PERMANENT' });
    expect(run.agentExecutions.find((e) => e.agent === 'RISK_INDICATOR')).toMatchObject({ status: 'FAILED', attempts: 3 });
    expect(run.recommendation?.decision).toBe('REFER');
    expect(run.recommendation?.rulesTriggered).toContain('R2_INCOMPLETE_AGENT_OUTPUT');
    expect(run.status).toBe('AWAITING_HUMAN');
  });

  it('Recommendation agent failure triggers the supervisor fail-safe', async () => {
    const { run } = await review('clean-individual', 'EXCEPTION_ONLY', { agent: 'RECOMMENDATION', mode: 'PERMANENT' });
    expect(run.recommendation).toMatchObject({ decision: 'REFER', rulesTriggered: ['SUPERVISOR_FAILSAFE_REFER'] });
    expect(run.status).toBe('AWAITING_HUMAN');
  });

  it('agent timeouts are enforced', async () => {
    const sys = buildSystem({ simulatedLatencyMs: 500, agentTimeoutMs: 20, agentMaxAttempts: 1 });
    const c = await sys.repo.createCase('T-timeout', sample('clean-individual').data);
    const r = await sys.supervisor.startRun(c.id, { autonomyMode: 'EXCEPTION_ONLY' });
    await sys.supervisor.drain();
    const run = (await sys.repo.getRun(r.id))!;
    expect(run.agentExecutions.every((e) => e.status === 'FAILED' && /Timed out/.test(e.error ?? ''))).toBe(true);
    expect(run.recommendation?.decision).toBe('REFER');
  });

  it('human override requires notes and outcome is immutable', async () => {
    const { run, supervisor } = await review('pep-adverse-media', 'HUMAN_APPROVAL_REQUIRED');
    await expect(supervisor.decide(run.id, { decision: 'APPROVE', reviewer: 'Rita Reviewer' })).rejects.toMatchObject({ code: 'NOTES_REQUIRED' });
    const done = await supervisor.decide(run.id, { decision: 'APPROVE', reviewer: 'Rita Reviewer', notes: 'EDD completed offline' });
    expect(done.outcome).toMatchObject({ decision: 'APPROVE', decidedBy: 'HUMAN', aiDecision: 'REFER' });
    await expect(supervisor.decide(run.id, { decision: 'REJECT', reviewer: 'Someone', notes: 'x' })).rejects.toMatchObject({ status: 409 });
  });

  it('produces a verifiable, tamper-evident trace', async () => {
    const { run, repo } = await review('identity-mismatch', 'HUMAN_APPROVAL_REQUIRED');
    expect(verifyChain(run.events).valid).toBe(true);
    expect(run.events.map((e) => e.seq)).toEqual(run.events.map((_, i) => i + 1));
    repo.tamperEvent(run.id, 3, 'edited after the fact');
    expect(verifyChain(await repo.listEvents(run.id))).toMatchObject({ valid: false, brokenAtSeq: 3 });
  });
});
