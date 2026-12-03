"use client";

import { useQuery } from "@tanstack/react-query";
import { Folder, Search, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { request } from "@/lib/api";
import type { SearchResult } from "@/lib/types";
import { categoryMeta } from "@/lib/utils";
import { useWorkspace } from "./actions";

export function useDebounced<T>(value: T, delay = 280) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const handle = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);
  return settled;
}

export function SearchBar() {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { open } = useWorkspace();
  const query = useDebounced(value.trim());
  const suggestions = useQuery({
    queryKey: ["workspace", "suggestions", query],
    queryFn: async ({ signal }) => (await request<SearchResult>("/search", { params: { q: query, limit: 4 }, signal })).data,
    enabled: focused && query.length >= 2,
  });

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      }
      if (event.key === "Escape") setFocused(false);
    }
    document.addEventListener("keydown", shortcuts);
    return () => document.removeEventListener("keydown", shortcuts);
  }, []);

  function search() {
    setFocused(false);
    input.current?.blur();
    router.push(value.trim() ? `/search?q=${encodeURIComponent(value.trim())}` : "/search");
  }

  const files = suggestions.data?.files ?? [];
  const folders = suggestions.data?.folders ?? [];
  const show = focused && query.length >= 2 && query === value.trim() && !suggestions.isError;
  return (
    <div className="global-search" key={pathname} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <form onSubmit={(event) => { event.preventDefault(); search(); }} role="search">
        <Search size={18} />
        <input id="workspace-search" ref={input} aria-label="Search all files and folders" value={value} onChange={(event) => { setValue(event.target.value); setFocused(true); }} onFocus={() => setFocused(true)} placeholder="Search files and folders…" maxLength={120} autoComplete="off" />
        {value ? <button type="button" aria-label="Clear search" onClick={() => { setValue(""); input.current?.focus(); }}><X size={16} /></button> : <kbd>Ctrl K</kbd>}
      </form>
      {show && <div className="search-suggestions" aria-label="Search suggestions">
        {suggestions.isPending ? <p>Searching…</p> : !files.length && !folders.length ? <p>No matching files or folders.</p> : <>
          {folders.map((item) => <button key={item.id} onClick={() => { setFocused(false); router.push(`/files/${item.id}`); }}><Folder size={17} /> <span>{item.name}</span></button>)}
          {files.map((item) => {
            const Icon = categoryMeta[item.category].icon;
            return <button key={item.id} onClick={() => { setFocused(false); open({ kind: "preview", file: item }); }}><Icon size={17} /> <span>{item.name}</span></button>;
          })}
          <button onClick={search}><Search size={17} /> See all results</button>
        </>}
      </div>}
    </div>
  );
}
