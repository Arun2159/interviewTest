import { randomUUID } from 'node:crypto';
import type {
  AgentExecution,
  AgentName,
  CaseOutcome,
  DocumentCompletenessOutput,
  FaultInjection,
  Finding,
  HumanDecisionRequest,
  IdentityConsistencyOutput,
  OnboardingCase,
  RecommendationOutput,
  ReviewRun,
  RiskIndicatorOutput,
  StartRunRequest,
} from '@ocr/shared';
import type { Agent, AgentContext } from '../agents/agent.js';
import { documentCompletenessAgent } from '../agents/documentCompleteness.js';
import { identityConsistencyAgent } from '../agents/identityConsistency.js';
import { recommendationAgent } from '../agents/recommendation.js';
import { riskIndicatorAgent } from '../agents/riskIndicator.js';
import { badRequest, conflict, notFound } from '../errors.js';
import type { LlmProvider } from '../llm/provider.js';
import type { Logger } from '../logger.js';
import type { Repository } from '../repositories/types.js';
import type { AuditLog } from './auditLog.js';
import { evaluatePolicy } from './policy.js';

export interface SupervisorOptions {
  agentTimeoutMs: number;
  agentMaxAttempts: number;
  runBudgetMs: number;
  autoApproveMinConfidence: number;
  simulatedLatencyMs: number;
  retryBaseDelayMs?: number;
  clock?: () => Date;
}

class AgentTimeoutError extends Error {}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new AgentTimeoutError('aborted'));
    }, { once: true });
  });

/**
 * Supervisor: owns workflow state and every hand-off between agents.
 *
 *   Stage 1 (parallel): DOCUMENT_COMPLETENESS, IDENTITY_CONSISTENCY, RISK_INDICATOR
 *   Stage 2:            RECOMMENDATION (receives only validated stage-1 outputs)
 *   Gate:               deterministic policy → AUTO_FINALISED or AWAITING_HUMAN
 *
 * Termination: the DAG is static (no cycles); each agent has a timeout and bounded
 * retries; the whole run has a time budget. Agents never call each other.
 */
export class Supervisor {
  private readonly clock: () => Date;
  private readonly inflight = new Set<Promise<void>>();

  constructor(
    private readonly repo: Repository,
    private readonly audit: AuditLog,
    private readonly llm: LlmProvider,
    private readonly opts: SupervisorOptions,
    private readonly logger: Logger,
  ) {
    this.clock = opts.clock ?? (() => new Date());
  }

  async startRun(caseId: string, req: StartRunRequest): Promise<ReviewRun> {
    const onboardingCase = await this.repo.getCase(caseId);
    if (!onboardingCase) throw notFound('Case');
    if (onboardingCase.status === 'DECIDED') throw conflict('CASE_ALREADY_DECIDED', 'This case already has a final outcome');
    const run = await this.repo.createRunIfIdle(caseId, req.autonomyMode);
    if (!run) throw conflict('RUN_IN_PROGRESS', 'A review is already active for this case');

    const p = this.execute(run.id, onboardingCase, req.faultInjection).catch((err) =>
      this.logger.error({ err, runId: run.id }, 'run crashed'),
    );
    this.inflight.add(p);
    void p.finally(() => this.inflight.delete(p));
    return run;
  }

  /** Resolves when all background runs finish (used by tests and graceful shutdown). */
  async drain() {
    await Promise.all([...this.inflight]);
  }

  private async snapshot(runId: string) {
    const run = await this.repo.getRun(runId);
    if (run) this.audit.publishRun(run);
    return run;
  }

  async execute(runId: string, c: OnboardingCase, fault?: FaultInjection): Promise<void> {
    const log = this.logger.child({ runId, caseRef: c.reference });
    const deadline = Date.now() + this.opts.runBudgetMs;
    const executions = new Map<AgentName, AgentExecution>();
    for (const agent of ['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR', 'RECOMMENDATION'] as const) {
      const e: AgentExecution = {
        id: randomUUID(), runId, agent, status: 'PENDING', attempts: 0, output: null, error: null,
        startedAt: null, finishedAt: null, durationMs: null,
      };
      executions.set(agent, e);
      await this.repo.saveAgentExecution(e);
    }

    try {
      await this.repo.updateRun(runId, { status: 'RUNNING' });
      await this.repo.updateCaseStatus(c.id, 'IN_REVIEW');
      await this.audit.append(runId, 'RUN_STARTED', `Review started for ${c.reference}`, {
        data: { faultInjection: fault ?? null, llm: this.llm.name },
      });
      await this.snapshot(runId);
      log.info('run started');

      // ---- Stage 1: independent specialists in parallel -------------------------------
      const [documents, identity, risk] = await Promise.all([
        this.runAgent(documentCompletenessAgent, c.data, executions, deadline, fault) as Promise<DocumentCompletenessOutput | null>,
        this.runAgent(identityConsistencyAgent, c.data, executions, deadline, fault) as Promise<IdentityConsistencyOutput | null>,
        this.runAgent(riskIndicatorAgent, c.data, executions, deadline, fault) as Promise<RiskIndicatorOutput | null>,
      ]);

      // ---- Controlled hand-off ----------------------------------------------------------
      const handoff = { caseReference: c.reference, documents, identity, risk };
      const missing = Object.entries({ DOCUMENT_COMPLETENESS: documents, IDENTITY_CONSISTENCY: identity, RISK_INDICATOR: risk })
        .filter(([, v]) => v === null)
        .map(([k]) => k);
      await this.audit.append(runId, 'HANDOFF', `Supervisor handed ${3 - missing.length}/3 validated outputs to RECOMMENDATION`, {
        agent: 'RECOMMENDATION',
        data: { from: ['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR'], missing },
      });

      // ---- Stage 2: recommendation ------------------------------------------------------
      let recommendation = (await this.runAgent(recommendationAgent, handoff, executions, deadline, fault)) as RecommendationOutput | null;
      if (!recommendation) {
        recommendation = {
          agent: 'RECOMMENDATION',
          decision: 'REFER',
          confidence: 0,
          rationale: 'The Recommendation agent failed, so the supervisor applied the fail-safe: refer the case to a human reviewer.',
          keyReasons: ['Recommendation agent unavailable'],
          rulesTriggered: ['SUPERVISOR_FAILSAFE_REFER'],
          inputsConsidered: [],
        };
        await this.audit.append(runId, 'POLICY_EVALUATED', 'Fail-safe REFER substituted for missing recommendation', {
          data: { failsafe: true },
        });
      }
      await this.repo.updateRun(runId, { recommendation });

      // ---- Policy gate (separates AI recommendation from final action) -----------------
      const findings: Finding[] = [documents, identity, risk].flatMap((o) => o?.findings ?? []);
      const policy = evaluatePolicy({
        mode: (await this.repo.getRun(runId))!.autonomyMode,
        recommendation,
        executions: [...executions.values()],
        findings,
        minConfidence: this.opts.autoApproveMinConfidence,
      });
      await this.repo.updateRun(runId, { policy });
      await this.audit.append(runId, 'POLICY_EVALUATED',
        policy.autoFinalise ? 'Policy gate: auto-finalisation permitted' : 'Policy gate: human decision required',
        { data: { ...policy, recommendation: recommendation.decision, confidence: recommendation.confidence } });

      if (policy.autoFinalise && recommendation.decision === 'APPROVE') {
        const outcome: CaseOutcome = {
          runId, decision: 'APPROVE', decidedBy: 'SYSTEM', reviewer: null,
          notes: 'Auto-finalised under EXCEPTION_ONLY policy', aiDecision: recommendation.decision,
          createdAt: new Date().toISOString(),
        };
        await this.repo.insertOutcome(outcome);
        await this.audit.append(runId, 'AUTO_FINALISED', 'Outcome APPROVE recorded automatically (no exception raised)');
        await this.repo.updateRun(runId, { status: 'COMPLETED', completedAt: new Date().toISOString() });
        await this.repo.updateCaseStatus(c.id, 'DECIDED');
        await this.audit.append(runId, 'RUN_COMPLETED', 'Review completed');
      } else {
        await this.repo.updateRun(runId, { status: 'AWAITING_HUMAN' });
        await this.repo.updateCaseStatus(c.id, 'AWAITING_HUMAN');
        await this.audit.append(runId, 'AWAITING_HUMAN', `Awaiting human decision (AI recommends ${recommendation.decision})`);
      }
      log.info({ decision: recommendation.decision, autoFinalise: policy.autoFinalise }, 'run finished');
    } catch (err) {
      log.error({ err }, 'run failed');
      await this.repo.updateRun(runId, { status: 'FAILED', completedAt: new Date().toISOString() }).catch(() => undefined);
      await this.repo.updateCaseStatus(c.id, 'NEW').catch(() => undefined);
      await this.audit.append(runId, 'RUN_FAILED', 'Review failed due to an internal error; no decision was made', {
        data: { error: err instanceof Error ? err.message : 'unknown' },
      }).catch(() => undefined);
    } finally {
      await this.snapshot(runId);
    }
  }

  /** Runs one agent with input/output validation, timeout, bounded retries and full tracing. */
  private async runAgent<I, O>(
    agent: Agent<I, O>,
    rawInput: unknown,
    executions: Map<AgentName, AgentExecution>,
    deadline: number,
    fault?: FaultInjection,
  ): Promise<O | null> {
    const exec = executions.get(agent.name)!;
    const runId = exec.runId;
    const started = Date.now();
    exec.startedAt = new Date().toISOString();
    let lastError = 'unknown error';

    for (let attempt = 1; attempt <= this.opts.agentMaxAttempts; attempt++) {
      if (Date.now() > deadline) {
        lastError = 'Run time budget exhausted';
        break;
      }
      exec.status = 'RUNNING';
      exec.attempts = attempt;
      await this.repo.saveAgentExecution(exec);
      await this.audit.append(runId, 'AGENT_STARTED', `${agent.name} started (attempt ${attempt})`, {
        agent: agent.name, data: { attempt, goal: agent.goal },
      });
      await this.snapshot(runId);

      const controller = new AbortController();
      const timeoutMs = Math.min(this.opts.agentTimeoutMs, Math.max(1, deadline - Date.now()));
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const input = agent.inputSchema.parse(rawInput); // hand-off contract (input)
        const ctx: AgentContext = { now: this.clock(), llm: this.llm, signal: controller.signal };
        const work = (async () => {
          await sleep(this.opts.simulatedLatencyMs * (0.6 + Math.random() * 0.8), controller.signal);
          if (fault?.agent === agent.name && (fault.mode === 'PERMANENT' || attempt === 1)) {
            throw new Error(`Injected ${fault.mode.toLowerCase()} fault`);
          }
          return agent.run(input, ctx);
        })();
        const raw = await Promise.race([
          work,
          new Promise<never>((_, reject) =>
            controller.signal.addEventListener('abort', () => reject(new AgentTimeoutError(`Timed out after ${timeoutMs} ms`)), { once: true }),
          ),
        ]);
        const output = agent.outputSchema.parse(raw); // hand-off contract (output)
        clearTimeout(timer);

        exec.status = 'SUCCEEDED';
        exec.output = output;
        exec.error = null;
        exec.finishedAt = new Date().toISOString();
        exec.durationMs = Date.now() - started;
        await this.repo.saveAgentExecution(exec);
        await this.audit.append(runId, 'AGENT_SUCCEEDED', `${agent.name} succeeded`, {
          agent: agent.name, data: { attempt, durationMs: exec.durationMs, summary: summarise(output) },
        });
        await this.snapshot(runId);
        return output;
      } catch (err) {
        clearTimeout(timer);
        controller.abort();
        lastError = err instanceof Error ? (err.name === 'ZodError' ? 'Output failed schema validation' : err.message) : String(err);
        if (attempt < this.opts.agentMaxAttempts) {
          await this.audit.append(runId, 'AGENT_RETRY', `${agent.name} attempt ${attempt} failed: ${lastError}; retrying`, {
            agent: agent.name, data: { attempt, error: lastError },
          });
          await sleep((this.opts.retryBaseDelayMs ?? 250) * 2 ** (attempt - 1));
        }
      }
    }

    exec.status = 'FAILED';
    exec.error = lastError;
    exec.finishedAt = new Date().toISOString();
    exec.durationMs = Date.now() - started;
    await this.repo.saveAgentExecution(exec);
    await this.audit.append(runId, 'AGENT_FAILED', `${agent.name} failed after ${exec.attempts} attempt(s): ${lastError}`, {
      agent: agent.name, data: { attempts: exec.attempts, error: lastError },
    });
    await this.snapshot(runId);
    return null;
  }

  /** Human decision: the only path besides the policy gate that creates an immutable outcome. */
  async decide(runId: string, req: HumanDecisionRequest): Promise<ReviewRun> {
    const run = await this.repo.getRun(runId);
    if (!run) throw notFound('Run');
    if (run.status !== 'AWAITING_HUMAN') throw conflict('RUN_NOT_AWAITING_DECISION', `Run is ${run.status}`);
    const ai = run.recommendation?.decision ?? 'REFER';
    if (req.decision !== ai && !req.notes) {
      throw badRequest('NOTES_REQUIRED', `Notes are required when the decision (${req.decision}) differs from the AI recommendation (${ai})`);
    }
    const outcome: CaseOutcome = {
      runId, decision: req.decision, decidedBy: 'HUMAN', reviewer: req.reviewer, notes: req.notes ?? null,
      aiDecision: ai, createdAt: new Date().toISOString(),
    };
    try {
      await this.repo.insertOutcome(outcome);
    } catch {
      throw conflict('OUTCOME_EXISTS', 'An outcome has already been recorded for this run');
    }
    await this.audit.append(runId, 'HUMAN_DECISION', `${req.reviewer} decided ${req.decision} (AI recommended ${ai})`, {
      data: { decision: req.decision, aiDecision: ai, override: req.decision !== ai, reviewer: req.reviewer },
    });
    await this.repo.updateRun(runId, { status: 'COMPLETED', completedAt: new Date().toISOString() });
    await this.repo.updateCaseStatus(run.caseId, 'DECIDED');
    await this.audit.append(runId, 'RUN_COMPLETED', 'Review completed');
    return (await this.snapshot(runId))!;
  }
}

function summarise(output: unknown): Record<string, unknown> {
  const o = output as Record<string, unknown>;
  switch (o.agent) {
    case 'DOCUMENT_COMPLETENESS': return { complete: o.complete, missing: o.missingDocuments };
    case 'IDENTITY_CONSISTENCY': return { consistent: o.consistent };
    case 'RISK_INDICATOR': return { riskScore: o.riskScore, riskLevel: o.riskLevel };
    case 'RECOMMENDATION': return { decision: o.decision, confidence: o.confidence };
    default: return {};
  }
}
