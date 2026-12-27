export interface Photo {
  id: string;
  thumbnail_url: string;
  preview_url: string;
  original_url: string;
  original_key: string;
  filename: string;
  width: number;
  height: number;
  storage_provider?: string;
  is_liked: boolean;
  is_selected: boolean;
  selected_at?: string | null;
}

export interface GalleryStats {
  total: number;
  liked: number;
  selected: number;
  selections_locked?: boolean;
  selections_locked_at?: string | null;
  last_selection_updated_at?: string | null;
  gallery_title?: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface GalleryResponse {
  photos: Photo[];
  pagination: Pagination;
}

export interface Client {
  id: string;
  email: string;
  name: string;
  is_active: boolean;
  created_at: string;
  total_photos: number;
  selected_photos: number;
  liked_photos: number;
  storage_quota_bytes: number | string;
  storage_used_bytes: number | string;
  selections_locked?: boolean;
  selections_locked_at?: string | null;
  last_selection_updated_at?: string | null;
  selections_reviewed_at?: string | null;
  has_modified_selections?: boolean;
  gallery_title?: string | null;
}

export interface AdminSelectedPhoto {
  photo_id: string;
  filename: string;
  thumbnail_url: string;
  preview_url: string;
  original_url: string;
  original_key: string;
  width: number | null;
  height: number | null;
  file_size: number | string;
  album_id: string | null;
  storage_provider?: string;
  selected_at: string | null;
  updated_at: string;
}

export interface AdminClientSelectionsResponse {
  client: {
    id: string;
    name: string;
    email: string;
    gallery_title: string;
    total_photos: number;
    selected_count: number;
    selections_locked: boolean;
    selections_locked_at: string | null;
    last_selection_updated_at: string | null;
    selections_reviewed_at: string | null;
    has_modified_selections: boolean;
  };
  selected: AdminSelectedPhoto[];
}

export interface Folder {
  id: string;
  client_id: string;
  title: string;
  description: string | null;
  shoot_date: string | null;
  parent_album_id: string | null;
  sort_order: number;
  created_at: string;
  photo_count: number | string;
  folder_count: number | string;
}

export interface BreadcrumbNode {
  id: string;
  title: string;
  parent_album_id: string | null;
}

export interface TreeResponse {
  current: { id: string; title: string; parent_album_id: string | null } | null;
  breadcrumb: BreadcrumbNode[];
  folders: Folder[];
  photos: Photo[];
  pagination: Pagination;
}

export interface StorageUsage {
  quota_bytes: number;
  used_bytes: number;
  photo_count: number;
  folder_count: number;
}

export interface GoogleDriveStatusResponse {
  configured: boolean;
  missing_env: string[];
  redirect_uri: string | null;
  requested_scopes: string[];
  connection: {
    status: "connected" | "disconnected" | "error";
    connected: boolean;
    has_refresh_token: boolean;
    google_email: string | null;
    google_display_name: string | null;
    google_photo_url: string | null;
    scopes: string[];
    total_storage_bytes: string | null;
    used_storage_bytes: string | null;
    available_storage_bytes: string | null;
    storage_quota: {
      limit_bytes: string | null;
      usage_bytes: string | null;
      usage_in_drive_bytes: string | null;
      usage_in_trash_bytes: string | null;
      available_bytes: string | null;
    };
    last_error: string | null;
    connected_at: string | null;
    last_verified_at: string | null;
    disconnected_at: string | null;
    updated_at: string | null;
  };
}

export type DriveUploadCategory =
  | "Traditional"
  | "Candid"
  | "Camera 1"
  | "Camera 2"
  | "Drone"
  | "Other";

export interface ClientDriveFoldersResponse {
  initialized: boolean;
  rootFolderId: string | null;
  folders: Record<string, string>;
}

export interface DriveUploadInitResponse {
  uploadUrl: string;
  driveFolderId: string;
  category: DriveUploadCategory;
}

export interface DriveUploadCompleteResponse {
  photo: {
    id: string;
    filename: string;
    storage_provider: string;
    drive_file_id: string | null;
    drive_category: string | null;
    file_size: number | string;
  };
  duplicate?: boolean;
  storage: {
    quota_bytes: number;
    used_bytes: number;
  };
}

export type Filter = "all" | "liked" | "selected";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: string;
      accessToken: string;
    };
  }

  interface User {
    id: string;
    role: string;
    accessToken: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
    role: string;
    accessToken: string;
  }
}
