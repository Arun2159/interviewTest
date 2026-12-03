import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReviewRun, StreamMessage, TraceEvent } from '@ocr/shared';
import { api, errorMessage } from '../api';

export const TERMINAL_STATUSES = new Set<ReviewRun['status']>(['AWAITING_HUMAN', 'COMPLETED', 'FAILED']);
const POLL_MS = 1500;

export type StreamTransport = 'idle' | 'sse' | 'polling' | 'closed';

export interface RunStreamState {
  run: ReviewRun | null;
  events: TraceEvent[];
  transport: StreamTransport;
  error: string | null;
  /** Replace the local snapshot (e.g. after posting a human decision). */
  setRun: (run: ReviewRun) => void;
  refresh: () => Promise<void>;
}

function mergeEvents(existing: TraceEvent[], incoming: TraceEvent[]): TraceEvent[] {
  const bySeq = new Map<number, TraceEvent>();
  for (const e of existing) bySeq.set(e.seq, e);
  for (const e of incoming) bySeq.set(e.seq, e);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * Live view of a review run. Uses SSE (/api/runs/:id/stream) and falls back to polling
 * GET /api/runs/:id every 1.5s if EventSource is unavailable or errors.
 * EventSource cannot send an Authorization header, so when VITE_API_TOKEN is set we poll.
 */
export function useRunStream(runId: string | null): RunStreamState {
  const [run, setRunState] = useState<ReviewRun | null>(null);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [transport, setTransport] = useState<StreamTransport>('idle');
  const [error, setError] = useState<string | null>(null);
  const runIdRef = useRef(runId);
  runIdRef.current = runId;

  const applyRun = useCallback((r: ReviewRun) => {
    if (r.id !== runIdRef.current) return;
    setRunState(r);
    setEvents((prev) => mergeEvents(prev, r.events ?? []));
  }, []);

  const refresh = useCallback(async () => {
    if (!runIdRef.current) return;
    try {
      applyRun(await api.getRun(runIdRef.current));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [applyRun]);

  useEffect(() => {
    setRunState(null);
    setEvents([]);
    setError(null);
    if (!runId) {
      setTransport('idle');
      return;
    }

    let cancelled = false;
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (cancelled) return;
      try {
        const r = await api.getRun(runId);
        if (cancelled) return;
        applyRun(r);
        setError(null);
        if (TERMINAL_STATUSES.has(r.status)) {
          setTransport('closed');
          return;
        }
      } catch (e) {
        if (!cancelled) setError(errorMessage(e));
      }
      if (!cancelled) pollTimer = setTimeout(poll, POLL_MS);
    };

    const startPolling = () => {
      if (cancelled) return;
      setTransport('polling');
      void poll();
    };

    if (typeof EventSource === 'undefined' || import.meta.env.VITE_API_TOKEN) {
      startPolling();
    } else {
      es = new EventSource(api.streamUrl(runId));
      setTransport('sse');
      es.onmessage = (msg: MessageEvent<string>) => {
        let parsed: StreamMessage;
        try {
          parsed = JSON.parse(msg.data) as StreamMessage;
        } catch {
          return;
        }
        if (parsed.kind === 'event') {
          setEvents((prev) => mergeEvents(prev, [parsed.event]));
        } else if (parsed.kind === 'run') {
          applyRun(parsed.run);
          if (TERMINAL_STATUSES.has(parsed.run.status)) {
            es?.close();
            es = null;
            setTransport('closed');
          }
        }
      };
      es.onerror = () => {
        // Closed by server after terminal snapshot, or connection failure: fall back to polling.
        if (!es) return;
        es.close();
        es = null;
        startPolling();
      };
    }

    return () => {
      cancelled = true;
      es?.close();
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [runId, applyRun]);

  return { run, events, transport, error, setRun: applyRun, refresh };
}
