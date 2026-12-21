import { z } from "zod";

export const archiveDigest = "d340c1347a54c8bdaafbec935713bc667925bdbe75344d253035d8afe5622d6e";
export const archiveVersion = "admiral-2024-v1";
export const pageSize = 10;

// Screen the narrative, never the combined "GPS/AIS" incident category. An
// equipment mention alone cannot distinguish a ship, a crane and a supplier.
export const equipment: Record<string, RegExp> = {
  "1.1.1": /\b(?:remote control cent(?:er|re)|shore control station)\b/i,
  "1.1.2": /\b(?:VTS|vessel traffic services?)\b/i,
  "1.1.3": /\b(?:SATCOM|VSAT|Inmarsat|satellite communications?|Starlink)\b/i,
  "1.1.4": /\b(?:VHF|UHF|marine radio)\b/i,
  "1.1.5": /\bGMDSS\b/i,
  "1.2.1": /\bengine control\b/i,
  "1.2.2": /\b(?:controllable pitch propeller|propeller pitch)\b/i,
  "1.2.3": /\brudder angle indicator\b/i,
  "1.2.4": /\b(?:electric|hybrid) propulsion\b/i,
  "1.2.5": /\b(?:steering problems|steering gear|rudder failure)\b/i,
  "1.3.1": /\b(?:ECDIS|integrated navigation system)\b/i,
  "1.3.2": /\b(?:AIS|automatic identification system)\b/i,
  "1.3.3": /\b(?:radar|ARPA)\b/i,
  "1.3.4": /\b(?:GNSS|GPS|DGPS|GLONASS|Galileo|BeiDou)\b/i,
  "1.3.5": /\b(?:ENC|electronic navigational chart)\b/i,
  "1.4.1": /\bgyro(?:scope)?[ -]?compass\b/i,
  "1.4.2": /\bLiDAR\b/i,
  "1.4.3": /\bsonar\b/i,
  "1.4.4": /\b(?:infrared|thermal) camera\b/i,
  "1.4.5": /\b(?:weather transmission|weather fax)\b/i,
  "1.4.6": /\becho[ -]?sounder\b/i,
  "1.4.7": /\b(?:heading sensor|speed sensor|speed log)\b/i,
  "2.1": /\bautonomous decision[ -]making\b/i,
  "2.2": /\b(?:machine learning|adaptive algorithm)\b/i,
  "2.3": /\bfeedback control\b/i,
  "2.4": /\bVTS decision integration\b/i,
  "2.5": /\b(?:human|manual) override\b/i,
  "2.6": /\b(?:internal data pipeline|data integration module)\b/i,
  "2.7": /\btarget model\b/i,
  "2.8": /\btraining data\b/i,
  "3.1": /\bdata integration and analysis\b/i,
  "3.2": /\bautonomous navigation\b/i,
  "3.3": /\b(?:situational awareness|navigation support module)\b/i,
  "3.4": /\bcollision avoidance\b/i,
};

// Pinned edition, per-record adjudication. Functional associations only.
// Neither confirmed compromise nor evidence of downstream impact.
const approved: Record<string, string[]> = {
  "1.2.5": ["1980_001","2017_005"],
  "1.3.1": ["2020_018"],
  "1.3.2": ["2014_003","2019_011","2020_011","2021_006","2021_036","2021_044","2022_021"],
  "1.3.4": ["2010_003","2011_006","2012_006","2016_007","2017_001","2019_009","2019_014","2019_016","2021_015"],
  "1.3.5": ["2013_003"],
};
export function associate(id:string, text:string) {
  const links = Object.entries(equipment).flatMap(([code,re])=>{
    const term = re.exec(text)?.[0];
    return term && approved[code]?.includes(id) ? [{code,term}] : [];
  });
  return {component_ids:links.map(x=>x.code), evidence:links.map(x=>x.term).join(", ")};
}

const source = z.object({
  items:z.array(z.object({
    id:z.string().regex(/^\d{4}_\d{3}$/), title:z.string().max(250),
    content_html:z.string().max(4096), url:z.string()
  })).length(473)
});

export function normalizeEdition(input:unknown) {
  const seen = new Set<string>();
  const entries = source.parse(input).items.map(item=>{
    const fields = /^(?:\d{1,2}\/\d{1,2}\/)?(\d{4}) - (.+?) - (.+) \(([^()]*)\)$/.exec(item.title);
    if (!fields || fields[1] !== item.id.slice(0,4) || seen.has(item.id)
      || item.url !== "https://www.m-cert.fr/admiral/"+item.id+".html") throw Error("Source record mismatch");
    seen.add(item.id);
    // Keep year precision: some source dates have unknown days/months.
    // Plain text only. Never render HTML from the source.
    const narrative = item.content_html.replace(/<[^>]*>/g," ").replace(/&quot;/g,'"')
      .replace(/&(?:apos|#39);/g,"'").replace(/&amp;/g,"&").replace(/\s+/g," ").trim();
    return {archive:"ADMIRAL",source_id:item.id,event_year:Number(fields[1]),
      sector:fields[2]!, incident_type:fields[3]!, country:fields[4]!, narrative,
      ...associate(item.id,narrative), review_version:archiveVersion,source_sha256:archiveDigest};
  });
  for (const [component, ids] of Object.entries(approved)) {
    if(ids.some(id=>!entries.some(row=>row.source_id===id && row.component_ids.includes(component))))
      throw Error("Archive evidence changed");
  }
  return entries;
}
