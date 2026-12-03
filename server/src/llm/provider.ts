import type { Decision } from '@ocr/shared';

export interface RationaleRequest {
  caseReference: string;
  decision: Decision;
  keyReasons: string[];
  rulesTriggered: string[];
  missingInputs: string[];
}

/**
 * Port for language-model calls. The model only drafts the narrative explanation;
 * the decision itself comes from deterministic rules, so swapping in a real LLM
 * cannot change what is approved or rejected.
 */
export interface LlmProvider {
  readonly name: string;
  draftRationale(req: RationaleRequest): Promise<string>;
}

/** Deterministic mock provider (default). No network calls, no data leaves the process. */
export class MockLlmProvider implements LlmProvider {
  readonly name = 'mock-llm';

  async draftRationale(req: RationaleRequest): Promise<string> {
    const verb = {
      APPROVE: 'is recommended for approval',
      REJECT: 'is recommended for rejection',
      REFER: 'should be referred for manual review',
    }[req.decision];
    const reasons = req.keyReasons.length ? req.keyReasons.map((r) => `• ${r}`).join('\n') : '• No adverse findings.';
    const missing = req.missingInputs.length
      ? `\nNote: the following agent outputs were unavailable, so the review is incomplete: ${req.missingInputs.join(', ')}.`
      : '';
    return `Case ${req.caseReference} ${verb}.\nBasis:\n${reasons}${missing}\nPolicy rules applied: ${req.rulesTriggered.join(', ')}.`;
  }
}
