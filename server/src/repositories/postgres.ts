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
import type { Pool } from '../db/pool.js';
import type { Repository, RunPatch } from './types.js';

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const toCase = (r: Row): OnboardingCase => ({
  id: r.id,
  reference: r.reference,
  status: r.status,
  data: r.data,
  createdAt: iso(r.created_at)!,
});

const toEvent = (r: Row): TraceEvent => ({
  id: r.id,
  runId: r.run_id,
  seq: r.seq,
  type: r.type,
  agent: r.agent,
  message: r.message,
  data: r.data,
  prevHash: r.prev_hash,
  hash: r.hash,
  createdAt: iso(r.created_at)!,
});

/** PostgreSQL adapter. All SQL is parameterised. */
export class PostgresRepository implements Repository {
  constructor(private readonly pool: Pool) {}

  async nextCaseReference() {
    const { rows } = await this.pool.query<{ n: string }>(`SELECT nextval('case_reference_seq') AS n`);
    return `CASE-${new Date().getUTCFullYear()}-${String(rows[0]!.n).padStart(4, '0')}`;
  }

  async createCase(reference: string, data: CaseData) {
    const { rows } = await this.pool.query(
      `INSERT INTO cases (id, reference, status, data) VALUES ($1,$2,'NEW',$3) RETURNING *`,
      [randomUUID(), reference, data],
    );
    return toCase(rows[0]!);
  }

  async listCases(): Promise<CaseSummary[]> {
    const { rows } = await this.pool.query(`
      SELECT c.id, c.reference, c.status, c.created_at,
             c.data->'customer'->>'fullName' AS customer_name,
             c.data->'customer'->>'customerType' AS customer_type,
             COALESCE(o.decision, lr.recommendation->>'decision') AS latest_decision
      FROM cases c
      LEFT JOIN LATERAL (
        SELECT r.id, r.recommendation FROM review_runs r WHERE r.case_id = c.id ORDER BY r.created_at DESC LIMIT 1
      ) lr ON true
      LEFT JOIN case_outcomes o ON o.run_id = lr.id
      ORDER BY c.created_at DESC
      LIMIT 500`);
    return rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      status: r.status,
      customerName: r.customer_name,
      customerType: r.customer_type,
      createdAt: iso(r.created_at)!,
      latestDecision: r.latest_decision ?? null,
    }));
  }

  async getCase(id: string) {
    const { rows } = await this.pool.query(`SELECT * FROM cases WHERE id = $1`, [id]);
    return rows[0] ? toCase(rows[0]) : null;
  }

  async getCaseDetail(id: string): Promise<CaseDetail | null> {
    const c = await this.getCase(id);
    if (!c) return null;
    const { rows } = await this.pool.query(
      `SELECT r.id, r.status, r.autonomy_mode, r.created_at, r.completed_at,
              COALESCE(o.decision, r.recommendation->>'decision') AS decision
       FROM review_runs r LEFT JOIN case_outcomes o ON o.run_id = r.id
       WHERE r.case_id = $1 ORDER BY r.created_at DESC`,
      [id],
    );
    return {
      ...c,
      runs: rows.map((r) => ({
        id: r.id,
        status: r.status,
        autonomyMode: r.autonomy_mode,
        createdAt: iso(r.created_at)!,
        completedAt: iso(r.completed_at),
        decision: r.decision ?? null,
      })),
    };
  }

  async updateCaseStatus(id: string, status: CaseStatus) {
    await this.pool.query(`UPDATE cases SET status = $2 WHERE id = $1`, [id, status]);
  }

  async createRunIfIdle(caseId: string, mode: AutonomyMode): Promise<ReviewRun | null> {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO review_runs (id, case_id, autonomy_mode, status) VALUES ($1,$2,$3,'PENDING') RETURNING *`,
        [randomUUID(), caseId, mode],
      );
      const r = rows[0]!;
      return {
        id: r.id,
        caseId: r.case_id,
        autonomyMode: r.autonomy_mode,
        status: r.status,
        recommendation: null,
        policy: null,
        outcome: null,
        createdAt: iso(r.created_at)!,
        completedAt: null,
        agentExecutions: [],
        events: [],
      };
    } catch (err) {
      if ((err as { code?: string }).code === '23505') return null; // unique active-run index
      throw err;
    }
  }

  async updateRun(id: string, patch: RunPatch) {
    await this.pool.query(
      `UPDATE review_runs SET
         status = COALESCE($2, status),
         recommendation = COALESCE($3, recommendation),
         policy = COALESCE($4, policy),
         completed_at = COALESCE($5, completed_at)
       WHERE id = $1`,
      [id, patch.status ?? null, patch.recommendation ?? null, patch.policy ?? null, patch.completedAt ?? null],
    );
  }

  async getRun(id: string): Promise<ReviewRun | null> {
    const { rows } = await this.pool.query(`SELECT * FROM review_runs WHERE id = $1`, [id]);
    const r = rows[0];
    if (!r) return null;
    const [execs, events, outcomes] = await Promise.all([
      this.pool.query(`SELECT * FROM agent_executions WHERE run_id = $1`, [id]),
      this.listEvents(id),
      this.pool.query(`SELECT * FROM case_outcomes WHERE run_id = $1`, [id]),
    ]);
    const o = outcomes.rows[0];
    return {
      id: r.id,
      caseId: r.case_id,
      autonomyMode: r.autonomy_mode,
      status: r.status,
      recommendation: r.recommendation,
      policy: r.policy,
      createdAt: iso(r.created_at)!,
      completedAt: iso(r.completed_at),
      outcome: o
        ? {
            runId: o.run_id,
            decision: o.decision,
            decidedBy: o.decided_by,
            reviewer: o.reviewer,
            notes: o.notes,
            aiDecision: o.ai_decision,
            createdAt: iso(o.created_at)!,
          }
        : null,
      agentExecutions: execs.rows.map((e) => ({
        id: e.id,
        runId: e.run_id,
        agent: e.agent,
        status: e.status,
        attempts: e.attempts,
        output: e.output,
        error: e.error,
        startedAt: iso(e.started_at),
        finishedAt: iso(e.finished_at),
        durationMs: e.duration_ms,
      })),
      events,
    };
  }

  async saveAgentExecution(e: AgentExecution) {
    await this.pool.query(
      `INSERT INTO agent_executions (id, run_id, agent, status, attempts, output, error, started_at, finished_at, duration_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, attempts = EXCLUDED.attempts, output = EXCLUDED.output,
         error = EXCLUDED.error, started_at = EXCLUDED.started_at, finished_at = EXCLUDED.finished_at,
         duration_ms = EXCLUDED.duration_ms`,
      [e.id, e.runId, e.agent, e.status, e.attempts, e.output === null ? null : JSON.stringify(e.output), e.error,
        e.startedAt, e.finishedAt, e.durationMs],
    );
  }

  async getLastEvent(runId: string) {
    const { rows } = await this.pool.query(
      `SELECT * FROM trace_events WHERE run_id = $1 ORDER BY seq DESC LIMIT 1`,
      [runId],
    );
    return rows[0] ? toEvent(rows[0]) : null;
  }

  async insertEvent(e: TraceEvent) {
    await this.pool.query(
      `INSERT INTO trace_events (id, run_id, seq, type, agent, message, data, prev_hash, hash, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [e.id, e.runId, e.seq, e.type, e.agent, e.message, e.data, e.prevHash, e.hash, e.createdAt],
    );
  }

  async listEvents(runId: string) {
    const { rows } = await this.pool.query(`SELECT * FROM trace_events WHERE run_id = $1 ORDER BY seq`, [runId]);
    return rows.map(toEvent);
  }

  async insertOutcome(o: CaseOutcome) {
    await this.pool.query(
      `INSERT INTO case_outcomes (id, run_id, decision, decided_by, reviewer, notes, ai_decision, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [randomUUID(), o.runId, o.decision, o.decidedBy, o.reviewer, o.notes, o.aiDecision, o.createdAt],
    );
  }
}
