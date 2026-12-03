import { loadConfig } from './config.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { createApp } from './http/app.js';
import { MockLlmProvider } from './llm/provider.js';
import { createLogger } from './logger.js';
import { AuditLog, RunEventBus } from './orchestrator/auditLog.js';
import { Supervisor } from './orchestrator/supervisor.js';
import { PostgresRepository } from './repositories/postgres.js';
import { loadSamples } from './samples.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);
const pool = createPool(config.databaseUrl);

await migrate(pool);
const repo = new PostgresRepository(pool);
const bus = new RunEventBus();
const supervisor = new Supervisor(repo, new AuditLog(repo, bus), new MockLlmProvider(), {
  agentTimeoutMs: config.agentTimeoutMs,
  agentMaxAttempts: config.agentMaxAttempts,
  runBudgetMs: config.runBudgetMs,
  autoApproveMinConfidence: config.autoApproveMinConfidence,
  simulatedLatencyMs: config.simulatedLatencyMs,
}, logger);

const app = createApp({
  repo, supervisor, bus, logger,
  samples: loadSamples(),
  corsOrigins: config.corsOrigins,
  apiAuthToken: config.apiAuthToken,
  healthCheck: async () => { await pool.query('SELECT 1'); },
});

const server = app.listen(config.port, () => logger.info({ port: config.port }, 'API listening'));

async function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close();
  await supervisor.drain();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
