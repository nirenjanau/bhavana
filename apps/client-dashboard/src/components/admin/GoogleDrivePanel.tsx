"use client";

import { useState, useCallback } from "react";
import useSWR from "swr";
import toast from "react-hot-toast";
import {
  HardDrive,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ExternalLink,
  Unplug,
  Lock,
} from "lucide-react";
import type { GoogleDriveStatusResponse } from "@/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  disconnectGoogleDrive,
  formatBytes,
  formatTimestamp,
  getGoogleDriveStatus,
  startGoogleDriveConnect,
  verifyGoogleDriveConnection,
} from "@/lib/api";

interface Props {
  token: string;
}

export default function GoogleDrivePanel({ token }: Props) {
  const [connecting, setConnecting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const { data, error, mutate } = useSWR<GoogleDriveStatusResponse>(
    ["google-drive-status", token],
    () => getGoogleDriveStatus(token)
  );

  const handleConnect = useCallback(async () => {
    setConnecting(true);
    try {
      const { authUrl } = await startGoogleDriveConnect(token);
      window.location.href = authUrl;
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not start Google Drive sign-in"
      );
      setConnecting(false);
    }
  }, [token]);

  const handleVerify = useCallback(async () => {
    setVerifying(true);
    try {
      const updated = await verifyGoogleDriveConnection(token);
      await mutate(updated, false);
      toast.success("Account identity & storage quota verified");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Verification failed"
      );
      await mutate();
    } finally {
      setVerifying(false);
    }
  }, [token, mutate]);

  const handleDisconnect = useCallback(async () => {
    setDisconnecting(true);
    try {
      const updated = await disconnectGoogleDrive(token);
      await mutate(updated, false);
      setDisconnectOpen(false);
      toast.success("Google Drive account disconnected");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to disconnect Google Drive"
      );
    } finally {
      setDisconnecting(false);
    }
  }, [token, mutate]);

  if (error) {
    return (
      <div className="bg-white border border-red-200 p-6 text-sm text-red-700">
        Failed to load Google Drive connection status. Make sure the backend API is running.
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        <h2 className="text-2xl font-light text-stone-900 mb-6">
          Google Drive Storage
        </h2>
        <div className="h-56 bg-stone-100 animate-pulse rounded" />
      </div>
    );
  }

  const conn = data.connection;
  const isConnected = conn.status === "connected";
  const isError = conn.status === "error";
  const limitBytes = conn.storage_quota.limit_bytes
    ? Number(conn.storage_quota.limit_bytes)
    : null;
  const usageBytes = conn.storage_quota.usage_bytes
    ? Number(conn.storage_quota.usage_bytes)
    : 0;
  const driveBytes = conn.storage_quota.usage_in_drive_bytes
    ? Number(conn.storage_quota.usage_in_drive_bytes)
    : 0;
  const trashBytes = conn.storage_quota.usage_in_trash_bytes
    ? Number(conn.storage_quota.usage_in_trash_bytes)
    : 0;
  const usedPct =
    limitBytes && limitBytes > 0
      ? Math.min(100, Math.round((usageBytes / limitBytes) * 1000) / 10)
      : 0;
  const availableBytes =
    limitBytes && limitBytes > 0 ? Math.max(0, limitBytes - usageBytes) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-2xl font-light text-stone-900">
          Google Drive Storage Connection
        </h2>
        <p className="text-sm text-stone-500 mt-1">
          Authorize a dedicated Google account (such as your 5 TB Google One plan) for
          Bhavana Studio photo storage. This connection is private to administrators.
        </p>
      </div>

      {/* Configuration missing notice */}
      {!data.configured && (
        <div className="bg-amber-50 border border-amber-300 p-5 text-sm text-amber-950 space-y-2">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle size={16} className="text-amber-700 flex-shrink-0" />
            Google OAuth credentials are not configured on the API server yet
          </div>
          <p className="text-amber-900/90">
            Add the following server-side environment variables to{" "}
            <code className="font-mono text-xs bg-amber-100 px-1 py-0.5">apps/api</code>{" "}
            (or your API host), then restart the API:
          </p>
          <ul className="list-disc list-inside font-mono text-xs space-y-1 text-amber-900">
            {data.missing_env.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <p className="text-xs text-amber-900/80 pt-1">
            Never put OAuth client secrets or token encryption keys in{" "}
            <code className="font-mono">NEXT_PUBLIC_*</code> variables.
          </p>
        </div>
      )}

      {/* Main connection card */}
      <div className="bg-white border border-stone-200 p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-stone-100">
          <div className="flex items-center gap-3.5 min-w-0">
            {conn.google_photo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={conn.google_photo_url}
                alt={conn.google_display_name ?? conn.google_email ?? "Google account"}
                className="w-11 h-11 rounded-full object-cover border border-stone-200 flex-shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-500 flex-shrink-0">
                <HardDrive size={18} />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-medium text-stone-900 truncate">
                  {conn.google_email ?? "No Google account connected"}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] tracking-wider uppercase font-medium px-2 py-0.5 border ${
                    isConnected
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : isError
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-stone-100 border-stone-200 text-stone-500"
                  }`}
                >
                  {isConnected ? (
                    <CheckCircle2 size={10} />
                  ) : isError ? (
                    <AlertTriangle size={10} />
                  ) : (
                    <Unplug size={10} />
                  )}
                  {isConnected
                    ? "Connected"
                    : isError
                    ? "Needs Reconnect"
                    : "Not Connected"}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5 truncate">
                {conn.google_display_name
                  ? conn.google_display_name
                  : "Click Connect Google Drive to choose your dedicated storage account."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 flex-shrink-0">
            {!isConnected && !isError ? (
              <button
                type="button"
                disabled={!data.configured || connecting}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-2 bg-stone-900 text-white text-xs tracking-widest uppercase px-4 py-2.5 hover:bg-stone-700 transition-colors disabled:opacity-40"
              >
                <ExternalLink size={13} />
                {connecting ? "Opening Google…" : "Connect Google Drive"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!data.configured || verifying}
                  onClick={() => void handleVerify()}
                  className="inline-flex items-center gap-1.5 border border-stone-300 bg-white text-stone-700 text-xs tracking-widest uppercase px-3 py-2 hover:border-stone-900 disabled:opacity-40"
                >
                  <RefreshCw size={12} className={verifying ? "animate-spin" : ""} />
                  {verifying ? "Verifying…" : "Verify & Refresh Quota"}
                </button>
                <button
                  type="button"
                  disabled={!data.configured || connecting}
                  onClick={() => void handleConnect()}
                  className="inline-flex items-center gap-1.5 bg-stone-900 text-white text-xs tracking-widest uppercase px-3 py-2 hover:bg-stone-700 disabled:opacity-40"
                >
                  <ExternalLink size={12} />
                  {connecting ? "Opening…" : "Reconnect"}
                </button>
                <button
                  type="button"
                  onClick={() => setDisconnectOpen(true)}
                  className="inline-flex items-center gap-1.5 border border-red-200 bg-red-50 text-red-700 text-xs tracking-widest uppercase px-3 py-2 hover:bg-red-100"
                >
                  <LogOut size={12} />
                  Disconnect
                </button>
              </>
            )}
          </div>
        </div>

        {/* Error detail */}
        {isError && conn.last_error && (
          <div className="bg-red-50 border border-red-200 p-4 text-sm text-red-800">
            <p className="font-medium">Connection check failed</p>
            <p className="text-xs mt-1">{conn.last_error}</p>
          </div>
        )}

        {/* Storage Quota */}
        {(isConnected || (isError && limitBytes !== null)) && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-stone-800">Google Drive Storage Quota</span>
              <span className="text-stone-500 text-xs">
                {limitBytes
                  ? `${formatBytes(usageBytes)} of ${formatBytes(limitBytes)} used (${usedPct}%)`
                  : `${formatBytes(usageBytes)} used (Unlimited plan)`}
              </span>
            </div>

            {limitBytes && (
              <div className="h-2.5 w-full bg-stone-100 border border-stone-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    usedPct > 90
                      ? "bg-red-500"
                      : usedPct > 75
                      ? "bg-amber-500"
                      : "bg-stone-900"
                  }`}
                  style={{ width: `${Math.min(100, usedPct)}%` }}
                />
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="bg-stone-50 border border-stone-200 p-3">
                <p className="text-[10px] tracking-widest uppercase text-stone-400">
                  Total Plan
                </p>
                <p className="text-sm font-medium text-stone-900 mt-1">
                  {limitBytes ? formatBytes(limitBytes) : "Unlimited"}
                </p>
              </div>
              <div className="bg-stone-50 border border-stone-200 p-3">
                <p className="text-[10px] tracking-widest uppercase text-stone-400">
                  Available
                </p>
                <p className="text-sm font-medium text-emerald-700 mt-1">
                  {availableBytes !== null ? formatBytes(availableBytes) : "—"}
                </p>
              </div>
              <div className="bg-stone-50 border border-stone-200 p-3">
                <p className="text-[10px] tracking-widest uppercase text-stone-400">
                  Drive Files
                </p>
                <p className="text-sm font-medium text-stone-900 mt-1">
                  {formatBytes(driveBytes)}
                </p>
              </div>
              <div className="bg-stone-50 border border-stone-200 p-3">
                <p className="text-[10px] tracking-widest uppercase text-stone-400">
                  In Trash
                </p>
                <p className="text-sm font-medium text-stone-900 mt-1">
                  {formatBytes(trashBytes)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-stone-400 pt-1">
              <span>Connected: {formatTimestamp(conn.connected_at)}</span>
              <span>Last verified: {formatTimestamp(conn.last_verified_at)}</span>
            </div>
          </div>
        )}

        {/* Security & read-only guarantees */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-100">
          <div className="flex items-start gap-2.5 text-xs text-stone-600 bg-stone-50 border border-stone-200 p-3.5">
            <ShieldCheck size={15} className="text-emerald-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-stone-800">No files modified</p>
              <p className="mt-0.5 text-stone-500">
                Connecting and verifying only reads the account email and Drive storage
                quota. No photos are uploaded, moved, or deleted yet.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 text-xs text-stone-600 bg-stone-50 border border-stone-200 p-3.5">
            <Lock size={15} className="text-stone-700 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-stone-800">Admin-only & encrypted</p>
              <p className="mt-0.5 text-stone-500">
                Google always shows its account chooser so you can select your separate
                storage account. Refresh tokens are AES-256-GCM encrypted server-side and
                never sent to clients or the browser.
              </p>
            </div>
          </div>
        </div>

        {/* Scopes + redirect URI reference */}
        <div className="text-xs text-stone-500 space-y-2 pt-2 border-t border-stone-100">
          {data.redirect_uri && (
            <p>
              Authorized redirect URI:{" "}
              <code className="font-mono text-[11px] bg-stone-100 px-1.5 py-0.5 text-stone-800 break-all">
                {data.redirect_uri}
              </code>
            </p>
          )}
          <p>
            Requested OAuth scopes:{" "}
            <span className="font-mono text-[11px] text-stone-600">
              {data.requested_scopes.join(", ")}
            </span>
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={disconnectOpen}
        title="Disconnect Google Drive?"
        description={`This will revoke Bhavana Studio's access token for ${
          conn.google_email ?? "this Google account"
        } and remove the encrypted refresh token from the database. No files inside Google Drive will be deleted or modified.`}
        confirmLabel="Disconnect Account"
        variant="danger"
        busy={disconnecting}
        onConfirm={handleDisconnect}
        onCancel={() => setDisconnectOpen(false)}
      />
    </div>
  );
}
