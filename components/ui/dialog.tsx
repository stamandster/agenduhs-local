"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

export function Dialog({ open, onOpenChange, title, description, dismissible = true, className, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; dismissible?: boolean; className?: string; children: ReactNode }) {
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="dialog-overlay" />
      <DialogPrimitive.Content className={`dialog-content${className ? ` ${className}` : ""}`} onEscapeKeyDown={(event) => { if (!dismissible) event.preventDefault(); }} onPointerDownOutside={(event) => { if (!dismissible) event.preventDefault(); }}>
        <div className="dialog-scroll-region">
          <div className="flex items-start justify-between gap-4">
            <div><DialogPrimitive.Title className="text-xl font-semibold">{title}</DialogPrimitive.Title>{description && <DialogPrimitive.Description className="mt-1 text-sm text-muted">{description}</DialogPrimitive.Description>}</div>
            {dismissible && <DialogPrimitive.Close className="icon-button" aria-label="Close dialog"><X size={18} /></DialogPrimitive.Close>}
          </div>
          <div className="mt-6">{children}</div>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
