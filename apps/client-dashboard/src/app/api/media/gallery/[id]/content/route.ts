import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_VARIANTS = new Set(["thumbnail", "preview", "original"]);

/**
 * Same-origin media proxy for client gallery photographs.
 *
 * Browser <img> tags automatically send the HttpOnly NextAuth session cookie to
 * this origin; this route reads the backend JWT from the server-side session and
 * forwards it in an Authorization: Bearer header without ever exposing tokens in
 * URLs or client JavaScript.
 */
export async function GET(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const photoId = context.params.id;
  if (!UUID_RE.test(photoId)) {
    return NextResponse.json({ error: "Invalid photo ID" }, { status: 400 });
  }

  const rawVariant = req.nextUrl.searchParams.get("variant") ?? "thumbnail";
  const variant = ALLOWED_VARIANTS.has(rawVariant) ? rawVariant : "thumbnail";
  const download = req.nextUrl.searchParams.get("download") === "1";

  const upstreamUrl = new URL(
    `${API_URL}/api/gallery/photos/${encodeURIComponent(photoId)}/content`
  );
  upstreamUrl.searchParams.set("variant", variant);
  if (download) upstreamUrl.searchParams.set("download", "1");

  const upstream = await fetch(upstreamUrl.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${session.user.accessToken}`,
    },
    cache: "no-store",
  });

  if (!upstream.ok || !upstream.body) {
    const body = await upstream.text().catch(() => "");
    return new NextResponse(body || "Failed to load photograph", {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ?? "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const headers = new Headers();
  headers.set(
    "Content-Type",
    upstream.headers.get("content-type") ?? "application/octet-stream"
  );
  headers.set(
    "Cache-Control",
    upstream.headers.get("cache-control") ?? "private, max-age=86400"
  );
  headers.set("X-Content-Type-Options", "nosniff");

  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);

  const contentDisposition = upstream.headers.get("content-disposition");
  if (contentDisposition) {
    headers.set("Content-Disposition", contentDisposition);
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers,
  });
}
