-- Notification Preferences Service — schema.
--
-- The service is a read-mostly source of truth for "may we send notification X
-- to user U on channel C". Four tables, one per concept the decision engine
-- needs; the engine itself is pure code (src/domain), these tables just feed it.

-- Default preferences applied to every user who has not overridden them.
-- A "new user" needs no row anywhere — absence of an override means defaults
-- apply, so there is no create-user step.
CREATE TABLE IF NOT EXISTS notification_defaults (
  notification_type TEXT    NOT NULL,
  channel           TEXT    NOT NULL,
  enabled           BOOLEAN NOT NULL,
  PRIMARY KEY (notification_type, channel)
);

-- Per-user overrides. Declarative state (enabled = true/false), so applying the
-- same change twice is a no-op — that is the idempotency guarantee (UPSERT).
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id           TEXT        NOT NULL,
  notification_type TEXT        NOT NULL,
  channel           TEXT        NOT NULL,
  enabled           BOOLEAN     NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, notification_type, channel)
);

-- One quiet-hours window per user, stored as minutes-from-midnight in the
-- user's own timezone. start_minute > end_minute means the window wraps past
-- midnight (e.g. 22:00–08:00 -> start 1320, end 480).
CREATE TABLE IF NOT EXISTS user_quiet_hours (
  user_id      TEXT        PRIMARY KEY,
  start_minute INTEGER     NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute   INTEGER     NOT NULL CHECK (end_minute   BETWEEN 0 AND 1439),
  timezone     TEXT        NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Org-level deny policies. A NULL column is a wildcard (matches any value), so
-- ('marketing_sms', NULL, 'EU') denies marketing_sms on every channel in EU.
-- Only deny policies exist by design: policies restrict, they never grant.
CREATE TABLE IF NOT EXISTS global_policies (
  id                SERIAL PRIMARY KEY,
  notification_type TEXT,
  channel           TEXT,
  region            TEXT,
  effect            TEXT NOT NULL DEFAULT 'deny' CHECK (effect = 'deny')
);

-- Index for the hot lookup in the evaluate() path.
CREATE INDEX IF NOT EXISTS idx_global_policies_lookup
  ON global_policies (notification_type, channel, region);

-- ── Seed: sensible defaults ────────────────────────────────────────────────
INSERT INTO notification_defaults (notification_type, channel, enabled) VALUES
  ('transactional_email', 'email', true),
  ('marketing_email',     'email', false),
  ('transactional_sms',   'sms',   true),
  ('marketing_sms',       'sms',   false),
  ('transactional_push',  'push',  true),
  ('marketing_push',      'push',  true)
ON CONFLICT DO NOTHING;

-- Seed: example org policy — no marketing SMS in the EU.
INSERT INTO global_policies (notification_type, channel, region)
SELECT 'marketing_sms', 'sms', 'EU'
WHERE NOT EXISTS (
  SELECT 1 FROM global_policies
  WHERE notification_type = 'marketing_sms' AND channel = 'sms' AND region = 'EU'
);
