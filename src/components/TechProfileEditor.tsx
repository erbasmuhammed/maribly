import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Section } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { EMPTY_PROFILE, type TechProfile } from "@/lib/techProfile";

const FIELDS: [keyof TechProfile, string, string][] = [
  ["technologies", "Technologies", "Used for triage matching (e.g. ROS 2, DDS, ONNX)"],
  ["products", "Products / vendors", "Used for triage matching (e.g. NVIDIA Jetson, Furuno)"],
  ["themes", "Threat themes", "Descriptive only (e.g. adversarial ML, data poisoning)"],
];

/** Editable technology profile; the database's can_edit policy decides whether saving succeeds. */
export function TechProfileEditor({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tech_profile", id], queryFn: async () => {
    const { data, error } = await supabase.from("components").select("tech_profile").eq("id", id).single();
    if (error) throw error;
    return { ...EMPTY_PROFILE, ...((data?.tech_profile as TechProfile | null) ?? {}) };
  } });
  const [draft, setDraft] = useState<Record<keyof TechProfile, string> | null>(null);
  useEffect(() => { if (q.data) setDraft({ technologies: q.data.technologies.join(", "), products: q.data.products.join(", "), themes: q.data.themes.join(", ") }); }, [q.data]);
  const save = async (): Promise<void> => {
    if (!draft) return;
    const split = (s: string) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 60).map((x) => x.slice(0, 80));
    const profile: TechProfile = { technologies: split(draft.technologies), products: split(draft.products), themes: split(draft.themes) };
    const { error, count } = await supabase.from("components").update({ tech_profile: profile }, { count: "exact" }).eq("id", id);
    if (error || !count) { toast.error("Could not save — editor access is required."); return; }
    toast.success("Technology profile saved. New items will be triaged against it.");
    qc.invalidateQueries({ queryKey: ["tech_profile", id] });
  };
  return (
    <Section title="Technology profile">
      <div className="space-y-3 p-4 text-xs">
        {FIELDS.map(([k, label, hint]) => (
          <label key={k} className="block space-y-1">
            <span className="font-medium">{label}</span> <span className="text-muted-foreground">— {hint}</span>
            <textarea rows={2} className="w-full rounded-md border bg-background p-2" value={draft?.[k] ?? ""} onChange={(e) => draft && setDraft({ ...draft, [k]: e.target.value })} placeholder="Comma-separated" />
          </label>
        ))}
        <Button size="sm" onClick={save} disabled={!draft}>Save profile</Button>
      </div>
    </Section>
  );
}
