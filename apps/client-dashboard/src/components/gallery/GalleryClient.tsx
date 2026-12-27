"use client";

import { useState, useCallback, useRef } from "react";
import useSWR from "swr";
import { signOut } from "next-auth/react";
import {
  Download,
  Heart,
  LogOut,
  Grid2X2,
  Grid3X3,
  FolderTree,
  Lock,
  CheckSquare,
  X,
  Clock,
  CheckCircle2,
  Image as ImageIcon,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Filter, GalleryResponse, GalleryStats, Photo } from "@/types";
import PhotoCard from "./PhotoCard";
import PhotoLightbox from "./PhotoLightbox";
import FolderBrowser from "./FolderBrowser";
import {
  toggleSelect,
  bulkSelect,
  bulkDownload,
  getDownloadUrl,
  formatTimestamp,
  ApiError,
} from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

type View = "folders" | "all" | "selected";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const LIMIT = 24;

function fetcher(url: string, token: string) {
  return fetch(url, { headers: { Authorization: `Bearer ${token}` } }).then((r) => {
    if (!r.ok) throw new Error("Request failed");
    return r.json();
  });
}

interface Props {
  userName: string;
  token: string;
}

export default function GalleryClient({ userName, token }: Props) {
  const [view, setView] = useState<View>("folders");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [columns, setColumns] = useState<3 | 4>(4);
  const [downloading, setDownloading] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [folderRefreshKey, setFolderRefreshKey] = useState(0);
  const tabRefs = useRef<Partial<Record<View, HTMLButtonElement | null>>>({});

  const filter: Filter = view === "selected" ? "selected" : "all";
  const flatMode = view !== "folders";

  const galleryKey = `${API_URL}/api/gallery?filter=${filter}&page=${page}&limit=${LIMIT}`;
  const statsKey = `${API_URL}/api/gallery/stats`;

  const { data: gallery, mutate: mutateGallery } = useSWR<GalleryResponse>(
    flatMode ? galleryKey : null,
    (url: string) => fetcher(url, token),
    { keepPreviousData: true }
  );

  const { data: stats, mutate: mutateStats } = useSWR<GalleryStats>(
    statsKey,
    (url: string) => fetcher(url, token)
  );

  const isLocked = Boolean(stats?.selections_locked);

  const switchTab = (next: View) => {
    setView(next);
    setPage(1);
    setLightboxIndex(null);
    tabRefs.current[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const handleToggleCheck = useCallback((photoId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  }, []);

  const clearChecked = useCallback(() => {
    setCheckedIds(new Set());
    setMultiSelectMode(false);
  }, []);

  const handleSelect = useCallback(
    async (photoId: string) => {
      try {
        const result = await toggleSelect(photoId, token);
        await mutateGallery(
          (prev) => {
            if (!prev) return prev;
            if (view === "selected" && !result.is_selected) {
              return {
                ...prev,
                photos: prev.photos.filter((p) => p.id !== photoId),
                pagination: {
                  ...prev.pagination,
                  total: Math.max(0, prev.pagination.total - 1),
                },
              };
            }
            return {
              ...prev,
              photos: prev.photos.map((p) =>
                p.id === photoId
                  ? {
                      ...p,
                      is_selected: result.is_selected,
                      selected_at: result.selected_at,
                    }
                  : p
              ),
            };
          },
          false
        );
        await mutateStats();
        toast(
          result.is_selected
            ? "Added to My Album Selections"
            : "Removed from My Album Selections"
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 423) {
          toast.error(err.message);
          await mutateStats();
        } else {
          toast.error("Failed to update selection");
        }
      }
    },
    [token, view, mutateGallery, mutateStats]
  );

  const handleBulkSelect = useCallback(
    async (selected: boolean) => {
      const ids = Array.from(checkedIds);
      if (ids.length === 0) return;
      setBulkBusy(true);
      try {
        await bulkSelect(ids, selected, token);
        await Promise.all([mutateGallery(), mutateStats()]);
        setFolderRefreshKey((k) => k + 1);
        toast.success(
          selected
            ? `Added ${ids.length} photo${ids.length === 1 ? "" : "s"} to My Album Selections`
            : `Removed ${ids.length} photo${ids.length === 1 ? "" : "s"} from My Album Selections`
        );
        clearChecked();
      } catch (err) {
        if (err instanceof ApiError && err.status === 423) {
          toast.error(err.message);
          await mutateStats();
        } else {
          toast.error(err instanceof Error ? err.message : "Failed to update selections");
        }
      } finally {
        setBulkBusy(false);
      }
    },
    [checkedIds, token, mutateGallery, mutateStats, clearChecked]
  );

  const triggerZipDownload = useCallback(
    async (photoIds?: string[], label = "Preparing your download...") => {
      setDownloading(true);
      const toastId = toast.loading(label);
      try {
        const blob = await bulkDownload(token, photoIds);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "bhavana-album-selections.zip";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success("Download started!", { id: toastId });
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Download failed",
          { id: toastId }
        );
      } finally {
        setDownloading(false);
      }
    },
    [token]
  );

  const handleDownload = useCallback(
    async (photo: Photo) => {
      try {
        const { url, filename } = await getDownloadUrl(photo.id, token);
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
    [token]
  );

  const tabs: {
    value: View;
    label: string;
    shortLabel: string;
    count?: number;
    icon?: React.ReactNode;
  }[] = [
    {
      value: "folders",
      label: "Folders",
      shortLabel: "Folders",
      icon: <FolderTree size={13} />,
    },
    {
      value: "all",
      label: "All Photos",
      shortLabel: "All",
      count: stats?.total,
      icon: <Grid3X3 size={13} />,
    },
    {
      value: "selected",
      label: "My Album Selections",
      shortLabel: "Selections",
      count: stats?.selected,
      icon: <Heart size={13} className={view === "selected" ? "text-rose-600" : ""} />,
    },
  ];

  const photos = gallery?.photos ?? [];
  const pagination = gallery?.pagination;
  const galleryTitle = stats?.gallery_title || userName;

  return (
    <>
      {/* Header */}
      <header className="sticky top-0 z-40 bg-stone-50/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-serif text-lg sm:text-xl font-light text-stone-900 tracking-widest uppercase truncate">
              Bhavana Studio
            </h1>
            <span className="hidden sm:block text-stone-300">|</span>
            <span className="hidden sm:block text-stone-500 text-sm truncate">
              Welcome, {userName}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            {stats && stats.selected > 0 && (
              <button
                type="button"
                onClick={() => void triggerZipDownload()}
                disabled={downloading}
                className="flex items-center gap-2 text-xs tracking-widest uppercase bg-stone-900 text-white px-3 sm:px-4 py-2.5 hover:bg-stone-700 transition-colors disabled:opacity-60"
              >
                <Download size={13} />
                <span className="hidden sm:inline">
                  Download {stats.selected} Selected
                </span>
                <span className="sm:hidden">{stats.selected}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="p-2 text-stone-400 hover:text-stone-900 transition-colors"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28">
        {/* Wedding Gallery Summary & Stats Bar */}
        <div className="bg-white border border-stone-200 p-4 sm:p-6 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] tracking-widest uppercase text-stone-400">
              Wedding Gallery
            </p>
            <h2 className="font-serif text-2xl font-light text-stone-900 mt-0.5 truncate">
              {galleryTitle}
            </h2>
            {stats?.last_selection_updated_at && (
              <p className="text-xs text-stone-400 mt-1 flex items-center gap-1.5">
                <Clock size={12} />
                Last selection update: {formatTimestamp(stats.last_selection_updated_at)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-sm">
            <div className="flex items-center gap-2 text-stone-600">
              <ImageIcon size={15} className="text-stone-400" />
              <span>
                <strong className="font-medium text-stone-900">
                  {(stats?.total ?? 0).toLocaleString()}
                </strong>{" "}
                photos
              </span>
            </div>
            <button
              type="button"
              onClick={() => switchTab("selected")}
              className="flex items-center gap-2 text-stone-600 hover:text-rose-600 transition-colors"
            >
              <Heart size={15} className="text-rose-500" fill="currentColor" />
              <span>
                <strong className="font-medium text-stone-900">
                  {(stats?.selected ?? 0).toLocaleString()}
                </strong>{" "}
                selected for album
              </span>
            </button>
            <span
              className={`inline-flex items-center gap-1.5 text-xs tracking-wider uppercase font-medium px-2.5 py-1 border ${
                isLocked
                  ? "bg-amber-50 border-amber-300 text-amber-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-700"
              }`}
            >
              {isLocked ? <Lock size={11} /> : <CheckCircle2 size={11} />}
              {isLocked ? "Selections Locked" : "Selections Open"}
            </span>
          </div>
        </div>

        {/* Locked Notice */}
        {isLocked && (
          <div
            role="status"
            className="mb-6 bg-amber-50 border border-amber-300 px-4 py-3.5 flex items-start gap-3 text-amber-900"
          >
            <Lock size={16} className="mt-0.5 flex-shrink-0 text-amber-700" />
            <div className="text-sm">
              <p className="font-medium">
                Your album selections have been finalised and locked
                {stats?.selections_locked_at
                  ? ` on ${formatTimestamp(stats.selections_locked_at)}`
                  : ""}
                .
              </p>
              <p className="text-amber-800/90 mt-0.5">
                You can continue to browse your full gallery, review My Album Selections, and
                download photographs anytime. Adding or removing favourites is disabled —
                please contact Bhavana Studio if you need changes.
              </p>
            </div>
          </div>
        )}

        {/* Tabs + Multi-select toggle + Grid density */}
        <div className="flex items-center justify-between gap-3 mb-6 border-b border-stone-200">
          <div
            role="tablist"
            aria-label="Gallery views"
            className="flex gap-1 overflow-x-auto"
          >
            {tabs.map((tab) => {
              const active = view === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  ref={(el) => {
                    tabRefs.current[tab.value] = el;
                  }}
                  onClick={() => switchTab(tab.value)}
                  className={`flex-none flex items-center gap-1.5 px-3 py-3 text-xs tracking-widest uppercase transition-colors border-b-2 -mb-px whitespace-nowrap ${
                    active
                      ? "border-stone-900 text-stone-900"
                      : "border-transparent text-stone-400 hover:text-stone-700"
                  }`}
                >
                  {tab.icon}
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded ${
                        active
                          ? tab.value === "selected"
                            ? "bg-rose-600 text-white"
                            : "bg-stone-900 text-white"
                          : "bg-stone-100 text-stone-500"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 pb-1">
            <button
              type="button"
              onClick={() => {
                if (multiSelectMode) clearChecked();
                else setMultiSelectMode(true);
              }}
              aria-pressed={multiSelectMode}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] tracking-wider uppercase border transition-colors whitespace-nowrap ${
                multiSelectMode
                  ? "bg-stone-900 border-stone-900 text-white"
                  : "border-stone-200 text-stone-600 hover:border-stone-900 hover:text-stone-900"
              }`}
            >
              <CheckSquare size={13} />
              <span className="hidden sm:inline">
                {multiSelectMode ? "Cancel Select" : "Select Multiple"}
              </span>
              <span className="sm:hidden">{multiSelectMode ? "Done" : "Select"}</span>
            </button>

            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => setColumns(3)}
                aria-label="3 column grid"
                className={`p-1.5 rounded transition-colors ${
                  columns === 3 ? "text-stone-900" : "text-stone-300 hover:text-stone-500"
                }`}
              >
                <Grid2X2 size={16} />
              </button>
              <button
                type="button"
                onClick={() => setColumns(4)}
                aria-label="4 column grid"
                className={`p-1.5 rounded transition-colors ${
                  columns === 4 ? "text-stone-900" : "text-stone-300 hover:text-stone-500"
                }`}
              >
                <Grid3X3 size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Dedicated My Album Selections banner */}
        {view === "selected" && (
          <div className="mb-6 bg-stone-100/70 border border-stone-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="font-serif text-xl font-normal text-stone-900">
                My Album Selections
              </h3>
              <p className="text-sm text-stone-600 mt-0.5">
                {isLocked
                  ? "Your album selection list is locked and ready for album design & printing."
                  : "Photographs marked with a heart appear here and are saved to your account across devices."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {flatMode && photos.length > 0 && multiSelectMode && (
                <button
                  type="button"
                  onClick={() => {
                    const next = new Set(checkedIds);
                    for (const p of photos) next.add(p.id);
                    setCheckedIds(next);
                  }}
                  className="text-xs tracking-widest uppercase border border-stone-300 bg-white text-stone-700 px-3 py-2 hover:border-stone-900 transition-colors"
                >
                  Check Page
                </button>
              )}
              {stats && stats.selected > 0 && (
                <button
                  type="button"
                  onClick={() => void triggerZipDownload()}
                  disabled={downloading}
                  className="flex items-center gap-2 text-xs tracking-widest uppercase bg-stone-900 text-white px-4 py-2.5 hover:bg-stone-700 transition-colors disabled:opacity-60"
                >
                  <Download size={13} />
                  Download All Selected ({stats.selected})
                </button>
              )}
            </div>
          </div>
        )}

        {/* Folder browser */}
        {view === "folders" && (
          <FolderBrowser
            token={token}
            folderId={folderId}
            onNavigate={(id) => setFolderId(id)}
            onStatsChange={() => void mutateStats()}
            locked={isLocked}
            multiSelectMode={multiSelectMode}
            checkedIds={checkedIds}
            onToggleCheck={handleToggleCheck}
            refreshKey={folderRefreshKey}
          />
        )}

        {/* Loading skeleton (flat modes) */}
        {flatMode && photos.length === 0 && !gallery && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-square bg-stone-100 animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty states (flat modes) */}
        {flatMode && photos.length === 0 && gallery && (
          <div className="border border-dashed border-stone-200 bg-white text-center py-20 px-6">
            <Heart size={32} className="mx-auto mb-4 text-stone-300" />
            <p className="text-stone-600 text-sm font-medium">
              {view === "selected"
                ? "No photographs selected for your album yet."
                : "No photos in your gallery yet."}
            </p>
            {view === "selected" && (
              <>
                <p className="text-stone-400 text-xs mt-1 max-w-md mx-auto">
                  Tap the heart icon on any photograph in your gallery to add it to My Album
                  Selections.
                </p>
                <button
                  type="button"
                  onClick={() => switchTab("all")}
                  className="mt-5 inline-flex items-center gap-2 text-xs tracking-widest uppercase border border-stone-300 px-4 py-2 text-stone-700 hover:border-stone-900 hover:text-stone-900 transition-colors"
                >
                  Browse All Photos
                </button>
              </>
            )}
          </div>
        )}

        {/* Photo grid (flat) */}
        {flatMode && photos.length > 0 && (
          <div
            className={`grid gap-2 sm:gap-3 ${
              columns === 3
                ? "grid-cols-2 sm:grid-cols-3"
                : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
            }`}
          >
            {photos.map((photo, i) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                onSelect={handleSelect}
                onZoom={() => setLightboxIndex(i)}
                onDownload={handleDownload}
                locked={isLocked}
                multiSelectMode={multiSelectMode}
                isChecked={checkedIds.has(photo.id)}
                onToggleCheck={handleToggleCheck}
                showSelectedMeta={view === "selected"}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {flatMode && pagination && pagination.pages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-12">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-4 py-2 text-xs tracking-widest uppercase border border-stone-200 text-stone-500 hover:border-stone-900 hover:text-stone-900 transition-colors disabled:opacity-30"
            >
              Previous
            </button>
            <span className="text-stone-400 text-xs px-4">
              {page} / {pagination.pages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
              disabled={page === pagination.pages}
              className="px-4 py-2 text-xs tracking-widest uppercase border border-stone-200 text-stone-500 hover:border-stone-900 hover:text-stone-900 transition-colors disabled:opacity-30"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Multi-select floating action bar */}
      {multiSelectMode && (
        <div className="fixed bottom-4 left-4 right-4 z-40 flex justify-center pointer-events-none">
          <div className="pointer-events-auto bg-stone-900 text-white px-4 py-3 shadow-2xl border border-stone-700 flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-3xl w-full">
            <span className="text-xs tracking-wider uppercase text-stone-300 mr-auto">
              {checkedIds.size} photo{checkedIds.size === 1 ? "" : "s"} checked
            </span>
            {!isLocked && (
              <>
                <button
                  type="button"
                  disabled={checkedIds.size === 0 || bulkBusy}
                  onClick={() => void handleBulkSelect(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs tracking-wider uppercase bg-rose-600 hover:bg-rose-700 text-white transition-colors disabled:opacity-40"
                >
                  <Heart size={12} fill="currentColor" />
                  Add to Album
                </button>
                <button
                  type="button"
                  disabled={checkedIds.size === 0 || bulkBusy}
                  onClick={() => void handleBulkSelect(false)}
                  className="px-3 py-1.5 text-xs tracking-wider uppercase border border-stone-600 hover:border-white text-stone-200 hover:text-white transition-colors disabled:opacity-40"
                >
                  Remove
                </button>
              </>
            )}
            <button
              type="button"
              disabled={checkedIds.size === 0 || downloading}
              onClick={() =>
                void triggerZipDownload(
                  Array.from(checkedIds),
                  `Preparing ZIP for ${checkedIds.size} photo(s)...`
                )
              }
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs tracking-wider uppercase bg-white text-stone-900 hover:bg-stone-200 transition-colors disabled:opacity-40"
            >
              <Download size={12} />
              Download ZIP
            </button>
            <button
              type="button"
              onClick={clearChecked}
              aria-label="Exit multi-select"
              className="p-1.5 text-stone-400 hover:text-white transition-colors"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {lightboxIndex !== null && photos.length > 0 && (
        <PhotoLightbox
          photos={photos}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onSelect={handleSelect}
          onDownload={handleDownload}
          locked={isLocked}
        />
      )}
    </>
  );
}
