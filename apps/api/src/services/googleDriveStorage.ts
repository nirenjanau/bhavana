import { google, drive_v3 } from "googleapis";
import { query, queryOne } from "../db/client";
import {
  decryptSecret,
  encryptSecret,
  isTokenEncryptionConfigured,
} from "../utils/tokenCrypto";

const SINGLETON_KEY = "primary";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_RESUMABLE_UPLOAD_URL =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,parents";

export const DRIVE_ROOT_NAME = "Bhavana Studio";
export const DRIVE_CLIENTS_FOLDER_NAME = "Clients";

export const DRIVE_CATEGORIES = [
  "Traditional",
  "Candid",
  "Camera 1",
  "Camera 2",
  "Drone",
  "Selected Photos",
  "Other",
] as const;

export const UPLOAD_CATEGORIES = [
  "Traditional",
  "Candid",
  "Camera 1",
  "Camera 2",
  "Drone",
  "Other",
] as const;

export type DriveCategory = (typeof DRIVE_CATEGORIES)[number];
export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];

interface DriveConnectionRow {
  singleton_key: string;
  status: "connected" | "disconnected" | "error";
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_expiry_date: string | null;
}

interface ClientDriveFolderRow {
  category: string;
  drive_folder_id: string;
}

export interface ClientDriveFoldersResult {
  initialized: boolean;
  rootFolderId: string | null;
  folders: Record<string, string>;
}

// Serialize concurrent ensureClientDriveFolders calls per client so parallel
// bulk-upload requests do not race and create duplicate folders in Drive.
const inFlightFolderEnsures = new Map<string, Promise<ClientDriveFoldersResult>>();

function getOAuthClientCredentials() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || "";
  if (!clientId || !clientSecret || !redirectUri || !isTokenEncryptionConfigured()) {
    throw Object.assign(
      new Error("Google Drive OAuth credentials are not fully configured on the API server."),
      { statusCode: 503 }
    );
  }
  return { clientId, clientSecret, redirectUri };
}

/**
 * Returns an authorized Google OAuth2 client + Drive v3 client backed by the
 * AES-256-GCM encrypted tokens stored in `drive_connections`. Automatically
 * re-encrypts and persists refreshed or rotated tokens.
 *
 * Never logs or exposes any tokens or client secrets.
 */
export async function getAuthorizedDriveClient(): Promise<{
  oauth2Client: InstanceType<typeof google.auth.OAuth2>;
  drive: drive_v3.Drive;
}> {
  const { clientId, clientSecret, redirectUri } = getOAuthClientCredentials();
  const row = await queryOne<DriveConnectionRow>(
    `SELECT singleton_key, status, access_token_encrypted, refresh_token_encrypted, token_expiry_date
     FROM drive_connections WHERE singleton_key = $1`,
    [SINGLETON_KEY]
  );

  if (!row || row.status === "disconnected" || !row.refresh_token_encrypted) {
    throw Object.assign(
      new Error("Google Drive is not connected. Connect your 5TB Google account in Admin Panel → Google Drive."),
      { statusCode: 400 }
    );
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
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
      ).catch((e) => console.error("Failed to persist refreshed Drive token:", e instanceof Error ? e.message : "unknown"));
    }
  });

  const drive = google.drive({ version: "v3", auth: oauth2Client });
  return { oauth2Client, drive };
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function sanitizeFolderName(name: string): string {
  return name.replace(/[\\/]+/g, "-").replace(/[\x00-\x1f\x7f]/g, "").trim() || "Client";
}

function formatClientFolderLabel(clientName: string, weddingDate?: string | null): string {
  const safeName = sanitizeFolderName(clientName);
  if (!weddingDate) return safeName;
  const datePart = String(weddingDate).slice(0, 10).trim();
  if (!datePart) return safeName;
  return `${safeName} - ${datePart}`;
}

/**
 * Finds an existing non-trashed folder under parentId (or Drive root) or creates
 * a strictly PRIVATE folder (never adds `anyoneWithLink` or public permissions).
 */
async function findOrCreateFolder(
  drive: drive_v3.Drive,
  name: string,
  parentId?: string
): Promise<string> {
  const safeName = escapeDriveQueryLiteral(name);
  const parentClause = parentId
    ? ` and '${escapeDriveQueryLiteral(parentId)}' in parents`
    : " and 'root' in parents";
  const q = `mimeType = '${FOLDER_MIME}' and name = '${safeName}' and trashed = false${parentClause}`;

  const existing = await drive.files.list({
    q,
    fields: "files(id, name)",
    pageSize: 1,
    spaces: "drive",
  });

  const found = existing.data.files?.[0];
  if (found?.id) return found.id;

  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: FOLDER_MIME,
      parents: parentId ? [parentId] : undefined,
    },
    fields: "id, name",
  });

  if (!created.data.id) {
    throw new Error(`Failed to create Google Drive folder "${name}"`);
  }
  return created.data.id;
}

/**
 * Reads the client's stored Drive folder IDs from PostgreSQL without calling Drive.
 */
export async function getClientDriveFolders(
  clientId: string
): Promise<ClientDriveFoldersResult> {
  const rows = await query<ClientDriveFolderRow>(
    "SELECT category, drive_folder_id FROM client_drive_folders WHERE client_id = $1",
    [clientId]
  );

  const folders: Record<string, string> = {};
  for (const r of rows) {
    folders[r.category] = r.drive_folder_id;
  }

  const allCategoriesPresent = DRIVE_CATEGORIES.every((cat) => Boolean(folders[cat]));
  const initialized = Boolean(folders.root) && allCategoriesPresent;
  return {
    initialized,
    rootFolderId: folders.root ?? null,
    folders,
  };
}

/**
 * Ensures the full private Google Drive folder hierarchy exists for a client:
 *   Bhavana Studio/ → Clients/ → <Client Name - Wedding Date>/ →
 *     Traditional/, Candid/, Camera 1/, Camera 2/, Drone/, Selected Photos/, Other/
 *
 * Stores every folder ID in `client_drive_folders` so future operations rely on
 * folder IDs rather than mutable names. Never grants public permissions.
 */
export async function ensureClientDriveFolders(
  clientId: string,
  clientName: string,
  weddingDate?: string | null
): Promise<ClientDriveFoldersResult> {
  const existingRun = inFlightFolderEnsures.get(clientId);
  if (existingRun) return existingRun;

  const run = (async (): Promise<ClientDriveFoldersResult> => {
    const cached = await getClientDriveFolders(clientId);
    if (cached.initialized) return cached;

    const { drive } = await getAuthorizedDriveClient();

    let clientRootId = cached.folders.root;
    if (!clientRootId) {
      const studioFolderId = await findOrCreateFolder(drive, DRIVE_ROOT_NAME);
      const clientsFolderId = await findOrCreateFolder(
        drive,
        DRIVE_CLIENTS_FOLDER_NAME,
        studioFolderId
      );
      const clientFolderLabel = formatClientFolderLabel(clientName, weddingDate);
      clientRootId = await findOrCreateFolder(drive, clientFolderLabel, clientsFolderId);

      await query(
        `INSERT INTO client_drive_folders (client_id, category, drive_folder_id)
         VALUES ($1, 'root', $2)
         ON CONFLICT (client_id, category)
         DO UPDATE SET drive_folder_id = EXCLUDED.drive_folder_id`,
        [clientId, clientRootId]
      );
      cached.folders.root = clientRootId;
    }

    for (const category of DRIVE_CATEGORIES) {
      if (cached.folders[category]) continue;
      const folderId = await findOrCreateFolder(drive, category, clientRootId);
      await query(
        `INSERT INTO client_drive_folders (client_id, category, drive_folder_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (client_id, category)
         DO UPDATE SET drive_folder_id = EXCLUDED.drive_folder_id`,
        [clientId, category, folderId]
      );
      cached.folders[category] = folderId;
    }

    return {
      initialized: true,
      rootFolderId: clientRootId,
      folders: cached.folders,
    };
  })();

  inFlightFolderEnsures.set(clientId, run);
  try {
    return await run;
  } finally {
    inFlightFolderEnsures.delete(clientId);
  }
}

/**
 * Initiates a Google Drive v3 resumable upload session so the Admin browser can
 * upload bytes directly to Drive with progress tracking and zero OAuth tokens
 * exposed to the frontend.
 */
export async function createResumableUploadSession(
  folderId: string,
  filename: string,
  mimeType: string,
  fileSize: number,
  origin?: string
): Promise<string> {
  const { oauth2Client } = await getAuthorizedDriveClient();
  const tokenResult = await oauth2Client.getAccessToken();
  const accessToken = tokenResult?.token;
  if (!accessToken) {
    throw new Error("Could not obtain a valid Google Drive access token.");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": mimeType,
    "X-Upload-Content-Length": String(fileSize),
  };

  // Passing the frontend Origin allows Google Drive to return the proper CORS
  // headers on the resumable upload session URL for direct browser PUT uploads.
  if (origin && /^https?:\/\//i.test(origin)) {
    headers.Origin = origin;
  }

  const response = await fetch(DRIVE_RESUMABLE_UPLOAD_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: filename,
      parents: [folderId],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Failed to initialize Google Drive upload session (HTTP ${response.status})${
        errText ? `: ${errText.slice(0, 200)}` : ""
      }`
    );
  }

  const uploadUrl = response.headers.get("location");
  if (!uploadUrl) {
    throw new Error("Google Drive did not return a resumable upload session URL.");
  }
  return uploadUrl;
}

/**
 * Deletes a file from Google Drive. Ignores 404 (already removed in Drive).
 */
export async function deleteDriveFile(
  driveFileId: string
): Promise<{ deleted: true; notFound?: boolean }> {
  const { drive } = await getAuthorizedDriveClient();
  try {
    await drive.files.delete({ fileId: driveFileId });
    return { deleted: true };
  } catch (err) {
    const status =
      (err as { code?: number; response?: { status?: number } }).code ??
      (err as { response?: { status?: number } }).response?.status;
    if (status === 404) {
      return { deleted: true, notFound: true };
    }
    throw err;
  }
}

/**
 * Read-only metadata verification for a Drive file right after upload completes.
 */
export async function getDriveFileMetadata(driveFileId: string): Promise<{
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  parents: string[];
  trashed: boolean;
}> {
  const { drive } = await getAuthorizedDriveClient();
  const res = await drive.files.get({
    fileId: driveFileId,
    fields: "id, name, mimeType, size, parents, trashed",
  });
  const f = res.data;
  if (!f.id) {
    throw new Error("Uploaded file not found in Google Drive.");
  }
  return {
    id: f.id,
    name: f.name ?? "photo",
    mimeType: f.mimeType ?? "application/octet-stream",
    size: f.size ? Number(f.size) : null,
    parents: f.parents ?? [],
    trashed: Boolean(f.trashed),
  };
}

export type MediaVariant = "thumbnail" | "preview" | "original";

export interface DriveMediaStreamResult {
  stream: NodeJS.ReadableStream;
  contentType: string;
  contentLength?: number;
}

/**
 * Resizes Google Drive's authenticated thumbnailLink safely (e.g. s480 or s1600)
 * and fetches it server-side with the OAuth bearer token. Returns null if
 * unavailable so callers fall back cleanly to the full media stream.
 */
async function tryFetchDriveThumbnail(
  drive: drive_v3.Drive,
  accessToken: string | null | undefined,
  driveFileId: string,
  sizePx: number
): Promise<DriveMediaStreamResult | null> {
  if (!accessToken) return null;
  try {
    const meta = await drive.files.get({
      fileId: driveFileId,
      fields: "thumbnailLink, mimeType",
    });
    const rawThumb = meta.data.thumbnailLink;
    if (!rawThumb || !/^https:\/\//i.test(rawThumb)) return null;

    // Google thumbnail URLs commonly end with `=s220`; resize without granting public access.
    const sizedUrl = /=s\d+/i.test(rawThumb)
      ? rawThumb.replace(/=s\d+/i, `=s${sizePx}`)
      : rawThumb;

    const thumbRes = await fetch(sizedUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!thumbRes.ok || !thumbRes.body) return null;

    const { Readable } = await import("stream");
    const contentType = thumbRes.headers.get("content-type") || "image/jpeg";
    const lenHeader = thumbRes.headers.get("content-length");
    const contentLength = lenHeader ? Number(lenHeader) : undefined;
    return {
      stream: Readable.fromWeb(
        thumbRes.body as import("stream/web").ReadableStream
      ),
      contentType,
      contentLength:
        contentLength && Number.isFinite(contentLength) ? contentLength : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Streams a private Google Drive file server-side using encrypted OAuth tokens.
 * Never makes files public and never exposes tokens or raw Drive links.
 *
 * For `thumbnail` (480px) and `preview` (1600px), tries Google Drive's
 * authenticated `thumbnailLink` first and falls back cleanly to `alt=media`.
 */
export async function getDriveFileStream(
  driveFileId: string,
  variant: MediaVariant = "original",
  fallbackMimeType = "image/jpeg"
): Promise<DriveMediaStreamResult> {
  const { oauth2Client, drive } = await getAuthorizedDriveClient();

  if (variant === "thumbnail" || variant === "preview") {
    const tokenRes = await oauth2Client.getAccessToken().catch(() => null);
    const targetPx = variant === "thumbnail" ? 480 : 1600;
    const thumb = await tryFetchDriveThumbnail(
      drive,
      tokenRes?.token,
      driveFileId,
      targetPx
    );
    if (thumb) return thumb;
  }

  const metaRes = await drive.files.get({
    fileId: driveFileId,
    fields: "mimeType, size",
  });
  const mediaRes = await drive.files.get(
    { fileId: driveFileId, alt: "media" },
    { responseType: "stream" }
  );

  const contentType =
    metaRes.data.mimeType && metaRes.data.mimeType.startsWith("image/")
      ? metaRes.data.mimeType
      : fallbackMimeType;
  const parsedSize = metaRes.data.size ? Number(metaRes.data.size) : undefined;

  return {
    stream: mediaRes.data as NodeJS.ReadableStream,
    contentType,
    contentLength:
      parsedSize && Number.isFinite(parsedSize) && parsedSize > 0
        ? parsedSize
        : undefined,
  };
}
