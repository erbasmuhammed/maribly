import { seaAreasOf, SEA_AREAS } from "./gnssMap";
import type { NewsKind } from "./newsKind";

/** Place mentions are not the reader's GPS location or a confirmed incident position. */
export function areaNames(text: string) {
  const ids = seaAreasOf(text);
  return SEA_AREAS.filter(area => ids.includes(area.id)).map(area => area.name);
}
export function inMyAreas(text: string, areas: string[]) {
  return areas.length > 0 && seaAreasOf(text).some(id => areas.includes(id));
}
export function reportedAttack(kind: NewsKind, claim: boolean) {
  return !claim && kind === "observed_attack";
}
/** Use only the approved snippet. Avoid breaking decimal numbers in reported figures. */
export function leadSummary(text: string) {
  const sentences = text.trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/u);
  return sentences.slice(0, 2).join(" ");
}
