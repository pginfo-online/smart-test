"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, Maximize, Minus, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import Papa from "papaparse";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState, Loading } from "@/components/ui/states";
import { api, assetUrl, errorText, request } from "@/lib/api";
import type { FileItem, FolderDetails } from "@/lib/types";
import { bytes, categoryMeta, dateLabel } from "@/lib/utils";

const Pdf = dynamic(() => import("./pdf").then((module) => module.Pdf), { ssr: false, loading: () => <Loading lines={2} /> });
const textFormats = ["txt", "csv", "json", "md", "log"];
const maxText = 512 * 1024;
export const downloadUrl = (file: FileItem) => assetUrl(`/files/${file.id}/download`);

function TextContent({ file }: { file: FileItem }) {
  const text = useQuery({
    queryKey: ["workspace", "text-preview", file.id, file.updatedAt],
    queryFn: async ({ signal }) => (await api.get<string>(`/files/${file.id}/preview`, {
      responseType: "text", signal,
      headers: file.size > maxText ? { Range: `bytes=0-${maxText - 1}` } : undefined,
    })).data,
  });
  if (text.isPending) return <Loading lines={3} />;
  if (text.isError) return <ErrorState message={errorText(text.error)} retry={() => text.refetch()} />;
  if (file.extension !== "csv") return <><pre className="text-preview">{text.data}</pre>{file.size > maxText && <p className="preview-message">Showing the first {bytes(maxText)}.</p>}</>;
  const parsed = Papa.parse<string[]>(text.data, { preview: 101, skipEmptyLines: true });
  const [columns, ...rows] = parsed.data;
  if (!columns) return <p className="preview-message">There are no rows to display.</p>;
  const visible = columns.slice(0, 24);
  return <>
    <div className="csv-preview"><table><thead><tr>{visible.map((value, index) => <th key={index}>{value || `Column ${index + 1}`}</th>)}</tr></thead>
      <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{visible.map((_, index) => <td key={index}>{row[index] ?? ""}</td>)}</tr>)}</tbody>
    </table></div>
    {(rows.length === 100 || columns.length > 24 || file.size > maxText) && <p className="preview-message">Showing up to 100 rows and 24 columns.</p>}
  </>;
}

function Details({ file }: { file: FileItem }) {
  const folder = useQuery({
    queryKey: ["workspace", "folder", file.folderId],
    queryFn: async ({ signal }) => (await request<FolderDetails>(`/folders/${file.folderId}`, { signal })).data,
    enabled: !!file.folderId && !file.isDeleted,
  });
  return <dl className="file-details">
    <div><dt>Original name</dt><dd>{file.originalName}</dd></div>
    <div><dt>Format</dt><dd>{file.extension.toUpperCase()} · {categoryMeta[file.category].label}</dd></div>
    <div><dt>Size</dt><dd>{bytes(file.size)}</dd></div>
    <div><dt>Location</dt><dd>{file.isDeleted ? "Trash" : folder.data?.ancestors.map((item) => item.name).join(" / ") ?? (file.folderId && folder.isPending ? "Loading folder…" : file.folderId ? "Folder unavailable" : "All files")}</dd></div>
    <div><dt>Uploaded</dt><dd>{dateLabel(file.createdAt)}</dd></div>
    <div><dt>Modified</dt><dd>{dateLabel(file.updatedAt)}</dd></div>
    {file.deletedAt && <div><dt>Deleted</dt><dd>{dateLabel(file.deletedAt)}</dd></div>}
  </dl>;
}

export function Preview({ file, detail, close }: { file: FileItem; detail?: boolean; close: () => void }) {
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const url = assetUrl(`/files/${file.id}/preview`);
  const image = file.category === "images";
  const document = file.extension === "pdf";
  const video = file.category === "videos";
  const audio = file.category === "audio";
  const text = textFormats.includes(file.extension);
  const canPreview = !detail && !file.isDeleted && (image || document || video || audio || text) && !failed;

  return (
    <Dialog title={file.name} description={`${categoryMeta[file.category].label} · ${bytes(file.size)} · Uploaded ${dateLabel(file.createdAt)}`} onClose={close} size={detail ? undefined : "wide"}>
      {canPreview ? <>
        {(image || document) && <div className="preview-tools">
          <Button size="icon" variant="outline" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)}><Minus size={17} /></Button>
          <span>{Math.round(zoom * 100)}%</span>
          <Button size="icon" variant="outline" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.25)}><Plus size={17} /></Button>
          {image && <Button size="icon" variant="outline" aria-label="Open image fullscreen" onClick={() => {
            if (!frame.current?.requestFullscreen) return toast.error("Fullscreen is unavailable in this browser.");
            void frame.current.requestFullscreen().catch(() => toast.error("Fullscreen is unavailable."));
          }}><Maximize size={17} /></Button>}
        </div>}
        <div className="preview-frame" ref={frame}>
          {image && <div className="image-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={file.name} style={{ width: `${zoom * 100}%`, maxWidth: "none" }} onError={() => setFailed(true)} />
          </div>}
          {document && <Pdf url={url} zoom={zoom} />}
          {video && <video controls preload="metadata" src={url} onError={() => setFailed(true)} />}
          {audio && <audio controls preload="metadata" src={url} onError={() => setFailed(true)} />}
          {text && <TextContent file={file} />}
        </div>
      </> : <>
        {!detail && <p className="preview-message">{failed ? "This file could not be previewed in your browser." : "A preview is unavailable for this format."}</p>}
        <Details file={file} />
      </>}
      <div className="dialog-footer">
        <Button variant="outline" onClick={close}>Close</Button>
        {!file.isDeleted && <Button asChild><a href={downloadUrl(file)}><Download size={17} /> Download</a></Button>}
      </div>
    </Dialog>
  );
}
