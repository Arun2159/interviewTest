import { CaseDataSchema, RiskIndicatorOutputSchema, type Finding, type RiskIndicatorOutput, type Severity } from '@ocr/shared';
import type { z } from 'zod';
import { daysBetween, type Agent } from './agent.js';

const InputSchema = CaseDataSchema.pick({ customer: true, employment: true, address: true, riskIndicators: true });
type Input = z.infer<typeof InputSchema>;

export const riskIndicatorAgent: Agent<Input, RiskIndicatorOutput> = {
  name: 'RISK_INDICATOR',
  goal: 'Score financial-crime risk from screening flags, geography, expected activity and business profile.',
  inputSchema: InputSchema,
  outputSchema: RiskIndicatorOutputSchema,
  async run({ customer, employment, address, riskIndicators: r }, { now }) {
    const factors: RiskIndicatorOutput['factors'] = [];
    const findings: Finding[] = [];
    const add = (code: string, points: number, detail: string, severity: Severity) => {
      factors.push({ factor: code, points, detail });
      findings.push({ code, severity, message: detail });
    };

    if (r.sanctionsMatch) add('SANCTIONS_MATCH', 100, 'Positive sanctions screening match', 'CRITICAL');
    if (r.pepMatch) add('PEP_MATCH', 35, 'Customer is a politically exposed person', 'HIGH');
    if (r.adverseMedia) add('ADVERSE_MEDIA', 25, 'Adverse media found during screening', 'HIGH');
    if (r.highRiskCountry) add('HIGH_RISK_JURISDICTION', 25, 'Connection to a high-risk jurisdiction', 'MEDIUM');
    if (r.cashIntensiveBusiness) add('CASH_INTENSIVE', 15, 'Cash-intensive business activity', 'MEDIUM');

    const annualVolume = r.expectedMonthlyVolume * 12;
    if (employment.annualIncome > 0 ? annualVolume > employment.annualIncome * 3 : annualVolume > 20_000) {
      add('ACTIVITY_INCOME_MISMATCH', 20,
        `Expected annual activity ${annualVolume.toLocaleString('en-GB')} vs declared income ${employment.annualIncome.toLocaleString('en-GB')}`, 'MEDIUM');
    }
    if (customer.customerType === 'BUSINESS' && !employment.companyRegistrationNumber) {
      add('NO_COMPANY_REGISTRATION', 10, 'Business customer without a company registration number', 'MEDIUM');
    }
    if (daysBetween(address.residentSince, now) < 180) {
      add('SHORT_RESIDENCY', 5, `Resident at current address since ${address.residentSince}`, 'LOW');
    }

    const riskScore = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
    const riskLevel = riskScore >= 60 ? 'HIGH' : riskScore >= 30 ? 'MEDIUM' : 'LOW';
    if (!findings.length) findings.push({ code: 'NO_RISK_INDICATORS', severity: 'INFO', message: 'No risk indicators present' });
    return { agent: 'RISK_INDICATOR', riskScore, riskLevel, factors, findings, confidence: 0.9 };
  },
};
