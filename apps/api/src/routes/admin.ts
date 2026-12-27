import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import bcrypt from "bcryptjs";
import { body, validationResult } from "express-validator";
import { requireAdmin } from "../middleware/auth";
import { query, queryOne, withTransaction } from "../db/client";
import { uploadBuffer, getPublicUrl, resolveDownloadUrl } from "../utils/s3";
import {
  UPLOAD_CATEGORIES,
  createResumableUploadSession,
  deleteDriveFile,
  ensureClientDriveFolders,
  getClientDriveFolders,
  getDriveFileMetadata,
  getDriveFileStream,
} from "../services/googleDriveStorage";
import {
  applyPhotoUrls,
  normalizeMediaVariant,
  setPrivateMediaHeaders,
} from "../utils/photoUrls";
import { streamPhotosAsZip, type ZipDownloadPhotoRow } from "../utils/zipStream";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  // Prevent spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

const router = Router();
router.use(requireAdmin);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 20 },
  fileFilter(_req, file, cb) {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files are allowed"));
  },
});

// ─── CLIENTS ──────────────────────────────────────────────────────────────────

// GET /api/admin/clients
router.get("/clients", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const clients = await query(
      `SELECT
         u.id, u.email, u.name, u.is_active, u.created_at,
         u.storage_quota_bytes,
         u.storage_used_bytes,
         u.selections_locked,
         u.selections_locked_at,
         u.last_selection_updated_at,
         u.selections_reviewed_at,
         (
           u.last_selection_updated_at IS NOT NULL
           AND (u.selections_reviewed_at IS NULL OR u.last_selection_updated_at > u.selections_reviewed_at)
         ) AS has_modified_selections,
         (
           SELECT a.title FROM albums a
           WHERE a.client_id = u.id AND a.parent_album_id IS NULL
           ORDER BY a.sort_order ASC, a.created_at ASC
           LIMIT 1
         ) AS gallery_title,
         COUNT(DISTINCT cpa.photo_id)                                             AS total_photos,
         COUNT(DISTINCT pi.photo_id) FILTER (WHERE pi.is_selected = true)         AS selected_photos,
         COUNT(DISTINCT pi.photo_id) FILTER (WHERE pi.is_liked = true)            AS liked_photos
       FROM users u
       LEFT JOIN client_photo_access cpa ON cpa.client_id = u.id
       LEFT JOIN photo_interactions pi   ON pi.client_id = u.id
       WHERE u.role = 'client'
       GROUP BY u.id
       ORDER BY u.created_at DESC`
    );
    return res.json(clients);
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/admin/clients/:id  — permanently delete a client + all their photos & folders
router.delete("/clients/:id", async (req: Request, res: Response) => {
  const exists = await queryOne("SELECT id FROM users WHERE id = $1 AND role = 'client'", [req.params.id]);
  if (!exists) return res.status(404).json({ error: "Client not found" });
  // CASCADE on FK handles albums, photos, interactions, and access rows
  await query("DELETE FROM users WHERE id = $1", [req.params.id]);
  return res.json({ deleted: true });
});

// POST /api/admin/clients/:id/password  — reset a client's password
router.post("/clients/:id/password", async (req: Request, res: Response) => {
  const { password } = req.body as { password?: string };
  if (!password || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  const exists = await queryOne("SELECT id FROM users WHERE id = $1 AND role = 'client'", [req.params.id]);
  if (!exists) return res.status(404).json({ error: "Client not found" });
  const password_hash = await bcrypt.hash(password, 12);
  await query("UPDATE users SET password_hash = $1 WHERE id = $2", [password_hash, req.params.id]);
  return res.json({ ok: true });
});

// POST /api/admin/clients
router.post(
  "/clients",
  [
    body("email").isEmail().toLowerCase().trim(),
    body("name").trim().notEmpty(),
    body("password").isLength({ min: 8 }),
    body("storage_quota_gb").optional().isInt({ min: 1, max: 10000 }),
  ],
  async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, name, password, storage_quota_gb } = req.body as {
      email: string;
      name: string;
      password: string;
      storage_quota_gb?: number;
    };
    const existing = await queryOne("SELECT id FROM users WHERE email = $1", [email]);
    if (existing) {
      return res.status(409).json({ error: "Email already registered" });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const quotaBytes = storage_quota_gb
      ? BigInt(storage_quota_gb) * 1024n * 1024n * 1024n
      : null;

    const [client] = await query(
      `INSERT INTO users (email, name, password_hash, role, storage_quota_bytes)
       VALUES ($1, $2, $3, 'client', COALESCE($4, 32212254720))
       RETURNING id, email, name, role, storage_quota_bytes, storage_used_bytes, created_at`,
      [email, name, password_hash, quotaBytes ? quotaBytes.toString() : null]
    );
    return res.status(201).json(client);
  }
);

// GET /api/admin/clients/:id
router.get("/clients/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }
    const client = await queryOne(
      `SELECT id, email, name, is_active, created_at,
              storage_quota_bytes, storage_used_bytes,
              selections_locked, selections_locked_at,
              last_selection_updated_at, selections_reviewed_at,
              (
                last_selection_updated_at IS NOT NULL
                AND (selections_reviewed_at IS NULL OR last_selection_updated_at > selections_reviewed_at)
              ) AS has_modified_selections
       FROM users
       WHERE id = $1 AND role = 'client'`,
      [req.params.id]
    );
    if (!client) return res.status(404).json({ error: "Client not found" });

    const photos = await query<Record<string, unknown>>(
      `SELECT
         p.id, p.filename, p.thumbnail_url, p.preview_url, p.original_url,
         p.album_id, p.file_size, p.width, p.height, p.mime_type,
         p.storage_provider, p.drive_file_id, p.drive_category,
         COALESCE(pi.is_liked, false)    AS is_liked,
         COALESCE(pi.is_selected, false) AS is_selected,
         pi.selected_at
       FROM photos p
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id
       LEFT JOIN photo_interactions pi    ON pi.photo_id = p.id AND pi.client_id = $1
       WHERE cpa.client_id = $1
       ORDER BY p.created_at DESC`,
      [req.params.id]
    );

    return res.json({
      client,
      photos: photos.map((p) =>
        applyPhotoUrls(p as { id: string; storage_provider?: string | null }, "admin")
      ),
    });
  } catch (err) {
    return next(err);
  }
});

// ─── GOOGLE DRIVE FOLDERS & RESUMABLE UPLOADS (admin only) ───────────────────

// GET /api/admin/clients/:id/drive/folders
router.get("/clients/:id/drive/folders", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }
    const client = await queryOne(
      "SELECT id FROM users WHERE id = $1 AND role = 'client'",
      [clientId]
    );
    if (!client) return res.status(404).json({ error: "Client not found" });

    const result = await getClientDriveFolders(clientId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/clients/:id/drive/folders
router.post("/clients/:id/drive/folders", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }
    const client = await queryOne<{
      id: string;
      name: string;
      shoot_date: string | null;
    }>(
      `SELECT u.id, u.name,
              (SELECT a.shoot_date::text FROM albums a
               WHERE a.client_id = u.id AND a.shoot_date IS NOT NULL
               ORDER BY a.shoot_date ASC LIMIT 1) AS shoot_date
       FROM users u
       WHERE u.id = $1 AND u.role = 'client'`,
      [clientId]
    );
    if (!client) return res.status(404).json({ error: "Client not found" });

    const weddingDate =
      typeof req.body?.weddingDate === "string" && req.body.weddingDate.trim()
        ? req.body.weddingDate.trim()
        : client.shoot_date;

    const result = await ensureClientDriveFolders(client.id, client.name, weddingDate);
    return res.json(result);
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 600) {
      return res.status(statusCode).json({
        error: err instanceof Error ? err.message : "Failed to initialize Drive folders",
      });
    }
    return next(err);
  }
});

// POST /api/admin/clients/:id/uploads/init
router.post("/clients/:id/uploads/init", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }

    const { filename, mimeType, fileSize, category, albumId } = req.body as {
      filename?: unknown;
      mimeType?: unknown;
      fileSize?: unknown;
      category?: unknown;
      albumId?: unknown;
    };

    const safeFilename =
      typeof filename === "string" ? filename.replace(/[\\/]+/g, "_").trim() : "";
    if (!safeFilename) {
      return res.status(400).json({ error: "filename is required" });
    }
    const safeMimeType = typeof mimeType === "string" ? mimeType.trim() : "";
    if (!safeMimeType.startsWith("image/")) {
      return res.status(400).json({ error: "Only image MIME types are allowed" });
    }
    const sizeNum = typeof fileSize === "number" ? fileSize : Number(fileSize);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || !Number.isInteger(sizeNum)) {
      return res.status(400).json({ error: "fileSize must be a positive integer (bytes)" });
    }
    const rawCategory =
      typeof category === "string" && category.trim() ? category.trim() : "Other";
    if (!(UPLOAD_CATEGORIES as readonly string[]).includes(rawCategory)) {
      return res.status(400).json({
        error: `Invalid category. Must be one of: ${UPLOAD_CATEGORIES.join(", ")}`,
      });
    }

    if (albumId !== undefined && albumId !== null && albumId !== "") {
      if (typeof albumId !== "string" || !UUID_RE.test(albumId)) {
        return res.status(400).json({ error: "Invalid albumId" });
      }
      const album = await queryOne<{ client_id: string }>(
        "SELECT client_id FROM albums WHERE id = $1",
        [albumId]
      );
      if (!album || album.client_id !== clientId) {
        return res.status(400).json({ error: "Album folder does not belong to this client" });
      }
    }

    const client = await queryOne<{
      id: string;
      name: string;
      storage_quota_bytes: string;
      storage_used_bytes: string;
      shoot_date: string | null;
    }>(
      `SELECT u.id, u.name, u.storage_quota_bytes, u.storage_used_bytes,
              (SELECT a.shoot_date::text FROM albums a
               WHERE a.client_id = u.id AND a.shoot_date IS NOT NULL
               ORDER BY a.shoot_date ASC LIMIT 1) AS shoot_date
       FROM users u
       WHERE u.id = $1 AND u.role = 'client' AND u.is_active = true`,
      [clientId]
    );
    if (!client) {
      return res.status(404).json({ error: "Client not found or inactive" });
    }

    const quota = BigInt(client.storage_quota_bytes);
    const used = BigInt(client.storage_used_bytes);
    const size = BigInt(sizeNum);
    if (used + size > quota) {
      return res.status(413).json({
        error: "Client storage quota exceeded",
        quota_bytes: client.storage_quota_bytes,
        used_bytes: client.storage_used_bytes,
      });
    }

    const folderResult = await ensureClientDriveFolders(
      client.id,
      client.name,
      client.shoot_date
    );
    const driveFolderId = folderResult.folders[rawCategory];
    if (!driveFolderId) {
      return res.status(500).json({ error: `Missing Drive folder ID for category "${rawCategory}"` });
    }

    const origin =
      typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    const uploadUrl = await createResumableUploadSession(
      driveFolderId,
      safeFilename,
      safeMimeType,
      sizeNum,
      origin
    );

    return res.json({
      uploadUrl,
      driveFolderId,
      category: rawCategory,
    });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 600) {
      return res.status(statusCode).json({
        error: err instanceof Error ? err.message : "Failed to initialize upload",
      });
    }
    return next(err);
  }
});

// POST /api/admin/clients/:id/uploads/complete
router.post("/clients/:id/uploads/complete", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }

    const adminId = req.user!.userId;
    const {
      driveFileId,
      driveFolderId,
      category,
      albumId,
      filename,
      mimeType,
      fileSize,
      width,
      height,
    } = req.body as {
      driveFileId?: unknown;
      driveFolderId?: unknown;
      category?: unknown;
      albumId?: unknown;
      filename?: unknown;
      mimeType?: unknown;
      fileSize?: unknown;
      width?: unknown;
      height?: unknown;
    };

    const safeFileId = typeof driveFileId === "string" ? driveFileId.trim() : "";
    const safeFolderId = typeof driveFolderId === "string" ? driveFolderId.trim() : "";
    const safeFilename =
      typeof filename === "string" ? filename.replace(/[\\/]+/g, "_").trim() : "";
    const safeMimeType = typeof mimeType === "string" ? mimeType.trim() : "";
    const sizeNum = typeof fileSize === "number" ? fileSize : Number(fileSize);

    if (!safeFileId || !safeFolderId || !safeFilename || !safeMimeType.startsWith("image/")) {
      return res.status(400).json({
        error: "driveFileId, driveFolderId, filename, and image mimeType are required",
      });
    }
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || !Number.isInteger(sizeNum)) {
      return res.status(400).json({ error: "fileSize must be a positive integer (bytes)" });
    }
    const rawCategory =
      typeof category === "string" && category.trim() ? category.trim() : "Other";
    if (!(UPLOAD_CATEGORIES as readonly string[]).includes(rawCategory)) {
      return res.status(400).json({ error: "Invalid category" });
    }

    const validAlbumId =
      typeof albumId === "string" && albumId.trim() ? albumId.trim() : null;
    if (validAlbumId) {
      if (!UUID_RE.test(validAlbumId)) {
        return res.status(400).json({ error: "Invalid albumId" });
      }
      const album = await queryOne<{ client_id: string }>(
        "SELECT client_id FROM albums WHERE id = $1",
        [validAlbumId]
      );
      if (!album || album.client_id !== clientId) {
        return res.status(400).json({ error: "Album folder does not belong to this client" });
      }
    }

    // Confirm the client actually owns the target Drive folder mapping.
    const folderMapping = await queryOne<{ drive_folder_id: string }>(
      `SELECT drive_folder_id FROM client_drive_folders
       WHERE client_id = $1 AND category = $2`,
      [clientId, rawCategory]
    );
    if (!folderMapping || folderMapping.drive_folder_id !== safeFolderId) {
      return res.status(400).json({ error: "driveFolderId does not match this client's category folder" });
    }

    // Idempotency: if this Drive file was already registered, return existing row.
    const existing = await queryOne(
      "SELECT * FROM photos WHERE drive_file_id = $1 AND client_id = $2",
      [safeFileId, clientId]
    );
    if (existing) {
      const clientRow = await queryOne<{
        storage_quota_bytes: string;
        storage_used_bytes: string;
      }>(
        "SELECT storage_quota_bytes, storage_used_bytes FROM users WHERE id = $1",
        [clientId]
      );
      return res.json({
        photo: applyPhotoUrls(
          existing as { id: string; storage_provider?: string | null },
          "admin"
        ),
        duplicate: true,
        storage: {
          quota_bytes: Number(clientRow?.storage_quota_bytes ?? 0),
          used_bytes: Number(clientRow?.storage_used_bytes ?? 0),
        },
      });
    }

    // Read-only verification against Google Drive so size/location are authoritative.
    let authoritativeSize = sizeNum;
    let authoritativeMime = safeMimeType;
    try {
      const meta = await getDriveFileMetadata(safeFileId);
      if (meta.trashed) {
        return res.status(400).json({ error: "Uploaded file is in Google Drive Trash" });
      }
      if (meta.parents.length > 0 && !meta.parents.includes(safeFolderId)) {
        return res.status(400).json({ error: "Uploaded file is not inside the expected client folder" });
      }
      if (meta.size && meta.size > 0) authoritativeSize = meta.size;
      if (meta.mimeType && meta.mimeType.startsWith("image/")) authoritativeMime = meta.mimeType;
    } catch (verifyErr) {
      const msg = verifyErr instanceof Error ? verifyErr.message : "Could not verify uploaded Drive file";
      return res.status(502).json({ error: msg });
    }

    const widthNum =
      typeof width === "number" && Number.isInteger(width) && width > 0 ? width : null;
    const heightNum =
      typeof height === "number" && Number.isInteger(height) && height > 0 ? height : null;

    const driveKey = `drive:${safeFileId}`;

    const result = await withTransaction(async (tx) => {
      const clientRow = await tx.queryOne<{
        storage_quota_bytes: string;
        storage_used_bytes: string;
      }>(
        "SELECT storage_quota_bytes, storage_used_bytes FROM users WHERE id = $1 AND role = 'client' FOR UPDATE",
        [clientId]
      );
      if (!clientRow) {
        throw Object.assign(new Error("Client not found"), { statusCode: 404 });
      }

      const quota = BigInt(clientRow.storage_quota_bytes);
      const used = BigInt(clientRow.storage_used_bytes);
      const size = BigInt(authoritativeSize);
      if (used + size > quota) {
        throw Object.assign(new Error("Client storage quota exceeded"), { statusCode: 413 });
      }

      const [photo] = await tx.query(
        `INSERT INTO photos (
           album_id, client_id, storage_provider,
           drive_file_id, drive_folder_id, drive_category,
           original_key, preview_key, thumbnail_key,
           original_url, preview_url, thumbnail_url,
           filename, mime_type, file_size, width, height, uploaded_by
         )
         VALUES ($1,$2,'google_drive',$3,$4,$5,$6,$6,$6,'','','',$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [
          validAlbumId,
          clientId,
          safeFileId,
          safeFolderId,
          rawCategory,
          driveKey,
          safeFilename,
          authoritativeMime,
          authoritativeSize,
          widthNum,
          heightNum,
          adminId,
        ]
      );

      await tx.query(
        `INSERT INTO client_photo_access (client_id, photo_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [clientId, (photo as { id: string }).id]
      );

      const [updatedUser] = await tx.query<{
        storage_quota_bytes: string;
        storage_used_bytes: string;
      }>(
        `UPDATE users
         SET storage_used_bytes = storage_used_bytes + $1
         WHERE id = $2
         RETURNING storage_quota_bytes, storage_used_bytes`,
        [authoritativeSize, clientId]
      );

      return {
        photo: applyPhotoUrls(
          photo as { id: string; storage_provider?: string | null },
          "admin"
        ),
        storage: {
          quota_bytes: Number(updatedUser.storage_quota_bytes),
          used_bytes: Number(updatedUser.storage_used_bytes),
        },
      };
    });

    return res.status(201).json(result);
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 600) {
      return res.status(statusCode).json({
        error: err instanceof Error ? err.message : "Failed to complete upload",
      });
    }
    return next(err);
  }
});

// GET /api/admin/clients/:id/selections
router.get("/clients/:id/selections", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }

    const client = await queryOne<{
      id: string;
      name: string;
      email: string;
      selections_locked: boolean;
      selections_locked_at: string | null;
      last_selection_updated_at: string | null;
      selections_reviewed_at: string | null;
      has_modified_selections: boolean;
      gallery_title: string | null;
      total_photos: string;
    }>(
      `SELECT
         u.id, u.name, u.email,
         u.selections_locked, u.selections_locked_at,
         u.last_selection_updated_at, u.selections_reviewed_at,
         (
           u.last_selection_updated_at IS NOT NULL
           AND (u.selections_reviewed_at IS NULL OR u.last_selection_updated_at > u.selections_reviewed_at)
         ) AS has_modified_selections,
         (
           SELECT a.title FROM albums a
           WHERE a.client_id = u.id AND a.parent_album_id IS NULL
           ORDER BY a.sort_order ASC, a.created_at ASC
           LIMIT 1
         ) AS gallery_title,
         (SELECT COUNT(*) FROM client_photo_access cpa WHERE cpa.client_id = u.id) AS total_photos
       FROM users u
       WHERE u.id = $1 AND u.role = 'client'`,
      [clientId]
    );

    if (!client) return res.status(404).json({ error: "Client not found" });

    const selected = await query<Record<string, unknown>>(
      `SELECT
         p.id AS photo_id, p.filename, p.thumbnail_url, p.preview_url,
         p.original_url, p.original_key, p.width, p.height, p.file_size,
         p.album_id, p.storage_provider, p.drive_file_id, p.mime_type,
         pi.selected_at, pi.updated_at
       FROM photo_interactions pi
       INNER JOIN photos p ON p.id = pi.photo_id
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id AND cpa.client_id = $1
       WHERE pi.client_id = $1 AND pi.is_selected = true
       ORDER BY pi.selected_at DESC NULLS LAST, pi.updated_at DESC`,
      [clientId]
    );

    return res.json({
      client: {
        ...client,
        gallery_title: client.gallery_title ?? client.name,
        total_photos: parseInt(client.total_photos),
        selected_count: selected.length,
      },
      selected: selected.map((s) =>
        applyPhotoUrls(s as { photo_id: string; storage_provider?: string | null }, "admin")
      ),
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/admin/clients/:id/selection-lock
router.patch("/clients/:id/selection-lock", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }
    const { locked } = req.body as { locked?: unknown };
    if (typeof locked !== "boolean") {
      return res.status(400).json({ error: "locked must be a boolean" });
    }

    const exists = await queryOne(
      "SELECT id FROM users WHERE id = $1 AND role = 'client'",
      [clientId]
    );
    if (!exists) return res.status(404).json({ error: "Client not found" });

    const [updated] = await query(
      `UPDATE users
       SET selections_locked = $1,
           selections_locked_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
           selections_locked_by = CASE WHEN $1 THEN $2::uuid ELSE NULL END,
           selections_reviewed_at = CASE WHEN $1 THEN NOW() ELSE selections_reviewed_at END
       WHERE id = $3 AND role = 'client'
       RETURNING id, selections_locked, selections_locked_at, last_selection_updated_at, selections_reviewed_at`,
      [locked, req.user!.userId, clientId]
    );

    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/clients/:id/selections/reviewed
router.post("/clients/:id/selections/reviewed", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }
    const updated = await queryOne(
      `UPDATE users
       SET selections_reviewed_at = NOW()
       WHERE id = $1 AND role = 'client'
       RETURNING id, selections_reviewed_at`,
      [clientId]
    );
    if (!updated) return res.status(404).json({ error: "Client not found" });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/clients/:id/download/:photoId
router.get("/clients/:id/download/:photoId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id: clientId, photoId } = req.params;
    if (!UUID_RE.test(clientId) || !UUID_RE.test(photoId)) {
      return res.status(400).json({ error: "Invalid client or photo ID" });
    }

    const photo = await queryOne<{
      storage_provider: string | null;
      drive_file_id: string | null;
      original_key: string;
      original_url: string;
      filename: string;
    }>(
      `SELECT p.storage_provider, p.drive_file_id, p.original_key, p.original_url, p.filename
       FROM photos p
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id
       WHERE p.id = $1 AND cpa.client_id = $2`,
      [photoId, clientId]
    );
    if (!photo) return res.status(404).json({ error: "Photo not found" });

    if (photo.storage_provider === "google_drive" && photo.drive_file_id) {
      return res.json({
        url: `/api/admin/photos/${photoId}/content?variant=original&download=1`,
        filename: photo.filename,
      });
    }

    const url = await resolveDownloadUrl(photo.original_key, photo.original_url, 900);
    return res.json({ url, filename: photo.filename });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/clients/:id/selections/download  – ZIP download of a client's selected photos
router.post("/clients/:id/selections/download", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }

    const client = await queryOne<{ name: string }>(
      "SELECT name FROM users WHERE id = $1 AND role = 'client'",
      [clientId]
    );
    if (!client) return res.status(404).json({ error: "Client not found" });

    const { photoIds } = req.body as { photoIds?: unknown };
    let photos: ZipDownloadPhotoRow[];

    if (Array.isArray(photoIds) && photoIds.length > 0) {
      if (photoIds.some((id) => typeof id !== "string" || !UUID_RE.test(id))) {
        return res.status(400).json({ error: "Invalid photo ID in list" });
      }
      photos = await query<ZipDownloadPhotoRow>(
        `SELECT p.id, p.storage_provider, p.drive_file_id, p.mime_type,
                p.original_key, p.original_url, p.filename
         FROM photos p
         INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id
         WHERE p.id = ANY($1::uuid[]) AND cpa.client_id = $2`,
        [photoIds, clientId]
      );
    } else {
      photos = await query<ZipDownloadPhotoRow>(
        `SELECT p.id, p.storage_provider, p.drive_file_id, p.mime_type,
                p.original_key, p.original_url, p.filename
         FROM photos p
         INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id
         INNER JOIN photo_interactions pi ON pi.photo_id = p.id AND pi.client_id = $1
         WHERE cpa.client_id = $1 AND pi.is_selected = true
         ORDER BY pi.selected_at ASC NULLS LAST, p.filename ASC`,
        [clientId]
      );
    }

    if (photos.length === 0) {
      return res.status(400).json({ error: "No selected photos to download" });
    }

    const safeClientSlug =
      client.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
      "client";
    await streamPhotosAsZip(req, res, photos, `${safeClientSlug}-album-selections.zip`);
    return res;
  } catch (err) {
    if (!res.headersSent) return next(err);
    return res.end();
  }
});

// GET /api/admin/clients/:id/selections/export?format=csv|json
router.get("/clients/:id/selections/export", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.params.id;
    if (!UUID_RE.test(clientId)) {
      return res.status(400).json({ error: "Invalid client ID" });
    }

    const client = await queryOne<{
      id: string;
      name: string;
      email: string;
      selections_locked: boolean;
      last_selection_updated_at: string | null;
    }>(
      `SELECT id, name, email, selections_locked, last_selection_updated_at
       FROM users WHERE id = $1 AND role = 'client'`,
      [clientId]
    );
    if (!client) return res.status(404).json({ error: "Client not found" });

    const rows = await query<{
      photo_id: string;
      filename: string;
      selected_at: string | null;
      width: number | null;
      height: number | null;
      file_size: string | number;
    }>(
      `SELECT p.id AS photo_id, p.filename, pi.selected_at, p.width, p.height, p.file_size
       FROM photo_interactions pi
       INNER JOIN photos p ON p.id = pi.photo_id
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id AND cpa.client_id = $1
       WHERE pi.client_id = $1 AND pi.is_selected = true
       ORDER BY pi.selected_at ASC NULLS LAST, p.filename ASC`,
      [clientId]
    );

    const safeClientSlug = client.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";
    const format = (req.query.format as string)?.toLowerCase() === "json" ? "json" : "csv";

    if (format === "json") {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeClientSlug}-selected-photos.json"`
      );
      return res.json({
        client: {
          id: client.id,
          name: client.name,
          email: client.email,
          selections_locked: client.selections_locked,
          last_selection_updated_at: client.last_selection_updated_at,
        },
        selected_count: rows.length,
        photos: rows,
      });
    }

    const header = ["photo_id", "filename", "selected_at", "width", "height", "file_size_bytes"]
      .map(csvCell)
      .join(",");
    const lines = rows.map((r) =>
      [r.photo_id, r.filename, r.selected_at ?? "", r.width ?? "", r.height ?? "", r.file_size ?? 0]
        .map(csvCell)
        .join(",")
    );
    const csv = [header, ...lines].join("\r\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeClientSlug}-selected-photos.csv"`
    );
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/admin/clients/:id
router.patch("/clients/:id", async (req: Request, res: Response) => {
  const { name, is_active, storage_quota_gb } = req.body as {
    name?: string;
    is_active?: boolean;
    storage_quota_gb?: number;
  };
  const updates: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (name !== undefined) { updates.push(`name = $${idx++}`); values.push(name); }
  if (is_active !== undefined) { updates.push(`is_active = $${idx++}`); values.push(is_active); }
  if (storage_quota_gb !== undefined) {
    const quotaBytes = BigInt(storage_quota_gb) * 1024n * 1024n * 1024n;
    updates.push(`storage_quota_bytes = $${idx++}`);
    values.push(quotaBytes.toString());
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: "Nothing to update" });
  }

  values.push(req.params.id);
  const [updated] = await query(
    `UPDATE users SET ${updates.join(", ")} WHERE id = $${idx}
     RETURNING id, email, name, is_active, storage_quota_bytes, storage_used_bytes`,
    values
  );
  return res.json(updated);
});

// GET /api/admin/clients/:id/storage
router.get("/clients/:id/storage", async (req: Request, res: Response) => {
  const client = await queryOne<{
    storage_quota_bytes: string;
    storage_used_bytes: string;
  }>(
    "SELECT storage_quota_bytes, storage_used_bytes FROM users WHERE id = $1 AND role = 'client'",
    [req.params.id]
  );
  if (!client) return res.status(404).json({ error: "Client not found" });

  const [{ photo_count, folder_count }] = await query<{
    photo_count: string;
    folder_count: string;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM photos WHERE client_id = $1) AS photo_count,
       (SELECT COUNT(*) FROM albums WHERE client_id = $1) AS folder_count`,
    [req.params.id]
  );

  return res.json({
    quota_bytes: Number(client.storage_quota_bytes),
    used_bytes: Number(client.storage_used_bytes),
    photo_count: parseInt(photo_count),
    folder_count: parseInt(folder_count),
  });
});

// ─── ALBUMS (folders) ─────────────────────────────────────────────────────────

// GET /api/admin/albums?client_id=&parent_id=
// List folders at a single level (Drive-style). If parent_id omitted, returns
// root-level folders for the client.
router.get("/albums", async (req: Request, res: Response) => {
  const { client_id, parent_id } = req.query as {
    client_id?: string;
    parent_id?: string;
  };

  if (!client_id) {
    // Legacy: list all albums, used by the old overview panel.
    const albums = await query(
      `SELECT a.*, u.name AS client_name, COUNT(p.id) AS photo_count
       FROM albums a
       LEFT JOIN users u ON u.id = a.client_id
       LEFT JOIN photos p ON p.album_id = a.id
       GROUP BY a.id, u.name
       ORDER BY a.created_at DESC`
    );
    return res.json(albums);
  }

  const parentFilter = parent_id ? "a.parent_album_id = $2" : "a.parent_album_id IS NULL";
  const params: unknown[] = parent_id ? [client_id, parent_id] : [client_id];

  const albums = await query(
    `SELECT a.*,
            (SELECT COUNT(*) FROM photos WHERE album_id = a.id) AS photo_count,
            (SELECT COUNT(*) FROM albums WHERE parent_album_id = a.id) AS folder_count
     FROM albums a
     WHERE a.client_id = $1 AND ${parentFilter}
     ORDER BY a.sort_order ASC, a.created_at DESC`,
    params
  );
  return res.json(albums);
});

// POST /api/admin/albums  – create a folder (optionally nested under parent)
router.post("/albums", async (req: Request, res: Response) => {
  const { client_id, title, description, shoot_date, parent_album_id } = req.body as {
    client_id: string;
    title: string;
    description?: string;
    shoot_date?: string | null;
    parent_album_id?: string | null;
  };

  if (!client_id || !title) {
    return res.status(400).json({ error: "client_id and title are required" });
  }

  // If a parent is given, make sure it belongs to the same client (prevent
  // cross-client folder nesting).
  if (parent_album_id) {
    const parent = await queryOne(
      "SELECT client_id FROM albums WHERE id = $1",
      [parent_album_id]
    );
    if (!parent || parent.client_id !== client_id) {
      return res.status(400).json({ error: "Invalid parent_album_id" });
    }
  }

  const [album] = await query(
    `INSERT INTO albums (client_id, title, description, shoot_date, parent_album_id)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [client_id, title, description ?? null, shoot_date ?? null, parent_album_id ?? null]
  );
  return res.status(201).json(album);
});

// PATCH /api/admin/albums/:id  – rename / move / re-order
router.patch("/albums/:id", async (req: Request, res: Response) => {
  const { title, description, shoot_date, parent_album_id, sort_order } = req.body as {
    title?: string;
    description?: string | null;
    shoot_date?: string | null;
    parent_album_id?: string | null;
    sort_order?: number;
  };

  const updates: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (title !== undefined) { updates.push(`title = $${idx++}`); values.push(title); }
  if (description !== undefined) { updates.push(`description = $${idx++}`); values.push(description); }
  if (shoot_date !== undefined) { updates.push(`shoot_date = $${idx++}`); values.push(shoot_date); }
  if (parent_album_id !== undefined) {
    // Prevent self-reference.
    if (parent_album_id === req.params.id) {
      return res.status(400).json({ error: "Folder cannot be its own parent" });
    }
    updates.push(`parent_album_id = $${idx++}`);
    values.push(parent_album_id);
  }
  if (sort_order !== undefined) { updates.push(`sort_order = $${idx++}`); values.push(sort_order); }

  if (updates.length === 0) {
    return res.status(400).json({ error: "Nothing to update" });
  }

  values.push(req.params.id);
  const [updated] = await query(
    `UPDATE albums SET ${updates.join(", ")} WHERE id = $${idx} RETURNING *`,
    values
  );
  return res.json(updated);
});

// DELETE /api/admin/albums/:id
// Cascade-deletes sub-folders via FK. Photos keep existing (album_id → NULL via
// their own FK) so nothing is lost accidentally. Use /photos delete for removal.
router.delete("/albums/:id", async (req: Request, res: Response) => {
  await query("DELETE FROM albums WHERE id = $1", [req.params.id]);
  return res.json({ deleted: true });
});

// GET /api/admin/albums/:id/breadcrumb  – ancestor chain from root → this album
router.get("/albums/:id/breadcrumb", async (req: Request, res: Response) => {
  const rows = await query<{
    id: string;
    title: string;
    parent_album_id: string | null;
    client_id: string;
  }>(
    `WITH RECURSIVE chain AS (
       SELECT id, title, parent_album_id, client_id, 0 AS depth
       FROM albums WHERE id = $1
       UNION ALL
       SELECT a.id, a.title, a.parent_album_id, a.client_id, c.depth + 1
       FROM albums a INNER JOIN chain c ON c.parent_album_id = a.id
     )
     SELECT id, title, parent_album_id, client_id FROM chain ORDER BY depth DESC`,
    [req.params.id]
  );
  return res.json(rows);
});

// ─── PHOTOS ───────────────────────────────────────────────────────────────────

// POST /api/admin/photos/upload  – multipart, field "photos"
// Accepts client_id (required for quota), album_id (optional folder).
// In a single transaction: inserts photo row → creates access → increments
// client's storage_used_bytes. Rejects the whole upload if it would exceed quota.
router.post(
  "/photos/upload",
  upload.array("photos", 20),
  async (req: Request, res: Response) => {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    const adminId = req.user!.userId;
    const clientId = (req.body.client_id as string) || null;
    const albumId = (req.body.album_id as string) || null;
    const rawImageProcessingUrl = process.env.IMAGE_PROCESSING_URL ?? "http://image-processing:5000";
    const imageProcessingUrl = /^https?:\/\//i.test(rawImageProcessingUrl)
      ? rawImageProcessingUrl
      : `https://${rawImageProcessingUrl}`;

    if (!clientId) {
      return res.status(400).json({ error: "client_id is required" });
    }

    // Sanity-check client + folder up-front.
    const client = await queryOne<{
      storage_quota_bytes: string;
      storage_used_bytes: string;
    }>(
      "SELECT storage_quota_bytes, storage_used_bytes FROM users WHERE id = $1 AND role = 'client' AND is_active = true",
      [clientId]
    );
    if (!client) {
      return res.status(404).json({ error: "Client not found or inactive" });
    }

    if (albumId) {
      const album = await queryOne(
        "SELECT client_id FROM albums WHERE id = $1",
        [albumId]
      );
      if (!album || album.client_id !== clientId) {
        return res.status(400).json({ error: "Folder does not belong to this client" });
      }
    }

    const quota = BigInt(client.storage_quota_bytes);
    let used = BigInt(client.storage_used_bytes);
    const uploaded: unknown[] = [];
    const errors: unknown[] = [];

    for (const file of files) {
      try {
        // Ask the image-processing service to handle all three variants.
        const formData = new FormData();
        const blob = new Blob([file.buffer], { type: file.mimetype });
        formData.append("image", blob, file.originalname);

        const processingRes = await fetch(`${imageProcessingUrl}/process`, {
          method: "POST",
          body: formData,
        });
        if (!processingRes.ok) throw new Error("Image processing failed");

        const processed = (await processingRes.json()) as {
          originalKey: string;
          previewKey: string;
          thumbnailKey: string;
          width: number;
          height: number;
          fileSize: number;
        };

        const size = BigInt(processed.fileSize);
        if (used + size > quota) {
          errors.push({
            filename: file.originalname,
            error: "Client storage quota exceeded",
          });
          continue;
        }

        const photo = await withTransaction(async (tx) => {
          const [row] = await tx.query(
            `INSERT INTO photos
               (album_id, client_id, original_key, preview_key, thumbnail_key,
                original_url, preview_url, thumbnail_url,
                filename, mime_type, file_size, width, height, uploaded_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             RETURNING *`,
            [
              albumId,
              clientId,
              processed.originalKey,
              processed.previewKey,
              processed.thumbnailKey,
              getPublicUrl(processed.originalKey),
              getPublicUrl(processed.previewKey),
              getPublicUrl(processed.thumbnailKey),
              file.originalname,
              file.mimetype,
              processed.fileSize,
              processed.width,
              processed.height,
              adminId,
            ]
          );

          await tx.query(
            `INSERT INTO client_photo_access (client_id, photo_id)
             VALUES ($1, $2)
             ON CONFLICT DO NOTHING`,
            [clientId, (row as { id: string }).id]
          );

          await tx.query(
            "UPDATE users SET storage_used_bytes = storage_used_bytes + $1 WHERE id = $2",
            [processed.fileSize, clientId]
          );

          return row;
        });

        used += size;
        uploaded.push(photo);
      } catch (err) {
        console.error(`Failed to process ${file.originalname}:`, err);
        errors.push({
          filename: file.originalname,
          error: err instanceof Error ? err.message : "Upload failed",
        });
      }
    }

    return res.status(201).json({
      uploaded,
      errors,
      storage: {
        quota_bytes: Number(quota),
        used_bytes: Number(used),
      },
    });
  }
);

// POST /api/admin/photos/assign  (legacy — still supported for ad-hoc assignments)
router.post("/photos/assign", async (req: Request, res: Response) => {
  const { client_id, photo_ids } = req.body as {
    client_id: string;
    photo_ids: string[];
  };

  if (!client_id || !Array.isArray(photo_ids) || photo_ids.length === 0) {
    return res.status(400).json({ error: "client_id and photo_ids are required" });
  }

  const client = await queryOne(
    "SELECT id FROM users WHERE id = $1 AND role = 'client'",
    [client_id]
  );
  if (!client) return res.status(404).json({ error: "Client not found" });

  const values = photo_ids.map((_pid, i) => `($1, $${i + 2})`).join(", ");
  await query(
    `INSERT INTO client_photo_access (client_id, photo_id)
     VALUES ${values}
     ON CONFLICT DO NOTHING`,
    [client_id, ...photo_ids]
  );

  return res.json({ assigned: photo_ids.length });
});

// DELETE /api/admin/photos/assign
router.delete("/photos/assign", async (req: Request, res: Response) => {
  const { client_id, photo_ids } = req.body as {
    client_id: string;
    photo_ids: string[];
  };
  await query(
    "DELETE FROM client_photo_access WHERE client_id = $1 AND photo_id = ANY($2::uuid[])",
    [client_id, photo_ids]
  );
  return res.json({ removed: photo_ids.length });
});

// DELETE /api/admin/photos/:id  – hard-delete a photo (+ Drive file) + refund quota (admin only)
router.delete("/photos/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid photo ID" });
    }

    const existing = await queryOne<{
      id: string;
      client_id: string | null;
      file_size: string | number;
      storage_provider: string | null;
      drive_file_id: string | null;
    }>(
      "SELECT id, client_id, file_size, storage_provider, drive_file_id FROM photos WHERE id = $1",
      [req.params.id]
    );
    if (!existing) return res.status(404).json({ error: "Photo not found" });

    // Remove the underlying private Google Drive file first (ignores 404 if already deleted).
    if (existing.storage_provider === "google_drive" && existing.drive_file_id) {
      await deleteDriveFile(existing.drive_file_id);
    }

    await withTransaction(async (tx) => {
      const photo = await tx.queryOne<{ client_id: string | null; file_size: string | number }>(
        "SELECT client_id, file_size FROM photos WHERE id = $1",
        [req.params.id]
      );
      if (!photo) return;
      if (photo.client_id) {
        await tx.query(
          "UPDATE users SET storage_used_bytes = GREATEST(0, storage_used_bytes - $1) WHERE id = $2",
          [photo.file_size, photo.client_id]
        );
      }
      await tx.query("DELETE FROM photos WHERE id = $1", [req.params.id]);
    });

    return res.json({ deleted: true });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 600) {
      return res.status(statusCode).json({
        error: err instanceof Error ? err.message : "Failed to delete photo",
      });
    }
    return next(err);
  }
});

// GET /api/admin/photos/:id/content?variant=thumbnail|preview|original&download=1
// Private authenticated admin media proxy for Google Drive (and local-demo/S3 fallback).
router.get("/photos/:id/content", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const photoId = req.params.id;
    if (!UUID_RE.test(photoId)) {
      return res.status(400).json({ error: "Invalid photo ID" });
    }

    const photo = await queryOne<{
      id: string;
      storage_provider: string | null;
      drive_file_id: string | null;
      mime_type: string | null;
      filename: string;
      original_key: string;
      original_url: string;
      preview_url: string;
      thumbnail_url: string;
    }>(
      `SELECT id, storage_provider, drive_file_id, mime_type,
              filename, original_key, original_url, preview_url, thumbnail_url
       FROM photos
       WHERE id = $1`,
      [photoId]
    );

    if (!photo) {
      return res.status(404).json({ error: "Photo not found" });
    }

    const variant = normalizeMediaVariant(req.query.variant);
    const isDownload = req.query.download === "1";

    if (photo.storage_provider === "google_drive" && photo.drive_file_id) {
      const result = await getDriveFileStream(
        photo.drive_file_id,
        isDownload ? "original" : variant,
        photo.mime_type || "image/jpeg"
      );

      setPrivateMediaHeaders(res, {
        contentType: result.contentType,
        contentLength: result.contentLength,
        downloadFilename: isDownload ? photo.filename : undefined,
      });

      const stream = result.stream;
      res.on("close", () => {
        if ("destroy" in stream && typeof stream.destroy === "function") {
          (stream as NodeJS.ReadableStream & { destroy: () => void }).destroy();
        }
      });
      stream.on("error", (streamErr) => {
        console.error("Admin Drive media stream error:", streamErr);
        if (!res.headersSent) {
          res.status(502).json({ error: "Failed to stream photograph from storage" });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
      return;
    }

    let targetUrl: string;
    if (!isDownload && variant === "thumbnail" && /^https?:\/\//i.test(photo.thumbnail_url)) {
      targetUrl = photo.thumbnail_url;
    } else if (!isDownload && variant === "preview" && /^https?:\/\//i.test(photo.preview_url)) {
      targetUrl = photo.preview_url;
    } else {
      targetUrl = await resolveDownloadUrl(photo.original_key, photo.original_url, 900);
    }

    const upstream = await fetch(targetUrl);
    if (!upstream.ok || !upstream.body) {
      return res.status(502).json({ error: "Failed to fetch photograph" });
    }

    const contentType =
      upstream.headers.get("content-type") || photo.mime_type || "image/jpeg";
    const lenHeader = upstream.headers.get("content-length");
    const contentLength = lenHeader ? Number(lenHeader) : undefined;

    setPrivateMediaHeaders(res, {
      contentType,
      contentLength: contentLength && Number.isFinite(contentLength) ? contentLength : undefined,
      downloadFilename: isDownload ? photo.filename : undefined,
    });

    const { Readable } = await import("stream");
    const nodeStream = Readable.fromWeb(
      upstream.body as import("stream/web").ReadableStream
    );
    res.on("close", () => nodeStream.destroy());
    nodeStream.on("error", () => {
      if (!res.headersSent) res.status(502).json({ error: "Failed to stream photograph" });
      else res.end();
    });
    nodeStream.pipe(res);
    return;
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 600) {
      return res.status(statusCode).json({
        error: err instanceof Error ? err.message : "Failed to load photograph",
      });
    }
    return next(err);
  }
});

// GET /api/admin/photos
router.get("/photos", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, parseInt(req.query.limit as string) || 48);
    const offset = (page - 1) * limit;

    const photos = await query<Record<string, unknown>>(
      `SELECT p.*, u.name AS uploader_name,
              COUNT(cpa.client_id) AS assigned_clients
       FROM photos p
       LEFT JOIN users u ON u.id = p.uploaded_by
       LEFT JOIN client_photo_access cpa ON cpa.photo_id = p.id
       GROUP BY p.id, u.name
       ORDER BY p.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return res.json(
      photos.map((p) =>
        applyPhotoUrls(p as { id: string; storage_provider?: string | null }, "admin")
      )
    );
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/selections  – all client selected photos
router.get("/selections", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const selections = await query<Record<string, unknown>>(
      `SELECT
         u.id AS client_id, u.name AS client_name, u.email AS client_email,
         u.selections_locked, u.last_selection_updated_at,
         p.id AS photo_id, p.filename, p.thumbnail_url, p.preview_url, p.original_url,
         p.original_key, p.storage_provider, p.drive_file_id, p.mime_type,
         COALESCE(pi.selected_at, pi.updated_at) AS selected_at
       FROM photo_interactions pi
       INNER JOIN users u  ON u.id = pi.client_id
       INNER JOIN photos p ON p.id = pi.photo_id
       WHERE pi.is_selected = true
       ORDER BY u.name, COALESCE(pi.selected_at, pi.updated_at) DESC`
    );
    return res.json(
      selections.map((s) =>
        applyPhotoUrls(s as { photo_id: string; storage_provider?: string | null }, "admin")
      )
    );
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/likes  – all client liked photos
router.get("/likes", async (_req: Request, res: Response) => {
  const likes = await query(
    `SELECT
       u.id AS client_id, u.name AS client_name, u.email AS client_email,
       p.id AS photo_id, p.filename,
       pi.updated_at AS liked_at
     FROM photo_interactions pi
     INNER JOIN users u  ON u.id = pi.client_id
     INNER JOIN photos p ON p.id = pi.photo_id
     WHERE pi.is_liked = true
     ORDER BY u.name, pi.updated_at DESC`
  );
  return res.json(likes);
});

// POST /api/admin/portfolio
router.post("/portfolio", upload.single("photo"), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: "Photo required" });

  const { title, category, description, is_featured, sort_order } = req.body;
  const key = `portfolio/${Date.now()}-${file.originalname}`;
  const url = await uploadBuffer(key, file.buffer, file.mimetype);

  const [item] = await query(
    `INSERT INTO portfolio_items (title, category, description, photo_key, photo_url, is_featured, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [title, category, description, key, url, is_featured === "true", parseInt(sort_order) || 0]
  );
  return res.status(201).json(item);
});

export default router;
