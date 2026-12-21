import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { PauseCircle } from "lucide-react";
import { useT } from "@/lib/i18n";
import { pauseSummary } from "@/lib/reportText";

/** AI processing is paused: why, in plain words, what still works, where to resume. The stored provider error is
 * kept behind "Technical details" for diagnosis. `action` replaces the link (the Sources panel shows its button). */
export function AiPausedNotice({ reason, action }: { reason: string; action?: ReactNode }) {
  const t = useT();
  return (
    <div role="status" className="rounded-lg border border-warning/50 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold">{t("AI analysis is paused")}</div>
          <p className="text-muted-foreground">{t("Paused because {reason}. New items are still collected and will be analysed once it resumes.", { reason: t(pauseSummary(reason)) })}</p>
        </div>
        {action ?? <Link to="/sources" className="shrink-0 self-center rounded-md border bg-card px-2.5 py-1 font-medium hover:border-primary/40 hover:text-primary">{t("Resume in Settings → Sources")}</Link>}
      </div>
      <details className="mt-2 pl-7">
        <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">{t("Technical details")}</summary>
        <p className="mt-1 break-words font-mono text-[10.5px] text-muted-foreground">{reason}</p>
      </details>
    </div>
  );
}
