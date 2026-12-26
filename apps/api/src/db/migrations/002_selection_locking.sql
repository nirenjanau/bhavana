-- =============================================================================
-- 002 · Album Selection Locking, Timestamps & Admin Review Tracking
-- =============================================================================
-- Idempotent: safe to re-run. Each statement guards with IF NOT EXISTS.
-- -----------------------------------------------------------------------------

-- Track per-client selection lock status and modification/review timestamps.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS selections_locked         BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS selections_locked_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS selections_locked_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_selection_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS selections_reviewed_at    TIMESTAMPTZ;

-- Track the exact timestamp when each photo was selected for the album.
ALTER TABLE photo_interactions
  ADD COLUMN IF NOT EXISTS selected_at TIMESTAMPTZ;

-- Backfill selected_at for already-selected photos.
UPDATE photo_interactions
SET selected_at = updated_at
WHERE is_selected = true AND selected_at IS NULL;

-- Backfill last_selection_updated_at for clients with existing selections.
UPDATE users u
SET last_selection_updated_at = sub.last_updated
FROM (
  SELECT client_id, MAX(updated_at) AS last_updated
  FROM photo_interactions
  WHERE is_selected = true
  GROUP BY client_id
) sub
WHERE u.id = sub.client_id
  AND u.last_selection_updated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_pi_client_selected_at
  ON photo_interactions(client_id, selected_at DESC)
  WHERE is_selected = true;
