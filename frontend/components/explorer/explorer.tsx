"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Files, FolderPlus, FolderRoot, Grid2X2, List, Search, SlidersHorizontal, Star, Trash2, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { useWorkspace } from "@/components/workspace/actions";
import { useDebounced } from "@/components/workspace/search-bar";
import { useChange } from "@/components/workspace/use-change";
import { errorText, request } from "@/lib/api";
import type { Category, FileItem, FolderDetails, FolderItem, SearchResult } from "@/lib/types";
import { categoryMeta, cn, countLabel } from "@/lib/utils";
import { emptyFilters, FilterPanel, PageControls, sorts, type Filters } from "./filters";
import { FileGrid, FileTable, FolderList } from "./items";

type Mode = "files" | "favorites" | "recent" | "trash" | "search";
type Props = { mode?: Mode; category?: Category; folderId?: string; initialQuery?: string };
const titles = { files: "All files", favorites: "Favorites", recent: "Recent files", trash: "Trash", search: "Search results" };
const descriptions = { files: "Browse and organize your folders and files.", favorites: "Find everything you’ve marked as a favorite.", recent: "Find the files you last uploaded or updated.", trash: "Restore files or permanently delete them to free up storage.", search: "Search across your files and folders." };

export function Explorer({ mode = "files", category, folderId, initialQuery = "" }: Props) {
  const { open } = useWorkspace();
  const [search, setSearch] = useState(initialQuery);
  const [sort, setSort] = useState(mode === "trash" ? "deleted" : mode === "recent" ? "modified" : "newest");
  const [view, setView] = useState<"list" | "grid">("list");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filePage, setFilePage] = useState(1);
  const [folderPage, setFolderPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const q = useDebounced(search.trim());
  const isLibrary = mode === "files" && !category;
  const isSearch = mode === "search";
  const canUpload = mode === "files";
  const location = folderId ?? (filters.location === "all" ? undefined : filters.location || (isLibrary ? "root" : undefined));
  const targetFolder = folderId ?? (location && location !== "root" ? location : undefined);
  const showFolders = isLibrary && !Object.entries(filters).some(([key, value]) => key !== "location" && value);

  const params = {
    q: q || undefined, page: filePage, limit: 20, sort, folderId: location,
    category: category ?? (filters.category || undefined), extension: filters.extension || undefined,
    from: filters.from || undefined, to: filters.to || undefined, favorite: filters.favorite || undefined,
    minSize: filters.minSize ? Math.round(Number(filters.minSize) * 1024) : undefined,
    maxSize: filters.maxSize ? Math.round(Number(filters.maxSize) * 1024) : undefined,
  };
  const files = useQuery({
    queryKey: ["workspace", mode, params],
    queryFn: ({ signal }) => request<FileItem[]>(`/${mode}`, { params, signal }),
    enabled: !isSearch,
  });
  const folders = useQuery({
    queryKey: ["workspace", "folders", location, folderPage, q, sort],
    queryFn: ({ signal }) => request<FolderItem[]>("/folders", { params: { parentFolderId: location, page: folderPage, q: q || undefined, sort, limit: 12 }, signal }),
    enabled: showFolders,
  });
  const searchResults = useQuery({
    queryKey: ["workspace", "search-results", params, folderPage],
    queryFn: ({ signal }) => request<SearchResult>("/search", { params: { ...params, folderPage }, signal }),
    enabled: isSearch,
  });
  const currentFolder = useQuery({
    queryKey: ["workspace", "folder", folderId],
    queryFn: async ({ signal }) => (await request<FolderDetails>(`/folders/${folderId}`, { signal })).data,
    enabled: !!folderId,
  });
  const pending = isSearch ? searchResults.isPending : files.isPending || (showFolders && folders.isPending);
  const failed = isSearch ? searchResults.error : files.error || (showFolders ? folders.error : null);
  const allFiles = (isSearch ? searchResults.data?.data.files : files.data?.data) ?? [];
  const allFolders = (isSearch ? searchResults.data?.data.folders : showFolders ? folders.data?.data : undefined) ?? [];
  const filePages = isSearch ? searchResults.data?.pagination : files.data?.pagination;
  const folderPages = isSearch ? searchResults.data?.data.folderPagination : showFolders ? folders.data?.pagination : undefined;
  const selectedFiles = allFiles.filter((file) => selected.has(file.id));
  const total = filePages?.total ?? 0;
  const countFilters = Object.values(filters).filter(Boolean).length;
  const favorite = useChange((next: boolean) => request("/files/bulk", { method: "POST", data: { action: "favorite", ids: selectedFiles.map((file) => file.id), isFavorite: next } }), "Favorites updated", () => setSelected(new Set()));

  function resetPages() { setFilePage(1); setFolderPage(1); setSelected(new Set()); }

  const selection = mode === "trash" ? undefined : {
    ids: selected,
    toggle: (id: string) => setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    }),
    all: () => setSelected((prev) => allFiles.every((file) => prev.has(file.id)) ? new Set() : new Set(allFiles.map((file) => file.id))),
  };
  const heading = currentFolder.data?.name ?? (folderId ? "Folder" : category ? categoryMeta[category].label : titles[mode]);
  const showEmpty = !allFiles.length && !allFolders.length;
  const ListView = view === "list" ? FileTable : FileGrid;

  return <section
    className={cn("explorer-page", dragging && "explorer-drag")}
    onDragEnter={canUpload ? (event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); dragDepth.current++; setDragging(true); } } : undefined}
    onDragOver={canUpload ? (event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); } : undefined}
    onDragLeave={canUpload ? () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); } : undefined}
    onDrop={canUpload ? (event) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const initial = Array.from(event.dataTransfer.files);
      if (initial.length) open({ kind: "upload", folderId: targetFolder, initial });
    } : undefined}>
    {folderId && <nav aria-label="Folder path" className="breadcrumbs explorer-breadcrumb">
      <Link href="/files"><FolderRoot size={17} /> All files</Link>
      {currentFolder.data?.ancestors.map((item) => <span key={item.id}><ChevronRight size={15} />{item.id === folderId ? <span aria-current="page">{item.name}</span> : <Link href={`/files/${item.id}`}>{item.name}</Link>}</span>)}
    </nav>}
    <div className="page-heading">
      <div><h1>{heading}</h1><p>{folderId && currentFolder.data ? countLabel(currentFolder.data.fileCount, "file") : category ? `${countLabel(total, "file")} in ${categoryMeta[category].label.toLowerCase()}` : descriptions[mode]}</p></div>
      <div className="page-actions">
        {isLibrary && <Button variant="outline" onClick={() => open({ kind: "create", folderId: targetFolder })}><FolderPlus size={17} /> New folder</Button>}
        {canUpload && <Button onClick={() => open({ kind: "upload", folderId: targetFolder })}><Upload size={17} /> Upload files</Button>}
        {mode === "trash" && (total > 0 || q || countFilters > 0) && <Button variant="danger" onClick={() => open({ kind: "empty-trash" })}><Trash2 size={17} /> Empty Trash</Button>}
      </div>
    </div>
    {folderId && currentFolder.isError ? <ErrorState message={errorText(currentFolder.error)} retry={() => currentFolder.refetch()} /> : <>
      <div className="library-toolbar">
        <div className="local-search"><Search size={17} /><input placeholder={isSearch ? "Search your workspace…" : `Search ${mode === "trash" ? "Trash" : mode === "favorites" ? "favorites" : "this view"}…`} aria-label="Filter by search term" value={search} maxLength={120} onChange={(event) => { setSearch(event.target.value); resetPages(); }} />
          {search && <button type="button" aria-label="Clear view search" onClick={() => { setSearch(""); resetPages(); }}><X size={15} /></button>}
        </div>
        <div className="toolbar-actions">
          <Button variant="outline" aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}><SlidersHorizontal size={17} /> Filters{countFilters > 0 && <span className="filter-count">{countFilters}</span>}</Button>
          <select aria-label="Sort files" value={sort} onChange={(event) => { setSort(event.target.value); resetPages(); }}>
            {mode === "trash" && <option value="deleted">Recently deleted</option>}
            {sorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div className="view-switch" role="group" aria-label="File view">
            <Button variant="ghost" size="icon" aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={18} /></Button>
            <Button variant="ghost" size="icon" aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Grid2X2 size={16} /></Button>
          </div>
        </div>
      </div>
      {filterOpen && <FilterPanel value={filters} category={category} favorites={mode === "favorites"} scope={!folderId && mode !== "trash"} close={() => setFilterOpen(false)} apply={(next) => { setFilters(next); resetPages(); setFilterOpen(false); }} />}
      {selectedFiles.length > 0 && <div className="bulk-toolbar">
        <strong>{countLabel(selectedFiles.length, "file")} selected</strong>
        <Button size="sm" variant="outline" onClick={() => open({ kind: "move", files: selectedFiles })}>Move</Button>
        <Button size="sm" variant="outline" onClick={() => favorite.mutate(!selectedFiles.every((file) => file.isFavorite))} disabled={favorite.isPending}><Star size={15} /> {selectedFiles.every((file) => file.isFavorite) ? "Unfavorite" : "Favorite"}</Button>
        <Button size="sm" variant="outline" onClick={() => open({ kind: "delete", files: selectedFiles })}><Trash2 size={15} /> Trash</Button>
        <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={() => setSelected(new Set())}><X size={16} /></Button>
      </div>}
      {pending ? <div className="panel"><Loading lines={5} /></div> : failed ? <ErrorState message={errorText(failed)} retry={() => { if (isSearch) void searchResults.refetch(); else { void files.refetch(); if (showFolders) void folders.refetch(); } }} /> : <>
        {allFolders.length > 0 && <section className="explorer-section"><div className="section-heading"><h2>Folders</h2><span>{countLabel(folderPages?.total ?? allFolders.length, "folder")}</span></div><FolderList folders={allFolders} grid={view === "grid"} query={q} /></section>}
        <PageControls label="Folder pages" pages={folderPages} onChange={setFolderPage} />
        {allFiles.length > 0 && <section className="explorer-section"><div className="section-heading"><h2>{isSearch ? "Files found" : "Files"}</h2><span>{countLabel(total, "file")}</span></div><ListView files={allFiles} selection={selection} query={q} modified={sort === "modified"} /></section>}
        <PageControls label="File pages" pages={filePages} onChange={(next) => { setFilePage(next); setSelected(new Set()); }} />
        {showEmpty && <div className="panel"><Empty
          icon={mode === "trash" ? Trash2 : mode === "favorites" ? Star : q || countFilters ? Search : Files}
          title={q || countFilters ? "No matching items" : mode === "trash" ? "Trash is empty" : mode === "favorites" ? "No favorites yet" : "No files here yet"}
          description={q || countFilters ? "Try another search or change your filters." : mode === "trash" ? "Deleted files will appear here." : mode === "favorites" ? "Star a file to find it here later." : canUpload ? "Upload a file to this view or drop it anywhere on this page." : "Files will appear here as you add them to your workspace."}>
          {canUpload && !q && !countFilters && <Button variant="outline" size="sm" onClick={() => open({ kind: "upload", folderId: targetFolder })}><Upload size={16} /> Upload files</Button>}
        </Empty></div>}
      </>}
    </>}
    {dragging && <div className="explorer-drop-caption" aria-hidden="true"><Upload size={26} /> Drop files to add them here</div>}
  </section>;
}
