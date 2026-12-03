"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Folder, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, Loading } from "@/components/ui/states";
import { errorText, request } from "@/lib/api";
import { categories, type Category, type FolderItem, type Pagination } from "@/lib/types";
import { categoryMeta, countLabel } from "@/lib/utils";
import { useDebounced } from "@/components/workspace/search-bar";

export type Filters = { category: Category | ""; extension: string; minSize: string; maxSize: string; from: string; to: string; favorite: string; location: string; };
export const emptyFilters: Filters = { category: "", extension: "", minSize: "", maxSize: "", from: "", to: "", favorite: "", location: "" };
export const sorts = [
  ["newest", "Newest first"], ["oldest", "Oldest first"], ["modified", "Recently modified"],
  ["name-asc", "Name A–Z"], ["name-desc", "Name Z–A"], ["largest", "Largest first"], ["smallest", "Smallest first"],
] as const;

export function PageControls({ pages, label, onChange }: { pages?: Pagination; label: string; onChange: (page: number) => void }) {
  if (!pages || pages.totalPages <= 1 && pages.page === 1) return null;
  return <nav className="pagination" aria-label={label}>
    <span>{countLabel(pages.total, label === "Folder pages" ? "folder" : "file")}</span>
    <Button size="icon" variant="outline" disabled={pages.page <= 1} aria-label={`Previous ${label.toLowerCase()}`} onClick={() => onChange(pages.page - 1)}><ChevronLeft size={17} /></Button>
    <span>Page {pages.page} of {Math.max(1, pages.totalPages)}</span>
    <Button size="icon" variant="outline" disabled={pages.page >= pages.totalPages} aria-label={`Next ${label.toLowerCase()}`} onClick={() => onChange(pages.page + 1)}><ChevronRight size={17} /></Button>
  </nav>;
}

export function FilterPanel({ value, apply, category, favorites, scope, close }: { value: Filters; apply: (value: Filters) => void; category?: Category; favorites?: boolean; scope?: boolean; close: () => void }) {
  const [draft, setDraft] = useState(value);
  const [locate, setLocate] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const settled = useDebounced(keyword.trim());
  const folders = useQuery({
    queryKey: ["workspace", "filter-folders", settled, page],
    queryFn: ({ signal }) => request<FolderItem[]>("/folders", { params: { q: settled || undefined, page, limit: 8 }, signal }),
    enabled: locate,
  });
  const selected = useQuery({
    queryKey: ["workspace", "folder", draft.location],
    queryFn: async ({ signal }) => (await request<FolderItem>(`/folders/${draft.location}`, { signal })).data,
    enabled: !!draft.location && draft.location !== "root" && draft.location !== "all",
  });
  function edit<K extends keyof Filters>(key: K, next: Filters[K]) { setDraft((prev) => ({ ...prev, [key]: next })); }
  const invalidDate = draft.from && draft.to && draft.from > draft.to;
  const invalidSize = draft.minSize && draft.maxSize && Number(draft.minSize) > Number(draft.maxSize);

  return <form className="filter-panel" onSubmit={(event) => { event.preventDefault(); if (!invalidDate && !invalidSize) apply({ ...draft, extension: draft.extension.trim().toLowerCase() }); }}>
    <div className="filter-heading"><strong>Filter files</strong><Button size="icon" variant="ghost" aria-label="Close filters" onClick={close}><X size={17} /></Button></div>
    <div className="filter-fields">
      {!category && <label>Category<select value={draft.category} onChange={(event) => edit("category", event.target.value as Filters["category"])}>
        <option value="">Any category</option>{categories.map((item) => <option value={item} key={item}>{categoryMeta[item].label}</option>)}
      </select></label>}
      <label>Extension<input value={draft.extension} onChange={(event) => edit("extension", event.target.value)} placeholder="e.g. pdf" pattern="\.?[a-zA-Z0-9]{1,12}" maxLength={13} /></label>
      <label>Uploaded from<input type="date" value={draft.from} onChange={(event) => edit("from", event.target.value)} /></label>
      <label>Uploaded through<input type="date" value={draft.to} onChange={(event) => edit("to", event.target.value)} /></label>
      <label>Min size (KB)<input type="number" min={0} max={1_048_576_000} step="any" value={draft.minSize} onChange={(event) => edit("minSize", event.target.value)} placeholder="Any" /></label>
      <label>Max size (KB)<input type="number" min={0} max={1_048_576_000} step="any" value={draft.maxSize} onChange={(event) => edit("maxSize", event.target.value)} placeholder="Any" /></label>
      {!favorites && <label>Favorites<select value={draft.favorite} onChange={(event) => edit("favorite", event.target.value)}><option value="">All files</option><option value="true">Favorites only</option><option value="false">Non-favorites</option></select></label>}
      {scope && <div className="filter-location"><label>Folder</label><Button variant="outline" aria-expanded={locate} onClick={() => setLocate(!locate)}><Folder size={16} />{draft.location === "root" ? "All files (root)" : selected.data?.name ?? "Entire workspace"}</Button></div>}
    </div>
    {locate && <div className="folder-filter-picker">
      <input aria-label="Find a folder" placeholder="Find a folder…" value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1); }} />
      <div><button type="button" onClick={() => { edit("location", "all"); setLocate(false); }}>Entire workspace</button><button type="button" onClick={() => { edit("location", "root"); setLocate(false); }}>All files (root)</button></div>
      {folders.isPending ? <Loading lines={2} /> : folders.isError ? <ErrorState message={errorText(folders.error)} retry={() => folders.refetch()} /> : <>
        {folders.data.data.map((folder) => <button key={folder.id} type="button" onClick={() => { edit("location", folder.id); setLocate(false); }}><Folder size={15} />{folder.name}</button>)}
        <PageControls label="Folder pages" pages={folders.data.pagination} onChange={setPage} />
      </>}
    </div>}
    {(invalidSize || invalidDate) && <p className="form-error" role="alert">{invalidSize ? "Maximum size must be at least the minimum size." : "End date must be on or after the start date."}</p>}
    <div className="filter-footer"><Button variant="ghost" onClick={() => apply(emptyFilters)}>Clear filters</Button><Button type="submit" disabled={!!(invalidSize || invalidDate)}>Apply filters</Button></div>
  </form>;
}
