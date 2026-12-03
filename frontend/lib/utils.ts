import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { AudioLines, FileArchive, FileText, Image, Video } from "lucide-react";
import type { Category } from "./types";

export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }

export const categoryMeta = {
  documents: { label: "Documents", icon: FileText, color: "#6d65e8" },
  images: { label: "Images", icon: Image, color: "#ec799a" },
  videos: { label: "Videos", icon: Video, color: "#db8b49" },
  audio: { label: "Audio", icon: AudioLines, color: "#3fac98" },
  other: { label: "Other files", icon: FileArchive, color: "#6d8bc9" },
} satisfies Record<Category, { label: string; icon: typeof FileText; color: string }>;

export function bytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const base = 1024;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const order = Math.min(Math.floor(Math.log(value) / Math.log(base)), units.length - 1);
  return `${Number((value / base ** order).toFixed(order ? 1 : 0))} ${units[order]}`;
}

export function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

export function countLabel(count: number, word: string) {
  return `${count.toLocaleString("en") } ${word}${count === 1 ? "" : "s"}`;
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}
