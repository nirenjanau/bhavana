import { Router, Request, Response, NextFunction } from "express";
import { createHash, randomBytes } from "crypto";
import { google } from "googleapis";
import { CodeChallengeMethod } from "google-auth-library";
import { requireAdmin } from "../middleware/auth";
import { query, queryOne } from "../db/client";
import {
  decryptSecret,
  encryptSecret,
  isTokenEncryptionConfigured,
} from "../utils/tokenCrypto";

const PROVIDER = "google_drive";
const SINGLETON_KEY = "primary";
const STATE_TTL_MINUTES = 10;

// Exact scopes requested for Bhavana Studio's separate 5 TB Google One account.
const OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
];

interface DriveConnectionRow {
  singleton_key: string;
  status: "connected" | "disconnected" | "error";
  google_email: string | null;
  google_display_name: string | null;
  google_photo_url: string | null;
  scopes: string | null;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_expiry_date: string | null;
  quota_limit_bytes: string | null;
  quota_usage_bytes: string | null;
  quota_usage_in_drive_bytes: string | null;
  quota_usage_in_trash_bytes: string | null;
  last_error: string | null;
  connected_at: string | null;
  last_verified_at: string | null;
  disconnected_at: string | null;
  updated_at: string;
}

function getOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || "";
  const encryptionReady = isTokenEncryptionConfigured();

  const missing: string[] = [];
  if (!clientId) missing.push("GOOGLE_CLIENT_ID");
  if (!clientSecret) missing.push("GOOGLE_CLIENT_SECRET");
  if (!redirectUri) missing.push("GOOGLE_REDIRECT_URI");
  if (!encryptionReady) missing.push("GOOGLE_DRIVE_TOKEN_SECRET");

  return {
    configured: missing.length === 0,
    missing,
    clientId,
    clientSecret,
    redirectUri,
  };
}

function createOAuthClient() {
  const config = getOAuthConfig();
  if (!config.configured) {
    throw Object.assign(
      new Error("Google Drive OAuth is not fully configured on the API server."),
      { missing_env: config.missing, statusCode: 503 }
    );
  }
  return new google.auth.OAuth2(
    config.clientId,
    config.clientSecret,
    config.redirectUri
  );
}

function getDashboardBaseUrl(): string {
  const raw =
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_DASHBOARD_URL?.trim() ||
    "http://localhost:3001";
  return raw.replace(/\/+$/, "");
}

function computeAvailableBytes(
  limitStr: string | null,
  usageStr: string | null
): string | null {
  if (!limitStr) return null;
  try {
    const limit = BigInt(limitStr);
    const usage = usageStr ? BigInt(usageStr) : 0n;
    const avail = limit > usage ? limit - usage : 0n;
    return avail.toString();
  } catch {
    return null;
  }
}

function sanitizeConnection(row: DriveConnectionRow | null) {
  const config = getOAuthConfig();
  const limitBytes = row?.quota_limit_bytes ?? null;
  const usageBytes = row?.quota_usage_bytes ?? null;
  const availableBytes = computeAvailableBytes(limitBytes, usageBytes);

  return {
    configured: config.configured,
    missing_env: config.missing,
    redirect_uri: config.redirectUri || null,
    requested_scopes: OAUTH_SCOPES,
    connection: row
      ? {
          status: row.status,
          connected: row.status === "connected" && Boolean(row.refresh_token_encrypted),
          has_refresh_token: Boolean(row.refresh_token_encrypted),
          google_email: row.google_email,
          google_display_name: row.google_display_name,
          google_photo_url: row.google_photo_url,
          scopes: row.scopes ? row.scopes.split(/\s+/).filter(Boolean) : [],
          total_storage_bytes: limitBytes,
          used_storage_bytes: usageBytes,
          available_storage_bytes: availableBytes,
          storage_quota: {
            limit_bytes: limitBytes,
            usage_bytes: usageBytes,
            usage_in_drive_bytes: row.quota_usage_in_drive_bytes,
            usage_in_trash_bytes: row.quota_usage_in_trash_bytes,
            available_bytes: availableBytes,
          },
          last_error: row.last_error,
          connected_at: row.connected_at,
          last_verified_at: row.last_verified_at,
          disconnected_at: row.disconnected_at,
          updated_at: row.updated_at,
        }
      : {
          status: "disconnected" as const,
          connected: false,
          has_refresh_token: false,
          google_email: null,
          google_display_name: null,
          google_photo_url: null,
          scopes: [] as string[],
          total_storage_bytes: null,
          used_storage_bytes: null,
          available_storage_bytes: null,
          storage_quota: {
            limit_bytes: null,
            usage_bytes: null,
            usage_in_drive_bytes: null,
            usage_in_trash_bytes: null,
            available_bytes: null,
          },
          last_error: null,
          connected_at: null,
          last_verified_at: null,
          disconnected_at: null,
          updated_at: null,
        },
  };
}

function base64Url(buf: Buffer): string {
  return buf.toString("base64url");
}

function createPkcePair() {
  const codeVerifier = base64Url(randomBytes(32));
  const codeChallenge = base64Url(
    createHash("sha256").update(codeVerifier, "ascii").digest()
  );
  return { codeVerifier, codeChallenge };
}

function redirectWithStatus(
  res: Response,
  baseUrl: string,
  params: Record<string, string>
) {
  const url = new URL(`${baseUrl}/admin`);
  url.searchParams.set("tab", "storage");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return res.redirect(302, url.toString());
}

const router = Router();

// ─── GET /api/admin/drive/auth ───────────────────────────────────────────────
// Admin-only: generates an official Google OAuth 2.0 URL with offline access,
// forced account selection & consent, PKCE S256, and single-use DB state.
router.get("/auth", requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const config = getOAuthConfig();
    if (!config.configured) {
      return res.status(503).json({
        error: "Google Drive OAuth is not configured on the API server yet.",
        missing_env: config.missing,
      });
    }

    await query("DELETE FROM oauth_states WHERE expires_at <= NOW()");

    const state = base64Url(randomBytes(32));
    const { codeVerifier, codeChallenge } = createPkcePair();
    const redirectAfter = getDashboardBaseUrl();

    await query(
      `INSERT INTO oauth_states (state, provider, admin_user_id, code_verifier, redirect_after, expires_at)
       VALUES ($1, $2, $3, $4, $5, NOW() + make_interval(mins => $6))`,
      [state, PROVIDER, req.user!.userId, codeVerifier, redirectAfter, STATE_TTL_MINUTES]
    );

    const oauth2Client = createOAuthClient();
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: "offline",
      prompt: "consent select_account",
      include_granted_scopes: false,
      scope: OAUTH_SCOPES,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    });

    return res.json({ authUrl });
  } catch (err) {
    return next(err);
  }
});

// ─── GET /api/admin/drive/callback ───────────────────────────────────────────
// Public OAuth browser redirect target from Google; strictly validated by
// consuming a single-use, expiring DB-backed `state` bound to the initiating admin.
router.get("/callback", async (req: Request, res: Response) => {
  const fallbackBase = getDashboardBaseUrl();
  const stateParam = typeof req.query.state === "string" ? req.query.state : "";
  const codeParam = typeof req.query.code === "string" ? req.query.code : "";
  const googleError = typeof req.query.error === "string" ? req.query.error : "";

  if (!stateParam) {
    return redirectWithStatus(res, fallbackBase, {
      drive_error: "Missing OAuth state parameter. Please try connecting again.",
    });
  }

  const stateRow = await queryOne<{
    admin_user_id: string;
    code_verifier: string;
    redirect_after: string;
  }>(
    `DELETE FROM oauth_states
     WHERE state = $1 AND provider = $2 AND expires_at > NOW()
     RETURNING admin_user_id, code_verifier, redirect_after`,
    [stateParam, PROVIDER]
  ).catch(() => null);

  if (!stateRow) {
    return redirectWithStatus(res, fallbackBase, {
      drive_error: "Invalid or expired authorization session. Please click Connect Google Drive again.",
    });
  }

  const targetBase = stateRow.redirect_after || fallbackBase;

  if (googleError) {
    const msg =
      googleError === "access_denied"
        ? "Authorization was cancelled. No Google account was connected."
        : `Google authorization error: ${googleError}`;
    return redirectWithStatus(res, targetBase, { drive_error: msg });
  }

  if (!codeParam) {
    return redirectWithStatus(res, targetBase, {
      drive_error: "Google did not return an authorization code. Please try again.",
    });
  }

  try {
    const oauth2Client = createOAuthClient();
    const { tokens } = await oauth2Client.getToken({
      code: codeParam,
      codeVerifier: stateRow.code_verifier,
    });

    if (!tokens.access_token) {
      throw new Error("Google did not return an access token.");
    }
    if (!tokens.refresh_token) {
      throw new Error(
        "Google did not return a refresh token. Please try Reconnect and approve consent."
      );
    }

    oauth2Client.setCredentials(tokens);

    // Read-only identity & storage quota check — NO files created or modified.
    const drive = google.drive({ version: "v3", auth: oauth2Client });
    const aboutRes = await drive.about.get({ fields: "user, storageQuota" });
    const user = aboutRes.data.user;
    const quota = aboutRes.data.storageQuota;
    const email = user?.emailAddress ?? null;

    if (!email) {
      throw new Error("Could not retrieve the authorized Google account email address.");
    }

    const encryptedAccessToken = encryptSecret(tokens.access_token);
    const encryptedRefreshToken = encryptSecret(tokens.refresh_token);
    const expiryDate = tokens.expiry_date
      ? new Date(tokens.expiry_date).toISOString()
      : null;

    await query(
      `INSERT INTO drive_connections (
         singleton_key, status, google_email, google_display_name, google_photo_url,
         scopes, access_token_encrypted, refresh_token_encrypted, token_expiry_date,
         quota_limit_bytes, quota_usage_bytes, quota_usage_in_drive_bytes, quota_usage_in_trash_bytes,
         last_error, connected_by, connected_at, last_verified_at, disconnected_at, updated_at
       ) VALUES (
         $1, 'connected', $2, $3, $4,
         $5, $6, $7, $8,
         $9, $10, $11, $12,
         NULL, $13, NOW(), NOW(), NULL, NOW()
       )
       ON CONFLICT (singleton_key) DO UPDATE SET
         status                     = 'connected',
         google_email               = EXCLUDED.google_email,
         google_display_name        = EXCLUDED.google_display_name,
         google_photo_url           = EXCLUDED.google_photo_url,
         scopes                     = EXCLUDED.scopes,
         access_token_encrypted     = EXCLUDED.access_token_encrypted,
         refresh_token_encrypted    = EXCLUDED.refresh_token_encrypted,
         token_expiry_date          = EXCLUDED.token_expiry_date,
         quota_limit_bytes          = EXCLUDED.quota_limit_bytes,
         quota_usage_bytes          = EXCLUDED.quota_usage_bytes,
         quota_usage_in_drive_bytes = EXCLUDED.quota_usage_in_drive_bytes,
         quota_usage_in_trash_bytes = EXCLUDED.quota_usage_in_trash_bytes,
         last_error                 = NULL,
         connected_by               = EXCLUDED.connected_by,
         connected_at               = NOW(),
         last_verified_at           = NOW(),
         disconnected_at            = NULL,
         updated_at                 = NOW()`,
      [
        SINGLETON_KEY,
        email,
        user?.displayName ?? null,
        user?.photoLink ?? null,
        tokens.scope ?? OAUTH_SCOPES.join(" "),
        encryptedAccessToken,
        encryptedRefreshToken,
        expiryDate,
        quota?.limit ?? null,
        quota?.usage ?? null,
        quota?.usageInDrive ?? null,
        quota?.usageInDriveTrash ?? null,
        stateRow.admin_user_id,
      ]
    );

    return redirectWithStatus(res, targetBase, {
      drive_status: "connected",
      drive_email: email,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to complete Google Drive authorization";
    console.error("Google Drive OAuth callback error:", message);
    return redirectWithStatus(res, targetBase, { drive_error: message.slice(0, 240) });
  }
});

// ─── GET /api/admin/drive/status ─────────────────────────────────────────────
// Admin-only: when connected, calls drive.about.get({ fields: 'user, storageQuota' })
// (refreshing access_token automatically via refresh_token when needed) and returns
// email, total, used, available storage, and status. Never exposes OAuth tokens.
router.get("/status", requireAdmin, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const config = getOAuthConfig();
    const row = await queryOne<DriveConnectionRow>(
      "SELECT * FROM drive_connections WHERE singleton_key = $1",
      [SINGLETON_KEY]
    );

    if (!row || row.status === "disconnected" || !row.refresh_token_encrypted || !config.configured) {
      return res.json(sanitizeConnection(row));
    }

    try {
      const oauth2Client = createOAuthClient();
      const refreshToken = decryptSecret(row.refresh_token_encrypted);
      const accessToken = row.access_token_encrypted
        ? decryptSecret(row.access_token_encrypted)
        : undefined;
      const expiryMs = row.token_expiry_date
        ? new Date(row.token_expiry_date).getTime()
        : undefined;

      oauth2Client.setCredentials({
        refresh_token: refreshToken,
        access_token: accessToken,
        expiry_date: expiryMs,
      });

      // Persist rotated/refreshed tokens encrypted at rest.
      oauth2Client.on("tokens", (newTokens) => {
        const updates: string[] = ["updated_at = NOW()"];
        const values: unknown[] = [SINGLETON_KEY];
        let idx = 2;
        if (newTokens.access_token) {
          updates.push(`access_token_encrypted = $${idx++}`);
          values.push(encryptSecret(newTokens.access_token));
        }
        if (newTokens.refresh_token) {
          updates.push(`refresh_token_encrypted = $${idx++}`);
          values.push(encryptSecret(newTokens.refresh_token));
        }
        if (newTokens.expiry_date) {
          updates.push(`token_expiry_date = $${idx++}`);
          values.push(new Date(newTokens.expiry_date).toISOString());
        }
        if (values.length > 1) {
          void query(
            `UPDATE drive_connections SET ${updates.join(", ")} WHERE singleton_key = $1`,
            values
          ).catch((e) => console.error("Failed to persist refreshed Drive token:", e));
        }
      });

      const drive = google.drive({ version: "v3", auth: oauth2Client });
      const aboutRes = await drive.about.get({ fields: "user, storageQuota" });
      const user = aboutRes.data.user;
      const quota = aboutRes.data.storageQuota;

      const [updated] = await query<DriveConnectionRow>(
        `UPDATE drive_connections
         SET status                     = 'connected',
             google_email               = COALESCE($2, google_email),
             google_display_name        = COALESCE($3, google_display_name),
             google_photo_url           = COALESCE($4, google_photo_url),
             quota_limit_bytes          = $5,
             quota_usage_bytes          = $6,
             quota_usage_in_drive_bytes = $7,
             quota_usage_in_trash_bytes = $8,
             last_error                 = NULL,
             last_verified_at           = NOW(),
             updated_at                 = NOW()
         WHERE singleton_key = $1
         RETURNING *`,
        [
          SINGLETON_KEY,
          user?.emailAddress ?? null,
          user?.displayName ?? null,
          user?.photoLink ?? null,
          quota?.limit ?? null,
          quota?.usage ?? null,
          quota?.usageInDrive ?? null,
          quota?.usageInDriveTrash ?? null,
        ]
      );

      return res.json(sanitizeConnection(updated));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to verify Google Drive connection";
      const friendly = /invalid_grant/i.test(message)
        ? "Google Drive authorization expired or was revoked. Please click Reconnect."
        : message;

      const [errored] = await query<DriveConnectionRow>(
        `UPDATE drive_connections
         SET status = 'error', last_error = $2, updated_at = NOW()
         WHERE singleton_key = $1
         RETURNING *`,
        [SINGLETON_KEY, friendly.slice(0, 300)]
      );

      return res.json({
        ...sanitizeConnection(errored),
        error: friendly,
      });
    }
  } catch (err) {
    return next(err);
  }
});

// ─── POST /api/admin/drive/disconnect ────────────────────────────────────────
// Admin-only: revokes stored tokens best-effort and clears/deactivates the
// drive_connections record so admin can disconnect or reconnect anytime.
router.post("/disconnect", requireAdmin, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const row = await queryOne<DriveConnectionRow>(
      "SELECT * FROM drive_connections WHERE singleton_key = $1",
      [SINGLETON_KEY]
    );

    const config = getOAuthConfig();
    if (config.configured && row?.refresh_token_encrypted) {
      try {
        const oauth2Client = createOAuthClient();
        const refreshToken = decryptSecret(row.refresh_token_encrypted);
        await oauth2Client.revokeToken(refreshToken);
      } catch (err) {
        console.warn(
          "Best-effort Google token revocation failed:",
          err instanceof Error ? err.message : "unknown error"
        );
      }
    }

    const [updated] = await query<DriveConnectionRow>(
      `INSERT INTO drive_connections (
         singleton_key, status, google_email, google_display_name, google_photo_url,
         scopes, access_token_encrypted, refresh_token_encrypted, token_expiry_date,
         quota_limit_bytes, quota_usage_bytes, quota_usage_in_drive_bytes, quota_usage_in_trash_bytes,
         last_error, disconnected_at, updated_at
       ) VALUES (
         $1, 'disconnected', NULL, NULL, NULL, NULL, NULL, NULL, NULL,
         NULL, NULL, NULL, NULL, NULL, NOW(), NOW()
       )
       ON CONFLICT (singleton_key) DO UPDATE SET
         status                     = 'disconnected',
         google_email               = NULL,
         google_display_name        = NULL,
         google_photo_url           = NULL,
         scopes                     = NULL,
         access_token_encrypted     = NULL,
         refresh_token_encrypted    = NULL,
         token_expiry_date          = NULL,
         quota_limit_bytes          = NULL,
         quota_usage_bytes          = NULL,
         quota_usage_in_drive_bytes = NULL,
         quota_usage_in_trash_bytes = NULL,
         last_error                 = NULL,
         disconnected_at            = NOW(),
         updated_at                 = NOW()
       RETURNING *`,
      [SINGLETON_KEY]
    );

    return res.json(sanitizeConnection(updated));
  } catch (err) {
    return next(err);
  }
});

export default router;
