import { createHash } from 'node:crypto';
import type { TraceEvent } from '@ocr/shared';

export const GENESIS_HASH = '0'.repeat(64);

/** JSON with recursively sorted keys, so hashes survive JSONB key re-ordering. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function computeEventHash(e: Omit<TraceEvent, 'id' | 'hash'>): string {
  const payload = canonicalJson({
    runId: e.runId,
    seq: e.seq,
    type: e.type,
    agent: e.agent,
    message: e.message,
    data: e.data,
    createdAt: e.createdAt,
  });
  return createHash('sha256').update(e.prevHash).update(payload).digest('hex');
}

export function verifyChain(events: TraceEvent[]): { valid: boolean; eventCount: number; brokenAtSeq: number | null } {
  let prev = GENESIS_HASH;
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  for (const [i, e] of sorted.entries()) {
    if (e.seq !== i + 1 || e.prevHash !== prev || computeEventHash(e) !== e.hash) {
      return { valid: false, eventCount: events.length, brokenAtSeq: e.seq };
    }
    prev = e.hash;
  }
  return { valid: true, eventCount: events.length, brokenAtSeq: null };
}
