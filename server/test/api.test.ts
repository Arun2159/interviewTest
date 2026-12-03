import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildSystem, sample } from './helpers.js';

describe('HTTP API', () => {
  it('creates a case, runs a review and records a human decision', async () => {
    const { app, supervisor } = buildSystem();
    const created = await request(app).post('/api/cases').send({ data: sample('incomplete-business').data }).expect(201);
    const run = await request(app).post(`/api/cases/${created.body.id}/runs`).send({ autonomyMode: 'EXCEPTION_ONLY' }).expect(202);
    await request(app).post(`/api/cases/${created.body.id}/runs`).send({ autonomyMode: 'EXCEPTION_ONLY' }).expect(409);
    await supervisor.drain();
    const fetched = await request(app).get(`/api/runs/${run.body.id}`).expect(200);
    expect(fetched.body.status).toBe('AWAITING_HUMAN');
    const decided = await request(app).post(`/api/runs/${run.body.id}/decision`)
      .send({ decision: 'REJECT', reviewer: 'Rita Reviewer', notes: 'Documents not provided' }).expect(200);
    expect(decided.body.outcome.decision).toBe('REJECT');
    const audit = await request(app).get(`/api/runs/${run.body.id}/audit`).expect(200);
    expect(audit.body.valid).toBe(true);
  });

  it('rejects invalid input with a structured validation error', async () => {
    const { app } = buildSystem();
    const res = await request(app).post('/api/cases').send({ data: { customer: { fullName: '' } } }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    await request(app).post('/api/runs/not-a-uuid/decision').send({ decision: 'APPROVE', reviewer: 'Rita Reviewer' }).expect(404);
    await request(app).post('/api/cases/00000000-0000-4000-8000-000000000000/runs').send({ autonomyMode: 'NOPE' }).expect(400);
  });

  it('rejects unknown fields in a human decision', async () => {
    const { app } = buildSystem();
    await request(app).post('/api/runs/00000000-0000-4000-8000-000000000000/decision')
      .send({ decision: 'APPROVE', reviewer: 'x y', decidedBy: 'SYSTEM' }).expect(400);
  });
});
