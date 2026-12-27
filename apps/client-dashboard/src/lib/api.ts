import type {
  AdminClientSelectionsResponse,
  ClientDriveFoldersResponse,
  DriveUploadCategory,
  DriveUploadCompleteResponse,
  DriveUploadInitResponse,
  Folder,
  GoogleDriveStatusResponse,
  StorageUsage,
} from "@/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  locked?: boolean;
  constructor(message: string, status: number, locked?: boolean) {
    super(message);
    this.status = status;
    this.locked = locked;
  }
}

export async function apiFetch<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!res.ok) {
    const err = await res
      .json()
      .catch(() => ({ error: "Request failed" }));
    const parsed = err as { error?: string; locked?: boolean };
    throw new ApiError(parsed.error ?? "Request failed", res.status, parsed.locked);
  }

  return res.json() as Promise<T>;
}

export async function toggleLike(photoId: string, token: string) {
  return apiFetch<{ is_liked: boolean }>(
    `/api/gallery/photos/${photoId}/like`,
    token,
    { method: "POST" }
  );
}

export async function toggleSelect(
  photoId: string,
  token: string,
  selected?: boolean
) {
  return apiFetch<{
    is_selected: boolean;
    selected_at: string | null;
    last_selection_updated_at: string;
  }>(`/api/gallery/photos/${photoId}/select`, token, {
    method: "POST",
    body: selected !== undefined ? JSON.stringify({ selected }) : undefined,
  });
}

export async function bulkSelect(
  photoIds: string[],
  selected: boolean,
  token: string
) {
  return apiFetch<{
    updated: number;
    selected: boolean;
    selected_at: string | null;
    last_selection_updated_at: string;
  }>(`/api/gallery/photos/bulk-select`, token, {
    method: "POST",
    body: JSON.stringify({ photoIds, selected }),
  });
}

export async function getDownloadUrl(photoId: string, token: string) {
  return apiFetch<{ url: string; filename: string }>(
    `/api/gallery/download/${photoId}`,
    token
  );
}

export async function bulkDownload(token: string, photoIds?: string[]) {
  const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const res = await fetch(`${API}/api/gallery/download/bulk`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ photoIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Bulk download failed" }));
    throw new ApiError((err as { error?: string }).error ?? "Bulk download failed", res.status);
  }
  return res.blob();
}

// ─── Admin: folders & storage ─────────────────────────────────────────────────

export function listFolders(
  token: string,
  clientId: string,
  parentId: string | null
) {
  const qs = new URLSearchParams({ client_id: clientId });
  if (parentId) qs.set("parent_id", parentId);
  return apiFetch<Folder[]>(`/api/admin/albums?${qs.toString()}`, token);
}

export function createFolder(
  token: string,
  data: {
    client_id: string;
    title: string;
    parent_album_id?: string | null;
    description?: string | null;
    shoot_date?: string | null;
  }
) {
  return apiFetch<Folder>(`/api/admin/albums`, token, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function renameFolder(
  token: string,
  id: string,
  patch: Partial<{ title: string; description: string | null; parent_album_id: string | null }>
) {
  return apiFetch<Folder>(`/api/admin/albums/${id}`, token, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function deleteFolder(token: string, id: string) {
  return apiFetch<{ deleted: true }>(`/api/admin/albums/${id}`, token, {
    method: "DELETE",
  });
}

export function deleteAdminPhoto(token: string, photoId: string) {
  return apiFetch<{ deleted: true }>(`/api/admin/photos/${photoId}`, token, {
    method: "DELETE",
  });
}

export function getClientStorage(token: string, clientId: string) {
  return apiFetch<StorageUsage>(`/api/admin/clients/${clientId}/storage`, token);
}

export function resetClientPassword(token: string, clientId: string, password: string) {
  return apiFetch<{ ok: true }>(`/api/admin/clients/${clientId}/password`, token, {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function updateClient(
  token: string,
  id: string,
  patch: Partial<{ name: string; is_active: boolean; storage_quota_gb: number }>
) {
  return apiFetch<{
    id: string;
    name: string;
    is_active: boolean;
    storage_quota_bytes: string;
    storage_used_bytes: string;
  }>(`/api/admin/clients/${id}`, token, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

// ─── Admin: album selections & locking ────────────────────────────────────────

export function getAdminClientSelections(token: string, clientId: string) {
  return apiFetch<AdminClientSelectionsResponse>(
    `/api/admin/clients/${clientId}/selections`,
    token
  );
}

export function setClientSelectionLock(
  token: string,
  clientId: string,
  locked: boolean
) {
  return apiFetch<{
    id: string;
    selections_locked: boolean;
    selections_locked_at: string | null;
    last_selection_updated_at: string | null;
    selections_reviewed_at: string | null;
  }>(`/api/admin/clients/${clientId}/selection-lock`, token, {
    method: "PATCH",
    body: JSON.stringify({ locked }),
  });
}

export function markClientSelectionsReviewed(token: string, clientId: string) {
  return apiFetch<{ id: string; selections_reviewed_at: string }>(
    `/api/admin/clients/${clientId}/selections/reviewed`,
    token,
    { method: "POST" }
  );
}

export function getAdminClientPhotoDownloadUrl(
  token: string,
  clientId: string,
  photoId: string
) {
  return apiFetch<{ url: string; filename: string }>(
    `/api/admin/clients/${clientId}/download/${photoId}`,
    token
  );
}

export async function downloadAdminClientSelectionsZip(
  token: string,
  clientId: string,
  photoIds?: string[]
) {
  const res = await fetch(`${API_URL}/api/admin/clients/${clientId}/selections/download`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(photoIds && photoIds.length > 0 ? { photoIds } : {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "ZIP download failed" }));
    throw new ApiError((err as { error?: string }).error ?? "ZIP download failed", res.status);
  }
  return res.blob();
}

export async function exportAdminClientSelections(
  token: string,
  clientId: string,
  format: "csv" | "json" = "csv"
) {
  const res = await fetch(
    `${API_URL}/api/admin/clients/${clientId}/selections/export?format=${format}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Export failed" }));
    throw new ApiError((err as { error?: string }).error ?? "Export failed", res.status);
  }
  return res.blob();
}

// ─── Admin: Google Drive OAuth storage connection ─────────────────────────────

export function getGoogleDriveStatus(token: string) {
  return apiFetch<GoogleDriveStatusResponse>(
    `/api/admin/drive/status`,
    token
  );
}

export function startGoogleDriveConnect(token: string) {
  return apiFetch<{ authUrl: string }>(
    `/api/admin/drive/auth`,
    token
  );
}

export function verifyGoogleDriveConnection(token: string) {
  return apiFetch<GoogleDriveStatusResponse>(
    `/api/admin/drive/status`,
    token
  );
}

export function disconnectGoogleDrive(token: string) {
  return apiFetch<GoogleDriveStatusResponse>(
    `/api/admin/drive/disconnect`,
    token,
    { method: "POST" }
  );
}

// ─── Admin: Client Google Drive folders & resumable uploads ───────────────────

export function getClientDriveFolders(token: string, clientId: string) {
  return apiFetch<ClientDriveFoldersResponse>(
    `/api/admin/clients/${clientId}/drive/folders`,
    token
  );
}

export function initClientDriveFolders(
  token: string,
  clientId: string,
  weddingDate?: string
) {
  return apiFetch<ClientDriveFoldersResponse>(
    `/api/admin/clients/${clientId}/drive/folders`,
    token,
    {
      method: "POST",
      body: JSON.stringify(weddingDate ? { weddingDate } : {}),
    }
  );
}

export function initDriveUpload(
  token: string,
  clientId: string,
  payload: {
    filename: string;
    mimeType: string;
    fileSize: number;
    category: DriveUploadCategory;
    albumId?: string | null;
  }
) {
  return apiFetch<DriveUploadInitResponse>(
    `/api/admin/clients/${clientId}/uploads/init`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function completeDriveUpload(
  token: string,
  clientId: string,
  payload: {
    driveFileId: string;
    driveFolderId: string;
    category: DriveUploadCategory;
    albumId?: string | null;
    filename: string;
    mimeType: string;
    fileSize: number;
    width?: number;
    height?: number;
  }
) {
  return apiFetch<DriveUploadCompleteResponse>(
    `/api/admin/clients/${clientId}/uploads/complete`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * Uploads raw file bytes directly to a Google Drive resumable upload session URL
 * using XMLHttpRequest for accurate per-file upload progress tracking.
 * Resolves with the created Google Drive file ID.
 */
export function uploadFileToDriveResumable(
  uploadUrl: string,
  file: File,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { id?: string };
          if (!parsed.id) {
            reject(new Error("Google Drive did not return a file ID"));
            return;
          }
          resolve(parsed.id);
        } catch {
          reject(new Error("Invalid response from Google Drive upload"));
        }
      } else {
        reject(new Error(`Google Drive upload failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during Drive upload"));
    xhr.onabort = () => reject(new Error("Upload aborted"));
    xhr.send(file);
  });
}

// ─── Formatting helpers ───────────────────────────────────────────────────────

export function formatBytes(bytes: number | string): string {
  const n = typeof bytes === "string" ? Number(bytes) : bytes;
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const value = n / Math.pow(1024, i);
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatTimestamp(ts?: string | null): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
