"use client";

import { Check, Download, Ellipsis, Eye, Folder, FolderInput, Info, Pencil, RotateCcw, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useWorkspace } from "@/components/workspace/actions";
import { useChange } from "@/components/workspace/use-change";
import { request } from "@/lib/api";
import type { FileItem, FolderItem } from "@/lib/types";
import { bytes, categoryMeta, cn, countLabel, dateLabel } from "@/lib/utils";
import { downloadUrl } from "./preview";

export function Highlight({ value, query }: { value: string; query?: string }) {
  const index = query ? value.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (!query || index < 0) return <>{value}</>;
  return <>{value.slice(0, index)}<mark>{value.slice(index, index + query.length)}</mark>{value.slice(index + query.length)}</>;
}

export function FileGlyph({ file }: { file: FileItem }) {
  const Icon = categoryMeta[file.category].icon;
  return <span className={`file-glyph tone-${file.category}`}><Icon size={21} strokeWidth={1.65} /></span>;
}

export function FileMenu({ file }: { file: FileItem }) {
  const { open } = useWorkspace();
  const favorite = useChange((isFavorite: boolean) => request(`/files/${file.id}/favorite`, { method: "POST", data: { isFavorite } }), file.isFavorite ? "Removed from favorites" : "Added to favorites");
  const restore = useChange(() => request(`/files/${file.id}/restore`, { method: "POST" }), "File restored");
  return (
    <Menu trigger={<Button size="icon" variant="ghost" aria-label={`Actions for ${file.name}`}><Ellipsis size={19} /></Button>}>
      {file.isDeleted ? <>
        {!file.purging && <MenuItem onSelect={() => restore.mutate()} disabled={restore.isPending}><RotateCcw size={16} /> Restore</MenuItem>}
        <MenuItem onSelect={() => open({ kind: "details", file })}><Info size={16} /> File details</MenuItem>
        <MenuSeparator /><MenuItem className="danger-text" onSelect={() => open({ kind: "purge", file })}><Trash2 size={16} /> {file.purging ? "Retry permanent deletion" : "Delete permanently"}</MenuItem>
      </> : <>
        <MenuItem onSelect={() => open({ kind: "preview", file })}><Eye size={16} /> Preview</MenuItem>
        <MenuItem asChild><a href={downloadUrl(file)}><Download size={16} /> Download</a></MenuItem>
        <MenuItem onSelect={() => favorite.mutate(!file.isFavorite)} disabled={favorite.isPending}><Star size={16} /> {file.isFavorite ? "Remove from favorites" : "Add to favorites"}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => open({ kind: "rename", file })}><Pencil size={16} /> Rename</MenuItem>
        <MenuItem onSelect={() => open({ kind: "move", files: [file] })}><FolderInput size={16} /> Move to</MenuItem>
        <MenuItem onSelect={() => open({ kind: "details", file })}><Info size={16} /> File details</MenuItem>
        <MenuSeparator /><MenuItem className="danger-text" onSelect={() => open({ kind: "delete", files: [file] })}><Trash2 size={16} /> Move to Trash</MenuItem>
      </>}
    </Menu>
  );
}

function FolderMenu({ folder }: { folder: FolderItem }) {
  const { open } = useWorkspace();
  return <Menu trigger={<Button size="icon" variant="ghost" aria-label={`Actions for folder ${folder.name}`}><Ellipsis size={19} /></Button>}>
    <MenuItem asChild><Link href={`/files/${folder.id}`}><Folder size={16} /> Open folder</Link></MenuItem>
    <MenuItem onSelect={() => open({ kind: "rename-folder", folder })}><Pencil size={16} /> Rename</MenuItem>
    <MenuItem onSelect={() => open({ kind: "move-folder", folder })}><FolderInput size={16} /> Move to</MenuItem>
    <MenuSeparator /><MenuItem className="danger-text" onSelect={() => open({ kind: "delete-folder", folder })}><Trash2 size={16} /> Delete folder</MenuItem>
  </Menu>;
}

export function FolderList({ folders, grid, query }: { folders: FolderItem[]; grid?: boolean; query?: string }) {
  return <div className={grid ? "folder-grid" : "folder-list"}>
    {folders.map((folder) => <div key={folder.id} className="folder-tile">
      <Link href={`/files/${folder.id}`} className="folder-link">
        <span className="file-glyph tone-folder"><Folder size={21} strokeWidth={1.65} /></span>
        <span><strong title={folder.name}><Highlight value={folder.name} query={query} /></strong><small>{countLabel(folder.fileCount, "file")}</small></span>
      </Link>
      <FolderMenu folder={folder} />
    </div>)}
  </div>;
}

type Selection = { ids: Set<string>; toggle: (id: string) => void; all: () => void };
type FileListProps = { files: FileItem[]; selection?: Selection; query?: string; modified?: boolean };

function FileName({ file, query }: { file: FileItem; query?: string }) {
  const { open } = useWorkspace();
  return <button className="file-name" onClick={() => open({ kind: file.isDeleted ? "details" : "preview", file })} title={file.name}><Highlight value={file.name} query={query} /></button>;
}

export function FileTable({ files, selection, query, modified }: FileListProps) {
  const deleted = files.some((file) => file.isDeleted);
  return <div className="table-scroller"><table className={cn("file-table", selection && "file-table-select")}>
    <thead><tr>
      {selection && <th className="col-check"><input type="checkbox" aria-label="Select all files on this page" checked={files.every((file) => selection.ids.has(file.id))} onChange={selection.all} /></th>}
      <th>Name</th><th className="col-type">Type</th><th className="col-size">Size</th><th className="col-date">{deleted ? "Deleted" : modified ? "Modified" : "Uploaded"}</th><th className="col-menu"><span className="sr-only">Actions</span></th>
    </tr></thead>
    <tbody>{files.map((file) => <tr key={file.id} className={selection?.ids.has(file.id) ? "selected-row" : undefined}>
      {selection && <td><input type="checkbox" aria-label={`Select ${file.name}`} checked={selection.ids.has(file.id)} onChange={() => selection.toggle(file.id)} /></td>}
      <td><div className="table-name"><FileGlyph file={file} /><span><FileName file={file} query={query} /><small>{file.purging ? "Deletion pending" : file.extension.toUpperCase()}</small></span>{file.isFavorite && !deleted && <Star className="starred" size={14} aria-label="Favorite" />}</div></td>
      <td className="col-type"><span className="file-type">{categoryMeta[file.category].label}</span></td>
      <td className="col-size">{bytes(file.size)}</td><td className="col-date">{dateLabel((deleted && file.deletedAt) || (modified ? file.updatedAt : file.createdAt))}</td>
      <td className="col-menu"><FileMenu file={file} /></td>
    </tr>)}</tbody>
  </table></div>;
}

export function FileGrid({ files, selection, query, modified }: FileListProps) {
  const { open } = useWorkspace();
  return <div className="file-grid">{files.map((file) => <article className={cn("file-card", selection?.ids.has(file.id) && "file-card-selected")} key={file.id}>
    <div className={`file-cover tone-${file.category}`}>
      <button className="file-cover-open" aria-label={`Open ${file.name}`} onClick={() => open({ kind: file.isDeleted ? "details" : "preview", file })}><FileGlyph file={file} /></button>
      {selection && <label className="grid-checkbox"><input type="checkbox" aria-label={`Select ${file.name}`} checked={selection.ids.has(file.id)} onChange={() => selection.toggle(file.id)} /><Check size={14} /></label>}
      {file.isFavorite && !file.isDeleted && <Star className="starred grid-star" size={16} aria-label="Favorite" />}
    </div>
    <div className="file-card-body"><div><FileName file={file} query={query} /><small>{bytes(file.size)} · {file.purging ? "Deletion pending" : dateLabel(file.deletedAt ?? (modified ? file.updatedAt : file.createdAt))}</small></div><FileMenu file={file} /></div>
  </article>)}</div>;
}
