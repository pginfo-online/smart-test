export const categories = ["documents", "images", "videos", "audio", "other"] as const;
export type Category = typeof categories[number];

export interface User {
  id: string;
  name: string;
  email: string;
  profileImage: string | null;
  storageLimit: number;
  storageUsed: number;
  maxFileBytes: number;
  createdAt: string;
}

export interface FileItem {
  id: string;
  name: string;
  originalName: string;
  extension: string;
  mimeType: string;
  category: Category;
  size: number;
  folderId: string | null;
  isFavorite: boolean;
  isDeleted: boolean;
  purging: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FolderItem {
  id: string;
  name: string;
  parentFolderId: string | null;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FolderDetails extends FolderItem {
  ancestors: { id: string; name: string }[];
  descendantFolders: number;
  descendantFiles: number;
}

export interface Pagination { page: number; limit: number; total: number; totalPages: number }
export interface Result<T> { success: true; message: string; data: T; pagination?: Pagination }
export interface SearchResult { files: FileItem[]; folders: FolderItem[]; folderPagination: Pagination }

export interface StorageOverview {
  totalFiles: number;
  storageUsed: number;
  storageLimit: number;
  usagePercent: number;
  trashBytes: number;
  breakdown: { category: Category; count: number; bytes: number }[];
  largestFiles: FileItem[];
}

export interface Activity {
  id: string;
  action: "upload" | "create" | "rename" | "move" | "delete" | "restore";
  description: string;
  createdAt: string;
}
