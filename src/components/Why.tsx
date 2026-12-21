import { HelpCircle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { WhyLine } from "@/lib/decision";
import { useT } from "@/lib/i18n";

/** Plain-language explanation built from stored data — no AI call. */
export function Why({ lines, title, label }: { lines: WhyLine[] | (() => WhyLine[]); title?: string; label?: string }) {
  const t = useT();
  title ??= t("Why?"); label ??= t("Why?");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-0.5 rounded px-1 text-[11px] text-primary hover:bg-muted" aria-label={title}><HelpCircle className="h-3 w-3" />{label}</button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-0 text-xs" onClick={(e) => e.stopPropagation()}>
        <div className="border-b px-3 py-2 font-medium">{title}</div>
        <dl className="max-h-80 space-y-2 overflow-auto p-3">
          {(typeof lines === "function" ? lines() : lines).map((l, i) => <div key={i}><dt className="text-[11.5px] text-muted-foreground">{l.label}</dt><dd className="mt-0.5 whitespace-pre-wrap">{l.text}</dd></div>)}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
