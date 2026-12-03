import { CaseDataSchema, IdentityConsistencyOutputSchema, type Finding, type IdentityConsistencyOutput, type Severity } from '@ocr/shared';
import type { z } from 'zod';
import { daysBetween, normaliseName, type Agent } from './agent.js';

const InputSchema = CaseDataSchema.pick({ customer: true, identity: true, address: true, documents: true });
type Input = z.infer<typeof InputSchema>;

const compact = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const identityConsistencyAgent: Agent<Input, IdentityConsistencyOutput> = {
  name: 'IDENTITY_CONSISTENCY',
  goal: 'Check that identity facts agree across the customer profile, the ID document and data extracted from supporting documents.',
  inputSchema: InputSchema,
  outputSchema: IdentityConsistencyOutputSchema,
  async run({ customer, identity, address, documents }, { now }) {
    const checks: IdentityConsistencyOutput['checks'] = [];
    const findings: Finding[] = [];
    const add = (check: string, passed: boolean, detail: string, severity: Severity, field?: string) => {
      checks.push({ check, passed, detail });
      if (!passed) findings.push({ code: check, severity, message: detail, field });
    };

    const profileName = normaliseName(customer.fullName);
    add('NAME_MATCHES_ID', profileName === normaliseName(identity.nameOnDocument),
      `Profile name "${customer.fullName}" vs ID name "${identity.nameOnDocument}"`, 'HIGH', 'identity.nameOnDocument');

    add('DOB_MATCHES_ID', customer.dateOfBirth === identity.dateOfBirthOnDocument,
      `Profile DOB ${customer.dateOfBirth} vs ID DOB ${identity.dateOfBirthOnDocument}`, 'HIGH', 'identity.dateOfBirthOnDocument');

    add('ID_NOT_EXPIRED', daysBetween(identity.expiryDate, now) <= 0, `ID expires ${identity.expiryDate}`, 'HIGH', 'identity.expiryDate');

    const ageYears = daysBetween(customer.dateOfBirth, now) / 365.25;
    add('ADULT_CUSTOMER', ageYears >= 18, `Customer age ${Math.floor(ageYears)} years`, 'HIGH', 'customer.dateOfBirth');

    const named = documents.filter((d) => d.extractedName);
    const mismatched = named.filter((d) => normaliseName(d.extractedName!) !== profileName);
    add('DOCUMENT_NAMES_CONSISTENT', mismatched.length === 0,
      mismatched.length ? `Name differs on: ${mismatched.map((d) => d.fileName).join(', ')}` : `${named.length} document name(s) match profile`,
      'MEDIUM', 'documents');

    const poa = documents.find((d) => d.type === 'PROOF_OF_ADDRESS' && d.extractedAddress);
    if (poa) {
      add('ADDRESS_MATCHES_PROOF', compact(poa.extractedAddress!).includes(compact(address.postcode)),
        `Proof of address "${poa.extractedAddress}" vs postcode ${address.postcode}`, 'MEDIUM', 'address.postcode');
    } else {
      add('ADDRESS_MATCHES_PROOF', false, 'No extracted address available to compare', 'LOW', 'address');
    }

    if (identity.documentType === 'PASSPORT') {
      add('PASSPORT_COUNTRY_MATCHES_NATIONALITY', identity.issuingCountry === customer.nationality,
        `Passport issued by ${identity.issuingCountry}, nationality ${customer.nationality}`, 'LOW', 'identity.issuingCountry');
    }

    const passed = checks.filter((c) => c.passed).length;
    return {
      agent: 'IDENTITY_CONSISTENCY',
      consistent: !findings.some((f) => f.severity === 'HIGH' || f.severity === 'CRITICAL' || f.severity === 'MEDIUM'),
      checks,
      findings: findings.length ? findings : [{ code: 'IDENTITY_OK', severity: 'INFO', message: 'All identity checks passed' }],
      confidence: Number((0.6 + 0.35 * (passed / checks.length)).toFixed(2)),
    };
  },
};
