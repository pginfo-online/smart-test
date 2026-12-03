import type { LucideIcon } from "lucide-react";
import { CircleAlert, Files, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export function Empty({ title, description, icon: Icon = Files, children }: { title: string; description: string; icon?: LucideIcon; children?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Icon size={24} strokeWidth={1.65} /></span><p className="empty-title">{title}</p><p>{description}</p>{children}</div>;
}

export function ErrorState({ message, retry }: { message: string; retry?: () => unknown }) {
  return <div className="error-state" role="alert"><CircleAlert size={19} /><span>{message}</span>{retry && <Button size="sm" variant="outline" onClick={retry}>Try again</Button>}</div>;
}

export function Loading({ lines = 4 }: { lines?: number }) {
  return <div className="loading" role="status" aria-label="Loading">{Array.from({ length: lines }, (_, index) => <div key={index} />)}</div>;
}

export function Spinner() { return <LoaderCircle size={17} className="spinner" aria-hidden="true" />; }
