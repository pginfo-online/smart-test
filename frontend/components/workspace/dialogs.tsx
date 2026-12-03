"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Folder, HardDrive } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Preview } from "@/components/explorer/preview";
import { UploadDialog } from "@/components/explorer/upload";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState, Loading, Spinner } from "@/components/ui/states";
import { errorText, request } from "@/lib/api";
import type { FolderDetails, FolderItem } from "@/lib/types";
import { countLabel } from "@/lib/utils";
import type { Action } from "./actions";
import { useChange } from "./use-change";

function NameDialog({ action, close }: { action: Extract<Action, { kind: "create" | "rename" | "rename-folder" }>; close: () => void }) {
  const create = action.kind === "create";
  const file = action.kind === "rename";
  const extension = file ? `.${action.file.extension}` : "";
  const initial = file ? action.file.name.slice(0, -extension.length) : create ? "" : action.folder.name;
  const [name, setName] = useState(initial);
  const title = create ? "Create folder" : file ? "Rename file" : "Rename folder";
  const save = useChange((value: string) => {
    if (action.kind === "create") return request("/folders", { method: "POST", data: { name: value, parentFolderId: action.folderId ?? null } });
    if (action.kind === "rename") return request(`/files/${action.file.id}`, { method: "PATCH", data: { name: value + extension } });
    return request(`/folders/${action.folder.id}`, { method: "PATCH", data: { name: value } });
  }, create ? "Folder created" : file ? "File renamed" : "Folder renamed", close);

  return <Dialog title={title} description={create ? "Add a folder to this location." : "Enter a new name."} onClose={close} busy={save.isPending}>
    <form className="dialog-form" onSubmit={(event) => { event.preventDefault(); save.mutate(name.trim()); }}>
      <label>{file ? "Filename" : "Folder name"}
        <span className={extension ? "input-with-suffix" : undefined}><input data-dialog-focus value={name} onChange={(event) => setName(event.target.value)} required maxLength={file ? 180 - extension.length : 100} />{extension && <span>{extension}</span>}</span>
      </label>
      {save.isError && <ErrorState message={errorText(save.error)} />}
      <div className="dialog-footer"><Button variant="outline" onClick={close} disabled={save.isPending}>Cancel</Button><Button type="submit" disabled={save.isPending || !name.trim() || (!create && name.trim() === initial)}>{save.isPending && <Spinner />}{create ? "Create folder" : "Save name"}</Button></div>
    </form>
  </Dialog>;
}

function MoveDialog({ action, close }: { action: Extract<Action, { kind: "move" | "move-folder" }>; close: () => void }) {
  const [path, setPath] = useState<{ id: string; name: string }[]>([]);
  const [page, setPage] = useState(1);
  const current = path.at(-1)?.id ?? null;
  const folders = useQuery({
    queryKey: ["workspace", "move-options", current, page],
    queryFn: ({ signal }) => request<FolderItem[]>("/folders", { params: { parentFolderId: current ?? "root", limit: 10, page }, signal }),
  });
  const names = action.kind === "move" ? countLabel(action.files.length, "file") : action.folder.name;
  const move = useChange((folderId: string | null) => {
    if (action.kind === "move-folder") return request(`/folders/${action.folder.id}/move`, { method: "POST", data: { parentFolderId: folderId } });
    if (action.files.length === 1) return request(`/files/${action.files[0].id}/move`, { method: "POST", data: { folderId } });
    return request("/files/bulk", { method: "POST", data: { action: "move", ids: action.files.map((file) => file.id), folderId } });
  }, action.kind === "move-folder" ? "Folder moved" : "Files moved", close);
  const same = action.kind === "move-folder" ? action.folder.parentFolderId === current : action.files.every((file) => file.folderId === current);

  return <Dialog title="Move to folder" description={`Choose the destination for ${names}.`} onClose={close} busy={move.isPending}>
    <nav aria-label="Destination path" className="breadcrumbs">
      <button onClick={() => { setPath([]); setPage(1); }}><HardDrive size={16} /> All files</button>
      {path.map((item, index) => <span key={item.id}><ChevronRight size={14} /><button onClick={() => { setPath(path.slice(0, index + 1)); setPage(1); }}>{item.name}</button></span>)}
    </nav>
    <div className="destination-list">
      {folders.isPending ? <Loading lines={3} /> : folders.isError ? <ErrorState message={errorText(folders.error)} retry={() => folders.refetch()} /> : folders.data.data.length ? folders.data.data.map((folder) => (
        <button key={folder.id} disabled={action.kind === "move-folder" && folder.id === action.folder.id} onClick={() => { setPath([...path, folder]); setPage(1); }}><Folder size={17} /><span>{folder.name}</span><ChevronRight size={15} /></button>
      )) : <p>No subfolders at this location.</p>}
    </div>
    {(folders.data?.pagination?.totalPages ?? 0) > 1 && <div className="pdf-pagination">
      <Button variant="ghost" size="icon" aria-label="Previous folders" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></Button><span>Page {page}</span>
      <Button variant="ghost" size="icon" aria-label="More folders" disabled={page >= (folders.data?.pagination?.totalPages ?? 1)} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></Button>
    </div>}
    {move.isError && <ErrorState message={errorText(move.error)} />}
    <div className="dialog-footer"><Button variant="outline" onClick={close} disabled={move.isPending}>Cancel</Button><Button onClick={() => move.mutate(current)} disabled={same || move.isPending}>{move.isPending && <Spinner />} Move here</Button></div>
  </Dialog>;
}

type DeleteAction = Extract<Action, { kind: "delete" | "purge" | "empty-trash" | "delete-folder" }>;

function DeleteDialog({ action, close }: { action: DeleteAction; close: () => void }) {
  const router = useRouter();
  const folderId = action.kind === "delete-folder" ? action.folder.id : undefined;
  const folder = useQuery({
    queryKey: ["workspace", "folder", folderId],
    queryFn: async ({ signal }) => (await request<FolderDetails>(`/folders/${folderId}`, { signal })).data,
    enabled: !!folderId,
  });
  const titles = { delete: "Move to Trash", "delete-folder": "Delete folder", purge: "Permanently delete file", "empty-trash": "Empty Trash" };
  const messages = {
    delete: (count: number) => `Move ${countLabel(count, "file")} to Trash. You can restore ${count === 1 ? "it" : "them"} later.`,
    purge: (name: string) => `Permanently delete “${name}” and free its storage. This cannot be undone.`,
  };
  const caption = action.kind === "delete" ? messages.delete(action.files.length) : action.kind === "purge" ? messages.purge(action.file.name) :
    action.kind === "empty-trash" ? "Permanently delete all files in Trash and free their storage. This cannot be undone." :
    folder.data ? `Delete “${action.folder.name}” and ${countLabel(folder.data.descendantFolders, "subfolder")}. ${countLabel(folder.data.descendantFiles, "file")} will move to Trash and can be restored to All files.` : "Review the folder contents before deleting.";
  const remove = useChange(() => {
    if (action.kind === "purge") return request(`/files/${action.file.id}/permanent`, { method: "DELETE" });
    if (action.kind === "empty-trash") return request("/trash/empty", { method: "DELETE" });
    if (action.kind === "delete-folder") return request(`/folders/${action.folder.id}`, { method: "DELETE", params: { confirm: "true" } });
    if (action.files.length === 1) return request(`/files/${action.files[0].id}`, { method: "DELETE" });
    return request("/files/bulk", { method: "POST", data: { action: "delete", ids: action.files.map((file) => file.id) } });
  }, { delete: "Moved to Trash", "delete-folder": "Folder deleted", purge: "File permanently deleted", "empty-trash": "Trash emptied" }[action.kind], () => {
    close();
    if (folderId && window.location.pathname === `/files/${folderId}`) router.replace(folder.data?.parentFolderId ? `/files/${folder.data.parentFolderId}` : "/files");
  });

  return <Dialog title={titles[action.kind]} description={caption} onClose={close} busy={remove.isPending}>
    {folderId && folder.isPending && <Loading lines={2} />}
    {folderId && folder.isError && <ErrorState message={errorText(folder.error)} retry={() => folder.refetch()} />}
    {remove.isError && <ErrorState message={errorText(remove.error)} />}
    <div className="dialog-footer"><Button variant="outline" onClick={close} disabled={remove.isPending}>Cancel</Button><Button variant="danger" disabled={remove.isPending || (!!folderId && !folder.data)} onClick={() => remove.mutate()}>{remove.isPending && <Spinner />}{titles[action.kind]}</Button></div>
  </Dialog>;
}

export function WorkspaceDialog({ action, close }: { action: Action; close: () => void }) {
  switch (action.kind) {
    case "upload": return <UploadDialog close={close} folderId={action.folderId} initial={action.initial} />;
    case "preview":
    case "details": return <Preview key={action.file.id} close={close} file={action.file} detail={action.kind === "details"} />;
    case "create":
    case "rename":
    case "rename-folder": return <NameDialog action={action} close={close} />;
    case "move":
    case "move-folder": return <MoveDialog action={action} close={close} />;
    default: return <DeleteDialog action={action} close={close} />;
  }
}
