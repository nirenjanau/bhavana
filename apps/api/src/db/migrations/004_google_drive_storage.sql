-- =============================================================================
-- 004 · Google Drive Storage Adapter: Client Folders & Photo Drive Metadata
-- =============================================================================
-- Non-destructive & idempotent: keeps all existing users, albums, photos
-- (including local-demo rows), client_photo_access, and photo_interactions
-- completely intact.
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS client_drive_folders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category        TEXT NOT NULL
                  CHECK (category IN (
                    'root',
                    'Traditional',
                    'Candid',
                    'Camera 1',
                    'Camera 2',
                    'Drone',
                    'Selected Photos',
                    'Other'
                  )),
  drive_folder_id TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (client_id, category)
);

CREATE INDEX IF NOT EXISTS idx_cdf_client_id
  ON client_drive_folders(client_id);

ALTER TABLE photos
  ADD COLUMN IF NOT EXISTS storage_provider        TEXT NOT NULL DEFAULT 'local-demo',
  ADD COLUMN IF NOT EXISTS drive_file_id           TEXT,
  ADD COLUMN IF NOT EXISTS drive_folder_id         TEXT,
  ADD COLUMN IF NOT EXISTS drive_category          TEXT,
  ADD COLUMN IF NOT EXISTS drive_preview_file_id   TEXT,
  ADD COLUMN IF NOT EXISTS drive_thumbnail_file_id TEXT;

CREATE INDEX IF NOT EXISTS idx_photos_drive_file_id
  ON photos(drive_file_id)
  WHERE drive_file_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_photos_storage_provider
  ON photos(storage_provider);

ALTER TABLE albums
  ADD COLUMN IF NOT EXISTS drive_folder_id TEXT;
