import bcrypt from "bcryptjs";
import { query, queryOne } from "./client";

const ADMIN_ID = "00000000-0000-0000-0000-000000000001";

/**
 * Ensures the columns and index from migration 002_selection_locking.sql exist
 * on startup so production deployments that run `node dist/index.js` without a
 * separate migrate step do not fail with missing-column errors.
 */
export async function ensureSelectionSchema(): Promise<void> {
  await query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS selections_locked         BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS selections_locked_at      TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS selections_locked_by      UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS last_selection_updated_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS selections_reviewed_at    TIMESTAMPTZ
  `);

  await query(`
    ALTER TABLE photo_interactions
      ADD COLUMN IF NOT EXISTS selected_at TIMESTAMPTZ
  `);

  await query(`
    UPDATE photo_interactions
    SET selected_at = updated_at
    WHERE is_selected = true AND selected_at IS NULL
  `);

  await query(`
    UPDATE users u
    SET last_selection_updated_at = sub.last_updated
    FROM (
      SELECT client_id, MAX(updated_at) AS last_updated
      FROM photo_interactions
      WHERE is_selected = true
      GROUP BY client_id
    ) sub
    WHERE u.id = sub.client_id
      AND u.last_selection_updated_at IS NULL
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS idx_pi_client_selected_at
      ON photo_interactions(client_id, selected_at DESC)
      WHERE is_selected = true
  `);

  console.log("✓ Selection schema ready");
}

/**
 * Ensures the admin account exists and its password matches ADMIN_PASSWORD.
 * Only rewrites the hash when verification fails, so manual DB edits are preserved
 * until the env password changes.
 */
export async function ensureAdminUser(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? "admin@bhavanastudio.com").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD ?? "Admin@12345";

  const existing = await queryOne<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE email = $1",
    [email]
  );

  if (existing && (await bcrypt.compare(password, existing.password_hash))) {
    return;
  }

  const password_hash = await bcrypt.hash(password, 12);

  if (existing) {
    await queryOne(
      "UPDATE users SET password_hash = $1, is_active = true WHERE email = $2 RETURNING id",
      [password_hash, email]
    );
    console.log(`✓ Admin password synced for ${email}`);
    return;
  }

  await queryOne(
    `INSERT INTO users (id, email, name, password_hash, role, is_active)
     VALUES ($1, $2, 'Bhavana Admin', $3, 'admin', true)
     ON CONFLICT (email) DO UPDATE SET
       password_hash = EXCLUDED.password_hash,
       is_active = true
     RETURNING id`,
    [ADMIN_ID, email, password_hash]
  );
  console.log(`✓ Admin account ready (${email})`);
}
