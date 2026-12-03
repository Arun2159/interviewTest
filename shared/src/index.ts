/**
 * Typed contracts shared by the API, the agents and the web client.
 * Every hand-off between agents is validated against these schemas at runtime.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Onboarding case (synthetic data only)
// ---------------------------------------------------------------------------

export const DocumentTypeSchema = z.enum([
  'PASSPORT',
  'NATIONAL_ID',
  'DRIVING_LICENCE',
  'PROOF_OF_ADDRESS',
  'PAYSLIP',
  'BANK_STATEMENT',
  'COMPANY_REGISTRATION',
]);
export type DocumentType = z.infer<typeof DocumentTypeSchema>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const shortText = z.string().trim().min(1).max(200);

export const CustomerSchema = z.object({
  fullName: shortText,
  dateOfBirth: isoDate,
  nationality: z.string().trim().length(2, 'ISO-3166 alpha-2 code'),
  email: z.string().email().max(200),
  phone: z.string().trim().min(5).max(30),
  customerType: z.enum(['INDIVIDUAL', 'BUSINESS']),
});

export const IdentitySchema = z.object({
  documentType: z.enum(['PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENCE']),
  documentNumber: z.string().trim().min(3).max(40),
  issuingCountry: z.string().trim().length(2),
  expiryDate: isoDate,
  nameOnDocument: shortText,
  dateOfBirthOnDocument: isoDate,
});

export const AddressSchema = z.object({
  line1: shortText,
  line2: z.string().max(200).optional(),
  city: shortText,
  postcode: z.string().trim().min(2).max(12),
  country: z.string().trim().length(2),
  residentSince: isoDate,
});

export const EmploymentSchema = z.object({
  status: z.enum(['EMPLOYED', 'SELF_EMPLOYED', 'UNEMPLOYED', 'RETIRED', 'STUDENT']),
  employerName: z.string().max(200).optional(),
  occupation: z.string().max(200).optional(),
  annualIncome: z.number().nonnegative().max(1e9),
  companyName: z.string().max(200).optional(),
  companyRegistrationNumber: z.string().max(40).optional(),
  industry: z.string().max(100).optional(),
});

export const SupportingDocumentSchema = z.object({
  id: z.string().min(1).max(60),
  type: DocumentTypeSchema,
  fileName: z.string().min(1).max(200),
  issuedDate: isoDate.optional(),
  expiryDate: isoDate.optional(),
  verified: z.boolean(),
  extractedName: z.string().max(200).optional(),
  extractedAddress: z.string().max(300).optional(),
});
export type SupportingDocument = z.infer<typeof SupportingDocumentSchema>;

export const RiskIndicatorsSchema = z.object({
  pepMatch: z.boolean(),
  sanctionsMatch: z.boolean(),
  adverseMedia: z.boolean(),
  highRiskCountry: z.boolean(),
  cashIntensiveBusiness: z.boolean(),
  expectedMonthlyVolume: z.number().nonnegative().max(1e10),
  sourceOfFunds: z.string().trim().min(1).max(200),
});

export const CaseDataSchema = z.object({
  customer: CustomerSchema,
  identity: IdentitySchema,
  address: AddressSchema,
  employment: EmploymentSchema,
  documents: z.array(SupportingDocumentSchema).max(30),
  riskIndicators: RiskIndicatorsSchema,
});
export type CaseData = z.infer<typeof CaseDataSchema>;

export const CreateCaseRequestSchema = z.object({
  reference: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/).optional(),
  data: CaseDataSchema,
});
export type CreateCaseRequest = z.infer<typeof CreateCaseRequestSchema>;

export const CaseStatusSchema = z.enum(['NEW', 'IN_REVIEW', 'AWAITING_HUMAN', 'DECIDED']);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export interface OnboardingCase {
  id: string;
  reference: string;
  status: CaseStatus;
  data: CaseData;
  createdAt: string;
}

export interface CaseSummary {
  id: string;
  reference: string;
  status: CaseStatus;
  customerName: string;
  customerType: 'INDIVIDUAL' | 'BUSINESS';
  createdAt: string;
  latestDecision: Decision | null;
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export const AgentNameSchema = z.enum([
  'DOCUMENT_COMPLETENESS',
  'IDENTITY_CONSISTENCY',
  'RISK_INDICATOR',
  'RECOMMENDATION',
]);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const SeveritySchema = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type Severity = z.infer<typeof SeveritySchema>;

export const FindingSchema = z.object({
  code: z.string(),
  severity: SeveritySchema,
  message: z.string(),
  field: z.string().optional(),
});
export type Finding = z.infer<typeof FindingSchema>;

const confidence = z.number().min(0).max(1);

export const DocumentCompletenessOutputSchema = z.object({
  agent: z.literal('DOCUMENT_COMPLETENESS'),
  complete: z.boolean(),
  requiredDocuments: z.array(DocumentTypeSchema),
  presentDocuments: z.array(DocumentTypeSchema),
  missingDocuments: z.array(DocumentTypeSchema),
  expiredDocuments: z.array(z.string()),
  unverifiedDocuments: z.array(z.string()),
  findings: z.array(FindingSchema),
  confidence,
});
export type DocumentCompletenessOutput = z.infer<typeof DocumentCompletenessOutputSchema>;

export const IdentityCheckSchema = z.object({
  check: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});

export const IdentityConsistencyOutputSchema = z.object({
  agent: z.literal('IDENTITY_CONSISTENCY'),
  consistent: z.boolean(),
  checks: z.array(IdentityCheckSchema),
  findings: z.array(FindingSchema),
  confidence,
});
export type IdentityConsistencyOutput = z.infer<typeof IdentityConsistencyOutputSchema>;

export const RiskLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const RiskIndicatorOutputSchema = z.object({
  agent: z.literal('RISK_INDICATOR'),
  riskScore: z.number().min(0).max(100),
  riskLevel: RiskLevelSchema,
  factors: z.array(z.object({ factor: z.string(), points: z.number(), detail: z.string() })),
  findings: z.array(FindingSchema),
  confidence,
});
export type RiskIndicatorOutput = z.infer<typeof RiskIndicatorOutputSchema>;

export const DecisionSchema = z.enum(['APPROVE', 'REJECT', 'REFER']);
export type Decision = z.infer<typeof DecisionSchema>;

export const RecommendationOutputSchema = z.object({
  agent: z.literal('RECOMMENDATION'),
  decision: DecisionSchema,
  confidence,
  rationale: z.string().min(1),
  keyReasons: z.array(z.string()),
  rulesTriggered: z.array(z.string()),
  inputsConsidered: z.array(
    z.object({ agent: AgentNameSchema, status: z.enum(['AVAILABLE', 'MISSING']) }),
  ),
});
export type RecommendationOutput = z.infer<typeof RecommendationOutputSchema>;

/** Input handed from the supervisor to the Recommendation agent (controlled hand-off). */
export interface RecommendationInput {
  caseReference: string;
  documents: DocumentCompletenessOutput | null;
  identity: IdentityConsistencyOutput | null;
  risk: RiskIndicatorOutput | null;
}

// ---------------------------------------------------------------------------
// Review runs, trace and outcomes
// ---------------------------------------------------------------------------

export const AutonomyModeSchema = z.enum(['HUMAN_APPROVAL_REQUIRED', 'EXCEPTION_ONLY']);
export type AutonomyMode = z.infer<typeof AutonomyModeSchema>;

export const FaultInjectionSchema = z.object({
  agent: AgentNameSchema,
  /** TRANSIENT fails the first attempt only (shows retry); PERMANENT fails every attempt. */
  mode: z.enum(['TRANSIENT', 'PERMANENT']),
});
export type FaultInjection = z.infer<typeof FaultInjectionSchema>;

export const StartRunRequestSchema = z.object({
  autonomyMode: AutonomyModeSchema,
  faultInjection: FaultInjectionSchema.optional(),
});
export type StartRunRequest = z.infer<typeof StartRunRequestSchema>;

export type RunStatus = 'PENDING' | 'RUNNING' | 'AWAITING_HUMAN' | 'COMPLETED' | 'FAILED';
export type AgentExecutionStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export interface AgentExecution {
  id: string;
  runId: string;
  agent: AgentName;
  status: AgentExecutionStatus;
  attempts: number;
  output: unknown | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
}

export type TraceEventType =
  | 'RUN_STARTED'
  | 'AGENT_STARTED'
  | 'AGENT_RETRY'
  | 'AGENT_SUCCEEDED'
  | 'AGENT_FAILED'
  | 'HANDOFF'
  | 'POLICY_EVALUATED'
  | 'AWAITING_HUMAN'
  | 'AUTO_FINALISED'
  | 'HUMAN_DECISION'
  | 'RUN_COMPLETED'
  | 'RUN_FAILED';

export interface TraceEvent {
  id: string;
  runId: string;
  seq: number;
  type: TraceEventType;
  agent: AgentName | null;
  message: string;
  data: Record<string, unknown> | null;
  prevHash: string;
  hash: string;
  createdAt: string;
}

export interface PolicyEvaluation {
  autonomyMode: AutonomyMode;
  autoFinalise: boolean;
  reasons: string[];
}

export interface CaseOutcome {
  runId: string;
  decision: 'APPROVE' | 'REJECT';
  decidedBy: 'SYSTEM' | 'HUMAN';
  reviewer: string | null;
  notes: string | null;
  aiDecision: Decision;
  createdAt: string;
}

export interface ReviewRun {
  id: string;
  caseId: string;
  autonomyMode: AutonomyMode;
  status: RunStatus;
  recommendation: RecommendationOutput | null;
  policy: PolicyEvaluation | null;
  outcome: CaseOutcome | null;
  createdAt: string;
  completedAt: string | null;
  agentExecutions: AgentExecution[];
  events: TraceEvent[];
}

export interface CaseDetail extends OnboardingCase {
  runs: Array<Pick<ReviewRun, 'id' | 'status' | 'autonomyMode' | 'createdAt' | 'completedAt'> & {
    decision: Decision | null;
  }>;
}

export const HumanDecisionRequestSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    reviewer: z.string().trim().min(2).max(100),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();
export type HumanDecisionRequest = z.infer<typeof HumanDecisionRequestSchema>;

export interface SampleCase {
  id: string;
  title: string;
  description: string;
  expected: Decision;
  data: CaseData;
}

/** SSE messages sent on /api/runs/:id/stream */
export type StreamMessage =
  | { kind: 'event'; event: TraceEvent }
  | { kind: 'run'; run: ReviewRun };

export interface ApiError {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}
