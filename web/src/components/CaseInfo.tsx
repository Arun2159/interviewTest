import { useState } from 'react';
import type { CaseData } from '@ocr/shared';
import { BadgeCheck, Briefcase, FileText, Fingerprint, Home, ShieldAlert, User, XCircle } from 'lucide-react';
import { Card, KeyValue, Pill, cn } from './ui';
import { formatMoney, humanize } from '../lib/format';

const TABS = [
  { id: 'customer', label: 'Customer', icon: User },
  { id: 'identity', label: 'Identity', icon: Fingerprint },
  { id: 'address', label: 'Address', icon: Home },
  { id: 'employment', label: 'Employment', icon: Briefcase },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'risk', label: 'Risk', icon: ShieldAlert },
] as const;
type TabId = (typeof TABS)[number]['id'];

const Flag = ({ on, label }: { on: boolean; label: string }) => (
  <div className={cn('flex items-center justify-between rounded-lg border px-3 py-2 text-sm', on ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-slate-200 text-slate-700')}>
    {label}
    <span className="text-xs font-semibold">{on ? 'YES' : 'No'}</span>
  </div>
);

export function CaseInfo({ data }: { data: CaseData }) {
  const [tab, setTab] = useState<TabId>('customer');
  const { customer: c, identity: id, address: a, employment: e, documents, riskIndicators: r } = data;

  return (
    <Card>
      <div role="tablist" aria-label="Case information" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              '-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              tab === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            <t.icon className="h-4 w-4" aria-hidden />
            {t.label}
            {t.id === 'documents' && <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{documents.length}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="animate-fade-in p-5" key={tab}>
        {tab === 'customer' && (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <KeyValue label="Full name" value={c.fullName} />
            <KeyValue label="Customer type" value={humanize(c.customerType)} />
            <KeyValue label="Date of birth" value={c.dateOfBirth} />
            <KeyValue label="Nationality" value={c.nationality} />
            <KeyValue label="Email" value={c.email} />
            <KeyValue label="Phone" value={c.phone} />
          </dl>
        )}
        {tab === 'identity' && (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <KeyValue label="Document type" value={humanize(id.documentType)} />
            <KeyValue label="Document number" value={<span className="font-mono">{id.documentNumber}</span>} />
            <KeyValue label="Issuing country" value={id.issuingCountry} />
            <KeyValue label="Name on document" value={id.nameOnDocument} />
            <KeyValue label="DOB on document" value={id.dateOfBirthOnDocument} />
            <KeyValue label="Expiry date" value={id.expiryDate} />
          </dl>
        )}
        {tab === 'address' && (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <KeyValue label="Line 1" value={a.line1} />
            <KeyValue label="Line 2" value={a.line2 || '—'} />
            <KeyValue label="City" value={a.city} />
            <KeyValue label="Postcode" value={a.postcode} />
            <KeyValue label="Country" value={a.country} />
            <KeyValue label="Resident since" value={a.residentSince} />
          </dl>
        )}
        {tab === 'employment' && (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <KeyValue label="Status" value={humanize(e.status)} />
            <KeyValue label="Employer" value={e.employerName || '—'} />
            <KeyValue label="Occupation" value={e.occupation || '—'} />
            <KeyValue label="Annual income" value={formatMoney(e.annualIncome)} />
            <KeyValue label="Company" value={e.companyName || '—'} />
            <KeyValue label="Company reg. no." value={e.companyRegistrationNumber || '—'} />
            <KeyValue label="Industry" value={e.industry || '—'} />
          </dl>
        )}
        {tab === 'documents' && (
          documents.length === 0 ? (
            <p className="text-sm text-slate-500">No supporting documents were provided.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {documents.map((d) => (
                <li key={d.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{humanize(d.type)}</p>
                      <p className="truncate font-mono text-xs text-slate-500">{d.fileName}</p>
                    </div>
                    {d.verified ? (
                      <Pill className="bg-emerald-50 text-emerald-700 ring-emerald-200"><BadgeCheck className="h-3 w-3" aria-hidden />Verified</Pill>
                    ) : (
                      <Pill className="bg-slate-100 text-slate-600 ring-slate-200"><XCircle className="h-3 w-3" aria-hidden />Unverified</Pill>
                    )}
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <KeyValue label="Issued" value={d.issuedDate ?? '—'} />
                    <KeyValue label="Expires" value={d.expiryDate ?? '—'} />
                    {d.extractedName && <KeyValue label="Extracted name" value={d.extractedName} />}
                    {d.extractedAddress && <KeyValue label="Extracted address" value={d.extractedAddress} />}
                  </dl>
                </li>
              ))}
            </ul>
          )
        )}
        {tab === 'risk' && (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Flag on={r.pepMatch} label="PEP match" />
              <Flag on={r.sanctionsMatch} label="Sanctions match" />
              <Flag on={r.adverseMedia} label="Adverse media" />
              <Flag on={r.highRiskCountry} label="High-risk country" />
              <Flag on={r.cashIntensiveBusiness} label="Cash-intensive business" />
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <KeyValue label="Expected monthly volume" value={formatMoney(r.expectedMonthlyVolume)} />
              <KeyValue label="Source of funds" value={r.sourceOfFunds} />
            </dl>
          </div>
        )}
      </div>
    </Card>
  );
}
