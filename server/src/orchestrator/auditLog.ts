import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { AgentName, ReviewRun, StreamMessage, TraceEvent, TraceEventType } from '@ocr/shared';
import { GENESIS_HASH, computeEventHash } from '../audit/hashChain.js';
import type { Repository } from '../repositories/types.js';

/** In-process pub/sub used to push run updates to SSE clients. */
export class RunEventBus {
  private emitter = new EventEmitter().setMaxListeners(1000);
  publish(runId: string, msg: StreamMessage) {
    this.emitter.emit(runId, msg);
  }
  subscribe(runId: string, fn: (msg: StreamMessage) => void) {
    this.emitter.on(runId, fn);
    return () => this.emitter.off(runId, fn);
  }
}

/**
 * Appends hash-chained trace events. Appends for a run are serialised so that
 * concurrently running agents cannot fork the chain; the (run_id, seq) unique
 * constraint protects against writers in other processes.
 */
export class AuditLog {
  private queues = new Map<string, Promise<unknown>>();

  constructor(private readonly repo: Repository, private readonly bus: RunEventBus) {}

  append(runId: string, type: TraceEventType, message: string, opts: { agent?: AgentName; data?: Record<string, unknown> } = {}) {
    const prev = this.queues.get(runId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(async () => {
      const last = await this.repo.getLastEvent(runId);
      const base: Omit<TraceEvent, 'id' | 'hash'> = {
        runId,
        seq: (last?.seq ?? 0) + 1,
        type,
        agent: opts.agent ?? null,
        message,
        data: opts.data ?? null,
        prevHash: last?.hash ?? GENESIS_HASH,
        createdAt: new Date().toISOString(),
      };
      const event: TraceEvent = { ...base, id: randomUUID(), hash: computeEventHash(base) };
      await this.repo.insertEvent(event);
      this.bus.publish(runId, { kind: 'event', event });
      return event;
    });
    this.queues.set(runId, next);
    void next.finally(() => {
      if (this.queues.get(runId) === next) this.queues.delete(runId);
    });
    return next;
  }

  publishRun(run: ReviewRun) {
    this.bus.publish(run.id, { kind: 'run', run });
  }
}
