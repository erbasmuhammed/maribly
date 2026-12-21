import { seaAreasOf } from "./gnssMap";
import { relatedComponents } from "./newsKind";
import { isUnverifiedClaim } from "./feedViews";
import { readerStory } from "./shipThreat";
import { equipmentMatches, kindOf, type Equipment } from "./intel";
import { articleUrgency } from "./shipImpact";
import type { FeedCard } from "./useFeed";

export const vesselTypes=["Container ship","Tanker","Bulk carrier"] as const;
export type VesselType=typeof vesselTypes[number];
export type Watch = { vesselType?:VesselType|undefined; parts:string[]; areas:string[]; topics:string; vessel:boolean; notify:boolean };
export const emptyWatch: Watch = { parts:[], areas:[], topics:"", vessel:false, notify:false };
export const terms = (s:string) => [...new Set(s.toLowerCase().split(",").map(x=>x.trim()).filter(x=>x.length>=2))].slice(0,12);
export function readWatch(s:string|null): Watch {
  try {
    const d=JSON.parse(s||"{}");
    const list=(a:unknown)=>Array.isArray(a)?a.filter(x=>typeof x==="string").slice(0,80):[];
    return {...(vesselTypes.includes(d.vesselType)?{vesselType:d.vesselType}:{}),parts:list(d.parts),areas:list(d.areas),topics:typeof d.topics==="string"?d.topics.slice(0,180):"",vessel:d.vessel===true,notify:d.notify===true};
  } catch {return emptyWatch;}
}
export const arrival=(c:FeedCard)=>Date.parse(c.item.integrated_at || c.item.processed_at || c.item.fetched_at);
export function watchMatches(cards:FeedCard[], w:Watch, equipment:Equipment[]){
  const words=terms(w.topics);
  const configured=!!(w.vesselType||w.parts.length||w.areas.length||words.length||w.vessel);
  const ids=new Set<string>(), important:FeedCard[]=[];
  if(configured){
    const reader=cards.filter(c=>readerStory(c)&&!isUnverifiedClaim(c));
    const fitted=new Set(w.vessel?equipment.flatMap(e=>equipmentMatches(e,reader).map(c=>c.item.id)):[]);
    for(const c of reader){
      const text=[c.text,...c.actors,...c.malware,...c.cves,...c.ttps.map(t=>t.id)].join(" ").toLowerCase();
      const typeMatch=w.vesselType==="Tanker"?/\btankers?\b/i.test(text):w.vesselType==="Container ship"?/\bcontainer ?(vessel|ship)s?\b/i.test(text):w.vesselType==="Bulk carrier"&&/\bbulk carriers?\b/i.test(text);
      if(typeMatch || fitted.has(c.item.id) || words.some(word=>text.includes(word))
        || (w.parts.length && relatedComponents(c.ext?.validated).evidence.some(id=>w.parts.includes(id)))
        || (w.areas.length && seaAreasOf(c.text).some(id=>w.areas.includes(id)))){
        ids.add(c.item.id);
        if(w.notify && articleUrgency(c.item,kindOf(c),c.ext?.validated,c.kev).level==="act")important.push(c);
      }
    }
  }
  return {configured,ids,important};
}
