import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { ExtractionRow, Review } from "@/lib/data";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

/** Optional correction of one mapping. Nothing in the reading flow waits for it. */
export function ReviewControl({ extraction, type, mkey, existing, comps, onSaved, allowCorrect }: {
  extraction: ExtractionRow; type: string; mkey: string; existing?: Review | undefined; comps: { id: string; name: string }[]; onSaved: () => void; allowCorrect?: boolean | undefined;
}) {
  const t = useT();
  const [correcting, setCorrecting] = useState(false);
  async function save(decision: string, corrected?: string) {
    const { error } = await supabase.from("expert_reviews").upsert({
      extraction_id: extraction.id, report_id: extraction.report_id, mapping_type: type, mapping_key: mkey,
      decision, corrected_component_id: corrected ?? null, updated_at: new Date().toISOString(),
    }, { onConflict: "extraction_id,mapping_type,mapping_key" });
    if (error) { toast.error(error.message); return; }
    setCorrecting(false); onSaved();
  }
  const d = existing?.decision;
  const seg = (val: string, label: string, onClick: () => void, sel: string) => (
    <button type="button" onClick={onClick} aria-pressed={d === val}
      className={cn("px-2.5 py-1 text-[11px] font-medium ease-ui first:rounded-l-md last:rounded-r-md", d === val ? sel : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{label}</button>
  );
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
      <span className="text-[11.5px] font-medium text-muted-foreground" title={t("Optional. Your decisions feed the accuracy evaluation and the gap list.")}>{t("Is this right?")}</span>
      <div className="inline-flex divide-x rounded-md border bg-background">
        {seg("accept", t("Accept"), () => save("accept"), "bg-success text-success-foreground")}
        {seg("reject", t("Reject"), () => save("reject"), "bg-destructive text-destructive-foreground")}
        {seg("unsure", t("Unsure"), () => save("unsure"), "bg-muted text-foreground")}
        {allowCorrect && seg("correct", t("Wrong part"), () => setCorrecting(true), "bg-primary text-primary-foreground")}
      </div>
      {correcting && (
        <select autoFocus className="h-7 rounded-md border bg-background px-2 text-[11px]" defaultValue="" onChange={(ev) => ev.target.value && save("correct", ev.target.value)} onBlur={() => setCorrecting(false)}>
          <option value="" disabled>{t("Choose the correct part…")}</option>
          {comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      {d === "correct" && existing?.corrected_component_id && !correcting && <span className="text-[11px]">→ <span className="font-medium">{comps.find((c) => c.id === existing.corrected_component_id)?.name}</span></span>}
    </div>
  );
}
