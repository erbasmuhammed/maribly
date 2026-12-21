import { isSectorTrend } from "./readerSignals";
// The incident map: attacks that happened (ship systems and maritime organisations on shore) and GNSS interference
// reports, each with one event type from fixed text rules, placed in every sea area or port region the text names.
// Pure; tested in src/lib/incidentMap.test.ts.
import { isGnssInterference } from "./gnssMap";

export type EventType = "gnss" | "ais" | "satcom" | "ship" | "shore";
export const EVENT_TYPES: EventType[] = ["gnss", "ais", "satcom", "ship", "shore"];
export const EVENT_LABEL: Record<EventType, string> = { gnss: "GNSS interference", ais: "AIS spoofing", satcom: "Satellite communication", ship: "Other ship systems", shore: "Shore & company" };
export const EVENT_COLOR: Record<EventType, string> = { gnss: "#e5484d", ais: "#f08a4b", satcom: "#7c8cf0", ship: "#d6409f", shore: "#c9a36b" };

const AIS = /\bAIS\b/;
const FALSE = /\b(?:spoof\w*|fake|false|falsif\w*|manipulat\w*|ghost|identity theft)\b/i;
const SATCOM = /\b(?:satcom|vsat|starlink|inmarsat|iridium|satellite (?:communication|internet|link|terminal|broadband))\b/i;

/** First matching type: GNSS interference, AIS spoofing, satellite communication, shore, otherwise other ship systems. */
export function eventType(text: string, shore: boolean): EventType {
  if (isGnssInterference(text)) return "gnss";
  if (AIS.test(text) && FALSE.test(text)) return "ais";
  if (SATCOM.test(text)) return "satcom";
  return shore ? "shore" : "ship";
}

/** The type with most items (ties go to the earlier type in EVENT_TYPES). */
export function dominantType(items: readonly { type: EventType }[]): EventType {
  const n = new Map<EventType, number>();
  for (const i of items) n.set(i.type, (n.get(i.type) ?? 0) + 1);
  return EVENT_TYPES.reduce((best, t) => ((n.get(t) ?? 0) > (n.get(best) ?? 0) ? t : best), EVENT_TYPES[0]!);
}

// Headlines about products, events and publications rather than an incident.
const NON_EVENT = /\b(?:webinars?|conferences?|summit|podcast|expo|exhibition|award\w*|unveil\w*|launch(?:es|ed)?|white ?paper|puts? .{1,40} to the test)\b|\bION GNSS\+/i;
// Technology and business headlines ("AIS-GNSS Fusion Strengthens Maritime Navigation", "X selects Y for fleet
// cyber security"): not an incident unless the headline also says something happened.
const PRODUCT = /\b(?:strengthen(?:s|ed|ing)?|enhanc(?:es|ed|ing)|improv(?:es|ed|ing)|boost(?:s|ed)?|bolster(?:s|ed)?|fusion|solutions?|partner(?:s|ed|ship)?|selects?|selected|introduc(?:es|ed)|releases?|announc(?:es|ed)|contracts?|agreements?|MoU|funding|raises?|acquir(?:es|ed)|acquisition|certif\w*|approval in principle|integrat(?:es|ed|ion))\b/i;
const HAPPENED = /\b(?:attack\w*|hack\w*|breach\w*|ransomware|jamm\w*|spoof\w*|outages?|disrupt\w*|incidents?|compromis\w*|leak\w*|stolen|steal\w*|interference|intrusions?|extort\w*|malware|phishing|lost|loses?)\b/i;

// Advice, fleet-wide studies and commentary can cite real threats without describing
// a distinct incident. Keep reports where the headline also states a specific impact.
const CONTEXT = /\b(?:advis(?:es?|ed|ing)\s+(?:shipping|ships?|vessels?|mariners?|crews?|operators?)|urg(?:e|es|ed)\b.{0,65}\bto (?:prepare|review|plan|guard|check|protect)|(?:issues?|publishes?|updates?) (?:new )?(?:guidance|recommendations)|(?:study|survey|analysis)\b.{0,80}\b(?:hot ?spots?|trends?|patterns?|risk areas?)|(?:jamming|spoofing|interference)\b.{0,60}\bdemands? (?:a|an|more|better)|(?:insurers?|shipowners?) brace for)\b/i;
const SPECIFIC_IMPACT = /\b(?:after|following|amid) (?:an? |the )?(?:[\w-]+ ){0,3}(?:attack|breach|outage|grounding|collision|incident)\b|\b(?:hit|hits|lost|loses|suffered|suffers|halted|forced|disrupted|disabled|grounded|collided|hacked|breached|stole|confirms?)\b/i;

/** Whether a headline is about a product, an event, a publication or a business deal rather than an incident. */
export function isNonEventHeadline(title: string): boolean {
  const infrastructurePlan = /\b(?:plans?|proposes?|approves?|funds?|to build|to install)\b/i.test(title)
    && /\b(?:stations?|backups?|eLoran|infrastructure|resilience|upgrades?)\b/i.test(title);
  if (CONTEXT.test(title) && !SPECIFIC_IMPACT.test(title)) return true;
  return isSectorTrend(title) || infrastructurePlan || NON_EVENT.test(title) || (PRODUCT.test(title) && !HAPPENED.test(title));
}

/** Whether an incident belongs on the maritime map: not a product/event headline, and maritime unless it already is
 * (items admitted only for shared technology must still mention ships, ports or the sea). */
export function isMapIncident(title: string, text: string, criterion: string | null | undefined, maritimeWords: (s: string) => number): boolean {
  if (isNonEventHeadline(title)) return false;
  if (criterion === "technology" && maritimeWords(`${title}\n${text}`) === 0) return false;
  return true;
}
