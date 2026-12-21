// Component technology profiles: deterministic term matching used by triage and the component page.
export type TechProfile = { technologies: string[]; products: string[]; themes: string[] };
export const EMPTY_PROFILE: TechProfile = { technologies: [], products: [], themes: [] };
export const profileTerms = (p: TechProfile | null | undefined) => [...new Set([...(p?.technologies ?? []), ...(p?.products ?? [])].map((t) => t.trim()).filter((t) => t.length >= 3))];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]+");

/** Too generic to make an item technology-relevant on their own (they stay in the profile for display and search). */
const GENERIC = new Set(["vpn", "plc", "modbus", "can bus", "ip camera", "cisco", "fortinet", "axis", "man", "hmi", "ins", "imu", "cuda", "rockwell", "siemens s7", "schneider modicon", "palo alto globalprotect", "teltonika", "4g/5g modem", "training dataset", "data lake", "control loop", "message bus", "web hmi", "scada hmi"]);
export const isGenericTerm = (t: string) => GENERIC.has(t.toLowerCase());

/** Terms (technologies/products only — themes are descriptive) found in the text, with the components they belong to. */
export function matchTech(text: string, comps: { id: string; tech_profile?: TechProfile | null }[]) {
  const hits = new Map<string, Set<string>>(); // term -> component ids
  for (const c of comps) for (const t of profileTerms(c.tech_profile).filter((x) => !isGenericTerm(x))) {
    if (new RegExp(`(^|[^A-Za-z0-9])${esc(t)}($|[^A-Za-z0-9])`, t === t.toUpperCase() ? "" : "i").test(text)) hits.set(t, (hits.get(t) ?? new Set()).add(c.id));
  }
  return [...hits.entries()].map(([term, ids]) => ({ term, components: [...ids] }));
}
export const TECH_LABEL = "Technology-relevant (not maritime-specific)";
