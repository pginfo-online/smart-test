"use client";

import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Check, CloudUpload, File, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { api, errorText, sessionKey } from "@/lib/api";
import { bytes, cn, countLabel } from "@/lib/utils";
import { useWorkspace } from "@/components/workspace/actions";

type Entry = {
  id: string; file: File; status: "ready" | "uploading" | "saved" | "error" | "cancelled"; progress: number; message?: string;
};

export function UploadDialog({ close, folderId, initial }: { close: () => void; folderId?: string; initial?: File[] }) {
  const { user } = useWorkspace();
  const cache = useQueryClient();
  const [entries, setEntries] = useState<Entry[]>(() => (initial ?? []).map(toEntry));
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const controllers = useRef(new Map<string, AbortController>());
  const cancelled = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    const active = controllers.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const controller of active.values()) controller.abort();
    };
  }, []);

  function toEntry(file: File): Entry {
    const message = file.size > user.maxFileBytes ? `Exceeds the ${bytes(user.maxFileBytes)} limit.` : !file.size ? "This file is empty." : undefined;
    return { id: crypto.randomUUID(), file, status: message ? "error" : "ready", message, progress: 0 };
  }

  function update(id: string, change: Partial<Entry>) {
    if (mounted.current) setEntries((previous) => previous.map((entry) => entry.id === id ? { ...entry, ...change } : entry));
  }

  async function send(batch: Entry[]) {
    if (busy || !batch.length) return;
    setBusy(true);
    try {
      for (const { id, file } of batch) {
        if (!mounted.current) break;
        if (cancelled.current.has(id)) continue;
        const controller = new AbortController();
        controllers.current.set(id, controller);
        update(id, { status: "uploading", progress: 0, message: undefined });
        const form = new FormData();
        if (folderId) form.set("folderId", folderId);
        form.set("file", file);
        try {
          await api.post("/files/upload", form, {
            signal: controller.signal,
            onUploadProgress: ({ progress }) => update(id, { progress: Math.min(99, Math.round((progress ?? 0) * 100)) }),
          });
          update(id, { status: "saved", progress: 100 });
        } catch (error) {
          const interrupted = axios.isCancel(error);
          update(id, { status: interrupted ? "cancelled" : "error", message: interrupted ? "Upload cancelled." : errorText(error) });
        } finally {
          controllers.current.delete(id);
        }
      }
    } finally {
      if (mounted.current) setBusy(false);
      void cache.invalidateQueries({ queryKey: ["workspace"] });
      void cache.invalidateQueries({ queryKey: sessionKey });
    }
  }

  function cancel(id: string) {
    cancelled.current.add(id);
    const controller = controllers.current.get(id);
    if (controller) controller.abort();
    else update(id, { status: "cancelled", message: "Upload cancelled." });
  }

  const ready = entries.filter((entry) => entry.status === "ready");
  const completed = entries.filter((entry) => entry.status === "saved").length;
  return (
    <Dialog title="Upload files" description={folderId ? "Add files to the current folder." : "Add files to the root of your workspace."} onClose={close} busy={busy}>
      <input hidden type="file" multiple ref={input} onChange={(event) => {
        setEntries((previous) => [...previous, ...Array.from(event.target.files ?? []).map(toEntry)]);
        event.target.value = "";
      }} />
      <div className={cn("upload-drop", over && "upload-over")} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const incoming = Array.from(event.dataTransfer.files).map(toEntry);
          setEntries((previous) => [...previous, ...incoming]);
        }}>
        <span className="empty-icon"><CloudUpload size={24} /></span>
        <p>Drag and drop your files here</p>
        <span>Up to {bytes(user.maxFileBytes)} per file</span>
        <Button size="sm" variant="outline" onClick={() => input.current?.click()}>Choose files</Button>
      </div>
      {entries.length > 0 && <ul className="upload-queue" aria-label="Upload queue">
        {entries.map((entry) => <li key={entry.id}>
          <span className="file-glyph"><File size={18} /></span>
          <div className="queue-text"><strong title={entry.file.name}>{entry.file.name}</strong>
            <small>{entry.message ?? (entry.status === "uploading" ? (entry.progress === 99 ? "Saving file…" : `${entry.progress}% transferred`) : entry.status === "saved" ? "Uploaded" : bytes(entry.file.size))}</small>
            {entry.status === "uploading" && <progress max={100} value={entry.progress} aria-label={`Upload progress for ${entry.file.name}`} />}
          </div>
          {entry.status === "saved" && <Check size={18} className="success-text" aria-label="Uploaded" />}
          {(entry.status === "error" || entry.status === "cancelled") && entry.file.size > 0 && entry.file.size <= user.maxFileBytes &&
            <Button variant="ghost" size="icon" disabled={busy} aria-label={`Retry ${entry.file.name}`} onClick={() => { cancelled.current.delete(entry.id); void send([entry]); }}><RotateCcw size={17} /></Button>}
          {entry.status !== "saved" && <Button variant="ghost" size="icon" aria-label={`${busy ? "Cancel" : "Remove"} ${entry.file.name}`} onClick={() => {
            if (busy) cancel(entry.id);
            else setEntries((previous) => previous.filter((item) => item.id !== entry.id));
          }}><X size={17} /></Button>}
        </li>)}
      </ul>}
      <div className="dialog-footer">
        <span className="muted" aria-live="polite">{completed ? `${countLabel(completed, "file")} uploaded` : ""}</span>
        <Button variant="outline" onClick={close} disabled={busy}>{completed ? "Done" : "Close"}</Button>
        {ready.length > 0 && <Button disabled={busy} onClick={() => void send(ready)}>Upload {countLabel(ready.length, "file")}</Button>}
      </div>
    </Dialog>
  );
}
