"use client";

import { useState, useRef, useCallback, useMemo } from "react";
import {
  Upload,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  HardDrive,
  FolderCheck,
} from "lucide-react";
import toast from "react-hot-toast";
import type { DriveUploadCategory } from "@/types";
import {
  completeDriveUpload,
  formatBytes,
  initDriveUpload,
  uploadFileToDriveResumable,
} from "@/lib/api";

const CATEGORIES: DriveUploadCategory[] = [
  "Traditional",
  "Candid",
  "Camera 1",
  "Camera 2",
  "Drone",
  "Other",
];

const MAX_CONCURRENCY = 4;
const MAX_RETRIES = 3;
const VISIBLE_QUEUE_LIMIT = 80;

interface QueueItem {
  id: string;
  file: File;
  category: DriveUploadCategory;
  status: "pending" | "uploading" | "retrying" | "done" | "error";
  progress: number;
  loadedBytes: number;
  attempts: number;
  error?: string;
}

interface Props {
  token: string;
  clientId: string;
  albumId: string | null;
  quotaBytes: number;
  usedBytes: number;
  foldersInitialized: boolean;
  onUploadComplete: () => Promise<void> | void;
}

async function readImageDimensions(
  file: File
): Promise<{ width?: number; height?: number }> {
  try {
    const bmp = await createImageBitmap(file);
    const dims = { width: bmp.width, height: bmp.height };
    bmp.close();
    return dims;
  } catch {
    return {};
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function DriveUploadPanel({
  token,
  clientId,
  albumId,
  quotaBytes,
  usedBytes,
  foldersInitialized,
  onUploadComplete,
}: Props) {
  const [category, setCategory] = useState<DriveUploadCategory>("Traditional");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stopRequestedRef = useRef(false);
  const nextIdRef = useRef(1);

  const remainingBytes = Math.max(0, quotaBytes - usedBytes);

  const stats = useMemo(() => {
    let done = 0;
    let failed = 0;
    let pending = 0;
    let active = 0;
    let totalBytes = 0;
    let loadedBytes = 0;
    for (const item of queue) {
      totalBytes += item.file.size;
      if (item.status === "done") {
        done++;
        loadedBytes += item.file.size;
      } else if (item.status === "error") {
        failed++;
      } else if (item.status === "uploading" || item.status === "retrying") {
        active++;
        loadedBytes += item.loadedBytes;
      } else {
        pending++;
      }
    }
    const overallPct =
      totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
    return { done, failed, pending, active, totalBytes, loadedBytes, overallPct };
  }, [queue]);

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const additions: QueueItem[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) continue;
        additions.push({
          id: `q-${nextIdRef.current++}`,
          file,
          category,
          status: "pending",
          progress: 0,
          loadedBytes: 0,
          attempts: 0,
        });
      }
      if (additions.length === 0) {
        toast.error("No supported image files found");
        return;
      }
      setQueue((prev) => [...prev, ...additions]);
    },
    [category]
  );

  const updateItem = useCallback((id: string, patch: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const uploadSingleWithRetry = useCallback(
    async (item: QueueItem) => {
      const dims = await readImageDimensions(item.file);
      let lastError = "Upload failed";

      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        if (stopRequestedRef.current) return;
        updateItem(item.id, {
          status: attempt === 1 ? "uploading" : "retrying",
          attempts: attempt,
          progress: 0,
          loadedBytes: 0,
          error: undefined,
        });

        try {
          const mimeType = item.file.type || "image/jpeg";
          const init = await initDriveUpload(token, clientId, {
            filename: item.file.name,
            mimeType,
            fileSize: item.file.size,
            category: item.category,
            albumId,
          });

          const driveFileId = await uploadFileToDriveResumable(
            init.uploadUrl,
            item.file,
            (loaded, total) => {
              const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
              updateItem(item.id, { progress: pct, loadedBytes: loaded });
            }
          );

          await completeDriveUpload(token, clientId, {
            driveFileId,
            driveFolderId: init.driveFolderId,
            category: init.category,
            albumId,
            filename: item.file.name,
            mimeType,
            fileSize: item.file.size,
            width: dims.width,
            height: dims.height,
          });

          updateItem(item.id, {
            status: "done",
            progress: 100,
            loadedBytes: item.file.size,
            error: undefined,
          });
          return;
        } catch (err) {
          lastError = err instanceof Error ? err.message : "Upload failed";
          // Do not retry quota violations (non-transient).
          if (/quota exceeded/i.test(lastError)) break;
          if (attempt < MAX_RETRIES) {
            await sleep(1000 * Math.pow(2, attempt - 1));
          }
        }
      }

      updateItem(item.id, {
        status: "error",
        progress: 0,
        loadedBytes: 0,
        error: lastError,
      });
    },
    [token, clientId, albumId, updateItem]
  );

  const runQueue = useCallback(
    async (itemsToRun: QueueItem[]) => {
      if (itemsToRun.length === 0) return;

      const bytesNeeded = itemsToRun.reduce((sum, it) => sum + it.file.size, 0);
      if (bytesNeeded > remainingBytes) {
        toast.error(
          `Not enough storage quota. Remaining: ${formatBytes(remainingBytes)}, selected: ${formatBytes(bytesNeeded)}`
        );
        return;
      }

      stopRequestedRef.current = false;
      setRunning(true);
      const toastId = toast.loading(
        `Uploading ${itemsToRun.length} photo${itemsToRun.length === 1 ? "" : "s"} to Google Drive…`
      );

      let cursor = 0;
      const worker = async () => {
        while (!stopRequestedRef.current) {
          const idx = cursor++;
          if (idx >= itemsToRun.length) break;
          await uploadSingleWithRetry(itemsToRun[idx]);
        }
      };

      const workerCount = Math.min(MAX_CONCURRENCY, itemsToRun.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      setRunning(false);
      await onUploadComplete();
      toast.success("Upload batch finished", { id: toastId });
    },
    [remainingBytes, uploadSingleWithRetry, onUploadComplete]
  );

  const handleStart = () => {
    const pendingItems = queue.filter((it) => it.status === "pending");
    void runQueue(pendingItems);
  };

  const handleRetryFailed = () => {
    const failedItems = queue.filter((it) => it.status === "error");
    void runQueue(failedItems);
  };

  const handleClearCompleted = () => {
    setQueue((prev) => prev.filter((it) => it.status !== "done"));
  };

  const handleClearAll = () => {
    if (running) return;
    setQueue([]);
  };

  const quotaPct =
    quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

  const visibleItems = queue.slice(0, VISIBLE_QUEUE_LIMIT);
  const hiddenCount = Math.max(0, queue.length - visibleItems.length);

  return (
    <section className="bg-white border border-stone-200 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xs tracking-widest uppercase text-stone-500 flex items-center gap-2">
            <HardDrive size={14} />
            Google Drive Bulk Upload
          </h2>
          <p className="text-xs text-stone-400 mt-1">
            Resumable direct upload ({MAX_CONCURRENCY} concurrent · up to {MAX_RETRIES}{" "}
            retries). Private Drive folders only — zero public links.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-stone-500">
          {foldersInitialized && (
            <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 text-[10px] tracking-wider uppercase">
              <FolderCheck size={11} />
              Folders Ready
            </span>
          )}
          <span>
            {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({quotaPct}%)
          </span>
        </div>
      </div>

      {/* Category selector + dropzone */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <label className="text-xs tracking-widest uppercase text-stone-500 flex-shrink-0">
          Target Category
        </label>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs border transition-colors ${
                category === cat
                  ? "bg-stone-900 border-stone-900 text-white"
                  : "bg-white border-stone-200 text-stone-600 hover:border-stone-900"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
          dragOver
            ? "border-stone-900 bg-stone-100"
            : "border-stone-200 bg-stone-50/50 hover:border-stone-400"
        }`}
      >
        <Upload size={22} className="mx-auto mb-2 text-stone-400" />
        <p className="text-sm text-stone-700">
          Drag &amp; drop photos here, or <span className="underline">browse files</span>
        </p>
        <p className="text-xs text-stone-400 mt-1">
          Files queued will upload to <strong>{category}</strong> in this client&apos;s
          private Drive folder. Supports hundreds of files in controlled batches.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {/* Queue controls & overall progress */}
      {queue.length > 0 && (
        <div className="space-y-4">
          <div className="bg-stone-50 border border-stone-200 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-stone-800">
                Overall Progress: {stats.done} / {queue.length} uploaded ({stats.overallPct}%)
              </span>
              <span className="text-stone-500">
                {formatBytes(stats.loadedBytes)} / {formatBytes(stats.totalBytes)}
                {stats.failed > 0 ? ` · ${stats.failed} failed` : ""}
              </span>
            </div>
            <div className="h-2 w-full bg-stone-200 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  stats.failed > 0 && !running && stats.pending === 0
                    ? "bg-amber-500"
                    : "bg-stone-900"
                }`}
                style={{ width: `${stats.overallPct}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={running || stats.pending === 0}
                onClick={handleStart}
                className="inline-flex items-center gap-1.5 bg-stone-900 text-white text-xs tracking-widest uppercase px-4 py-2 hover:bg-stone-700 disabled:opacity-40"
              >
                <Upload size={12} />
                {running
                  ? `Uploading (${stats.active} active)…`
                  : `Upload ${stats.pending} Pending`}
              </button>

              {stats.failed > 0 && (
                <button
                  type="button"
                  disabled={running}
                  onClick={handleRetryFailed}
                  className="inline-flex items-center gap-1.5 border border-amber-300 bg-amber-50 text-amber-900 text-xs tracking-widest uppercase px-3 py-2 hover:bg-amber-100 disabled:opacity-40"
                >
                  <RefreshCw size={12} />
                  Retry Failed ({stats.failed})
                </button>
              )}

              {stats.done > 0 && (
                <button
                  type="button"
                  onClick={handleClearCompleted}
                  className="text-xs tracking-widest uppercase border border-stone-200 bg-white text-stone-600 px-3 py-2 hover:border-stone-900"
                >
                  Clear Completed
                </button>
              )}

              <button
                type="button"
                disabled={running}
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 text-xs tracking-widest uppercase text-stone-500 hover:text-red-600 px-2 py-2 ml-auto disabled:opacity-40"
              >
                <Trash2 size={12} />
                Clear Queue
              </button>
            </div>
          </div>

          {/* Per-file progress list */}
          <div className="border border-stone-200 divide-y divide-stone-100 max-h-72 overflow-y-auto">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className="px-3 py-2.5 flex items-center gap-3 text-xs bg-white"
              >
                <div className="flex-shrink-0">
                  {item.status === "done" ? (
                    <CheckCircle2 size={15} className="text-emerald-600" />
                  ) : item.status === "error" ? (
                    <AlertCircle size={15} className="text-red-600" />
                  ) : item.status === "uploading" || item.status === "retrying" ? (
                    <RefreshCw size={14} className="text-stone-700 animate-spin" />
                  ) : (
                    <span className="inline-block w-3.5 h-3.5 rounded-full border border-stone-300" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-stone-800 truncate">
                      {item.file.name}
                    </span>
                    <span className="text-stone-400 flex-shrink-0">
                      {item.category} · {formatBytes(item.file.size)}
                    </span>
                  </div>
                  {(item.status === "uploading" || item.status === "retrying") && (
                    <div className="h-1 bg-stone-100 mt-1.5 overflow-hidden">
                      <div
                        className="h-full bg-stone-900 transition-all"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                  {item.status === "retrying" && (
                    <p className="text-[11px] text-amber-700 mt-0.5">
                      Retrying attempt {item.attempts}/{MAX_RETRIES}…
                    </p>
                  )}
                  {item.status === "error" && item.error && (
                    <p className="text-[11px] text-red-600 mt-0.5 truncate" title={item.error}>
                      {item.error}
                    </p>
                  )}
                </div>

                <span className="text-[11px] text-stone-500 w-10 text-right flex-shrink-0">
                  {item.status === "done"
                    ? "100%"
                    : item.status === "uploading" || item.status === "retrying"
                    ? `${item.progress}%`
                    : item.status === "error"
                    ? "Fail"
                    : "Wait"}
                </span>
              </div>
            ))}
          </div>

          {hiddenCount > 0 && (
            <p className="text-xs text-stone-400 text-center">
              Showing first {VISIBLE_QUEUE_LIMIT} items of {queue.length} (+{hiddenCount}{" "}
              more queued; all items will upload in order).
            </p>
          )}
        </div>
      )}
    </section>
  );
}
