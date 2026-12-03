"use client";

import { HardDrive, Trash2 } from "lucide-react";
import { FileTable } from "@/components/explorer/items";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import type { StorageOverview } from "@/lib/types";
import { bytes, categoryMeta, countLabel } from "@/lib/utils";
import { useStorage } from "./shell";

export function StorageChart({ storage, full }: { storage: StorageOverview; full?: boolean }) {
  const usage = storage.usagePercent >= 1 ? Math.round(storage.usagePercent) + "%" : storage.usagePercent > 0 ? "<1%" : "0%";
  const barBase = full && storage.storageUsed ? storage.storageUsed : storage.storageLimit;
  const barLabel = full && storage.storageUsed ? "Composition of used storage" : `${usage} of available storage used`;
  return <>
    <div className="storage-total"><div><strong>{bytes(storage.storageUsed)}</strong><p>of {bytes(storage.storageLimit)} used</p></div><span className="storage-percentage">{usage} used</span></div>
    <div className="storage-bar" role="img" aria-label={barLabel}>
      {storage.breakdown.map((item) => item.bytes > 0 && <span key={item.category} title={`${categoryMeta[item.category].label} · ${bytes(item.bytes)}`} style={{ width: `${item.bytes / barBase * 100}%`, backgroundColor: categoryMeta[item.category].color }} />)}
      {storage.trashBytes > 0 && <span title={`Trash · ${bytes(storage.trashBytes)}`} style={{ width: `${storage.trashBytes / barBase * 100}%`, backgroundColor: "#a4a6af" }} />}
    </div>
    <ul className={`storage-legend${full ? " legend-full" : ""}`}>
      {storage.breakdown.map((item) => <li key={item.category}><span className="legend-dot" style={{ backgroundColor: categoryMeta[item.category].color }} /><span>{categoryMeta[item.category].label}</span>{full && <small>{countLabel(item.count, "file")}</small>}<strong>{bytes(item.bytes)}</strong></li>)}
      {storage.trashBytes > 0 && <li><span className="legend-dot" style={{ backgroundColor: "#a4a6af" }} /><span>Trash</span><strong>{bytes(storage.trashBytes)}</strong></li>}
    </ul>
  </>;
}

export function StoragePage() {
  const storage = useStorage(true);
  return <>
    <div className="page-heading"><div><h1>Storage</h1><p>See how much space your files use and find the largest items.</p></div></div>
    {storage.isPending ? <div className="panel"><Loading /></div> : storage.isError ? <ErrorState message={errorText(storage.error)} retry={() => storage.refetch()} /> : <>
      <div className="storage-page-grid">
        <section className="panel padded-panel">
          <div className="section-heading"><h2><HardDrive size={21} /> Storage breakdown</h2><span>{countLabel(storage.data.totalFiles, "file")}</span></div>
          <StorageChart storage={storage.data} full />
        </section>
        {storage.data.trashBytes > 0 && <section className="panel padded-panel storage-note"><span className="file-glyph"><Trash2 size={20} /></span><h2>{bytes(storage.data.trashBytes)} in Trash</h2><p>Files in Trash count toward your storage limit until you permanently delete them.</p></section>}
      </div>
      <section className="panel dashboard-panel storage-largest">
        <div className="panel-header"><h2>Largest files</h2></div>
        {storage.data.largestFiles.length ? <FileTable files={storage.data.largestFiles} /> : <Empty icon={HardDrive} title="No files yet" description="Upload files to see how much space each one uses." />}
      </section>
    </>}
  </>;
}
