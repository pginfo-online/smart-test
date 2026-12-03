"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/states";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

export function Pdf({ url, zoom }: { url: string; zoom: number }) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    let dispose: (() => Promise<void>) | undefined;
    void import("pdfjs-dist").then((pdf) => {
      if (!alive) return;
      pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdf.getDocument({ url, withCredentials: true, disableFontFace: false });
      dispose = () => task.destroy();
      return task.promise.then((doc) => { if (alive) setDocument(doc); });
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; void dispose?.().catch(() => undefined); };
  }, [url]);

  useEffect(() => {
    if (!document) return;
    let alive = true;
    let task: RenderTask | undefined;
    void document.getPage(page).then((source) => {
      const target = canvas.current;
      if (!alive || !target) return;
      const natural = source.getViewport({ scale: 1 });
      const base = Math.min(1.5, (target.parentElement?.clientWidth ?? 640) / natural.width);
      const viewport = source.getViewport({ scale: base * zoom });
      const density = Math.min(window.devicePixelRatio || 1, 2);
      target.width = Math.round(viewport.width * density);
      target.height = Math.round(viewport.height * density);
      target.style.width = `${viewport.width}px`;
      target.style.height = `${viewport.height}px`;
      task = source.render({ canvas: target, viewport, transform: [density, 0, 0, density, 0, 0] });
      return task.promise;
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; task?.cancel(); };
  }, [document, page, zoom]);

  if (failed) return <p className="preview-message">This PDF could not be displayed. Download it to open it in a PDF reader.</p>;
  if (!document) return <Loading lines={2} />;
  return <>
    <div className="pdf-pagination">
      <Button variant="outline" size="icon" aria-label="Previous PDF page" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></Button>
      <span aria-live="polite">Page {page} of {document.numPages}</span>
      <Button variant="outline" size="icon" aria-label="Next PDF page" disabled={page === document.numPages} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></Button>
    </div>
    <div className="pdf-canvas"><canvas ref={canvas} aria-label={`PDF page ${page}`} /></div>
  </>;
}
