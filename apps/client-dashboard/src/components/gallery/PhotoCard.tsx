"use client";

import Image from "next/image";
import { Heart, Download, ZoomIn, ImageOff, Check, Lock } from "lucide-react";
import { useState } from "react";
import type { Photo } from "@/types";
import { formatTimestamp } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

interface Props {
  photo: Photo;
  onSelect: (id: string) => Promise<void>;
  onZoom: () => void;
  onDownload: (photo: Photo) => void;
  locked?: boolean;
  multiSelectMode?: boolean;
  isChecked?: boolean;
  onToggleCheck?: (id: string) => void;
  showSelectedMeta?: boolean;
}

export default function PhotoCard({
  photo,
  onSelect,
  onZoom,
  onDownload,
  locked = false,
  multiSelectMode = false,
  isChecked = false,
  onToggleCheck,
  showSelectedMeta = false,
}: Props) {
  const [imgError, setImgError] = useState(false);
  const thumbSrc = resolveMediaUrl(photo.thumbnail_url);

  const handleCardClick = () => {
    if (multiSelectMode && onToggleCheck) {
      onToggleCheck(photo.id);
    } else {
      onZoom();
    }
  };

  return (
    <div
      className={`group relative bg-stone-100 overflow-hidden transition-all ${
        isChecked
          ? "ring-2 ring-stone-900 ring-offset-1"
          : photo.is_selected
          ? "ring-1 ring-rose-400/70"
          : ""
      }`}
    >
      <div
        onClick={handleCardClick}
        className="relative aspect-square cursor-pointer"
      >
        {/* Thumbnail */}
        {imgError || !thumbSrc ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-stone-400">
            <ImageOff size={24} />
            <span className="text-xs text-center px-2 truncate max-w-full">
              {photo.filename}
            </span>
          </div>
        ) : (
          <Image
            src={thumbSrc}
            alt={photo.filename}
            fill
            className={`object-cover transition-transform duration-500 ${
              isChecked ? "scale-95" : "group-hover:scale-105"
            }`}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        )}

        {/* Hover overlay — desktop only */}
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950/60 via-transparent to-stone-950/20 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

        {/* Top-left: multi-select checkbox OR selected badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10">
          {multiSelectMode ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCheck?.(photo.id);
              }}
              aria-label={isChecked ? `Uncheck ${photo.filename}` : `Check ${photo.filename}`}
              aria-pressed={isChecked}
              className={`w-6 h-6 rounded flex items-center justify-center border transition-colors ${
                isChecked
                  ? "bg-stone-900 border-stone-900 text-white"
                  : "bg-white/90 border-stone-300 text-transparent hover:border-stone-900"
              }`}
            >
              <Check size={13} strokeWidth={2.5} />
            </button>
          ) : photo.is_selected ? (
            <span className="flex items-center gap-1 bg-rose-600/95 text-white text-[10px] tracking-wider uppercase font-medium px-2 py-1 rounded-sm shadow-sm">
              <Heart size={10} fill="currentColor" />
              Selected
            </span>
          ) : null}
        </div>

        {/* Top-right: quick favourite heart indicator */}
        {!multiSelectMode && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!locked) void onSelect(photo.id);
            }}
            disabled={locked}
            aria-label={
              locked
                ? "Selections are locked by Bhavana Studio"
                : photo.is_selected
                ? `Remove ${photo.filename} from My Album Selections`
                : `Add ${photo.filename} to My Album Selections`
            }
            aria-pressed={photo.is_selected}
            title={
              locked
                ? "Selections are locked"
                : photo.is_selected
                ? "Remove from My Album Selections"
                : "Favourite / Select for Album"
            }
            className={`absolute top-2 right-2 z-10 p-2 rounded-full transition-all shadow-sm ${
              photo.is_selected
                ? "bg-rose-600 text-white"
                : "bg-stone-950/60 text-white hover:bg-rose-600"
            } ${locked ? "opacity-75 cursor-not-allowed" : "cursor-pointer"}`}
          >
            {locked ? (
              <span className="flex items-center gap-0.5">
                <Heart size={12} fill={photo.is_selected ? "currentColor" : "none"} />
                <Lock size={9} />
              </span>
            ) : (
              <Heart size={14} fill={photo.is_selected ? "currentColor" : "none"} />
            )}
          </button>
        )}

        {/* Action buttons — always visible on mobile, hover-only on desktop */}
        {!multiSelectMode && (
          <div className="absolute bottom-0 left-0 right-0 p-2 flex items-center justify-between sm:opacity-0 sm:group-hover:opacity-100 sm:transition-opacity sm:duration-200 z-10">
            <span className="text-[11px] text-white/95 truncate max-w-[55%] drop-shadow-sm hidden sm:block">
              {photo.filename}
            </span>

            <div className="flex gap-1.5 ml-auto">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onZoom();
                }}
                aria-label={`Preview ${photo.filename}`}
                className="p-2 bg-stone-950/75 text-white rounded hover:bg-stone-900 transition-all"
                title="Preview full size"
              >
                <ZoomIn size={13} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDownload(photo);
                }}
                aria-label={`Download ${photo.filename}`}
                className="p-2 bg-stone-950/75 text-white rounded hover:bg-stone-900 transition-all"
                title="Download original photo"
              >
                <Download size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Optional metadata strip for My Album Selections view */}
      {showSelectedMeta && (
        <div className="bg-white border-t border-stone-200 px-3 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-stone-800 truncate font-medium">{photo.filename}</p>
            {photo.selected_at && (
              <p className="text-[10px] text-stone-400 truncate">
                Selected {formatTimestamp(photo.selected_at)}
              </p>
            )}
          </div>
          {!locked && (
            <button
              type="button"
              onClick={() => void onSelect(photo.id)}
              className="text-[10px] tracking-wider uppercase text-stone-400 hover:text-rose-600 whitespace-nowrap flex-shrink-0 transition-colors"
              title="Remove from My Album Selections"
            >
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}
