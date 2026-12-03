import { useEffect, useRef, useState } from 'react';
import { CaseDataSchema, type CaseData, type SampleCase } from '@ocr/shared';
import type { ZodIssue } from 'zod';
import { AlertCircle, ArrowLeft, CheckCircle2, FileJson, Sparkles, Upload } from 'lucide-react';
import { ApiError, api, errorMessage } from '../api';
import { CaseForm, emptyCaseData } from '../components/CaseForm';
import type { FieldErrors } from '../components/FormFields';
import { DecisionPill } from '../components/StatusPills';
import { useToast } from '../components/Toast';
import { Button, Card, CardHeader, Skeleton, cn, inputClass } from '../components/ui';
import { navigate, paths } from '../lib/router';

function issuesToErrors(issues: Array<{ path: Array<string | number>; message: string }>): FieldErrors {
  const out: FieldErrors = {};
  for (const i of issues) {
    const path = i.path[0] === 'data' ? i.path.slice(1) : i.path;
    const key = path.join('.') || '_root';
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

const formatIssue = (i: ZodIssue) => `${i.path.join('.') || '(root)'}: ${i.message}`;

/** Accepts plain CaseData, {reference?, data}, or a SampleCase-shaped object. */
function extractCaseData(raw: unknown): { data: unknown; reference?: string } {
  if (raw && typeof raw === 'object' && 'data' in raw) {
    const r = raw as { data: unknown; reference?: unknown };
    return { data: r.data, reference: typeof r.reference === 'string' ? r.reference : undefined };
  }
  return { data: raw };
}

export function NewCasePage() {
  const toast = useToast();
  const [samples, setSamples] = useState<SampleCase[] | null>(null);
  const [samplesError, setSamplesError] = useState<string | null>(null);
  const [selectedSample, setSelectedSample] = useState<string | null>(null);
  const [data, setData] = useState<CaseData>(emptyCaseData);
  const [reference, setReference] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [uploadIssues, setUploadIssues] = useState<string[] | null>(null);
  const [uploadOk, setUploadOk] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const formTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.samples().then(setSamples).catch((e: unknown) => setSamplesError(errorMessage(e)));
  }, []);

  const pickSample = (s: SampleCase) => {
    setSelectedSample(s.id);
    setData(structuredClone(s.data));
    setErrors({});
    setUploadIssues(null);
    setUploadOk(null);
    toast.info('Template loaded', `"${s.title}" pre-filled the form. Review and submit.`);
  };

  const onFile = async (file: File) => {
    setUploadIssues(null);
    setUploadOk(null);
    if (file.size > 512 * 1024) {
      setUploadIssues(['File is larger than 512 KB.']);
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setUploadIssues(['The file is not valid JSON.']);
      return;
    }
    const { data: candidate, reference: ref } = extractCaseData(parsed);
    const result = CaseDataSchema.safeParse(candidate);
    if (!result.success) {
      setUploadIssues(result.error.issues.slice(0, 12).map(formatIssue));
      return;
    }
    setData(result.data);
    if (ref) setReference(ref);
    setSelectedSample(null);
    setErrors({});
    setUploadOk(file.name);
    toast.success('JSON imported', `${file.name} passed validation.`);
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const local = CaseDataSchema.safeParse(data);
    const refTrim = reference.trim();
    const refError = refTrim && !/^[A-Za-z0-9-]{3,40}$/.test(refTrim) ? '3–40 letters, digits or hyphens' : null;
    if (!local.success || refError) {
      const errs = local.success ? {} : issuesToErrors(local.error.issues);
      if (refError) errs.reference = refError;
      setErrors(errs);
      toast.error('Please fix the highlighted fields', `${Object.keys(errs).length} field(s) need attention.`);
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const created = await api.createCase({ data: local.data, ...(refTrim ? { reference: refTrim } : {}) });
      toast.success('Case created', created.reference);
      navigate(paths.caseDetail(created.id));
    } catch (e) {
      if (e instanceof ApiError && e.issues.length) setErrors(issuesToErrors(e.issues));
      toast.error('Could not create case', errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const errorCount = Object.keys(errors).length;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <div>
        <a href={paths.dashboard()} className="inline-flex items-center gap-1 rounded text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to cases
        </a>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">New onboarding case</h1>
        <p className="mt-1 text-sm text-slate-500">Start from a synthetic template, import a JSON file, or fill in the form. Never enter real personal data.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="1 · Start from a synthetic template" icon={<Sparkles className="h-4 w-4" />} subtitle="Pre-fills the form below" />
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            {samples === null && !samplesError &&
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
            {samplesError && <p className="text-sm text-rose-600 sm:col-span-2">Templates unavailable: {samplesError}</p>}
            {samples?.length === 0 && <p className="text-sm text-slate-500">No templates available.</p>}
            {samples?.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => pickSample(s)}
                aria-pressed={selectedSample === s.id}
                className={cn(
                  'group flex flex-col rounded-xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md',
                  selectedSample === s.id ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500' : 'border-slate-200 bg-white hover:border-slate-300',
                )}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{s.title}</span>
                  {selectedSample === s.id && <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />}
                </div>
                <p className="mt-1 line-clamp-3 flex-1 text-xs text-slate-500">{s.description}</p>
                <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                  Expected <DecisionPill decision={s.expected} />
                </div>
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="2 · Import JSON" icon={<FileJson className="h-4 w-4" />} subtitle="Validated in your browser" />
          <div className="p-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) void onFile(f);
              }}
              className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/30"
            >
              <Upload className="h-6 w-6 text-slate-400" aria-hidden />
              <span className="mt-2 text-sm font-medium text-slate-700">Drop a .json file or click to browse</span>
              <span className="mt-1 text-xs text-slate-500">CaseData or {'{ reference, data }'}</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Upload case JSON"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = '';
              }}
            />
            {uploadOk && (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700" role="status">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> {uploadOk} imported
              </p>
            )}
            {uploadIssues && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3" role="alert">
                <p className="flex items-center gap-1.5 text-sm font-medium text-rose-700">
                  <AlertCircle className="h-4 w-4" aria-hidden /> File rejected
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 font-mono text-xs text-rose-700">
                  {uploadIssues.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </div>
            )}
          </div>
        </Card>
      </div>

      <div ref={formTopRef} className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">3 · Review case details</h2>
          <div className="w-full sm:w-64">
            <label htmlFor="reference" className="block text-xs font-medium text-slate-700">Reference (optional)</label>
            <input
              id="reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Auto-generated if empty"
              aria-invalid={errors.reference ? true : undefined}
              className={cn(inputClass, 'mt-1 font-mono', errors.reference && 'ring-rose-400')}
            />
            {errors.reference && <p className="mt-1 text-xs text-rose-600">{errors.reference}</p>}
          </div>
        </div>
        {errorCount > 0 && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{errorCount} field{errorCount === 1 ? '' : 's'} need attention.{errors._root ? ` ${errors._root}` : ''}</span>
          </div>
        )}
        <CaseForm value={data} onChange={setData} errors={errors} />
      </div>

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <Button variant="secondary" onClick={() => { setData(emptyCaseData()); setSelectedSample(null); setErrors({}); }}>
          Reset
        </Button>
        <Button type="submit" loading={submitting}>Create case</Button>
      </div>
    </form>
  );
}
