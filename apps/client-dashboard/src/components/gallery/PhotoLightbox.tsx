"use client";

import { useEffect, useCallback } from "react";
import Image from "next/image";
import { X, Heart, Download, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import type { Photo } from "@/types";
import { formatTimestamp } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

interface Props {
  photos: Photo[];
  currentIndex: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onSelect: (id: string) => void;
  onDownload: (photo: Photo) => void;
  locked?: boolean;
}

export default function PhotoLightbox({
  photos,
  currentIndex,
  onClose,
  onNavigate,
  onSelect,
  onDownload,
  locked = false,
}: Props) {
  const photo = photos[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < photos.length - 1;

  const prev = useCallback(() => {
    if (hasPrev) onNavigate(currentIndex - 1);
  }, [hasPrev, currentIndex, onNavigate]);

  const next = useCallback(() => {
    if (hasNext) onNavigate(currentIndex + 1);
  }, [hasNext, currentIndex, onNavigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, prev, next]);

  if (!photo) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/95 flex flex-col"
      onClick={onClose}
    >
      {/* Toolbar */}
      <div
        className="flex items-center justify-between px-4 sm:px-6 py-4 flex-shrink-0 gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <p className="text-white/80 text-xs truncate max-w-[160px] sm:max-w-xs">
              {photo.filename}
            </p>
            <span className="text-white/40 text-xs flex-shrink-0">
              {currentIndex + 1} / {photos.length}
            </span>
          </div>
          {photo.is_selected && photo.selected_at && (
            <p className="text-rose-300/80 text-[11px] mt-0.5 truncate">
              Selected {formatTimestamp(photo.selected_at)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Favourite / Select for Album */}
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              if (!locked) onSelect(photo.id);
            }}
            title={
              locked
                ? "Selections are locked by Bhavana Studio"
                : photo.is_selected
                ? "Remove from My Album Selections"
                : "Add to My Album Selections"
            }
            className={`flex items-center gap-1.5 px-3 py-2 text-xs rounded transition-all ${
              photo.is_selected
                ? "bg-rose-600 text-white"
                : "bg-stone-800 text-white hover:bg-rose-600"
            } ${locked ? "opacity-70 cursor-not-allowed" : ""}`}
          >
            {locked ? (
              <Lock size={13} />
            ) : (
              <Heart size={13} fill={photo.is_selected ? "currentColor" : "none"} />
            )}
            <span className="hidden sm:inline">
              {locked
                ? photo.is_selected
                  ? "Selected (Locked)"
                  : "Locked"
                : photo.is_selected
                ? "Selected"
                : "Favourite"}
            </span>
          </button>

          {/* Download */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownload(photo);
            }}
            className="flex items-center gap-1.5 bg-stone-800 text-white px-3 py-2 text-xs rounded hover:bg-stone-700 transition-all"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Download</span>
          </button>

          {/* Close */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-2 text-white/60 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Image area with prev/next arrows */}
      <div
        className="flex-1 relative flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={prev}
          disabled={!hasPrev}
          aria-label="Previous photo"
          className="absolute left-2 sm:left-4 z-10 p-2 sm:p-3 rounded-full bg-stone-900/70 text-white hover:bg-stone-800 transition-all disabled:opacity-20 disabled:cursor-not-allowed"
        >
          <ChevronLeft size={24} />
        </button>

        <div className="relative w-full h-full px-12 sm:px-16 py-4">
          <Image
            src={resolveMediaUrl(photo.preview_url)}
            alt={photo.filename}
            fill
            className="object-contain"
            sizes="100vw"
            priority
          />
        </div>

        <button
          type="button"
          onClick={next}
          disabled={!hasNext}
          aria-label="Next photo"
          className="absolute right-2 sm:right-4 z-10 p-2 sm:p-3 rounded-full bg-stone-900/70 text-white hover:bg-stone-800 transition-all disabled:opacity-20 disabled:cursor-not-allowed"
        >
          <ChevronRight size={24} />
        </button>
      </div>
    </div>
  );
}
