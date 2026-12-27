import type { Response } from "express";
import type { MediaVariant } from "../services/googleDriveStorage";

export interface PhotoUrlFields {
  id?: string;
  photo_id?: string;
  storage_provider?: string | null;
  thumbnail_url?: string | null;
  preview_url?: string | null;
  original_url?: string | null;
}

export function normalizeMediaVariant(raw: unknown): MediaVariant {
  if (raw === "thumbnail" || raw === "preview" || raw === "original") {
    return raw;
  }
  return "thumbnail";
}

/**
 * Rewrites `thumbnail_url`, `preview_url`, and `original_url` to protected
 * backend media proxy paths for `google_drive` photos, leaving `local-demo`
 * and S3/R2 rows completely untouched.
 */
export function applyPhotoUrls<T extends PhotoUrlFields>(
  photo: T,
  scope: "gallery" | "admin"
): T {
  if (photo.storage_provider !== "google_drive") {
    return photo;
  }
  const photoId = photo.id ?? photo.photo_id;
  if (!photoId) return photo;

  const base =
    scope === "admin"
      ? `/api/admin/photos/${photoId}/content`
      : `/api/gallery/photos/${photoId}/content`;

  return {
    ...photo,
    thumbnail_url: `${base}?variant=thumbnail`,
    preview_url: `${base}?variant=preview`,
    original_url: `${base}?variant=original`,
  };
}

export function sanitizeContentDispositionFilename(filename: string): string {
  const safe =
    filename
      .replace(/["\\/\r\n\0\x00-\x1f\x7f]/g, "_")
      .replace(/\.\.+/g, ".")
      .trim() || "photo";
  return safe;
}

export function setPrivateMediaHeaders(
  res: Response,
  opts: {
    contentType: string;
    contentLength?: number;
    downloadFilename?: string;
  }
) {
  res.setHeader("Content-Type", opts.contentType || "application/octet-stream");
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (opts.contentLength && opts.contentLength > 0) {
    res.setHeader("Content-Length", String(opts.contentLength));
  }
  if (opts.downloadFilename) {
    const safe = sanitizeContentDispositionFilename(opts.downloadFilename);
    res.setHeader("Content-Disposition", `attachment; filename="${safe}"`);
  }
}
