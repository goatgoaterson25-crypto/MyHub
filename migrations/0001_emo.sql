CREATE TABLE IF NOT EXISTS emo_runs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  task TEXT NOT NULL CHECK (length(task) >= 8),
  target TEXT NOT NULL,
  risk TEXT NOT NULL CHECK (risk IN ('R0','R1','R2','R3')),
  criteria JSONB NOT NULL CHECK (
    jsonb_typeof(criteria) = 'array'
    AND jsonb_array_length(criteria) > 0
  ),
  budgets JSONB NOT NULL CHECK (jsonb_typeof(budgets) = 'object'),
  status TEXT NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','queued','running','paused','completed','failed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, owner_id)
);

CREATE INDEX IF NOT EXISTS emo_runs_owner_created_idx
  ON emo_runs (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS emo_events (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(payload) = 'object'),
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, owner_id)
    REFERENCES emo_runs (id, owner_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS emo_events_idempotency_idx
  ON emo_events (owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS emo_events_run_created_idx
  ON emo_events (run_id, created_at ASC);

CREATE OR REPLACE FUNCTION emo_reject_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'emo event history is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS emo_events_immutable ON emo_events;

CREATE TRIGGER emo_events_immutable
  BEFORE UPDATE OR DELETE ON emo_events
  FOR EACH ROW EXECUTE FUNCTION emo_reject_event_mutation();
