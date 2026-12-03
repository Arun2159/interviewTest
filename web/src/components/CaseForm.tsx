import type { CaseData, DocumentType, SupportingDocument } from '@ocr/shared';
import { Briefcase, FileText, Fingerprint, Home, Plus, ShieldAlert, Trash2, User } from 'lucide-react';
import { FormSection, NumberField, SelectField, TextField, Toggle, type FieldErrors } from './FormFields';
import { Button } from './ui';
import { humanize } from '../lib/format';

const DOC_TYPES: DocumentType[] = [
  'PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENCE', 'PROOF_OF_ADDRESS', 'PAYSLIP', 'BANK_STATEMENT', 'COMPANY_REGISTRATION',
];
const opts = <T extends string>(values: readonly T[]) => values.map((v) => ({ value: v, label: humanize(v) }));

export function emptyCaseData(): CaseData {
  return {
    customer: { fullName: '', dateOfBirth: '', nationality: 'GB', email: '', phone: '', customerType: 'INDIVIDUAL' },
    identity: { documentType: 'PASSPORT', documentNumber: '', issuingCountry: 'GB', expiryDate: '', nameOnDocument: '', dateOfBirthOnDocument: '' },
    address: { line1: '', line2: undefined, city: '', postcode: '', country: 'GB', residentSince: '' },
    employment: { status: 'EMPLOYED', employerName: undefined, occupation: undefined, annualIncome: 0 },
    documents: [],
    riskIndicators: {
      pepMatch: false, sanctionsMatch: false, adverseMedia: false, highRiskCountry: false, cashIntensiveBusiness: false,
      expectedMonthlyVolume: 0, sourceOfFunds: '',
    },
  };
}

const opt = (v: string): string | undefined => (v === '' ? undefined : v);

export function CaseForm({ value, onChange, errors }: { value: CaseData; onChange: (v: CaseData) => void; errors: FieldErrors }) {
  const { customer, identity, address, employment, documents, riskIndicators } = value;
  const set = <K extends keyof CaseData>(key: K, patch: Partial<CaseData[K]>) =>
    onChange({ ...value, [key]: { ...value[key], ...patch } });
  const e = (path: string) => errors[path];

  const setDoc = (i: number, patch: Partial<SupportingDocument>) =>
    onChange({ ...value, documents: documents.map((d, idx) => (idx === i ? { ...d, ...patch } : d)) });
  const addDoc = () =>
    onChange({
      ...value,
      documents: [
        ...documents,
        { id: `doc-${Date.now().toString(36)}`, type: 'PROOF_OF_ADDRESS', fileName: '', verified: false },
      ],
    });
  const removeDoc = (i: number) => onChange({ ...value, documents: documents.filter((_, idx) => idx !== i) });

  const isBusiness = customer.customerType === 'BUSINESS';

  return (
    <div className="space-y-5">
      <FormSection title="Customer profile" description="Who is being onboarded" icon={<User className="h-4 w-4" />}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="Full name" required value={customer.fullName} onChange={(v) => set('customer', { fullName: v })} error={e('customer.fullName')} className="lg:col-span-2" />
          <SelectField label="Customer type" value={customer.customerType} onChange={(v) => set('customer', { customerType: v })} options={opts(['INDIVIDUAL', 'BUSINESS'] as const)} />
          <TextField label="Date of birth" type="date" required value={customer.dateOfBirth} onChange={(v) => set('customer', { dateOfBirth: v })} error={e('customer.dateOfBirth')} />
          <TextField label="Nationality" hint="ISO-3166 alpha-2, e.g. GB" required maxLength={2} value={customer.nationality} onChange={(v) => set('customer', { nationality: v.toUpperCase() })} error={e('customer.nationality')} />
          <TextField label="Email" type="email" required value={customer.email} onChange={(v) => set('customer', { email: v })} error={e('customer.email')} />
          <TextField label="Phone" type="tel" required value={customer.phone} onChange={(v) => set('customer', { phone: v })} error={e('customer.phone')} />
        </div>
      </FormSection>

      <FormSection title="Identity" description="Primary identity document" icon={<Fingerprint className="h-4 w-4" />}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Document type" value={identity.documentType} onChange={(v) => set('identity', { documentType: v })} options={opts(['PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENCE'] as const)} />
          <TextField label="Document number" required value={identity.documentNumber} onChange={(v) => set('identity', { documentNumber: v })} error={e('identity.documentNumber')} />
          <TextField label="Issuing country" required maxLength={2} value={identity.issuingCountry} onChange={(v) => set('identity', { issuingCountry: v.toUpperCase() })} error={e('identity.issuingCountry')} />
          <TextField label="Name on document" required value={identity.nameOnDocument} onChange={(v) => set('identity', { nameOnDocument: v })} error={e('identity.nameOnDocument')} />
          <TextField label="Date of birth on document" type="date" required value={identity.dateOfBirthOnDocument} onChange={(v) => set('identity', { dateOfBirthOnDocument: v })} error={e('identity.dateOfBirthOnDocument')} />
          <TextField label="Expiry date" type="date" required value={identity.expiryDate} onChange={(v) => set('identity', { expiryDate: v })} error={e('identity.expiryDate')} />
        </div>
      </FormSection>

      <FormSection title="Address" description="Current residential or registered address" icon={<Home className="h-4 w-4" />}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="Address line 1" required value={address.line1} onChange={(v) => set('address', { line1: v })} error={e('address.line1')} className="sm:col-span-2" />
          <TextField label="Address line 2" value={address.line2 ?? ''} onChange={(v) => set('address', { line2: opt(v) })} error={e('address.line2')} />
          <TextField label="City" required value={address.city} onChange={(v) => set('address', { city: v })} error={e('address.city')} />
          <TextField label="Postcode" required value={address.postcode} onChange={(v) => set('address', { postcode: v })} error={e('address.postcode')} />
          <TextField label="Country" required maxLength={2} value={address.country} onChange={(v) => set('address', { country: v.toUpperCase() })} error={e('address.country')} />
          <TextField label="Resident since" type="date" required value={address.residentSince} onChange={(v) => set('address', { residentSince: v })} error={e('address.residentSince')} />
        </div>
      </FormSection>

      <FormSection title={isBusiness ? 'Employment / Company' : 'Employment'} description="Income and occupation details" icon={<Briefcase className="h-4 w-4" />}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Employment status" value={employment.status} onChange={(v) => set('employment', { status: v })} options={opts(['EMPLOYED', 'SELF_EMPLOYED', 'UNEMPLOYED', 'RETIRED', 'STUDENT'] as const)} />
          <TextField label="Employer name" value={employment.employerName ?? ''} onChange={(v) => set('employment', { employerName: opt(v) })} error={e('employment.employerName')} />
          <TextField label="Occupation" value={employment.occupation ?? ''} onChange={(v) => set('employment', { occupation: opt(v) })} error={e('employment.occupation')} />
          <NumberField label="Annual income" required step={1000} value={employment.annualIncome} onChange={(v) => set('employment', { annualIncome: v })} error={e('employment.annualIncome')} />
          <TextField label="Company name" value={employment.companyName ?? ''} onChange={(v) => set('employment', { companyName: opt(v) })} error={e('employment.companyName')} />
          <TextField label="Company registration no." value={employment.companyRegistrationNumber ?? ''} onChange={(v) => set('employment', { companyRegistrationNumber: opt(v) })} error={e('employment.companyRegistrationNumber')} />
          <TextField label="Industry" value={employment.industry ?? ''} onChange={(v) => set('employment', { industry: opt(v) })} error={e('employment.industry')} />
        </div>
      </FormSection>

      <FormSection title="Supporting documents" description={`${documents.length} document${documents.length === 1 ? '' : 's'} attached (metadata only)`} icon={<FileText className="h-4 w-4" />}>
        {e('documents') && <p className="mb-3 text-xs text-rose-600">{e('documents')}</p>}
        <div className="space-y-3">
          {documents.length === 0 && (
            <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              No supporting documents yet.
            </p>
          )}
          {documents.map((d, i) => (
            <div key={d.id} className="animate-fade-in rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Document {i + 1}</span>
                <Button variant="ghost" size="sm" onClick={() => removeDoc(i)} icon={<Trash2 className="h-3.5 w-3.5" />} aria-label={`Remove document ${i + 1}`}>
                  Remove
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SelectField label="Type" value={d.type} onChange={(v) => setDoc(i, { type: v })} options={opts(DOC_TYPES)} />
                <TextField label="File name" required value={d.fileName} onChange={(v) => setDoc(i, { fileName: v })} error={e(`documents.${i}.fileName`)} />
                <TextField label="Issued" type="date" value={d.issuedDate ?? ''} onChange={(v) => setDoc(i, { issuedDate: opt(v) })} error={e(`documents.${i}.issuedDate`)} />
                <TextField label="Expires" type="date" value={d.expiryDate ?? ''} onChange={(v) => setDoc(i, { expiryDate: opt(v) })} error={e(`documents.${i}.expiryDate`)} />
                <TextField label="Extracted name" value={d.extractedName ?? ''} onChange={(v) => setDoc(i, { extractedName: opt(v) })} error={e(`documents.${i}.extractedName`)} className="lg:col-span-2" />
                <TextField label="Extracted address" value={d.extractedAddress ?? ''} onChange={(v) => setDoc(i, { extractedAddress: opt(v) })} error={e(`documents.${i}.extractedAddress`)} className="lg:col-span-2" />
              </div>
              <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={d.verified} onChange={(ev) => setDoc(i, { verified: ev.target.checked })} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                Verified
              </label>
            </div>
          ))}
          <Button variant="secondary" onClick={addDoc} icon={<Plus className="h-4 w-4" />} disabled={documents.length >= 30}>
            Add document
          </Button>
        </div>
      </FormSection>

      <FormSection title="Risk indicators" description="Screening results and expected activity" icon={<ShieldAlert className="h-4 w-4" />}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle label="PEP match" description="Politically exposed person" checked={riskIndicators.pepMatch} onChange={(v) => set('riskIndicators', { pepMatch: v })} />
          <Toggle label="Sanctions match" description="Hit on a sanctions list" checked={riskIndicators.sanctionsMatch} onChange={(v) => set('riskIndicators', { sanctionsMatch: v })} />
          <Toggle label="Adverse media" description="Negative news coverage" checked={riskIndicators.adverseMedia} onChange={(v) => set('riskIndicators', { adverseMedia: v })} />
          <Toggle label="High-risk country" description="Exposure to a high-risk jurisdiction" checked={riskIndicators.highRiskCountry} onChange={(v) => set('riskIndicators', { highRiskCountry: v })} />
          <Toggle label="Cash-intensive business" checked={riskIndicators.cashIntensiveBusiness} onChange={(v) => set('riskIndicators', { cashIntensiveBusiness: v })} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <NumberField label="Expected monthly volume" required step={100} value={riskIndicators.expectedMonthlyVolume} onChange={(v) => set('riskIndicators', { expectedMonthlyVolume: v })} error={e('riskIndicators.expectedMonthlyVolume')} />
          <TextField label="Source of funds" required value={riskIndicators.sourceOfFunds} onChange={(v) => set('riskIndicators', { sourceOfFunds: v })} error={e('riskIndicators.sourceOfFunds')} />
        </div>
      </FormSection>
    </div>
  );
}
