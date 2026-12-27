"use client";

import { useState, useCallback } from "react";
import useSWR from "swr";
import toast from "react-hot-toast";
import {
  Download,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  FileSpreadsheet,
  FileJson,
  Grid3X3,
  List,
  Clock,
  CheckCircle2,
  AlertCircle,
  ZoomIn,
  X,
  ChevronLeft,
  ChevronRight,
  ImageOff,
} from "lucide-react";
import type {
  AdminClientSelectionsResponse,
  AdminSelectedPhoto,
  Client,
} from "@/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  downloadAdminClientSelectionsZip,
  exportAdminClientSelections,
  formatBytes,
  formatTimestamp,
  getAdminClientPhotoDownloadUrl,
  getAdminClientSelections,
  markClientSelectionsReviewed,
  setClientSelectionLock,
} from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

function fetcher(url: string, token: string) {
  return fetch(url, { headers: { Authorization: `Bearer ${token}` } }).then((r) => {
    if (!r.ok) throw new Error("Request failed");
    return r.json();
  });
}

interface Props {
  token: string;
}

function AdminLightbox({
  photos,
  index,
  onClose,
  onNavigate,
  onDownload,
}: {
  photos: AdminSelectedPhoto[];
  index: number;
  onClose: () => void;
  onNavigate: (next: number) => void;
  onDownload: (photo: AdminSelectedPhoto) => void;
}) {
  const photo = photos[index];
  if (!photo) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/95 flex flex-col"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between px-4 sm:px-6 py-4 gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-white/90 text-xs font-mono truncate">
            {photo.filename} ({index + 1} / {photos.length})
          </p>
          <p className="text-white/45 text-[11px] font-mono truncate">
            ID: {photo.photo_id}
            {photo.selected_at ? ` · Selected ${formatTimestamp(photo.selected_at)}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => onDownload(photo)}
            className="flex items-center gap-1.5 bg-stone-800 text-white px-3 py-2 text-xs rounded hover:bg-stone-700"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-2 text-white/60 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        className="flex-1 relative flex items-center justify-center p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onNavigate(index - 1)}
          aria-label="Previous photo"
          className="absolute left-3 p-2.5 rounded-full bg-stone-900/70 text-white hover:bg-stone-800 disabled:opacity-20"
        >
          <ChevronLeft size={22} />
        </button>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolveMediaUrl(photo.preview_url)}
          alt={photo.filename}
          className="max-h-full max-w-full object-contain"
        />

        <button
          type="button"
          disabled={index >= photos.length - 1}
          onClick={() => onNavigate(index + 1)}
          aria-label="Next photo"
          className="absolute right-3 p-2.5 rounded-full bg-stone-900/70 text-white hover:bg-stone-800 disabled:opacity-20"
        >
          <ChevronRight size={22} />
        </button>
      </div>
    </div>
  );
}

function SelectedThumb({
  photo,
  onZoom,
  onDownload,
}: {
  photo: AdminSelectedPhoto;
  onZoom: () => void;
  onDownload: () => void;
}) {
  const [imgError, setImgError] = useState(false);
  const thumbSrc = resolveMediaUrl(photo.thumbnail_url);

  return (
    <div className="bg-white border border-stone-200 overflow-hidden group">
      <div
        onClick={onZoom}
        className="relative aspect-square bg-stone-100 cursor-pointer overflow-hidden"
      >
        {imgError || !thumbSrc ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-stone-400">
            <ImageOff size={20} />
            <span className="text-[10px] px-2 truncate max-w-full">
              {photo.filename}
            </span>
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={thumbSrc}
            alt={photo.filename}
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}
        <div className="absolute inset-0 bg-stone-950/0 group-hover:bg-stone-950/35 transition-colors flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onZoom();
            }}
            aria-label={`Preview ${photo.filename}`}
            className="p-2 bg-stone-950/80 text-white rounded hover:bg-stone-900"
            title="Preview"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownload();
            }}
            aria-label={`Download ${photo.filename}`}
            className="p-2 bg-stone-950/80 text-white rounded hover:bg-stone-900"
            title="Download original"
          >
            <Download size={13} />
          </button>
        </div>
      </div>

      <div className="px-2.5 py-2 space-y-0.5">
        <p className="text-xs font-mono text-stone-800 truncate" title={photo.filename}>
          {photo.filename}
        </p>
        <p className="text-[10px] text-stone-400 truncate" title={photo.photo_id}>
          ID: {photo.photo_id.slice(0, 8)}…
        </p>
        <p className="text-[10px] text-stone-500 truncate">
          {photo.selected_at ? formatTimestamp(photo.selected_at) : "—"}
        </p>
      </div>
    </div>
  );
}

function ClientSelectionCard({
  client,
  token,
  onRefreshClients,
}: {
  client: Client;
  token: string;
  onRefreshClients: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [exporting, setExporting] = useState<"csv" | "json" | null>(null);
  const [copied, setCopied] = useState(false);
  const [lockConfirmOpen, setLockConfirmOpen] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const { data: detail, mutate: mutateDetail } = useSWR<AdminClientSelectionsResponse>(
    open ? [`selections-detail`, client.id, token] : null,
    () => getAdminClientSelections(token, client.id)
  );

  const locked = Boolean(detail?.client.selections_locked ?? client.selections_locked);
  const hasModified = Boolean(
    detail?.client.has_modified_selections ?? client.has_modified_selections
  );
  const totalPhotos = Number(detail?.client.total_photos ?? client.total_photos ?? 0);
  const selectedCount = Number(
    detail?.client.selected_count ?? client.selected_photos ?? 0
  );
  const lastUpdated =
    detail?.client.last_selection_updated_at ?? client.last_selection_updated_at;
  const selectedPhotos = detail?.selected ?? [];

  const handleToggleLock = useCallback(async () => {
    setLockBusy(true);
    try {
      const nextLocked = !locked;
      await setClientSelectionLock(token, client.id, nextLocked);
      toast.success(
        nextLocked
          ? `Selections locked for ${client.name}`
          : `Selections unlocked for ${client.name}`
      );
      setLockConfirmOpen(false);
      await Promise.all([mutateDetail(), onRefreshClients()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update lock status");
    } finally {
      setLockBusy(false);
    }
  }, [locked, token, client.id, client.name, mutateDetail, onRefreshClients]);

  const handleMarkReviewed = useCallback(async () => {
    try {
      await markClientSelectionsReviewed(token, client.id);
      toast.success("Marked selections as reviewed");
      await Promise.all([mutateDetail(), onRefreshClients()]);
    } catch {
      toast.error("Failed to mark reviewed");
    }
  }, [token, client.id, mutateDetail, onRefreshClients]);

  const handleZipDownload = useCallback(async () => {
    setDownloadingZip(true);
    const toastId = toast.loading(`Preparing ZIP for ${client.name}...`);
    try {
      const blob = await downloadAdminClientSelectionsZip(token, client.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug =
        client.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
        "client";
      a.href = url;
      a.download = `${slug}-album-selections.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("ZIP download started", { id: toastId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ZIP download failed", {
        id: toastId,
      });
    } finally {
      setDownloadingZip(false);
    }
  }, [token, client.id, client.name]);

  const handleExport = useCallback(
    async (format: "csv" | "json") => {
      setExporting(format);
      try {
        const blob = await exportAdminClientSelections(token, client.id, format);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const slug =
          client.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
          "client";
        a.href = url;
        a.download = `${slug}-selected-photos.${format}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${format.toUpperCase()} list`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Export failed");
      } finally {
        setExporting(null);
      }
    },
    [token, client.id, client.name]
  );

  const handleCopyList = useCallback(async () => {
    const text = selectedPhotos
      .map((p) => `${p.photo_id}\t${p.filename}`)
      .join("\n");
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied photo IDs & filenames");
    setTimeout(() => setCopied(false), 2000);
  }, [selectedPhotos]);

  const handleSingleDownload = useCallback(
    async (photo: AdminSelectedPhoto) => {
      try {
        const { url, filename } = await getAdminClientPhotoDownloadUrl(
          token,
          client.id,
          photo.photo_id
        );
        const resolvedUrl = resolveMediaUrl(url);
        const a = document.createElement("a");
        a.href = resolvedUrl;
        a.download = filename;
        if (/^https?:\/\//i.test(resolvedUrl)) {
          a.target = "_blank";
        }
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast.success("Download started");
      } catch {
        toast.error("Download failed");
      }
    },
    [token, client.id]
  );

  return (
    <div className="bg-white border border-stone-200 overflow-hidden">
      {/* Header summary row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 hover:bg-stone-50 transition-colors">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex-1 text-left min-w-0"
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-stone-900">{client.name}</p>
            <span
              className={`inline-flex items-center gap-1 text-[10px] tracking-wider uppercase font-medium px-2 py-0.5 border ${
                locked
                  ? "bg-amber-50 border-amber-300 text-amber-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-700"
              }`}
            >
              {locked ? <Lock size={10} /> : <CheckCircle2 size={10} />}
              {locked ? "Locked" : "Open"}
            </span>
            {hasModified && (
              <span className="inline-flex items-center gap-1 text-[10px] tracking-wider uppercase font-medium px-2 py-0.5 bg-sky-50 border border-sky-200 text-sky-800">
                <AlertCircle size={10} />
                Modified
              </span>
            )}
          </div>
          <p className="text-stone-400 text-xs mt-0.5 truncate">
            {client.email}
            {client.gallery_title && client.gallery_title !== client.name
              ? ` · ${client.gallery_title}`
              : ""}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-stone-500">
            <span>
              Total uploaded: <strong className="text-stone-800">{totalPhotos}</strong>
            </span>
            <span>
              Selected: <strong className="text-rose-700">{selectedCount}</strong>
            </span>
            <span className="flex items-center gap-1">
              <Clock size={11} className="text-stone-400" />
              Last update: {formatTimestamp(lastUpdated)}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setLockConfirmOpen(true)}
            className={`inline-flex items-center gap-1.5 text-xs tracking-widest uppercase px-3 py-2 border transition-colors ${
              locked
                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "border-stone-300 text-stone-700 hover:border-stone-900 hover:text-stone-900"
            }`}
          >
            {locked ? <Unlock size={12} /> : <Lock size={12} />}
            {locked ? "Unlock" : "Lock"}
          </button>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? `Collapse ${client.name}` : `Expand ${client.name}`}
            className="inline-flex items-center gap-1 text-xs tracking-widest uppercase px-3 py-2 border border-stone-200 text-stone-600 hover:border-stone-900 hover:text-stone-900"
          >
            {open ? "Hide" : "Inspect"}
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Expanded selections detail */}
      {open && (
        <div className="border-t border-stone-200 bg-stone-50/70">
          {/* Action bar */}
          <div className="px-5 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedCount === 0 || downloadingZip}
                onClick={() => void handleZipDownload()}
                className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase bg-stone-900 text-white px-3 py-2 hover:bg-stone-700 disabled:opacity-40"
              >
                <Download size={12} />
                {downloadingZip ? "Preparing…" : "Download ZIP"}
              </button>

              <button
                type="button"
                disabled={selectedCount === 0 || exporting !== null}
                onClick={() => void handleExport("csv")}
                className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase border border-stone-300 bg-white text-stone-700 px-3 py-2 hover:border-stone-900 disabled:opacity-40"
              >
                <FileSpreadsheet size={12} />
                Export CSV
              </button>

              <button
                type="button"
                disabled={selectedCount === 0 || exporting !== null}
                onClick={() => void handleExport("json")}
                className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase border border-stone-300 bg-white text-stone-700 px-3 py-2 hover:border-stone-900 disabled:opacity-40"
              >
                <FileJson size={12} />
                JSON
              </button>

              <button
                type="button"
                disabled={selectedPhotos.length === 0}
                onClick={() => void handleCopyList()}
                className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase border border-stone-300 bg-white text-stone-700 px-3 py-2 hover:border-stone-900 disabled:opacity-40"
              >
                {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                {copied ? "Copied" : "Copy IDs & Names"}
              </button>

              {hasModified && (
                <button
                  type="button"
                  onClick={() => void handleMarkReviewed()}
                  className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase border border-sky-300 bg-sky-50 text-sky-900 px-3 py-2 hover:bg-sky-100"
                >
                  <CheckCircle2 size={12} />
                  Mark Reviewed
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                className={`p-1.5 rounded border ${
                  viewMode === "grid"
                    ? "bg-white border-stone-900 text-stone-900"
                    : "border-transparent text-stone-400 hover:text-stone-700"
                }`}
              >
                <Grid3X3 size={14} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="List view"
                className={`p-1.5 rounded border ${
                  viewMode === "list"
                    ? "bg-white border-stone-900 text-stone-900"
                    : "border-transparent text-stone-400 hover:text-stone-700"
                }`}
              >
                <List size={14} />
              </button>
            </div>
          </div>

          {/* Selection content */}
          <div className="p-5">
            {!detail ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="aspect-square bg-stone-200 animate-pulse" />
                ))}
              </div>
            ) : selectedPhotos.length === 0 ? (
              <p className="text-stone-400 text-sm text-center py-10">
                This client has not selected any photographs for their album yet.
              </p>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {selectedPhotos.map((photo, idx) => (
                  <SelectedThumb
                    key={photo.photo_id}
                    photo={photo}
                    onZoom={() => setLightboxIndex(idx)}
                    onDownload={() => void handleSingleDownload(photo)}
                  />
                ))}
              </div>
            ) : (
              <div className="bg-white border border-stone-200 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Photo ID</th>
                      <th className="py-2.5 px-3">Filename</th>
                      <th className="py-2.5 px-3">Selected At</th>
                      <th className="py-2.5 px-3">Size</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {selectedPhotos.map((photo, idx) => (
                      <tr key={photo.photo_id} className="hover:bg-stone-50">
                        <td className="py-2 px-3 text-stone-400">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono text-stone-500">
                          {photo.photo_id}
                        </td>
                        <td className="py-2 px-3 font-mono text-stone-800">
                          {photo.filename}
                        </td>
                        <td className="py-2 px-3 text-stone-500 whitespace-nowrap">
                          {formatTimestamp(photo.selected_at)}
                        </td>
                        <td className="py-2 px-3 text-stone-500 whitespace-nowrap">
                          {formatBytes(photo.file_size)}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleSingleDownload(photo)}
                            className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-900 uppercase tracking-wider"
                          >
                            <Download size={12} />
                            Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={lockConfirmOpen}
        title={
          locked
            ? `Unlock selections for ${client.name}?`
            : `Lock selections for ${client.name}?`
        }
        description={
          locked
            ? "The client will be able to add and remove favourites in My Album Selections again."
            : "The client will still be able to view and download all photos, but will no longer be able to add or remove favourites until you unlock selections."
        }
        confirmLabel={locked ? "Unlock Selections" : "Lock Selections"}
        busy={lockBusy}
        onConfirm={handleToggleLock}
        onCancel={() => setLockConfirmOpen(false)}
      />

      {lightboxIndex !== null && selectedPhotos.length > 0 && (
        <AdminLightbox
          photos={selectedPhotos}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onDownload={(p) => void handleSingleDownload(p)}
        />
      )}
    </div>
  );
}

export default function SelectionsPanel({ token }: Props) {
  const { data: clients, mutate } = useSWR<Client[]>(
    `${API_URL}/api/admin/clients`,
    (url: string) => fetcher(url, token)
  );

  if (!clients) {
    return (
      <div>
        <h2 className="text-2xl font-light text-stone-900 mb-8">Client Selections</h2>
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-stone-100 animate-pulse rounded" />
          ))}
        </div>
      </div>
    );
  }

  const totalSelected = clients.reduce(
    (sum, c) => sum + Number(c.selected_photos ?? 0),
    0
  );
  const lockedCount = clients.filter((c) => c.selections_locked).length;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
        <div>
          <h2 className="text-2xl font-light text-stone-900">
            Album Selections Management
          </h2>
          <p className="text-sm text-stone-500 mt-1">
            Inspect each client&apos;s album favourites, download ZIP archives, export ID lists,
            and lock or unlock selections.
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-stone-500">
          <span>
            <strong className="text-stone-900">{clients.length}</strong> client
            {clients.length !== 1 ? "s" : ""}
          </span>
          <span>
            <strong className="text-rose-700">{totalSelected}</strong> total selected
          </span>
          <span>
            <strong className="text-amber-700">{lockedCount}</strong> locked
          </span>
        </div>
      </div>

      {clients.length === 0 ? (
        <div className="text-center py-16 text-stone-400 text-sm bg-white border border-stone-200">
          No client accounts yet. Create a client first to manage their album selections.
        </div>
      ) : (
        <div className="space-y-3">
          {clients.map((client) => (
            <ClientSelectionCard
              key={client.id}
              client={client}
              token={token}
              onRefreshClients={() => void mutate()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
