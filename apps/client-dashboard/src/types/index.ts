export interface Photo {
  id: string;
  thumbnail_url: string;
  preview_url: string;
  original_url: string;
  original_key: string;
  filename: string;
  width: number;
  height: number;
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
