import type { AgentExecution, AutonomyMode, Finding, PolicyEvaluation, RecommendationOutput } from '@ocr/shared';

/**
 * Deterministic policy gate between the AI recommendation and any final action.
 * This is ordinary code, reviewed like any other control — it is not delegated to a model.
 */
export function evaluatePolicy(params: {
  mode: AutonomyMode;
  recommendation: RecommendationOutput;
  executions: AgentExecution[];
  findings: Finding[];
  minConfidence: number;
}): PolicyEvaluation {
  const { mode, recommendation, executions, findings, minConfidence } = params;
  const reasons: string[] = [];

  if (mode === 'HUMAN_APPROVAL_REQUIRED') {
    reasons.push('Autonomy mode requires human approval of every recommendation');
    return { autonomyMode: mode, autoFinalise: false, reasons };
  }

  if (recommendation.decision !== 'APPROVE') {
    reasons.push(`Recommendation is ${recommendation.decision}: only clean approvals may be automated`);
  }
  if (recommendation.confidence < minConfidence) {
    reasons.push(`Confidence ${recommendation.confidence} below threshold ${minConfidence}`);
  }
  const failed = executions.filter((e) => e.status !== 'SUCCEEDED');
  if (failed.length) reasons.push(`Agent(s) did not succeed: ${failed.map((e) => e.agent).join(', ')}`);
  const serious = findings.filter((f) => f.severity === 'HIGH' || f.severity === 'CRITICAL');
  if (serious.length) reasons.push(`${serious.length} HIGH/CRITICAL finding(s) present`);

  const autoFinalise = reasons.length === 0;
  if (autoFinalise) reasons.push('Clean approval within policy limits: no exception raised');
  return { autonomyMode: mode, autoFinalise, reasons };
}
