import type {
  AgentExecution,
  AutonomyMode,
  CaseData,
  CaseDetail,
  CaseOutcome,
  CaseStatus,
  CaseSummary,
  OnboardingCase,
  PolicyEvaluation,
  RecommendationOutput,
  ReviewRun,
  RunStatus,
  TraceEvent,
} from '@ocr/shared';

export interface RunPatch {
  status?: RunStatus;
  recommendation?: RecommendationOutput;
  policy?: PolicyEvaluation;
  completedAt?: string;
}

/**
 * Persistence port. The supervisor and HTTP layer depend only on this interface,
 * so storage can be swapped (Postgres in production, in-memory in tests).
 */
export interface Repository {
  createCase(reference: string, data: CaseData): Promise<OnboardingCase>;
  listCases(): Promise<CaseSummary[]>;
  getCase(id: string): Promise<OnboardingCase | null>;
  getCaseDetail(id: string): Promise<CaseDetail | null>;
  updateCaseStatus(id: string, status: CaseStatus): Promise<void>;
  nextCaseReference(): Promise<string>;

  /** Atomically creates a run unless the case already has an active one; returns null if it does. */
  createRunIfIdle(caseId: string, mode: AutonomyMode): Promise<ReviewRun | null>;
  updateRun(id: string, patch: RunPatch): Promise<void>;
  getRun(id: string): Promise<ReviewRun | null>;
  saveAgentExecution(exec: AgentExecution): Promise<void>;

  getLastEvent(runId: string): Promise<TraceEvent | null>;
  insertEvent(event: TraceEvent): Promise<void>;
  listEvents(runId: string): Promise<TraceEvent[]>;

  /** Append-only. Throws if an outcome already exists for the run. */
  insertOutcome(outcome: CaseOutcome): Promise<void>;
}

export const ACTIVE_RUN_STATUSES: RunStatus[] = ['PENDING', 'RUNNING', 'AWAITING_HUMAN'];
