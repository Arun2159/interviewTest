import { useId, type ReactNode } from 'react';
import { cn, inputClass } from './ui';

export type FieldErrors = Record<string, string>;

interface BaseProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
}

function FieldWrap({ id, label, error, hint, required, className, children }: BaseProps & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-rose-500" aria-hidden>*</span>}
      </label>
      <div className="mt-1">{children}</div>
      {error ? (
        <p id={`${id}-err`} className="mt-1 text-xs text-rose-600">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({
  value, onChange, type = 'text', placeholder, maxLength, ...base
}: BaseProps & { value: string; onChange: (v: string) => void; type?: 'text' | 'email' | 'date' | 'tel'; placeholder?: string; maxLength?: number }) {
  const id = useId();
  return (
    <FieldWrap id={id} {...base}>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        required={base.required}
        aria-invalid={base.error ? true : undefined}
        aria-describedby={base.error ? `${id}-err` : base.hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cn(inputClass, base.error && 'ring-rose-400 focus:ring-rose-500')}
      />
    </FieldWrap>
  );
}

export function NumberField({ value, onChange, min = 0, step = 1, ...base }: BaseProps & { value: number; onChange: (v: number) => void; min?: number; step?: number }) {
  const id = useId();
  return (
    <FieldWrap id={id} {...base}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        step={step}
        value={Number.isFinite(value) ? value : ''}
        aria-invalid={base.error ? true : undefined}
        aria-describedby={base.error ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        className={cn(inputClass, 'tabular-nums', base.error && 'ring-rose-400 focus:ring-rose-500')}
      />
    </FieldWrap>
  );
}

export function SelectField<T extends string>({
  value, onChange, options, ...base
}: BaseProps & { value: T; onChange: (v: T) => void; options: ReadonlyArray<{ value: T; label: string }> }) {
  const id = useId();
  return (
    <FieldWrap id={id} {...base}>
      <select
        id={id}
        value={value}
        aria-invalid={base.error ? true : undefined}
        onChange={(e) => onChange(e.target.value as T)}
        className={cn(inputClass, base.error && 'ring-rose-400')}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </FieldWrap>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-slate-900">{label}</label>
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-indigo-600' : 'bg-slate-300',
        )}
      >
        <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}

export function FormSection({ title, description, icon, children }: { title: string; description?: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-start gap-2.5 border-b border-slate-100 px-5 py-4">
        <span className="mt-0.5 text-indigo-600" aria-hidden>{icon}</span>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {description && <p className="text-xs text-slate-500">{description}</p>}
        </div>
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}
