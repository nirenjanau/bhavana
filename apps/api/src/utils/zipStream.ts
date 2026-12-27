import type { Request, Response } from "express";
import archiver from "archiver";
import { Readable } from "stream";
import { resolveDownloadUrl } from "./s3";
import { getDriveFileStream } from "../services/googleDriveStorage";
import { sanitizeContentDispositionFilename } from "./photoUrls";

export interface ZipDownloadPhotoRow {
  id: string;
  storage_provider: string | null;
  drive_file_id: string | null;
  mime_type: string | null;
  original_key: string;
  original_url: string;
  filename: string;
}

/**
 * Produces a collision-free, path-traversal-safe ZIP entry filename.
 * Tracks exact allocated names case-insensitively so inputs like
 * `photo.jpg`, `photo (2).jpg`, and a second `photo.jpg` never overwrite each other.
 */
export function uniqueZipEntryName(
  rawName: string,
  usedLowerNames: Set<string>
): string {
  const cleaned =
    rawName
      .replace(/[\\/\0\r\n]/g, "_")
      .replace(/\.\.+/g, ".")
      .trim() || "photo";

  const candidate0 = cleaned;
  if (!usedLowerNames.has(candidate0.toLowerCase())) {
    usedLowerNames.add(candidate0.toLowerCase());
    return candidate0;
  }

  const dotIdx = cleaned.lastIndexOf(".");
  const base = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx > 0 ? cleaned.slice(dotIdx) : "";

  let n = 2;
  while (true) {
    const candidate = `${base} (${n})${ext}`;
    if (!usedLowerNames.has(candidate.toLowerCase())) {
      usedLowerNames.add(candidate.toLowerCase());
      return candidate;
    }
    n++;
  }
}

/**
 * Appends a single readable stream to `archiver` and resolves once the stream
 * ends (or rejects on stream error), guaranteeing at most one upstream file
 * stream is open in server memory at a time.
 */
function appendStreamSequentially(
  archive: archiver.Archiver,
  stream: NodeJS.ReadableStream,
  name: string
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const done = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };

    const onEntry = (entry: archiver.EntryData) => {
      if (entry.name === name) {
        archive.removeListener("entry", onEntry);
        done();
      }
    };

    stream.once("error", (err) => {
      archive.removeListener("entry", onEntry);
      done(err instanceof Error ? err : new Error(String(err)));
    });

    archive.on("entry", onEntry);

    try {
      archive.append(stream as Readable, { name });
    } catch (err) {
      archive.removeListener("entry", onEntry);
      done(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function destroyStreamSafely(stream: NodeJS.ReadableStream | null) {
  if (!stream) return;
  if ("destroy" in stream && typeof stream.destroy === "function") {
    try {
      (stream as Readable).destroy();
    } catch {
      // ignore destroy errors during cleanup
    }
  }
}

/**
 * Streams a list of wedding photographs directly into an HTTP ZIP response
 * using `archiver` with strictly sequential (1-at-a-time) upstream reads,
 * collision-proof filenames, abort cleanup, and isolated per-file error handling.
 */
export async function streamPhotosAsZip(
  _req: Request,
  res: Response,
  photos: ZipDownloadPhotoRow[],
  zipFilename: string
): Promise<void> {
  const safeZipName = sanitizeContentDispositionFilename(zipFilename);
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${safeZipName}"`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  // store: true skips pointless CPU-heavy re-compression of JPEGs/PNGs/WebPs.
  const archive = archiver("zip", { store: true });

  let clientAborted = false;
  let activeStream: NodeJS.ReadableStream | null = null;

  const onClose = () => {
    if (!res.writableEnded) {
      clientAborted = true;
      destroyStreamSafely(activeStream);
      archive.abort();
    }
  };
  res.on("close", onClose);

  archive.on("warning", (warn) => {
    console.warn("ZIP archive warning:", warn.message);
  });
  archive.on("error", (err) => {
    console.error("ZIP archive error:", err);
    destroyStreamSafely(activeStream);
    if (!res.writableEnded) {
      res.end();
    }
  });

  archive.pipe(res);

  const usedLowerNames = new Set<string>();
  const failedFiles: Array<{ filename: string; reason: string }> = [];

  try {
    for (const photo of photos) {
      if (clientAborted) break;

      const entryName = uniqueZipEntryName(photo.filename, usedLowerNames);
      let sourceStream: NodeJS.ReadableStream | null = null;

      try {
        if (photo.storage_provider === "google_drive" && photo.drive_file_id) {
          const result = await getDriveFileStream(
            photo.drive_file_id,
            "original",
            photo.mime_type || "image/jpeg"
          );
          sourceStream = result.stream;
        } else {
          const url = await resolveDownloadUrl(
            photo.original_key,
            photo.original_url,
            300
          );
          const upstream = await fetch(url);
          if (!upstream.ok || !upstream.body) {
            throw new Error(`Upstream HTTP ${upstream.status}`);
          }
          sourceStream = Readable.fromWeb(
            upstream.body as import("stream/web").ReadableStream
          );
        }

        if (clientAborted) {
          destroyStreamSafely(sourceStream);
          break;
        }

        activeStream = sourceStream;
        await appendStreamSequentially(archive, sourceStream, entryName);
      } catch (fileErr) {
        const reason =
          fileErr instanceof Error ? fileErr.message : "Failed to read file";
        console.error(`Skipping photo ${photo.id} (${photo.filename}) in ZIP:`, reason);
        failedFiles.push({ filename: photo.filename, reason });
        destroyStreamSafely(sourceStream);
      } finally {
        activeStream = null;
      }
    }

    if (!clientAborted && failedFiles.length > 0) {
      const report = [
        "Some photographs could not be included in this archive:",
        "",
        ...failedFiles.map((f) => `- ${f.filename}: ${f.reason}`),
        "",
      ].join("\n");
      archive.append(report, { name: "_download_errors.txt" });
    }

    if (!clientAborted) {
      await archive.finalize();
    }
  } finally {
    res.removeListener("close", onClose);
    destroyStreamSafely(activeStream);
  }
}
