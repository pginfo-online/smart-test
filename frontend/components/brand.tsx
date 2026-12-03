import { Layers3 } from "lucide-react";
import Link from "next/link";

export function Brand({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return <Link href={href} className={`brand${light ? " brand-light" : ""}`}><span className="brand-icon"><Layers3 size={23} strokeWidth={2.2} /></span><span>Smart<span className="brand-accent">File</span></span></Link>;
}
