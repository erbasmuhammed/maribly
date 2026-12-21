import { HeadingSymbol } from "./WorkspaceDesign";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Shared page heading: optional eyebrow (section), title, one-line description and actions on the right. */
export function PageHeader({ eyebrow, title, description, actions, className }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn("workspace-heading flex flex-wrap items-center justify-between gap-x-6 gap-y-3", className)}>
      <div className="desk-title"><HeadingSymbol/><div className="min-w-0 max-w-3xl">
        {/* The section is already in the header breadcrumb on wide screens; it repeats here only where that is hidden. */}
        {eyebrow && <div className="mb-1 text-[12px] font-medium text-muted-foreground lg:hidden">{eyebrow}</div>}
        <h2 className="text-[25px] sm:text-[28px] font-semibold leading-tight tracking-[-0.03em]">{title}</h2>
        {description && <p className="mt-1.5 max-w-[74ch] text-[14px] leading-relaxed text-muted-foreground">{description}</p>}
      </div></div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
