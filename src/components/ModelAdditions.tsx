import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ShieldCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { fetchAdditions, removeAdditions, type ModelAddition } from "@/lib/threatModel";
import { useRole } from "@/lib/useRole";
import { LOCALE, useI18n } from "@/lib/i18n";
import { Mono } from "@/components/Flag";

/** History of techniques written into the threat model from the news, newest first, each removable. */
export function ModelAdditions({ names }: { names: Record<string, string> }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { canEdit } = useRole();
  const list = useQuery({ queryKey: ["threat_model_additions"], queryFn: fetchAdditions });
  const [busy, setBusy] = useState<string | null>(null);
  const items = [...(list.data ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  if (!items.length) return null;
  const remove = async (a: ModelAddition) => {
    const k = `${a.component_id}|${a.framework}|${a.threat_id}`;
    setBusy(k);
    try { await removeAdditions([a]); qc.invalidateQueries({ queryKey: ["known_threats"] }); qc.invalidateQueries({ queryKey: ["threat_model_additions"] }); toast.success(t("Removed from the reference threat model")); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  return (
    <details className="card-surface group overflow-hidden" open={items.length <= 5}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[13.5px] font-semibold">
        <ShieldCheck className="h-4 w-4 text-success" />{t("Added to the reference threat model from the news")}
        <span className="rounded-full bg-muted px-2 py-px text-[11px] font-medium tabular-nums text-muted-foreground">{items.length}</span>
      </summary>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">{t("These rows were written by Maribly and are kept when you re-import the threat-model file. Remove one to make it a gap again.")}</p>
      <ul className="divide-y text-[12.5px]">
        {items.map((a) => {
          const k = `${a.component_id}|${a.framework}|${a.threat_id}`;
          return (
            <li key={k} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <Link to="/component/$id" params={{ id: a.component_id }} className="font-medium hover:text-primary hover:underline">{a.component_id} · {names[a.component_id] ?? a.component_id}</Link>
              <span><Mono>{a.threat_id}</Mono> <span className="text-muted-foreground">{a.framework}</span></span>
              {a.reported && !a.reported.endsWith(` ${a.threat_id}`) && <span className="text-[11px] text-muted-foreground">{t("reported as {id}", { id: a.reported })}</span>}
              <Link to="/reports/$id" params={{ id: a.report_id }} className="min-w-0 max-w-[40ch] truncate text-primary hover:underline" title={a.title}>{a.title}</Link>
              <span className="ml-auto text-[11px] text-muted-foreground">{new Date(a.at).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" })}</span>
              {canEdit && <button type="button" disabled={busy === k} onClick={() => remove(a)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-muted-foreground ease-ui hover:bg-muted hover:text-foreground disabled:opacity-50"><Undo2 className="h-3.5 w-3.5" />{t("Remove")}</button>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
