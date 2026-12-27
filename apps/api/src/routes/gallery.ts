import { Router, Request, Response, NextFunction } from "express";
import { requireClientOrAdmin } from "../middleware/auth";
import { query, queryOne, withTransaction } from "../db/client";
import { resolveDownloadUrl } from "../utils/s3";
import { getDriveFileStream } from "../services/googleDriveStorage";
import {
  applyPhotoUrls,
  normalizeMediaVariant,
  setPrivateMediaHeaders,
} from "../utils/photoUrls";
import { streamPhotosAsZip, type ZipDownloadPhotoRow } from "../utils/zipStream";

const router = Router();
router.use(requireClientOrAdmin);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCKED_ERROR =
  "Your album selections are locked by Bhavana Studio. Contact the studio if you need changes.";

interface Photo {
  id: string;
  thumbnail_url: string;
  preview_url: string;
  original_url: string;
  original_key: string;
  filename: string;
  width: number;
  height: number;
  storage_provider?: string;
  drive_file_id?: string | null;
  mime_type?: string | null;
  is_liked: boolean;
  is_selected: boolean;
  selected_at: string | null;
}

async function isClientSelectionLocked(clientId: string): Promise<boolean> {
  const row = await queryOne<{ selections_locked: boolean }>(
    "SELECT selections_locked FROM users WHERE id = $1",
    [clientId]
  );
  return Boolean(row?.selections_locked);
}

// GET /api/gallery?filter=all|liked|selected&page=1&limit=24
// Flat view across all folders. Used by "All Photos" and "My Album Selections".
router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const filter = (req.query.filter as string) ?? "all";
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, parseInt(req.query.limit as string) || 24);
    const offset = (page - 1) * limit;

    let whereClause = "";
    let orderClause = "ORDER BY p.created_at DESC";
    if (filter === "liked") {
      whereClause = "AND COALESCE(pi.is_liked, false) = true";
    } else if (filter === "selected") {
      whereClause = "AND COALESCE(pi.is_selected, false) = true";
      orderClause = "ORDER BY pi.selected_at DESC NULLS LAST, p.created_at DESC";
    }

    const photos = await query<Photo>(
      `SELECT
         p.id,
         p.thumbnail_url,
         p.preview_url,
         p.original_url,
         p.original_key,
         p.filename,
         p.width,
         p.height,
         p.storage_provider,
         p.drive_file_id,
         p.mime_type,
         COALESCE(pi.is_liked, false)    AS is_liked,
         COALESCE(pi.is_selected, false) AS is_selected,
         pi.selected_at
       FROM photos p
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id AND cpa.client_id = $1
       LEFT JOIN photo_interactions pi    ON pi.photo_id = p.id AND pi.client_id = $1
       WHERE 1=1 ${whereClause}
       ${orderClause}
       LIMIT $2 OFFSET $3`,
      [clientId, limit, offset]
    );

    const [{ count }] = await query<{ count: string }>(
      `SELECT COUNT(*) FROM photos p
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id AND cpa.client_id = $1
       LEFT JOIN photo_interactions pi    ON pi.photo_id = p.id AND pi.client_id = $1
       WHERE 1=1 ${whereClause}`,
      [clientId]
    );

    return res.json({
      photos: photos.map((p) => applyPhotoUrls(p, "gallery")),
      pagination: {
        page,
        limit,
        total: parseInt(count),
        pages: Math.ceil(parseInt(count) / limit),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/gallery/tree?parent_id=...
// Drive-style listing: returns current folder, breadcrumb, child folders, and
// photos directly inside this folder. parent_id omitted = client's root.
router.get("/tree", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const parentId = (req.query.parent_id as string) || null;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(200, parseInt(req.query.limit as string) || 60);
    const offset = (page - 1) * limit;

    if (parentId && !UUID_RE.test(parentId)) {
      return res.status(400).json({ error: "Invalid folder ID" });
    }

    // If a parent_id is provided, verify the client owns that album.
    let current: { id: string; title: string; parent_album_id: string | null } | null = null;
    let breadcrumb: Array<{ id: string; title: string; parent_album_id: string | null }> = [];

    if (parentId) {
      const album = await queryOne<{
        id: string;
        title: string;
        parent_album_id: string | null;
        client_id: string;
      }>(
        "SELECT id, title, parent_album_id, client_id FROM albums WHERE id = $1",
        [parentId]
      );
      if (!album || album.client_id !== clientId) {
        return res.status(404).json({ error: "Folder not found" });
      }
      current = { id: album.id, title: album.title, parent_album_id: album.parent_album_id };

      breadcrumb = await query<{ id: string; title: string; parent_album_id: string | null }>(
        `WITH RECURSIVE chain AS (
           SELECT id, title, parent_album_id, 0 AS depth
           FROM albums WHERE id = $1
           UNION ALL
           SELECT a.id, a.title, a.parent_album_id, c.depth + 1
           FROM albums a INNER JOIN chain c ON c.parent_album_id = a.id
         )
         SELECT id, title, parent_album_id FROM chain ORDER BY depth DESC`,
        [parentId]
      );
    }

    const folders = await query(
      parentId
        ? `SELECT a.id, a.title, a.description, a.shoot_date, a.sort_order,
                  (SELECT COUNT(*) FROM photos WHERE album_id = a.id) AS photo_count,
                  (SELECT COUNT(*) FROM albums WHERE parent_album_id = a.id) AS folder_count
           FROM albums a
           WHERE a.client_id = $1 AND a.parent_album_id = $2
           ORDER BY a.sort_order ASC, a.created_at DESC`
        : `SELECT a.id, a.title, a.description, a.shoot_date, a.sort_order,
                  (SELECT COUNT(*) FROM photos WHERE album_id = a.id) AS photo_count,
                  (SELECT COUNT(*) FROM albums WHERE parent_album_id = a.id) AS folder_count
           FROM albums a
           WHERE a.client_id = $1 AND a.parent_album_id IS NULL
           ORDER BY a.sort_order ASC, a.created_at DESC`,
      parentId ? [clientId, parentId] : [clientId]
    );

    const albumFilter = parentId ? "p.album_id = $2" : "p.album_id IS NULL";
    const photoParams: unknown[] = parentId
      ? [clientId, parentId, limit, offset]
      : [clientId, limit, offset];
    const limitIdx = parentId ? "$3" : "$2";
    const offsetIdx = parentId ? "$4" : "$3";

    const photos = await query<Photo>(
      `SELECT
         p.id,
         p.thumbnail_url, p.preview_url, p.original_url, p.original_key,
         p.filename, p.width, p.height,
         p.storage_provider, p.drive_file_id, p.mime_type,
         COALESCE(pi.is_liked, false)    AS is_liked,
         COALESCE(pi.is_selected, false) AS is_selected,
         pi.selected_at
       FROM photos p
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id AND cpa.client_id = $1
       LEFT JOIN photo_interactions pi    ON pi.photo_id = p.id AND pi.client_id = $1
       WHERE ${albumFilter}
       ORDER BY p.created_at DESC
       LIMIT ${limitIdx} OFFSET ${offsetIdx}`,
      photoParams
    );

    const [{ count }] = await query<{ count: string }>(
      `SELECT COUNT(*) FROM photos p
       INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id AND cpa.client_id = $1
       WHERE ${albumFilter}`,
      parentId ? [clientId, parentId] : [clientId]
    );

    return res.json({
      current,
      breadcrumb,
      folders,
      photos: photos.map((p) => applyPhotoUrls(p, "gallery")),
      pagination: {
        page,
        limit,
        total: parseInt(count),
        pages: Math.ceil(parseInt(count) / limit),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gallery/photos/bulk-select
// Add or remove multiple photos from My Album Selections in a single transaction.
router.post("/photos/bulk-select", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const { photoIds, selected } = req.body as {
      photoIds?: unknown;
      selected?: unknown;
    };

    if (!Array.isArray(photoIds) || photoIds.length === 0 || photoIds.length > 500) {
      return res.status(400).json({ error: "Provide between 1 and 500 photoIds" });
    }
    if (typeof selected !== "boolean") {
      return res.status(400).json({ error: "selected must be a boolean" });
    }
    const uniqueIds = Array.from(new Set(photoIds));
    if (uniqueIds.some((id) => typeof id !== "string" || !UUID_RE.test(id))) {
      return res.status(400).json({ error: "Invalid photo ID in list" });
    }

    if (await isClientSelectionLocked(clientId)) {
      return res.status(423).json({ error: LOCKED_ERROR, locked: true });
    }

    const accessible = await query<{ photo_id: string }>(
      `SELECT photo_id FROM client_photo_access
       WHERE client_id = $1 AND photo_id = ANY($2::uuid[])`,
      [clientId, uniqueIds]
    );
    if (accessible.length !== uniqueIds.length) {
      return res.status(403).json({ error: "Access denied for one or more photographs" });
    }

    const nowIso = await withTransaction(async (tx) => {
      const [{ now }] = await tx.query<{ now: string }>("SELECT NOW() AS now");
      await tx.query(
        `INSERT INTO photo_interactions (client_id, photo_id, is_selected, selected_at)
         SELECT $1, unnest($2::uuid[]), $3, $4::timestamptz
         ON CONFLICT (client_id, photo_id)
         DO UPDATE SET
           is_selected = EXCLUDED.is_selected,
           selected_at = EXCLUDED.selected_at`,
        [clientId, uniqueIds, selected, selected ? now : null]
      );
      await tx.query(
        "UPDATE users SET last_selection_updated_at = $1::timestamptz WHERE id = $2",
        [now, clientId]
      );
      return now;
    });

    return res.json({
      updated: uniqueIds.length,
      selected,
      selected_at: selected ? nowIso : null,
      last_selection_updated_at: nowIso,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gallery/photos/:id/like
router.post("/photos/:id/like", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const photoId = req.params.id;
    if (!UUID_RE.test(photoId)) {
      return res.status(400).json({ error: "Invalid photo ID" });
    }

    const access = await queryOne(
      "SELECT 1 FROM client_photo_access WHERE client_id = $1 AND photo_id = $2",
      [clientId, photoId]
    );
    if (!access) return res.status(403).json({ error: "Access denied" });

    if (await isClientSelectionLocked(clientId)) {
      return res.status(423).json({ error: LOCKED_ERROR, locked: true });
    }

    const existing = await queryOne<{ is_liked: boolean }>(
      "SELECT is_liked FROM photo_interactions WHERE client_id = $1 AND photo_id = $2",
      [clientId, photoId]
    );

    let isLiked: boolean;
    if (existing) {
      isLiked = !existing.is_liked;
      await query(
        "UPDATE photo_interactions SET is_liked = $3 WHERE client_id = $1 AND photo_id = $2",
        [clientId, photoId, isLiked]
      );
    } else {
      isLiked = true;
      await query(
        "INSERT INTO photo_interactions (client_id, photo_id, is_liked) VALUES ($1, $2, $3)",
        [clientId, photoId, isLiked]
      );
    }

    return res.json({ is_liked: isLiked });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gallery/photos/:id/select
// Toggles (or explicitly sets via { selected: boolean }) a photo's album
// selection/favourite record. Original photographs are never modified or deleted.
router.post("/photos/:id/select", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const photoId = req.params.id;
    if (!UUID_RE.test(photoId)) {
      return res.status(400).json({ error: "Invalid photo ID" });
    }

    const access = await queryOne(
      "SELECT 1 FROM client_photo_access WHERE client_id = $1 AND photo_id = $2",
      [clientId, photoId]
    );
    if (!access) return res.status(403).json({ error: "Access denied" });

    if (await isClientSelectionLocked(clientId)) {
      return res.status(423).json({ error: LOCKED_ERROR, locked: true });
    }

    const explicitSelected =
      typeof req.body?.selected === "boolean" ? (req.body.selected as boolean) : undefined;

    const result = await withTransaction(async (tx) => {
      const existing = await tx.queryOne<{ is_selected: boolean }>(
        "SELECT is_selected FROM photo_interactions WHERE client_id = $1 AND photo_id = $2",
        [clientId, photoId]
      );
      const isSelected = explicitSelected ?? !(existing?.is_selected ?? false);
      const [{ now }] = await tx.query<{ now: string }>("SELECT NOW() AS now");

      await tx.query(
        `INSERT INTO photo_interactions (client_id, photo_id, is_selected, selected_at)
         VALUES ($1, $2, $3, $4::timestamptz)
         ON CONFLICT (client_id, photo_id)
         DO UPDATE SET
           is_selected = EXCLUDED.is_selected,
           selected_at = EXCLUDED.selected_at`,
        [clientId, photoId, isSelected, isSelected ? now : null]
      );

      await tx.query(
        "UPDATE users SET last_selection_updated_at = $1::timestamptz WHERE id = $2",
        [now, clientId]
      );

      return {
        is_selected: isSelected,
        selected_at: isSelected ? now : null,
        last_selection_updated_at: now,
      };
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// GET /api/gallery/photos/:id/content?variant=thumbnail|preview|original&download=1
// Private authenticated media proxy. Verifies client_photo_access (admins allowed).
router.get("/photos/:id/content", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const photoId = req.params.id;
    if (!UUID_RE.test(photoId)) {
      return res.status(400).json({ error: "Invalid photo ID" });
    }

    const isAdmin = req.user!.role === "admin";
    const clientId = req.user!.userId;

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
      isAdmin
        ? `SELECT p.id, p.storage_provider, p.drive_file_id, p.mime_type,
                  p.filename, p.original_key, p.original_url, p.preview_url, p.thumbnail_url
           FROM photos p
           WHERE p.id = $1`
        : `SELECT p.id, p.storage_provider, p.drive_file_id, p.mime_type,
                  p.filename, p.original_key, p.original_url, p.preview_url, p.thumbnail_url
           FROM photos p
           INNER JOIN client_photo_access cpa ON cpa.photo_id = p.id
           WHERE p.id = $1 AND cpa.client_id = $2`,
      isAdmin ? [photoId] : [photoId, clientId]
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
        console.error("Drive media stream error:", streamErr);
        if (!res.headersSent) {
          res.status(502).json({ error: "Failed to stream photograph from storage" });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
      return;
    }

    // Fallback for local-demo / S3 rows so the endpoint works consistently.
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

// GET /api/gallery/download/:id
router.get("/download/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const photoId = req.params.id;
    if (!UUID_RE.test(photoId)) {
      return res.status(400).json({ error: "Invalid photo ID" });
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
        url: `/api/gallery/photos/${photoId}/content?variant=original&download=1`,
        filename: photo.filename,
      });
    }

    const url = await resolveDownloadUrl(photo.original_key, photo.original_url, 900);
    return res.json({ url, filename: photo.filename });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gallery/download/bulk
router.post("/download/bulk", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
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
      return res.status(400).json({ error: "No photos to download" });
    }

    await streamPhotosAsZip(req, res, photos, "bhavana-album-selections.zip");
    return res;
  } catch (err) {
    if (!res.headersSent) return next(err);
    return res.end();
  }
});

// GET /api/gallery/stats
router.get("/stats", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const clientId = req.user!.userId;
    const [stats] = await query<{
      total: string;
      liked: string;
      selected: string;
    }>(
      `SELECT
         COUNT(cpa.photo_id)                                                   AS total,
         COUNT(pi.photo_id) FILTER (WHERE COALESCE(pi.is_liked, false) = true) AS liked,
         COUNT(pi.photo_id) FILTER (WHERE COALESCE(pi.is_selected, false) = true) AS selected
       FROM client_photo_access cpa
       LEFT JOIN photo_interactions pi ON pi.photo_id = cpa.photo_id AND pi.client_id = $1
       WHERE cpa.client_id = $1`,
      [clientId]
    );

    const userRow = await queryOne<{
      name: string;
      selections_locked: boolean;
      selections_locked_at: string | null;
      last_selection_updated_at: string | null;
    }>(
      `SELECT name, selections_locked, selections_locked_at, last_selection_updated_at
       FROM users WHERE id = $1`,
      [clientId]
    );

    const topAlbum = await queryOne<{ title: string }>(
      `SELECT title FROM albums
       WHERE client_id = $1 AND parent_album_id IS NULL
       ORDER BY sort_order ASC, created_at ASC
       LIMIT 1`,
      [clientId]
    );

    return res.json({
      total: parseInt(stats.total),
      liked: parseInt(stats.liked),
      selected: parseInt(stats.selected),
      selections_locked: Boolean(userRow?.selections_locked),
      selections_locked_at: userRow?.selections_locked_at ?? null,
      last_selection_updated_at: userRow?.last_selection_updated_at ?? null,
      gallery_title: topAlbum?.title ?? userRow?.name ?? "Wedding Gallery",
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
