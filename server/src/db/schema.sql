-- Multi-Agent Onboarding Case Reviewer — schema (idempotent)
CREATE TABLE IF NOT EXISTS cases (
  id          uuid PRIMARY KEY,
  reference   text NOT NULL UNIQUE,
  status      text NOT NULL CHECK (status IN ('NEW','IN_REVIEW','AWAITING_HUMAN','DECIDED')),
  data        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cases_created_at ON cases (created_at DESC);

CREATE SEQUENCE IF NOT EXISTS case_reference_seq;

CREATE TABLE IF NOT EXISTS review_runs (
  id              uuid PRIMARY KEY,
  case_id         uuid NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
  autonomy_mode   text NOT NULL CHECK (autonomy_mode IN ('HUMAN_APPROVAL_REQUIRED','EXCEPTION_ONLY')),
  status          text NOT NULL CHECK (status IN ('PENDING','RUNNING','AWAITING_HUMAN','COMPLETED','FAILED')),
  recommendation  jsonb,
  policy          jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  completed_at    timestamptz
);
CREATE INDEX IF NOT EXISTS idx_runs_case ON review_runs (case_id, created_at DESC);
-- At most one active run per case (enforced by the database, not just the API).
CREATE UNIQUE INDEX IF NOT EXISTS uq_runs_one_active_per_case
  ON review_runs (case_id) WHERE status IN ('PENDING','RUNNING','AWAITING_HUMAN');

CREATE TABLE IF NOT EXISTS agent_executions (
  id           uuid PRIMARY KEY,
  run_id       uuid NOT NULL REFERENCES review_runs(id) ON DELETE RESTRICT,
  agent        text NOT NULL,
  status       text NOT NULL CHECK (status IN ('PENDING','RUNNING','SUCCEEDED','FAILED')),
  attempts     int  NOT NULL DEFAULT 0,
  output       jsonb,
  error        text,
  started_at   timestamptz,
  finished_at  timestamptz,
  duration_ms  int,
  UNIQUE (run_id, agent)
);

CREATE TABLE IF NOT EXISTS trace_events (
  id          uuid PRIMARY KEY,
  run_id      uuid NOT NULL REFERENCES review_runs(id) ON DELETE RESTRICT,
  seq         int  NOT NULL,
  type        text NOT NULL,
  agent       text,
  message     text NOT NULL,
  data        jsonb,
  prev_hash   char(64) NOT NULL,
  hash        char(64) NOT NULL,
  created_at  timestamptz NOT NULL,
  UNIQUE (run_id, seq)
);

CREATE TABLE IF NOT EXISTS case_outcomes (
  id           uuid PRIMARY KEY,
  run_id       uuid NOT NULL UNIQUE REFERENCES review_runs(id) ON DELETE RESTRICT,
  decision     text NOT NULL CHECK (decision IN ('APPROVE','REJECT')),
  decided_by   text NOT NULL CHECK (decided_by IN ('SYSTEM','HUMAN')),
  reviewer     text,
  notes        text,
  ai_decision  text NOT NULL CHECK (ai_decision IN ('APPROVE','REJECT','REFER')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Audit trail and final outcomes are append-only.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_trace_events_immutable ON trace_events;
CREATE TRIGGER trg_trace_events_immutable BEFORE UPDATE OR DELETE ON trace_events
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DROP TRIGGER IF EXISTS trg_case_outcomes_immutable ON case_outcomes;
CREATE TRIGGER trg_case_outcomes_immutable BEFORE UPDATE OR DELETE ON case_outcomes
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
