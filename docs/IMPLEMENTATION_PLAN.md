# Implementation Plan — Multi-Agent Onboarding Case Reviewer

> Assignment option 3. Timebox: 60 minutes. All data is **synthetic**.

## 1. Goal

A full-stack TypeScript application in which several specialised agents review a synthetic
banking onboarding case, hand typed results to one another under the control of a supervisor,
and produce an explained recommendation (**APPROVE / REJECT / REFER**). The recommendation
never becomes a final, immutable outcome by itself: a deterministic policy gate decides whether
a human must act, according to the selected **autonomy mode**.

## 2. Scope (priority order)

| Priority | Item |
|---|---|
| P0 | Create / upload / select a synthetic case (profile, identity, address, employment/company, documents, risk indicators) |
| P0 | 4 agents with goal, typed input, typed output (zod-validated), and a role in the workflow |
| P0 | Supervisor/orchestrator: staged DAG, controlled hand-offs, retries, timeouts, termination conditions |
| P0 | Final recommendation + rationale; execution trace, per-agent findings, final outcome in UI |
| P0 | Graceful agent failure (retry → fail-safe REFER to human) |
| P0 | Two autonomy modes: `HUMAN_APPROVAL_REQUIRED`, `EXCEPTION_ONLY` |
| P0 | PostgreSQL schema + migrations + seed; README; `.env.example`; automated tests |
| P1 | Live agent status (Server-Sent Events), fault-injection toggle for demoing retries/failures |
| P1 | Tamper-evident audit log (SHA-256 hash chain) + verification endpoint |
| P2 | Real LLM provider (pluggable interface exists; mock provider ships by default) |

## 3. Architecture

```
 React (Vite, TS)  ──HTTP/JSON + SSE──▶  Express API (TS)
                                            │
                              ┌─────────────┼──────────────────┐
                              ▼             ▼                  ▼
                        Routes/zod    Supervisor          Repository (interface)
                        validation    (orchestrator)      ├─ PostgresRepository
                                        │  │               └─ InMemoryRepository (tests)
                     Stage 1 (parallel) │  │ Stage 2
          ┌──────────────┬──────────────┐  └─▶ RecommendationAgent ─▶ PolicyGate
          ▼              ▼              ▼                               │
   DocumentCompleteness IdentityConsistency RiskIndicator        AWAITING_HUMAN or
                                                                 AUTO_FINALISED
```

* **Monorepo, npm workspaces**: `shared/` (zod schemas = the typed contracts, used by both sides),
  `server/` (Express + pg), `web/` (React + Vite + Tailwind).
* **Patterns**: Ports & adapters (repository + LLM provider interfaces), Strategy (agents share an
  `Agent<I,O>` contract), Supervisor/orchestrator over a static DAG, append-only event sourcing for
  the trace, Policy gate separating *recommendation* from *action*.

## 4. Multi-agent design

Every agent implements:

```ts
interface Agent<I, O> {
  name: AgentName; goal: string;
  inputSchema: ZodType<I>; outputSchema: ZodType<O>;
  run(input: I, ctx: AgentContext): Promise<O>;
}
```

| Agent | Goal | Input | Output |
|---|---|---|---|
| Document Completeness | Are the required documents present, verified, unexpired? | documents, customer type, identity | `DocumentCompletenessOutput` (required/present/missing/expired, findings) |
| Identity Consistency | Do the identity facts agree across profile, ID document and extracted document data? | customer, identity, address, documents | `IdentityConsistencyOutput` (named checks pass/fail, findings) |
| Risk Indicator | Score risk from screening flags, geography, income vs. volume, business profile | customer, employment, riskIndicators, address | `RiskIndicatorOutput` (0-100 score, level, weighted factors) |
| Recommendation | Combine upstream outputs into APPROVE/REJECT/REFER with rationale | the three typed outputs (+ which agents failed) | `RecommendationOutput` (decision, confidence, reasons, rules triggered) |

**Hand-offs**: the supervisor builds each agent's input from the case and previously *validated*
outputs only; agents never call each other. Every hand-off is recorded as a `HANDOFF` trace event.

**Orchestration / workflow state**: `PENDING → RUNNING → (AWAITING_HUMAN | COMPLETED | FAILED)`;
per-agent `PENDING → RUNNING → SUCCEEDED | FAILED`.

**Failure & retry**: each agent call is wrapped with a timeout (default 5 s) and up to 3 attempts
with exponential backoff. Output failing schema validation counts as a failure. If an upstream agent
still fails, the Recommendation agent receives `null` for it and must REFER (fail-safe). If the
Recommendation agent itself fails, the supervisor substitutes a deterministic REFER.

**Termination conditions**: all stages finished; or the whole-run budget (30 s) is exceeded; or an
infrastructure error (→ `FAILED`). No loops: the DAG is static, so the run always terminates.

**Autonomy & policy gate** (deterministic code, not AI):

| Mode | Behaviour |
|---|---|
| `HUMAN_APPROVAL_REQUIRED` | Every recommendation waits for a human decision. |
| `EXCEPTION_ONLY` | Auto-finalise only when: decision = APPROVE, confidence ≥ 0.85, every agent succeeded, no HIGH/CRITICAL finding. Everything else (including every REJECT) goes to a human. |

Final outcomes are written to an append-only table and cannot be changed afterwards.

**LLM**: `LlmProvider` interface; `MockLlmProvider` (deterministic) drafts the rationale text from
structured findings. Decisions come from rules, so an LLM can be swapped in for narrative without
changing the safety properties.

## 5. API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | liveness + DB check |
| GET | `/api/samples` | synthetic case templates |
| GET / POST | `/api/cases` | list / create (body validated with `CaseDataSchema`) |
| GET | `/api/cases/:id` | case with its runs |
| POST | `/api/cases/:id/runs` | start review `{autonomyMode, faultInjection?}` → 202 |
| GET | `/api/runs/:id` | run, agent executions, trace |
| GET | `/api/runs/:id/stream` | SSE live trace |
| POST | `/api/runs/:id/decision` | human decision (only in `AWAITING_HUMAN`) |
| GET | `/api/runs/:id/audit` | verify hash chain |

Errors use one JSON shape: `{ error: { code, message, details?, requestId } }`.

## 6. Data model (PostgreSQL)

* `cases(id uuid pk, reference unique, status, data jsonb, created_at)`
* `review_runs(id, case_id fk, autonomy_mode, status, recommendation jsonb, created_at, completed_at)`
* `agent_executions(id, run_id fk, agent, status, attempts, input jsonb, output jsonb, error, started_at, finished_at)`
* `trace_events(id, run_id fk, seq, type, agent, message, data jsonb, prev_hash, hash, created_at, unique(run_id, seq))` — append-only
* `case_outcomes(id, run_id unique fk, decision, decided_by, reviewer, notes, ai_decision, created_at)` — append-only; a DB trigger rejects UPDATE/DELETE

Case payload is JSONB (validated at the edge) because onboarding schemas evolve; columns used for
filtering are real columns. Indexes on foreign keys and `(run_id, seq)`.

## 7. Security

* Synthetic data only; no secrets in repo; `.env.example` provided.
* helmet, strict CORS origin, JSON body limit (200 kB), rate limiting, zod validation on every input,
  parameterised SQL only, no stack traces in responses.
* Optional bearer token (`API_AUTH_TOKEN`) for the API; production plan: OIDC + RBAC (analyst vs
  approver), four-eyes for overrides.
* Human override of the AI recommendation requires notes; reviewer identity recorded.
* Audit trail is hash-chained and verifiable; outcomes immutable at DB level.

## 8. Performance & scalability

Stage-1 agents run concurrently; pg connection pool; in-process run concurrency limit; SSE instead of
polling. Production: move runs to a queue (e.g. BullMQ/SQS) with stateless workers — the supervisor
already persists all state, so it is resumable.

## 9. Observability

Structured JSON logs (pino) with request id and run id; per-agent duration and attempts stored;
health endpoint. Production: OpenTelemetry traces per agent span, metrics on refer rate/latency.

## 10. Testing

Vitest: agent unit tests, orchestrator tests (happy path, transient failure → retry, permanent
failure → REFER, autonomy gate) on the in-memory repository, audit chain verification, API tests
with supertest. TypeScript `--noEmit` type checks for server and web.

## 11. Deployment / CI

`docker-compose.yml` for Postgres; GitHub Actions workflow: install → typecheck → test → build web.
Production: containerised API + static web on CDN, managed Postgres, secrets from a vault.

## 12. Self-review of this plan (done before coding)

| Concern found | Resolution |
|---|---|
| "Multiple functions called agents" risk | Each agent has explicit goal + zod input/output schema; supervisor validates every hand-off; trace records them. |
| AI output could directly trigger an irreversible action | Policy gate is plain code; REJECT never auto-finalised; outcomes append-only with DB trigger. |
| LLM output may be malformed | Output schema validation + retry + deterministic fallback. |
| Run could hang | Per-agent timeout + whole-run budget; static DAG (no cycles). |
| Two reviews of one case at once | API returns 409 while a run for the case is active. |
| SSE clients missing early events | Stream replays persisted events first, then live ones. |
| Tests needing a live DB | Repository interface + in-memory implementation; Postgres path covered by schema/seed run. |
| Time risk | P0 first; P2 (real LLM) left behind an interface. |
