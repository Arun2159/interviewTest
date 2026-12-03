# Architecture

## Components

| Component | Location | Responsibility |
|---|---|---|
| Typed contracts | `shared/src/index.ts` | zod schemas + TS types for case data, every agent's output, runs, trace, API requests |
| Agents | `server/src/agents/*` | One responsibility each; `Agent<I,O>` = goal + input schema + output schema + `run()` |
| Supervisor | `server/src/orchestrator/supervisor.ts` | Workflow state, stage scheduling, hand-offs, timeouts, retries, budget, fail-safe |
| Policy gate | `server/src/orchestrator/policy.ts` | Deterministic decision: auto-finalise vs human |
| Audit log | `server/src/orchestrator/auditLog.ts`, `server/src/audit/hashChain.ts` | Serialised, hash-chained trace events + live event bus |
| Repository | `server/src/repositories/*` | Persistence port; Postgres adapter and in-memory adapter |
| HTTP | `server/src/http/app.ts` | REST + SSE, validation, auth, rate limiting, error shape |
| LLM port | `server/src/llm/provider.ts` | Narrative drafting; mock provider by default |
| Web | `web/src` | Case creation, live pipeline, findings, policy, decision, trace |

## Run sequence

```mermaid
sequenceDiagram
  participant UI
  participant API
  participant S as Supervisor
  participant D as DocumentCompleteness
  participant I as IdentityConsistency
  participant R as RiskIndicator
  participant Rec as Recommendation
  participant P as PolicyGate
  participant DB
  UI->>API: POST /cases/:id/runs {autonomyMode}
  API->>S: startRun (202)
  UI->>API: GET /runs/:id/stream (SSE)
  par Stage 1
    S->>D: validated input
    S->>I: validated input
    S->>R: validated input
  end
  D-->>S: output (zod-validated)
  I-->>S: output (zod-validated)
  R-->>S: output (zod-validated)
  S->>Rec: HANDOFF {documents, identity, risk | null}
  Rec-->>S: RecommendationOutput
  S->>P: evaluate(mode, recommendation, executions, findings)
  alt autoFinalise
    S->>DB: insert case_outcome (SYSTEM)
  else
    S->>DB: run = AWAITING_HUMAN
    UI->>API: POST /runs/:id/decision
    API->>DB: insert case_outcome (HUMAN)
  end
  S-->>UI: trace events + run snapshots (SSE)
```

## State machines

Run: `PENDING → RUNNING → AWAITING_HUMAN → COMPLETED`, `RUNNING → COMPLETED` (auto-finalised),
`RUNNING → FAILED` (infrastructure error; no outcome recorded).

Agent execution: `PENDING → RUNNING → (retry → RUNNING)* → SUCCEEDED | FAILED`.

Case: `NEW → IN_REVIEW → AWAITING_HUMAN → DECIDED` (back to `NEW` if a run fails).

## Failure handling matrix

| Failure | Handling | Result |
|---|---|---|
| Agent throws once | retry with backoff (`AGENT_RETRY` event) | normal result |
| Agent keeps failing / times out | `AGENT_FAILED`, output `null` | Recommendation REFERs (`R2_INCOMPLETE_AGENT_OUTPUT`) |
| Agent returns malformed output | schema validation error = failure | as above |
| Recommendation agent fails | supervisor fail-safe | REFER (`SUPERVISOR_FAILSAFE_REFER`) |
| Run budget exceeded | remaining attempts skipped | REFER, human review |
| Database/infra error | run `FAILED`, case back to `NEW` | no decision; can re-run |
| Second run requested while active | partial unique index | HTTP 409 |
| Second decision on a run | unique `run_id` on outcomes | HTTP 409 |

## Data model

See `server/src/db/schema.sql`. `trace_events` and `case_outcomes` are append-only (trigger).
Each trace event stores `prev_hash` and `hash = SHA256(prev_hash || canonical_json(event))`;
canonical JSON sorts keys so the chain survives JSONB key re-ordering.

## Extensibility

* New agent: implement `Agent<I,O>` with its schemas, add it to a stage in the supervisor, and add its
  output to `RecommendationInput`.
* New LLM: implement `LlmProvider` (e.g. Anthropic/OpenAI); decisions remain rule-based.
* New storage: implement `Repository`.
