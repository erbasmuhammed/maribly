import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Lightbulb, X } from "lucide-react";

/** "How to use this page": three short steps under a page header. Dismissible; the choice is remembered per page
 * in this browser and can be undone from the small "How to use" link that stays in its place. */
export function PageGuide({ id, steps, note }: { id: string; steps: string[]; note?: string }) {
  const t = useT();
  const key = `guide:${id}`;
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(key) === "open"); } catch { /* storage unavailable */ } }, [key]);
  const set = (v: boolean) => { setOpen(v); try { localStorage.setItem(key,v?"open":"hidden"); } catch { /* ignore */ } };
  if (!open) return (
    <button type="button" onClick={() => set(true)} className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground ease-ui hover:text-foreground">
      <Lightbulb className="h-3.5 w-3.5" />{t("How to use this page")}
    </button>
  );
  return (
    <section aria-label={t("How to use this page")} className="relative rounded-xl border border-primary/25 bg-primary/[0.04] px-4 py-3">
      <button type="button" onClick={() => set(false)} aria-label={t("Hide these tips")} title={t("Hide these tips")} className="absolute right-2 top-2 rounded p-1 text-muted-foreground ease-ui hover:bg-muted hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
      <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-primary"><Lightbulb className="h-3.5 w-3.5" />{t("How to use this page")}</div>
      <ol className="grid gap-2 pr-6 text-[13px] leading-snug sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">{i + 1}</span><span className="text-foreground/85">{s}</span></li>
        ))}
      </ol>
      {note && <p className="mt-2 text-[12px] text-muted-foreground">{note}</p>}
    </section>
  );
}
