"use client";

import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Clock3, CloudUpload, Files, FolderInput, FolderPlus, HardDrive, Pencil, RotateCcw, Search, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Empty, ErrorState, Loading } from "@/components/ui/states";
import { FileTable } from "@/components/explorer/items";
import { errorText, request } from "@/lib/api";
import type { Activity, Category, FileItem } from "@/lib/types";
import { bytes, categoryMeta, dateLabel } from "@/lib/utils";
import { useWorkspace } from "./actions";
import { useStorage } from "./shell";
import { StorageChart } from "./storage";

const dashboardCategories: Category[] = ["documents", "images", "videos", "audio"];
const activityGlyphs = { upload: CloudUpload, create: FolderPlus, rename: Pencil, move: FolderInput, delete: Trash2, restore: RotateCcw };

export function Dashboard() {
  const { user, open } = useWorkspace();
  const reduceMotion = useReducedMotion();
  const storage = useStorage();
  const recent = useQuery({
    queryKey: ["workspace", "dashboard-recent"],
    queryFn: async ({ signal }) => (await request<FileItem[]>("/dashboard/recent-files", { params: { limit: 6 }, signal })).data,
  });
  const activity = useQuery({
    queryKey: ["workspace", "dashboard-activity"],
    queryFn: async ({ signal }) => (await request<Activity[]>("/dashboard/activity", { params: { limit: 6 }, signal })).data,
  });

  return <motion.div className="dashboard" initial={reduceMotion ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
    <div className="page-heading dashboard-heading">
      <div><h1>Workspace overview</h1><p>Welcome back, {user.name.split(/\s+/)[0]}. Here’s what’s happening with your files.</p></div>
      <div className="page-actions"><Button variant="outline" onClick={() => open({ kind: "create" })}><FolderPlus size={17} /> New folder</Button><Button onClick={() => open({ kind: "upload" })}><Upload size={17} /> Upload files</Button></div>
    </div>
    {storage.isError ? <ErrorState message={errorText(storage.error)} retry={() => storage.refetch()} /> : <div className="stat-grid" aria-label="File statistics">
      <Link href="/files" className="stat-card"><span className="file-glyph tone-folder"><Files size={20} strokeWidth={1.7} /></span><strong>{storage.data?.totalFiles.toLocaleString("en") ?? "—"}</strong><span>Total files</span></Link>
      {dashboardCategories.map((category) => {
        const { label, icon: Icon } = categoryMeta[category];
        return <Link className="stat-card" href={`/categories/${category}`} key={category}>
          <span className={`file-glyph tone-${category}`}><Icon size={20} strokeWidth={1.7} /></span><strong>{storage.data?.breakdown.find((item) => item.category === category)?.count.toLocaleString("en") ?? "—"}</strong><span>{label}</span>
        </Link>;
      })}
      <Link href="/storage" className="stat-card"><span className="file-glyph tone-other"><HardDrive size={20} strokeWidth={1.7} /></span><strong>{storage.data ? bytes(storage.data.storageUsed) : "—"}</strong><span>Storage used</span></Link>
    </div>}
    <div className="dashboard-columns">
      <div className="dashboard-primary">
        <section className="panel dashboard-panel">
          <div className="panel-header"><div><h2>Recent files</h2><p>Your latest uploads</p></div><Link href="/recent" className="panel-link">View all <ArrowUpRight size={15} /></Link></div>
          {recent.isPending ? <Loading /> : recent.isError ? <ErrorState message={errorText(recent.error)} retry={() => recent.refetch()} /> : recent.data?.length ? <FileTable files={recent.data} /> :
            <Empty title="No uploads yet" description="Upload a file to get started. Your latest files will appear here."><Button variant="outline" size="sm" onClick={() => open({ kind: "upload" })}><Upload size={16} /> Upload a file</Button></Empty>}
        </section>
        <section className="dashboard-quick"><div className="section-heading"><h2>Quick actions</h2></div>
          <div className="quick-grid">
            <button onClick={() => open({ kind: "upload" })}><Upload size={19} /> Upload files</button>
            <button onClick={() => open({ kind: "create" })}><FolderPlus size={19} /> Create folder</button>
            <Link href="/files"><Files size={19} /> Browse files</Link>
            <Link href="/search"><Search size={19} /> Search files</Link>
          </div>
        </section>
      </div>
      <aside className="dashboard-secondary">
        <section className="panel padded-panel">
          <div className="section-heading"><h2>Storage overview</h2><Link className="panel-link" href="/storage" aria-label="View storage details"><ArrowUpRight size={18} /></Link></div>
          {storage.isPending ? <Loading lines={4} /> : storage.isError ? <ErrorState message={errorText(storage.error)} /> : <StorageChart storage={storage.data} />}
        </section>
        <section className="panel dashboard-panel">
          <div className="panel-header"><h2>Recent activity</h2></div>
          {activity.isPending ? <Loading lines={3} /> : activity.isError ? <ErrorState message={errorText(activity.error)} retry={() => activity.refetch()} /> : activity.data?.length ? <ul className="activity-list">
            {activity.data.map((item) => {
              const Icon = activityGlyphs[item.action];
              return <li key={item.id}><span className="file-glyph"><Icon size={16} /></span><div>{item.description}<small>{dateLabel(item.createdAt)}</small></div></li>;
            })}
          </ul> : <Empty icon={Clock3} title="No activity yet" description="Uploads and changes will appear here." />}
        </section>
      </aside>
    </div>
  </motion.div>;
}
