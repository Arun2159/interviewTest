# Multi-Agent Onboarding Case Reviewer

A full-stack TypeScript application in which specialised agents review a **synthetic** banking
onboarding case under the control of a supervisor, and produce an explained recommendation
(**APPROVE / REJECT / REFER**). A deterministic policy gate decides whether that recommendation
may be finalised automatically or must go to a human, according to the selected autonomy mode.

> ⚠️ All data in this repository is synthetic. No real customer or banking information is used.

* Implementation plan and self-review: [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)
* Architecture deep-dive: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
* Demo and recording script: [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)

## Quick start

Prerequisites: Node.js ≥ 20, PostgreSQL 14+ (or Docker).

```bash
npm install
docker compose up -d db          # or use any local PostgreSQL
cp .env.example server/.env      # defaults match docker-compose
npm run db:seed                  # creates the schema and loads 5 synthetic sample cases
npm run dev                      # API on :4000, web on http://localhost:5173
```

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Vitest suite (agents, orchestrator, failure handling, autonomy policy, audit chain, HTTP API) |
| `npm run typecheck` | Strict TypeScript checks for shared, server and web |
| `npm run build` | Production build of the web client |
| `npm run db:migrate` | Apply `server/src/db/schema.sql` (idempotent) |

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind CSS v4, lucide icons |
| Backend | Node.js, Express, TypeScript, zod, pino |
| Database | PostgreSQL (`pg`, parameterised SQL, JSONB for the case payload) |
| Orchestration | Custom TypeScript supervisor (no framework) |
| AI | `LlmProvider` port with a deterministic mock provider (default) |
| Tests | Vitest + supertest |

## Architecture

```
web (React) ──REST + Server-Sent Events──▶ API (Express)
                                             │
                    ┌────────────────────────┼─────────────────────┐
                    ▼                        ▼                     ▼
              zod validation           Supervisor            Repository port
                                    ┌─────┴──────┐           ├ PostgresRepository
             Stage 1 (parallel)     │            │ Stage 2   └ InMemoryRepository (tests)
   DocumentCompleteness  IdentityConsistency  RiskIndicator ─▶ Recommendation ─▶ Policy gate
                                                                                 │
                                                       AUTO_FINALISED ◀──────────┴──▶ AWAITING_HUMAN
```

* `shared/` holds the **typed contracts** (zod schemas + inferred types) used by every agent, the API
  and the web client.
* `server/src/agents` — one file per agent; `server/src/orchestrator` — supervisor, policy gate, audit
  log; `server/src/repositories` — persistence port and adapters; `server/src/http` — routes.
* `web/` — React client with live pipeline view, findings, policy gate, human decision and trace.

## Agent responsibilities

Each agent implements `Agent<I, O>` with a **goal**, an **input schema**, an **output schema** and
`run()`. The supervisor validates the input before and the output after every call.

| Agent | Goal | Output |
|---|---|---|
| **Document Completeness** | Required documents for this profile are present, verified, current, unexpired (ID, proof of address ≤ 90 days, payslip or bank statement, company registration for businesses). | required / present / missing / expired / unverified documents, findings, confidence |
| **Identity Consistency** | Identity facts agree across profile, ID document and extracted document data (name, DOB, ID expiry, adult, document names, address vs proof, passport country). | named checks (pass/fail + detail), `consistent`, findings |
| **Risk Indicator** | Weighted risk score from sanctions, PEP, adverse media, high-risk jurisdiction, cash intensity, activity vs income, missing company registration, short residency. | score 0–100, LOW/MEDIUM/HIGH, factor breakdown, findings |
| **Recommendation** | Combine the three validated outputs into APPROVE / REJECT / REFER with rationale; must REFER if any input is missing. | decision, confidence, rationale, key reasons, rules triggered, inputs considered |

## Workflow and orchestration

1. `POST /api/cases/:id/runs` creates a run (the database allows only one active run per case).
2. **Stage 1** — the three specialists run concurrently. Each call has a timeout, up to 3 attempts with
   exponential backoff, and schema validation; invalid output counts as a failure.
3. **Hand-off** — the supervisor passes only *validated* stage-1 outputs (or `null` for failed agents)
   to the Recommendation agent and records a `HANDOFF` event. Agents never call one another.
4. **Stage 2** — the Recommendation agent applies ordered rules (`R1_SANCTIONS_MATCH` → REJECT;
   missing input / identity / documents / risk → REFER; otherwise APPROVE). The LLM port only drafts the
   narrative. If this agent fails, the supervisor substitutes a fail-safe REFER.
5. **Policy gate** (plain code) — decides between `AUTO_FINALISED` and `AWAITING_HUMAN`.
6. **Human decision** — `POST /api/runs/:id/decision`; overriding the AI requires notes.
7. **Termination** — static DAG (no cycles), per-agent timeout, bounded retries, whole-run budget
   (`RUN_BUDGET_MS`). Infrastructure errors end the run as `FAILED` with no decision.

Every step is written to an append-only, SHA-256 hash-chained trace (`GET /api/runs/:id/audit`
verifies it) and streamed to the browser over SSE.

### Autonomy modes

| Mode | Behaviour |
|---|---|
| `HUMAN_APPROVAL_REQUIRED` | Every recommendation waits for a human. |
| `EXCEPTION_ONLY` | Auto-finalise only a clean APPROVE: confidence ≥ 0.85, all agents succeeded, no HIGH/CRITICAL finding. Everything else, including every REJECT, goes to a human. |

**Separation of recommendation and action:** the recommendation is stored on the run; the final,
immutable outcome is a separate row in `case_outcomes`, created only by the policy gate or a human.
A database trigger rejects UPDATE/DELETE on `case_outcomes` and `trace_events`.

## Synthetic sample data

`data/samples/*.json` (validated on load, seeded with `npm run db:seed`):

| Sample | Expected |
|---|---|
| Clean retail customer | APPROVE (auto-finalised in EXCEPTION_ONLY) |
| Identity mismatch | REFER |
| Incomplete business application | REFER |
| PEP with adverse media | REFER |
| Sanctions screening hit | REJECT (always needs a human) |

The UI also offers **fault injection** (transient or permanent failure of any agent) to demonstrate
retries and graceful degradation.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | liveness + DB check |
| GET | `/api/samples` | synthetic templates |
| GET/POST | `/api/cases` | list / create |
| GET | `/api/cases/:id` | case with run history |
| POST | `/api/cases/:id/runs` | start review `{ autonomyMode, faultInjection? }` |
| GET | `/api/runs/:id` | run with executions, trace, recommendation, policy, outcome |
| GET | `/api/runs/:id/stream` | SSE live trace (replays history first) |
| POST | `/api/runs/:id/decision` | human decision `{ decision, reviewer, notes? }` |
| GET | `/api/runs/:id/audit` | verify hash chain |

## Assumptions

* Rules (required documents, 90-day proof of address, risk weights, thresholds) are illustrative,
  not a real bank's policy.
* Document "upload" is metadata only (file name, type, extracted fields); no files are stored or OCR'd.
* Reviewer identity is entered in the UI; there is no user directory in this exercise.
* A mock LLM is used so the demo is deterministic and no data leaves the process.

## Completed functionality

- [x] Create a case from a form, a sample template or an uploaded JSON file
- [x] Four agents with explicit goals and zod-typed inputs/outputs
- [x] Supervisor with parallel stage, controlled hand-off, retries, timeouts, run budget, fail-safe
- [x] Recommendation with rationale, reasons and rules triggered
- [x] Two autonomy modes and a deterministic policy gate
- [x] Human decision with mandatory notes on override; immutable outcomes
- [x] Live execution trace (SSE), agent findings, final outcome in the UI
- [x] Hash-chained, verifiable audit trail
- [x] PostgreSQL schema + seed; 20 automated tests

## Known limitations

* Runs execute in-process; a server restart while a run is `RUNNING` leaves it in that state
  (production: queue + worker with resumable state, see below).
* The auth token is a single shared bearer token (demo level); no RBAC yet.
* The mock LLM does not interpret free text; a real provider would need prompt/eval work.
* SSE fan-out uses an in-memory bus, so it works with one API instance.
* No pagination on the case list beyond a 500-row cap.

## Security considerations

* Synthetic data only; `.env` is git-ignored; `.env.example` contains no secrets.
* helmet headers, CORS allow-list, 200 kB body limit, rate limiting, zod validation on every input
  (strict objects for decisions), parameterised SQL, UUID validation on path params.
* Errors share one JSON shape with a request id; no stack traces are returned.
* Optional bearer token (`API_AUTH_TOKEN`) compared in constant time.
* Logs redact authorization headers and case personal data.
* Outcomes and trace are append-only at the database level and the trace is tamper-evident.
* AI output cannot trigger an adverse action: REJECT always requires a human.

## How the solution would be productionised

* **Identity**: OIDC SSO, RBAC (analyst, approver, auditor), four-eyes approval for overrides.
* **Execution**: move runs to a durable queue (BullMQ/SQS/Temporal) with stateless workers; the
  supervisor already persists every state change, so runs can resume; idempotency keys on start.
* **Data**: managed PostgreSQL with migrations tool (e.g. node-pg-migrate), encryption at rest,
  field-level encryption for PII, retention policies, document storage in an object store with AV scan.
* **Integrations**: real screening (sanctions/PEP), document verification and OCR providers behind the
  same agent contracts.
* **Observability**: OpenTelemetry spans per agent, metrics (latency, retry rate, refer rate,
  override rate), alerting, log shipping.
* **Delivery**: container images, IaC, CI (`.github/workflows/ci.yml`) extended with e2e tests,
  dependency and secret scanning, staged deployments.

## How autonomy could be increased safely over time

1. **Shadow mode** — run agents on every case while humans decide; measure agreement.
2. **Exception-only for low-risk segments** — enable `EXCEPTION_ONLY` for clean retail customers once
   agreement and false-approve rates meet agreed thresholds.
3. **Tune thresholds with evidence** — the confidence threshold and allowed finding severities are
   configuration, changed through change control, with override rates monitored.
4. **Broaden scope gradually** — more segments, then automated REFER routing; keep REJECT and any
   adverse action human-owned.
5. **Guardrails stay outside the model** — policy gate, immutable outcomes, audit chain, sampling-based
   QA of auto-decisions, and a kill switch back to `HUMAN_APPROVAL_REQUIRED`.

## AI tools used

Built with Claude Code (AI pair-programming) during the timed session, as permitted by the brief.
