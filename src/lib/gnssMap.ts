// GNSS interference in the news, by sea area. An item counts when its text speaks of satellite navigation being
// jammed, spoofed or disrupted; it is placed in every sea area its text names (fixed list below). Items that name no
// listed area stay in an "area not stated" list instead of being guessed. Pure; tested in src/lib/gnssMap.test.ts.

import { PLACES } from "./places";

export type SeaArea = { id: string; name: string; lat: number; lon: number; match: RegExp };

/** Areas often named in GNSS interference reports. More specific areas come first; an item can match several. */
export const SEA_AREAS: SeaArea[] = [
  { id: "gulf-of-finland", name: "Gulf of Finland", lat: 59.9, lon: 26.5, match: /\b(?:muuga|vuosaari|kotka)\b|\bgulf of finland\b|\btallinn\b|\bhelsinki\b|\bst\.? petersburg\b|\bprimorsk\b|\bust-luga\b|\bestonia\w*\b|\bfinland\b|\bfinnish\b|\bnarva\b/i },
  { id: "baltic", name: "Baltic Sea", lat: 57.5, lon: 20.0, match: /\b(?:gdynia|stockholm|aarhus|klaip[eė]da|riga|gda[nń]sk)\b|\bbaltic\b|\bkaliningrad\b|\bgotland\b|\bbornholm\b|\bgdansk\b|\blithuania\b|\blatvia\b|\bpoland\b|\bpolish\b|\bsweden\b|\bswedish\b|\bdenmark\b|\bdanish\b|\b[øo]resund\b|\bkiel\b/i },
  { id: "north-norway", name: "Northern Norway / Barents Sea", lat: 70.5, lon: 27.0, match: /\bbarents\b|\bfinnmark\b|\bkirkenes\b|\bmurmansk\b|\bnorthern norway\b|\bsvalbard\b|\bvaranger\b/i },
  { id: "north-sea", name: "North Sea", lat: 56.0, lon: 3.0, match: /\bnorth sea\b/i },
  { id: "black-sea", name: "Black Sea", lat: 43.5, lon: 34.0, match: /\bblack sea\b|\bcrimea\b|\bodes+a\b|\bnovorossiysk\b|\bsevastopol\b|\bbosphorus\b|\bukrain\w*\b|\bromania\w*\b|\bconstan[tț]a\b|\bbulgaria\w*\b|\bvarna\b/i },
  { id: "east-med", name: "Eastern Mediterranean", lat: 33.8, lon: 33.5, match: /\b(?:piraeus|limassol)\b|\beastern mediterranean\b|\bcyprus\b|\bhaifa\b|\bisrael\b|\blebanon\b|\bbeirut\b|\bport said\b|\bsuez\b|\begypt\w*\b|\bgreece\b|\bgreek\b|\bpiraeus\b|\bcrete\b/i },
  { id: "central-med", name: "Central Mediterranean", lat: 34.5, lon: 16.0, match: /\blibya\b|\bmalta\b|\bcentral mediterranean\b|(?<!eastern |western )\bmediterranean\b/i },
  { id: "red-sea", name: "Red Sea / Bab el-Mandeb", lat: 17.0, lon: 40.5, match: /\bport of suez\b|\bred sea\b|\bbab[- ]el[- ]mandeb\b|\byemen\b|\bhouthi\w*\b|\bjeddah\b|\bhodeidah\b|\beritrea\w*\b|\bport sudan\b|\bsudan\b|\baqaba\b|\beilat\b/i },
  { id: "gulf-of-aden", name: "Gulf of Aden", lat: 12.5, lon: 47.0, match: /\bgulf of aden\b|\bsomalia\b|\bdjibouti\b/i },
  { id: "hormuz", name: "Strait of Hormuz / Persian Gulf", lat: 26.3, lon: 55.5, match: /\bhormuz\b|\bpersian gulf\b|\barabian gulf\b|\bgulf of oman\b|\bbandar abbas\b|\bfujairah\b|\biran\b|\bdubai\b|\bqatar\b|\boman\b|\bomani\b|\buae\b|\bunited arab emirates\b|\bemirati\b|\bkuwait\w*\b|\bbahrain\w*\b|\biraq\w*\b|\bbasra\b|\bkhor fakkan\b|\babu dhabi\b/i },
  { id: "malacca", name: "Strait of Malacca / Singapore", lat: 2.5, lon: 101.5, match: /\bmalacca\b|\bsingapore strait\b|\bsingapore\b|\bindonesia\w*\b|\bmalaysia\w*\b|\bport klang\b|\btanjung pelepas\b|\bbatam\b/i },
  { id: "south-china-sea", name: "South China Sea", lat: 14.0, lon: 114.0, match: /\bsouth china sea\b|\bspratly\b|\bparacel\b|\bphilippine\w*\b|\bvietnam\w*\b|\bscarborough\b/i },
  { id: "china-coast", name: "Chinese coast / Yellow Sea", lat: 32.0, lon: 123.0, match: /\bshanghai\b|\byellow sea\b|\bqingdao\b|\bningbo\b|\bshenzhen\b|\bhong kong\b|\bnorth korea\w*\b|\bkorean peninsula\b|\btaiwan\w*\b|\bkaohsiung\b|\beast china sea\b/i },
  // Ports and coasts often named in incidents at maritime organisations on shore.
  { id: "nw-europe-ports", name: "North-west European ports", lat: 51.5, lon: 3.0, match: /\brotterdam\b|\bantwerp\w*\b|\bhamburg\b|\bbremerhaven\b|\bfelixstowe\b|\bzeebrugge\b|\ble havre\b|\bsouthampton\b/i },
  { id: "west-med", name: "Western Mediterranean", lat: 39.0, lon: 3.0, match: /\bbarcelona\b|\bvalencia\b|\bgenoa\b|\bmarseille\b|\balgeciras\b|\bgibraltar\b|\btanger\w*\b/i },
  { id: "us-east", name: "US East and Gulf Coast", lat: 33.0, lon: -78.0, match: /\bnew york\b|\bnew jersey\b|\bbaltimore\b|\bsavannah\b|\bcharleston\b|\bhouston\b|\bnew orleans\b|\bnorfolk\b|\bgulf of mexico\b|\bflorida\b|\bmiami\b|\bport everglades\b|\bjacksonville\b/i },
  { id: "us-west", name: "US West Coast", lat: 37.0, lon: -124.0, match: /\blos angeles\b|\blong beach\b|\boakland\b|\bseattle\b|\btacoma\b|\bvancouver\b|\bcalifornia\w*\b|\bsan francisco\b|\bsan diego\b/i },
  { id: "caribbean", name: "Caribbean / Panama Canal", lat: 15.0, lon: -75.0, match: /\bcaribbean\b|\bpanama canal\b|\bjamaica\w*\b|\bbahamas\b|\bcuba\w*\b|\bpuerto rico\b|\bdominican republic\b/i },
  { id: "south-america", name: "South American ports", lat: -26.0, lon: -46.0, match: /\bbrazil\w*\b|\bsantos\b|\bvalpara[ií]so\b|\bchile\b|\bargentin\w*\b|\bperu\b/i },
  { id: "gulf-of-guinea", name: "Gulf of Guinea / West Africa", lat: 3.0, lon: 3.0, match: /\bgulf of guinea\b|\bnigeria\w*\b|\blagos\b|\bghana\b|\blom[eé]\b|\bcameroon\b|\bivory coast\b|\bc[oô]te d'ivoire\b|\babidjan\b|\btema\b|\bbenin\b|\bcotonou\b/i },
  { id: "india", name: "Arabian Sea / India", lat: 17.0, lon: 68.0, match: /\barabian sea\b|\bindia\b|\bmumbai\b|\bnhava sheva\b|\bjnpt\b|\bkarachi\b|\bpakistan\b|\bsri lanka\w*\b|\bcolombo\b|\bchennai\b|\bkochi\b/i },
  { id: "japan-korea", name: "Japan / South Korea", lat: 35.5, lon: 136.0, match: /\bjapan\w*\b|\bnagoya\b|\byokohama\b|\bkobe\b|\bosaka\b|\btokyo\b|\bbusan\b|\bsouth korea\w*\b/i },
  { id: "australia", name: "Australia", lat: -33.0, lon: 151.5, match: /\baustralia\w*\b|\bsydney\b|\bmelbourne\b|\bbrisbane\b|\bfremantle\b/i },
];

const NAV = /\b(?:gnss|gps|glonass|galileo|beidou|satellite navigation|satellite positioning|pnt)\b/i;
const HARM = /\b(?:spoof\w*|jam(?:s|med|ming|mer|mers)?|interference|disrupt\w*)\b/i;

/** The text speaks of satellite navigation being jammed, spoofed or disrupted. */
export function isGnssInterference(text: string): boolean {
  return NAV.test(text) && HARM.test(text);
}

export function seaAreasOf(text: string): string[] {
  const ports = new Set(PLACES.filter(p=>p.match.test(text)).map(p=>p.area));
  return SEA_AREAS.filter((a) => ports.has(a.id)||a.match.test(text)).map((a) => a.id);
}

/** Equirectangular position in the 1000 x 500 map space used by WORLD_LAND_PATH. */
export function project(lat: number, lon: number): { x: number; y: number } {
  return { x: ((lon + 180) / 360) * 1000, y: ((90 - lat) / 180) * 500 };
}

export type GnssItem = { id: string; title: string; text: string; date: string };
export function groupBySeaArea<T extends GnssItem>(items: readonly T[], since: number): { areas: { area: SeaArea; items: T[] }[]; unlocated: T[]; total: number } {
  return groupByArea(items.filter((i) => isGnssInterference(`${i.title}\n${i.text}`)), since);
}

// During playback the time window changes repeatedly while item text is stable.
const locations = new WeakMap<GnssItem, { title: string; text: string; ids: string[] }>();
function locationsFor(item: GnssItem) {
  const cached = locations.get(item);
  if (cached && cached.title === item.title && cached.text === item.text) return cached.ids;
  const { title, text } = item;
  const ids = seaAreasOf(`${title}\n${text}`);
  locations.set(item, { title, text, ids });
  return ids;
}

/** Groups items by every sea area or port region their text names; items naming none are kept apart. */
export function groupByArea<T extends GnssItem>(items: readonly T[], since: number): { areas: { area: SeaArea; items: T[] }[]; unlocated: T[]; total: number } {
  const hits = items.filter((i) => Date.parse(i.date) >= since);
  const by = new Map<string, T[]>();
  const unlocated: T[] = [];
  for (const i of hits) {
    const ids = locationsFor(i);
    if (!ids.length) unlocated.push(i);
    for (const id of ids) {
      const group = by.get(id);
      if (group) group.push(i);
      else by.set(id, [i]);
    }
  }
  const areas = SEA_AREAS.filter((a) => by.has(a.id)).map((area) => ({ area, items: by.get(area.id)!.sort((a, b) => b.date.localeCompare(a.date)) }))
    .sort((a, b) => b.items.length - a.items.length);
  return { areas, unlocated: unlocated.sort((a, b) => b.date.localeCompare(a.date)), total: hits.length };
}
