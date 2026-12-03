"use client";

import { createContext, useContext, type Dispatch, type SetStateAction } from "react";
import type { FileItem, FolderItem, User } from "@/lib/types";

export type Action =
  | { kind: "upload"; folderId?: string; initial?: File[] }
  | { kind: "create"; folderId?: string }
  | { kind: "preview"; file: FileItem }
  | { kind: "details"; file: FileItem }
  | { kind: "rename"; file: FileItem }
  | { kind: "rename-folder"; folder: FolderItem }
  | { kind: "move-folder"; folder: FolderItem }
  | { kind: "delete-folder"; folder: FolderItem }
  | { kind: "move"; files: FileItem[] }
  | { kind: "delete"; files: FileItem[] }
  | { kind: "purge"; file: FileItem }
  | { kind: "empty-trash" };

export const WorkspaceContext = createContext<{ user: User; open: Dispatch<SetStateAction<Action | null>> } | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace provider is required.");
  return value;
}
