"use client";

import { useEffect, useId, useRef } from "react";

interface Props {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "danger" | "default";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Accessible confirmation modal built on native <dialog> + showModal().
 * Provides browser-managed focus containment, top-layer rendering, Esc close,
 * and automatic focus restoration without manual focus traps.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  variant = "default",
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        const dialog = ref.current;
        if (dialog) dialog.returnValue = "";
        onCancel();
      }}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="w-full max-w-md bg-white border border-stone-200 p-6 shadow-2xl text-stone-900 m-auto"
    >
      <h2 id={titleId} className="font-serif text-xl font-normal text-stone-900">
        {title}
      </h2>
      <p className="text-sm text-stone-600 mt-2 leading-relaxed">{description}</p>
      <div className="flex items-center justify-end gap-3 mt-6">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={() => ref.current?.close()}
          className="px-4 py-2 text-xs tracking-widest uppercase border border-stone-300 text-stone-600 hover:border-stone-900 hover:text-stone-900 transition-colors disabled:opacity-40"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            await onConfirm();
          }}
          className={`px-4 py-2 text-xs tracking-widest uppercase text-white transition-colors disabled:opacity-50 ${
            variant === "danger"
              ? "bg-red-600 hover:bg-red-700"
              : "bg-stone-900 hover:bg-stone-700"
          }`}
        >
          {busy ? "Working…" : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
