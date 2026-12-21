import type { Novelty } from "@/lib/analysis";
import { Badge, type Tone } from "./Flag";
import { useT } from "@/lib/i18n";

export const NOVELTY_LABEL: Record<Novelty, string> = {
  ALREADY_MODELLED: "Already expected", COVERED_BY_EQUIVALENT: "Expected (similar)", NEW_FOR_COMPONENT: "New for this part", NEW_TO_MODEL: "New threat",
};
export const NOVELTY_HELP: Record<Novelty, string> = {
  ALREADY_MODELLED: "The reference threat model already lists this attack technique for this part of the ship.",
  COVERED_BY_EQUIVALENT: "The reference threat model lists a closely related technique for this part, so it is already covered.",
  NEW_FOR_COMPONENT: "The reference threat model lists this technique, but for other parts of the ship, not this one.",
  NEW_TO_MODEL: "The reference threat model does not list this technique, or anything similar, for any part of the ship.",
};
const TONE: Record<Novelty, Tone> = { ALREADY_MODELLED: "valid", COVERED_BY_EQUIVALENT: "info", NEW_FOR_COMPONENT: "downstream", NEW_TO_MODEL: "notfound" };
export function NoveltyBadge({ n }: { n: Novelty }) {
  const t = useT();
  return <Badge tone={TONE[n]} title={t(NOVELTY_HELP[n])} className={n === "COVERED_BY_EQUIVALENT" ? "normal-case tracking-normal bg-teal/12 text-teal ring-teal/25" : "normal-case tracking-normal"}>{t(NOVELTY_LABEL[n])} ⓘ</Badge>;
}
