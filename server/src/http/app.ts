import { randomUUID, timingSafeEqual } from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import {
  CreateCaseRequestSchema,
  HumanDecisionRequestSchema,
  StartRunRequestSchema,
  type ApiError,
  type SampleCase,
  type StreamMessage,
} from '@ocr/shared';
import { z, ZodError } from 'zod';
import { verifyChain } from '../audit/hashChain.js';
import { AppError, conflict, notFound } from '../errors.js';
import type { Logger } from '../logger.js';
import type { RunEventBus } from '../orchestrator/auditLog.js';
import type { Supervisor } from '../orchestrator/supervisor.js';
import type { Repository } from '../repositories/types.js';

export interface AppDeps {
  repo: Repository;
  supervisor: Supervisor;
  bus: RunEventBus;
  samples: SampleCase[];
  logger: Logger;
  corsOrigins: string[];
  apiAuthToken: string | null;
  healthCheck?: () => Promise<void>;
  rateLimitPerMinute?: number;
}

const IdParam = z.string().uuid();
type Handler = (req: Request, res: Response) => Promise<unknown>;
const route = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);
const parseId = (v: string | undefined, what: string) => {
  const r = IdParam.safeParse(v);
  if (!r.success) throw notFound(what);
  return r.data;
};

export function createApp(deps: AppDeps) {
  const { repo, supervisor, bus, samples, logger } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigins, methods: ['GET', 'POST'] }));
  app.use(express.json({ limit: '200kb' }));
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('x-request-id', requestId);
    const start = Date.now();
    res.on('finish', () =>
      logger.info({ requestId, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start }, 'request'),
    );
    next();
  });

  app.get('/api/health', route(async (_req, res) => {
    await deps.healthCheck?.();
    res.json({ status: 'ok', time: new Date().toISOString() });
  }));

  app.use('/api', rateLimit({ windowMs: 60_000, limit: deps.rateLimitPerMinute ?? 300, standardHeaders: 'draft-7', legacyHeaders: false }));

  if (deps.apiAuthToken) {
    const expected = Buffer.from(deps.apiAuthToken);
    app.use('/api', (req, _res, next) => {
      const header = req.header('authorization') ?? '';
      const token = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
      const ok = token.length === expected.length && timingSafeEqual(token, expected);
      next(ok ? undefined : new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token'));
    });
  }

  app.get('/api/samples', (_req, res) => res.json(samples));

  app.get('/api/cases', route(async (_req, res) => res.json(await repo.listCases())));

  app.post('/api/cases', route(async (req, res) => {
    const body = CreateCaseRequestSchema.parse(req.body);
    const reference = body.reference ?? (await repo.nextCaseReference());
    try {
      res.status(201).json(await repo.createCase(reference, body.data));
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw conflict('DUPLICATE_REFERENCE', `Reference ${reference} already exists`);
      throw err;
    }
  }));

  app.get('/api/cases/:id', route(async (req, res) => {
    const detail = await repo.getCaseDetail(parseId(req.params.id, 'Case'));
    if (!detail) throw notFound('Case');
    res.json(detail);
  }));

  app.post('/api/cases/:id/runs', route(async (req, res) => {
    const body = StartRunRequestSchema.parse(req.body);
    res.status(202).json(await supervisor.startRun(parseId(req.params.id, 'Case'), body));
  }));

  app.get('/api/runs/:id', route(async (req, res) => {
    const run = await repo.getRun(parseId(req.params.id, 'Run'));
    if (!run) throw notFound('Run');
    res.json(run);
  }));

  // Server-Sent Events: replay persisted trace, then stream live updates.
  app.get('/api/runs/:id/stream', route(async (req, res) => {
    const runId = parseId(req.params.id, 'Run');
    const run = await repo.getRun(runId);
    if (!run) throw notFound('Run');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (msg: StreamMessage) => res.write(`data: ${JSON.stringify(msg)}\n\n`);
    const seen = new Set<number>();
    const unsubscribe = bus.subscribe(runId, (msg) => {
      if (msg.kind === 'event') {
        if (seen.has(msg.event.seq)) return;
        seen.add(msg.event.seq);
      }
      send(msg);
    });
    for (const e of run.events) {
      seen.add(e.seq);
      send({ kind: 'event', event: e });
    }
    send({ kind: 'run', run: (await repo.getRun(runId))! });
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  }));

  app.post('/api/runs/:id/decision', route(async (req, res) => {
    const body = HumanDecisionRequestSchema.parse(req.body);
    res.json(await supervisor.decide(parseId(req.params.id, 'Run'), body));
  }));

  app.get('/api/runs/:id/audit', route(async (req, res) => {
    const runId = parseId(req.params.id, 'Run');
    if (!(await repo.getRun(runId))) throw notFound('Run');
    res.json(verifyChain(await repo.listEvents(runId)));
  }));

  app.use('/api', (_req, _res, next) => next(notFound('Route')));

  // Single error shape; never leak stack traces.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const requestId = res.locals.requestId as string | undefined;
    let body: ApiError;
    let status = 500;
    if (err instanceof ZodError) {
      status = 400;
      body = { error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: err.issues, requestId } };
    } else if (err instanceof AppError) {
      status = err.status;
      body = { error: { code: err.code, message: err.message, details: err.details, requestId } };
    } else if ((err as { type?: string }).type === 'entity.too.large') {
      status = 413;
      body = { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large', requestId } };
    } else if ((err as { type?: string }).type === 'entity.parse.failed') {
      status = 400;
      body = { error: { code: 'INVALID_JSON', message: 'Malformed JSON body', requestId } };
    } else {
      logger.error({ err, requestId }, 'unhandled error');
      body = { error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error', requestId } };
    }
    if (!res.headersSent) res.status(status).json(body);
  });

  return app;
}
