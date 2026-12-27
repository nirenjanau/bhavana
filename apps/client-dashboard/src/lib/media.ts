/**
 * Rewrites backend-relative protected media proxy URLs returned by `apps/api`
 * into same-origin Next.js proxy URLs authenticated via the HttpOnly NextAuth
 * session cookie. Absolute URLs (local-demo / S3 / R2) are returned as-is.
 */
export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return "";

  const galleryMatch = url.match(
    /^\/api\/gallery\/photos\/([^/?#]+)\/content(\?.*)?$/
  );
  if (galleryMatch) {
    return `/api/media/gallery/${galleryMatch[1]}/content${galleryMatch[2] ?? ""}`;
  }

  const adminMatch = url.match(
    /^\/api\/admin\/photos\/([^/?#]+)\/content(\?.*)?$/
  );
  if (adminMatch) {
    return `/api/media/admin/${adminMatch[1]}/content${adminMatch[2] ?? ""}`;
  }

  return url;
}
