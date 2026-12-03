import {
  DocumentCompletenessOutputSchema,
  IdentityConsistencyOutputSchema,
  RecommendationOutputSchema,
  RiskIndicatorOutputSchema,
  type AgentName,
  type Decision,
  type RecommendationInput,
  type RecommendationOutput,
} from '@ocr/shared';
import { z } from 'zod';
import type { Agent } from './agent.js';

const InputSchema = z.object({
  caseReference: z.string(),
  documents: DocumentCompletenessOutputSchema.nullable(),
  identity: IdentityConsistencyOutputSchema.nullable(),
  risk: RiskIndicatorOutputSchema.nullable(),
});

const SEVERITY: Record<Decision, number> = { APPROVE: 0, REFER: 1, REJECT: 2 };

export const recommendationAgent: Agent<RecommendationInput, RecommendationOutput> = {
  name: 'RECOMMENDATION',
  goal: 'Combine the specialist agents\' validated outputs into one recommendation (APPROVE / REJECT / REFER) with an explanation.',
  inputSchema: InputSchema,
  outputSchema: RecommendationOutputSchema,
  async run(input, { llm }) {
    const { documents, identity, risk } = input;
    const rules: { rule: string; decision: Decision; reason: string }[] = [];

    const missing: AgentName[] = [];
    if (!documents) missing.push('DOCUMENT_COMPLETENESS');
    if (!identity) missing.push('IDENTITY_CONSISTENCY');
    if (!risk) missing.push('RISK_INDICATOR');

    if (risk?.findings.some((f) => f.code === 'SANCTIONS_MATCH')) {
      rules.push({ rule: 'R1_SANCTIONS_MATCH', decision: 'REJECT', reason: 'Positive sanctions screening match' });
    }
    if (missing.length) {
      rules.push({ rule: 'R2_INCOMPLETE_AGENT_OUTPUT', decision: 'REFER', reason: `Specialist output unavailable: ${missing.join(', ')}` });
    }
    if (identity && !identity.consistent) {
      const failed = identity.checks.filter((c) => !c.passed).map((c) => c.check);
      rules.push({ rule: 'R3_IDENTITY_INCONSISTENT', decision: 'REFER', reason: `Identity checks failed: ${failed.join(', ')}` });
    }
    if (documents && !documents.complete) {
      const parts = [
        documents.missingDocuments.length ? `missing ${documents.missingDocuments.join(', ')}` : '',
        documents.expiredDocuments.length ? `${documents.expiredDocuments.length} expired` : '',
      ].filter(Boolean);
      rules.push({ rule: 'R4_DOCUMENTS_INCOMPLETE', decision: 'REFER', reason: `Documents incomplete: ${parts.join('; ')}` });
    }
    if (risk && risk.riskLevel !== 'LOW' && !rules.some((r) => r.rule === 'R1_SANCTIONS_MATCH')) {
      rules.push({
        rule: risk.riskLevel === 'HIGH' ? 'R5_HIGH_RISK' : 'R6_ELEVATED_RISK',
        decision: 'REFER',
        reason: `Risk score ${risk.riskScore} (${risk.riskLevel}): ${risk.factors.map((f) => f.factor).join(', ')}`,
      });
    }
    if (!rules.length) {
      rules.push({ rule: 'R0_ALL_CHECKS_PASSED', decision: 'APPROVE', reason: 'Documents complete, identity consistent and risk low' });
    }

    const decision = rules.reduce<Decision>((d, r) => (SEVERITY[r.decision] > SEVERITY[d] ? r.decision : d), 'APPROVE');
    const available = [documents, identity, risk].filter((x): x is NonNullable<typeof x> => x !== null);
    const avgConfidence = available.length ? available.reduce((s, o) => s + o.confidence, 0) / available.length : 0;
    const confidence = Number((missing.length ? Math.min(0.5, avgConfidence) : avgConfidence).toFixed(2));

    const keyReasons = rules.map((r) => r.reason);
    const rulesTriggered = rules.map((r) => r.rule);
    const rationale = await llm.draftRationale({
      caseReference: input.caseReference,
      decision,
      keyReasons,
      rulesTriggered,
      missingInputs: missing,
    });

    return {
      agent: 'RECOMMENDATION',
      decision,
      confidence,
      rationale,
      keyReasons,
      rulesTriggered,
      inputsConsidered: (['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR'] as const).map((agent) => ({
        agent,
        status: missing.includes(agent) ? 'MISSING' : 'AVAILABLE',
      })),
    };
  },
};
