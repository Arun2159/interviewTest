import { describe, expect, it } from 'vitest';
import { documentCompletenessAgent } from '../src/agents/documentCompleteness.js';
import { identityConsistencyAgent } from '../src/agents/identityConsistency.js';
import { riskIndicatorAgent } from '../src/agents/riskIndicator.js';
import { MockLlmProvider } from '../src/llm/provider.js';
import { FIXED_NOW, sample } from './helpers.js';

const ctx = { now: FIXED_NOW, llm: new MockLlmProvider(), signal: new AbortController().signal };

describe('specialist agents', () => {
  it('Document Completeness flags missing, unverified and stale documents for a business', async () => {
    const out = await documentCompletenessAgent.run(sample('incomplete-business').data, ctx);
    expect(documentCompletenessAgent.outputSchema.parse(out)).toBeTruthy();
    expect(out.complete).toBe(false);
    expect(out.missingDocuments).toEqual(expect.arrayContaining(['BANK_STATEMENT', 'COMPANY_REGISTRATION']));
    expect(out.findings.map((f) => f.code)).toEqual(expect.arrayContaining(['DOCUMENT_UNVERIFIED', 'PROOF_OF_ADDRESS_STALE']));
  });

  it('Identity Consistency detects name/DOB/address mismatches', async () => {
    const out = await identityConsistencyAgent.run(sample('identity-mismatch').data, ctx);
    expect(out.consistent).toBe(false);
    const failed = out.checks.filter((c) => !c.passed).map((c) => c.check);
    expect(failed).toEqual(expect.arrayContaining(['NAME_MATCHES_ID', 'DOB_MATCHES_ID', 'ADDRESS_MATCHES_PROOF']));
  });

  it('Identity Consistency passes a clean customer', async () => {
    const out = await identityConsistencyAgent.run(sample('clean-individual').data, ctx);
    expect(out.consistent).toBe(true);
    expect(out.checks.every((c) => c.passed)).toBe(true);
  });

  it('Risk Indicator scores a sanctions hit as HIGH (capped at 100)', async () => {
    const out = await riskIndicatorAgent.run(sample('sanctions-hit').data, ctx);
    expect(out.riskScore).toBe(100);
    expect(out.riskLevel).toBe('HIGH');
    expect(out.findings.some((f) => f.code === 'SANCTIONS_MATCH' && f.severity === 'CRITICAL')).toBe(true);
  });
});
