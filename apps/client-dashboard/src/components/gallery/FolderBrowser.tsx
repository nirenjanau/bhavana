"use client";

import { useState, useCallback, useEffect } from "react";
import useSWR from "swr";
import toast from "react-hot-toast";
import { ChevronRight, Folder as FolderIcon, Home } from "lucide-react";
import type { TreeResponse, Photo } from "@/types";
import PhotoCard from "./PhotoCard";
import PhotoLightbox from "./PhotoLightbox";
import { toggleSelect, getDownloadUrl, ApiError } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const FOLDER_PAGE_LIMIT = 60;

function fetcher([url, token]: [string, string]) {
  return fetch(url, { headers: { Authorization: `Bearer ${token}` } }).then((r) => {
    if (!r.ok) throw new Error("Request failed");
    return r.json();
  });
}

interface Props {
  token: string;
  folderId: string | null;
  onNavigate: (folderId: string | null) => void;
  onStatsChange?: () => void;
  locked?: boolean;
  multiSelectMode?: boolean;
  checkedIds?: Set<string>;
  onToggleCheck?: (id: string) => void;
  refreshKey?: number;
}

export default function FolderBrowser({
  token,
  folderId,
  onNavigate,
  onStatsChange,
  locked = false,
  multiSelectMode = false,
  checkedIds,
  onToggleCheck,
  refreshKey = 0,
}: Props) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
    setLightboxIndex(null);
  }, [folderId]);

  const key = folderId
    ? `${API_URL}/api/gallery/tree?parent_id=${folderId}&page=${page}&limit=${FOLDER_PAGE_LIMIT}&_r=${refreshKey}`
    : `${API_URL}/api/gallery/tree?page=${page}&limit=${FOLDER_PAGE_LIMIT}&_r=${refreshKey}`;

  const { data, mutate } = useSWR<TreeResponse>(
    [key, token],
    fetcher,
    { keepPreviousData: true }
  );

  const handleSelect = useCallback(
    async (photoId: string) => {
      try {
        const r = await toggleSelect(photoId, token);
        await mutate(
          (prev) =>
            prev
              ? {
                  ...prev,
                  photos: prev.photos.map((p) =>
                    p.id === photoId
                      ? { ...p, is_selected: r.is_selected, selected_at: r.selected_at }
                      : p
                  ),
                }
              : prev,
          false
        );
        toast(
          r.is_selected
            ? "Added to My Album Selections"
            : "Removed from My Album Selections"
        );
        onStatsChange?.();
      } catch (err) {
        if (err instanceof ApiError && err.status === 423) {
          toast.error(err.message);
          onStatsChange?.();
        } else {
          toast.error("Failed to update selection");
        }
      }
    },
    [token, mutate, onStatsChange]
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

  const breadcrumb = data?.breadcrumb ?? [];
  const folders = data?.folders ?? [];
  const photos = data?.photos ?? [];
  const pagination = data?.pagination;

  return (
    <div>
      {/* Breadcrumb */}
      <nav
        aria-label="Gallery folders breadcrumb"
        className="flex items-center gap-1 text-sm mb-6 overflow-x-auto pb-1"
      >
        <button
          type="button"
          onClick={() => onNavigate(null)}
          className={`flex items-center gap-1 px-2 py-1 rounded hover:bg-stone-100 whitespace-nowrap ${
            folderId ? "text-stone-500" : "text-stone-900 font-medium"
          }`}
        >
          <Home size={14} />
          My Gallery
        </button>
        {breadcrumb.map((c) => (
          <span key={c.id} className="flex items-center gap-1.5 whitespace-nowrap">
            <ChevronRight size={14} className="text-stone-300" />
            <button
              type="button"
              onClick={() => onNavigate(c.id)}
              className={`px-2 py-1 rounded hover:bg-stone-100 ${
                c.id === folderId ? "text-stone-900 font-medium" : "text-stone-500"
              }`}
            >
              {c.title}
            </button>
          </span>
        ))}
      </nav>

      {/* Folders */}
      {!data ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mb-10">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-stone-100 animate-pulse rounded" />
          ))}
        </div>
      ) : folders.length > 0 ? (
        <section className="mb-10">
          <h3 className="text-xs tracking-widest uppercase text-stone-400 mb-3">
            Folders
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {folders.map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={() => onNavigate(f.id)}
                className="text-left bg-white border border-stone-200 hover:border-stone-900 transition-colors p-4"
              >
                <FolderIcon size={28} className="text-stone-500 mb-3" />
                <p className="text-stone-900 font-medium text-sm truncate">
                  {f.title}
                </p>
                <p className="text-stone-400 text-xs mt-0.5">
                  {Number(f.folder_count) > 0
                    ? `${f.folder_count} subfolder${Number(f.folder_count) === 1 ? "" : "s"} · `
                    : ""}
                  {f.photo_count} photo{Number(f.photo_count) === 1 ? "" : "s"}
                </p>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Photos in current folder */}
      {photos.length > 0 ? (
        <section>
          {folders.length > 0 && (
            <h3 className="text-xs tracking-widest uppercase text-stone-400 mb-3">
              Photos
            </h3>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
            {photos.map((photo, i) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                onSelect={handleSelect}
                onZoom={() => setLightboxIndex(i)}
                onDownload={handleDownload}
                locked={locked}
                multiSelectMode={multiSelectMode}
                isChecked={checkedIds?.has(photo.id) ?? false}
                onToggleCheck={onToggleCheck}
              />
            ))}
          </div>

          {pagination && pagination.pages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-10">
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex(null);
                  setPage((p) => Math.max(1, p - 1));
                }}
                disabled={page === 1}
                className="px-4 py-2 text-xs tracking-widest uppercase border border-stone-200 text-stone-500 hover:border-stone-900 hover:text-stone-900 transition-colors disabled:opacity-30"
              >
                Previous
              </button>
              <span className="text-stone-400 text-xs px-4">
                {page} / {pagination.pages} ({pagination.total.toLocaleString()} photos)
              </span>
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex(null);
                  setPage((p) => Math.min(pagination.pages, p + 1));
                }}
                disabled={page === pagination.pages}
                className="px-4 py-2 text-xs tracking-widest uppercase border border-stone-200 text-stone-500 hover:border-stone-900 hover:text-stone-900 transition-colors disabled:opacity-30"
              >
                Next
              </button>
            </div>
          )}
        </section>
      ) : (
        folders.length === 0 &&
        data && (
          <div className="border border-dashed border-stone-200 bg-white p-12 text-center">
            <FolderIcon size={32} className="mx-auto mb-4 text-stone-300" />
            <p className="text-stone-500 text-sm">
              {folderId
                ? "This folder is empty — your photographer hasn't added anything here yet."
                : "No folders yet. Your photographer will organise your photos into folders soon."}
            </p>
            {folderId && (
              <button
                type="button"
                onClick={() => onNavigate(null)}
                className="mt-4 text-xs tracking-widest uppercase text-stone-500 hover:text-stone-900"
              >
                ← Back to My Gallery
              </button>
            )}
          </div>
        )
      )}

      {lightboxIndex !== null && photos.length > 0 && (
        <PhotoLightbox
          photos={photos}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onSelect={handleSelect}
          onDownload={handleDownload}
          locked={locked}
        />
      )}
    </div>
  );
}
