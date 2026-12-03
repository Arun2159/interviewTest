import type {
  CaseDetail,
  CaseSummary,
  CreateCaseRequest,
  HumanDecisionRequest,
  OnboardingCase,
  ReviewRun,
  SampleCase,
  StartRunRequest,
} from '@ocr/shared';

export const API_BASE = '/api';

export interface AuditResult {
  valid: boolean;
  eventCount: number;
  brokenAtSeq: number | null;
}

/** Zod-style issue as returned in VALIDATION_ERROR details. */
export interface ValidationIssue {
  path: Array<string | number>;
  message: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Extract zod issues from `details` if present (supports array or {issues: []}). */
  get issues(): ValidationIssue[] {
    const d = this.details;
    const raw: unknown = Array.isArray(d)
      ? d
      : d && typeof d === 'object' && 'issues' in d
        ? (d as { issues: unknown }).issues
        : null;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((i): ValidationIssue[] => {
      if (i && typeof i === 'object' && 'message' in i) {
        const rec = i as { path?: unknown; message: unknown };
        const path = Array.isArray(rec.path)
          ? rec.path.filter((p): p is string | number => typeof p === 'string' || typeof p === 'number')
          : [];
        return [{ path, message: String(rec.message) }];
      }
      return [];
    });
  }
}

/**
 * Demo-only: if VITE_API_TOKEN is set it is sent as a Bearer token.
 * VITE_* variables are embedded in the browser bundle, so this is NOT a secure secret.
 */
export function authHeaders(): Record<string, string> {
  const token = import.meta.env.VITE_API_TOKEN;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...authHeaders(),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (e) {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Is the API running?', e);
  }
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!res.ok) {
    const err =
      body && typeof body === 'object' && 'error' in body
        ? (body as { error: { code?: string; message?: string; details?: unknown; requestId?: string } }).error
        : null;
    throw new ApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? (res.statusText || 'Request failed'),
      err?.details,
      err?.requestId,
    );
  }
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  health: () => request<{ status: string }>('/health'),
  samples: () => request<SampleCase[]>('/samples'),
  listCases: () => request<CaseSummary[]>('/cases'),
  getCase: (id: string) => request<CaseDetail>(`/cases/${encodeURIComponent(id)}`),
  createCase: (req: CreateCaseRequest) => request<OnboardingCase>('/cases', json('POST', req)),
  startRun: (caseId: string, req: StartRunRequest) =>
    request<ReviewRun>(`/cases/${encodeURIComponent(caseId)}/runs`, json('POST', req)),
  getRun: (runId: string) => request<ReviewRun>(`/runs/${encodeURIComponent(runId)}`),
  decide: (runId: string, req: HumanDecisionRequest) =>
    request<ReviewRun>(`/runs/${encodeURIComponent(runId)}/decision`, json('POST', req)),
  audit: (runId: string) => request<AuditResult>(`/runs/${encodeURIComponent(runId)}/audit`),
  streamUrl: (runId: string) => `${API_BASE}/runs/${encodeURIComponent(runId)}/stream`,
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Unexpected error';
}
