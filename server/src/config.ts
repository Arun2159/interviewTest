import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url().default('postgres://onboarding:onboarding@localhost:5432/onboarding'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  API_AUTH_TOKEN: z.string().optional(),
  AGENT_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  AGENT_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
  RUN_BUDGET_MS: z.coerce.number().int().positive().default(30000),
  AUTO_APPROVE_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.85),
  AGENT_SIMULATED_LATENCY_MS: z.coerce.number().int().min(0).default(600),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppConfig = {
  env: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  corsOrigins: string[];
  apiAuthToken: string | null;
  agentTimeoutMs: number;
  agentMaxAttempts: number;
  runBudgetMs: number;
  autoApproveMinConfidence: number;
  simulatedLatencyMs: number;
  logLevel: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const e = EnvSchema.parse(env);
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    corsOrigins: e.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
    apiAuthToken: e.API_AUTH_TOKEN && e.API_AUTH_TOKEN.length > 0 ? e.API_AUTH_TOKEN : null,
    agentTimeoutMs: e.AGENT_TIMEOUT_MS,
    agentMaxAttempts: e.AGENT_MAX_ATTEMPTS,
    runBudgetMs: e.RUN_BUDGET_MS,
    autoApproveMinConfidence: e.AUTO_APPROVE_MIN_CONFIDENCE,
    simulatedLatencyMs: e.AGENT_SIMULATED_LATENCY_MS,
    logLevel: e.LOG_LEVEL,
  };
}
