import pino from 'pino';
import { createApp } from '../src/http/app.js';
import { MockLlmProvider } from '../src/llm/provider.js';
import { AuditLog, RunEventBus } from '../src/orchestrator/auditLog.js';
import { Supervisor } from '../src/orchestrator/supervisor.js';
import { InMemoryRepository } from '../src/repositories/memory.js';
import { loadSamples } from '../src/samples.js';

export const FIXED_NOW = new Date('2026-12-01T12:00:00Z');
export const samples = loadSamples();
export const sample = (id: string) => structuredClone(samples.find((s) => s.id === id)!);

export function buildSystem(overrides: Partial<ConstructorParameters<typeof Supervisor>[3]> = {}) {
  const repo = new InMemoryRepository();
  const bus = new RunEventBus();
  const logger = pino({ level: 'silent' });
  const supervisor = new Supervisor(repo, new AuditLog(repo, bus), new MockLlmProvider(), {
    agentTimeoutMs: 1000,
    agentMaxAttempts: 3,
    runBudgetMs: 10_000,
    autoApproveMinConfidence: 0.85,
    simulatedLatencyMs: 0,
    retryBaseDelayMs: 1,
    clock: () => FIXED_NOW,
    ...overrides,
  }, logger);
  const app = createApp({ repo, supervisor, bus, logger, samples, corsOrigins: ['http://localhost'], apiAuthToken: null });
  return { repo, supervisor, app };
}
