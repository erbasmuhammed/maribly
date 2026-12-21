import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export type Tone = "valid" | "mismatch" | "notfound" | "direct" | "downstream" | "inferred" | "neutral" | "info";

const DOTS: Record<Tone, string> = {
  valid: "bg-success",
  mismatch: "bg-warning",
  notfound: "bg-primary",
  direct: "bg-direct",
  downstream: "bg-downstream",
  inferred: "bg-muted-foreground/50",
  neutral: "bg-muted-foreground/60",
  info: "bg-teal",
};

/** Calm chip: neutral outline with a small coloured dot; text always carries the meaning. */
export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-background/60 px-2 py-0.5 text-[11px] font-medium leading-4 text-foreground/80 tabular-nums", className)}>
      <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOTS[tone])} />
      {children}
    </span>
  );
}

export const ttpTone = (s?: string): Tone =>
  s === "VALID" ? "valid" : s === "NAME_MISMATCH" || s === "NAME_MISSING" || s === "NAME_UNVERIFIED" || s === "DEPRECATED" ? "mismatch" : s ? "notfound" : "neutral";
export const cveTone = (s?: string): Tone =>
  s === "VALID" ? "valid" : s === "UNCHECKED" ? "mismatch" : s ? "notfound" : "neutral";

export function Flag({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) {
  return <Badge tone={ok ? "valid" : "mismatch"}>{ok ? okText : badText}</Badge>;
}

export function Section({ title, count, children, action, className }: { title: string; count?: number; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={cn("card-surface overflow-hidden", className)}>
      <h2 className="flex min-h-12 items-center justify-between gap-2 border-b border-border/60 px-5 py-3 text-[14px] font-semibold text-foreground">
        <span className="flex items-center gap-2">{title}{count !== undefined && <span className="rounded-full bg-muted px-2 py-px text-[11px] font-medium tabular-nums text-muted-foreground">{count}</span>}</span>
        {action}
      </h2>
      <div>{children}</div>
    </section>
  );
}

export function Evidence({ text, verified, onClick }: { text: string; verified: boolean; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className={cn("mt-1.5 block w-full rounded-sm border-l-2 py-0.5 pl-2.5 text-left text-xs italic text-muted-foreground ease-ui enabled:hover:bg-muted enabled:hover:text-foreground",
        verified ? "border-success" : "border-mismatch")}>
      “{text}”{!verified && <span className="ml-1.5 not-italic"><Badge tone="mismatch">unverified</Badge></span>}
    </button>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="grid h-11 w-11 place-items-center rounded-2xl bg-accent text-accent-foreground">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="max-w-sm text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-mono text-[12px]", className)}>{children}</span>;
}
