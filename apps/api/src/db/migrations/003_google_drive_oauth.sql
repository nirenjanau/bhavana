-- =============================================================================
-- 003 · Admin Google Drive OAuth Connection & Ephemeral OAuth State
-- =============================================================================
-- Idempotent: safe to re-run. Both access_token and refresh_token are stored
-- encrypted with AES-256-GCM; plaintext tokens are never persisted.
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS oauth_states (
  state          TEXT PRIMARY KEY,
  provider       TEXT NOT NULL,
  admin_user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_verifier  TEXT NOT NULL,
  redirect_after TEXT NOT NULL,
  expires_at     TIMESTAMPTZ NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires
  ON oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS drive_connections (
  singleton_key              TEXT PRIMARY KEY DEFAULT 'primary',
  status                     TEXT NOT NULL DEFAULT 'disconnected'
                             CHECK (status IN ('connected', 'disconnected', 'error')),
  google_email               TEXT,
  google_display_name        TEXT,
  google_photo_url           TEXT,
  scopes                     TEXT,
  access_token_encrypted     TEXT,
  refresh_token_encrypted    TEXT,
  token_expiry_date          TIMESTAMPTZ,
  quota_limit_bytes          BIGINT,
  quota_usage_bytes          BIGINT,
  quota_usage_in_drive_bytes BIGINT,
  quota_usage_in_trash_bytes BIGINT,
  last_error                 TEXT,
  connected_by               UUID REFERENCES users(id) ON DELETE SET NULL,
  connected_at               TIMESTAMPTZ,
  last_verified_at           TIMESTAMPTZ,
  disconnected_at            TIMESTAMPTZ,
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
