import {
  CaseDataSchema,
  DocumentCompletenessOutputSchema,
  type DocumentCompletenessOutput,
  type DocumentType,
  type Finding,
} from '@ocr/shared';
import type { z } from 'zod';
import { daysBetween, type Agent } from './agent.js';

const InputSchema = CaseDataSchema.pick({ customer: true, identity: true, employment: true, documents: true });
type Input = z.infer<typeof InputSchema>;

const PROOF_OF_ADDRESS_MAX_AGE_DAYS = 90;

export function requiredDocumentsFor(input: Input): DocumentType[] {
  const req: DocumentType[] = [input.identity.documentType, 'PROOF_OF_ADDRESS'];
  if (input.employment.status === 'EMPLOYED') req.push('PAYSLIP');
  else req.push('BANK_STATEMENT');
  if (input.customer.customerType === 'BUSINESS') req.push('COMPANY_REGISTRATION');
  return req;
}

export const documentCompletenessAgent: Agent<Input, DocumentCompletenessOutput> = {
  name: 'DOCUMENT_COMPLETENESS',
  goal: 'Confirm every document required for this customer profile is present, verified, current and unexpired.',
  inputSchema: InputSchema,
  outputSchema: DocumentCompletenessOutputSchema,
  async run(input, { now }) {
    const findings: Finding[] = [];
    const required = requiredDocumentsFor(input);
    const present = [...new Set(input.documents.map((d) => d.type))];
    const missing = required.filter((t) => !present.includes(t));
    for (const m of missing) {
      findings.push({ code: 'DOCUMENT_MISSING', severity: 'HIGH', message: `Required document missing: ${m}`, field: 'documents' });
    }

    const expired: string[] = [];
    for (const d of input.documents) {
      if (d.expiryDate && daysBetween(d.expiryDate, now) > 0) {
        expired.push(d.id);
        findings.push({ code: 'DOCUMENT_EXPIRED', severity: 'HIGH', message: `${d.type} (${d.fileName}) expired on ${d.expiryDate}` });
      }
    }
    if (daysBetween(input.identity.expiryDate, now) > 0 && !expired.length) {
      expired.push('identity');
      findings.push({ code: 'ID_EXPIRED', severity: 'HIGH', message: `Identity document expired on ${input.identity.expiryDate}`, field: 'identity.expiryDate' });
    }

    const unverified = input.documents.filter((d) => !d.verified).map((d) => d.id);
    for (const d of input.documents.filter((x) => !x.verified)) {
      findings.push({ code: 'DOCUMENT_UNVERIFIED', severity: 'MEDIUM', message: `${d.type} (${d.fileName}) has not been verified` });
    }

    for (const d of input.documents.filter((x) => x.type === 'PROOF_OF_ADDRESS' && x.issuedDate)) {
      const age = daysBetween(d.issuedDate!, now);
      if (age > PROOF_OF_ADDRESS_MAX_AGE_DAYS) {
        findings.push({ code: 'PROOF_OF_ADDRESS_STALE', severity: 'MEDIUM', message: `Proof of address is ${age} days old (max ${PROOF_OF_ADDRESS_MAX_AGE_DAYS})` });
      }
    }

    if (!findings.length) findings.push({ code: 'DOCUMENTS_OK', severity: 'INFO', message: 'All required documents present, verified and current' });

    return {
      agent: 'DOCUMENT_COMPLETENESS',
      complete: missing.length === 0 && expired.length === 0,
      requiredDocuments: required,
      presentDocuments: present,
      missingDocuments: missing,
      expiredDocuments: expired,
      unverifiedDocuments: unverified,
      findings,
      confidence: Math.max(0.5, 0.95 - 0.1 * unverified.length),
    };
  },
};
