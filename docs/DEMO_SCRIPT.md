# Demo and recording script

The brief asks for the candidate's own screen recording of the session. These are talking points for
recording (a) the engineering plan and (b) the project execution walkthrough. Speak to the decisions
you made yourself, and say which AI tools you used (Claude Code).

## Recording 1 — Engineering plan (≈5 min)

1. Open `docs/IMPLEMENTATION_PLAN.md`: goal, P0/P1/P2 scope, why the timebox drove these priorities.
2. Architecture diagram: monorepo with shared zod contracts; ports and adapters (repository, LLM).
3. Agents table: goal / input / output for each of the four agents.
4. Orchestration: parallel stage 1, controlled hand-off, retries, timeouts, run budget, fail-safe REFER.
5. Autonomy modes and the policy gate: why the gate is plain code and REJECT is never automated.
6. Data model: append-only outcomes and hash-chained trace.
7. Self-review table at the end of the plan: what was found and changed before coding.

## Recording 2 — Project execution (≈8–10 min)

1. `npm test` (20 passing) and `npm run typecheck`.
2. Start: `docker compose up -d db`, `npm run db:seed`, `npm run dev`; open http://localhost:5173.
3. Dashboard: seeded synthetic cases, status tiles.
4. **Clean retail customer**, mode `EXCEPTION_ONLY` → watch the live pipeline → APPROVE auto-finalised
   by SYSTEM. Show the trace and click *Verify audit chain*.
5. **Sanctions hit**, `EXCEPTION_ONLY` → REJECT recommended but policy gate routes it to a human.
   Record a human REJECT.
6. **Identity mismatch**, `HUMAN_APPROVAL_REQUIRED` → REFER; show the failed identity checks.
   Try to APPROVE without notes (blocked), then with notes (override recorded, AI vs final shown).
7. Fault injection: Risk Indicator `TRANSIENT` → retry visible in the trace; `PERMANENT` → agent
   failed, recommendation REFER with `R2_INCOMPLETE_AGENT_OUTPUT`.
8. New case: load a template, edit a field, submit; show a validation error with an invalid upload.
9. Code tour: `shared/src/index.ts` (contracts), `server/src/agents/*`, `supervisor.ts`, `policy.ts`,
   `schema.sql` triggers, tests.
10. Close with README sections: limitations, security, productionisation, safe autonomy roadmap.
