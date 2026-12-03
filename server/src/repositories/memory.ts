import { randomUUID } from 'node:crypto';
import type {
  AgentExecution,
  AutonomyMode,
  CaseData,
  CaseDetail,
  CaseOutcome,
  CaseStatus,
  CaseSummary,
  OnboardingCase,
  ReviewRun,
  TraceEvent,
} from '@ocr/shared';
import { ACTIVE_RUN_STATUSES, type Repository, type RunPatch } from './types.js';

type StoredRun = Omit<ReviewRun, 'agentExecutions' | 'events' | 'outcome'>;

/** In-memory adapter used by tests and for running without a database. */
export class InMemoryRepository implements Repository {
  private cases = new Map<string, OnboardingCase>();
  private runs = new Map<string, StoredRun>();
  private executions = new Map<string, AgentExecution>();
  private events = new Map<string, TraceEvent[]>();
  private outcomes = new Map<string, CaseOutcome>();
  private counter = 0;

  async nextCaseReference() {
    this.counter += 1;
    return `CASE-${String(this.counter).padStart(4, '0')}`;
  }

  async createCase(reference: string, data: CaseData) {
    if ([...this.cases.values()].some((c) => c.reference === reference)) {
      throw Object.assign(new Error('duplicate reference'), { code: '23505' });
    }
    const c: OnboardingCase = { id: randomUUID(), reference, status: 'NEW', data, createdAt: new Date().toISOString() };
    this.cases.set(c.id, structuredClone(c));
    return c;
  }

  async listCases(): Promise<CaseSummary[]> {
    return [...this.cases.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => {
        const latest = [...this.runs.values()]
          .filter((r) => r.caseId === c.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        const outcome = latest ? this.outcomes.get(latest.id) : undefined;
        return {
          id: c.id,
          reference: c.reference,
          status: c.status,
          customerName: c.data.customer.fullName,
          customerType: c.data.customer.customerType,
          createdAt: c.createdAt,
          latestDecision: outcome?.decision ?? latest?.recommendation?.decision ?? null,
        };
      });
  }

  async getCase(id: string) {
    const c = this.cases.get(id);
    return c ? structuredClone(c) : null;
  }

  async getCaseDetail(id: string): Promise<CaseDetail | null> {
    const c = await this.getCase(id);
    if (!c) return null;
    const runs = [...this.runs.values()]
      .filter((r) => r.caseId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        id: r.id,
        status: r.status,
        autonomyMode: r.autonomyMode,
        createdAt: r.createdAt,
        completedAt: r.completedAt,
        decision: this.outcomes.get(r.id)?.decision ?? r.recommendation?.decision ?? null,
      }));
    return { ...c, runs };
  }

  async updateCaseStatus(id: string, status: CaseStatus) {
    const c = this.cases.get(id);
    if (c) c.status = status;
  }

  async createRunIfIdle(caseId: string, mode: AutonomyMode): Promise<ReviewRun | null> {
    const active = [...this.runs.values()].some((r) => r.caseId === caseId && ACTIVE_RUN_STATUSES.includes(r.status));
    if (active) return null;
    const run: StoredRun = {
      id: randomUUID(),
      caseId,
      autonomyMode: mode,
      status: 'PENDING',
      recommendation: null,
      policy: null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    this.runs.set(run.id, run);
    return { ...run, outcome: null, agentExecutions: [], events: [] };
  }

  async updateRun(id: string, patch: RunPatch) {
    const r = this.runs.get(id);
    if (r) Object.assign(r, structuredClone(patch));
  }

  async getRun(id: string): Promise<ReviewRun | null> {
    const r = this.runs.get(id);
    if (!r) return null;
    return structuredClone({
      ...r,
      outcome: this.outcomes.get(id) ?? null,
      agentExecutions: [...this.executions.values()].filter((e) => e.runId === id),
      events: this.events.get(id) ?? [],
    });
  }

  async saveAgentExecution(exec: AgentExecution) {
    this.executions.set(exec.id, structuredClone(exec));
  }

  async getLastEvent(runId: string) {
    const list = this.events.get(runId) ?? [];
    return list.length ? structuredClone(list[list.length - 1]!) : null;
  }

  async insertEvent(event: TraceEvent) {
    const list = this.events.get(event.runId) ?? [];
    if (list.some((e) => e.seq === event.seq)) throw new Error('duplicate event seq');
    list.push(structuredClone(event));
    this.events.set(event.runId, list);
  }

  async listEvents(runId: string) {
    return structuredClone(this.events.get(runId) ?? []);
  }

  async insertOutcome(outcome: CaseOutcome) {
    if (this.outcomes.has(outcome.runId)) throw new Error('outcome already recorded');
    this.outcomes.set(outcome.runId, structuredClone(outcome));
  }

  /** Test helper: simulate tampering with stored audit data. */
  tamperEvent(runId: string, seq: number, message: string) {
    const e = this.events.get(runId)?.find((x) => x.seq === seq);
    if (e) e.message = message;
  }
}
