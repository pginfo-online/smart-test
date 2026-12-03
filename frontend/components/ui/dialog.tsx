"use client";

import { Dialog as Primitive } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";
import { cn } from "@/lib/utils";

export function Dialog({ title, description, children, onClose, size, busy }: { title: string; description: string; children: ReactNode; onClose: () => void; size?: "wide"; busy?: boolean }) {
  return (
    <Primitive.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Primitive.Portal>
        <Primitive.Overlay className="dialog-overlay" />
        <Primitive.Content onOpenAutoFocus={(event) => {
          const input = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-dialog-focus]");
          if (input) { event.preventDefault(); input.focus(); }
        }} className={cn("dialog-content", size === "wide" && "dialog-wide")}>
          <div className="dialog-heading">
            <div>
              <Primitive.Title>{title}</Primitive.Title>
              <Primitive.Description>{description}</Primitive.Description>
            </div>
            <Primitive.Close asChild>
              <Button size="icon" variant="ghost" aria-label="Close dialog" disabled={busy}><X size={19} /></Button>
            </Primitive.Close>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
