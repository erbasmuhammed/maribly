import type { FeedCard } from "./useFeed";
import { newsKind } from "./newsKind";
import { readerStory } from "./shipThreat";
import { isUnverifiedClaim } from "./feedViews";

export const inWindow=(date:string, win:{from:number;to:number})=>{
  const ms=Date.parse(date);
  return ms>=win.from && ms<win.to;
};
export const briefingItem=(c:FeedCard)=>readerStory(c)&&!isUnverifiedClaim(c);
/** Keep the report archive intact. Overview highlights only analysed maritime security news. */
export function relevantReportIds(cards: FeedCard[]) {
  return new Set(cards.flatMap(c => c.item.report_id && briefingItem(c) && newsKind(c.ext?.validated) !== "general"
    ? [c.item.report_id] : []));
}

export const briefingWindow=(cards:FeedCard[],win:{from:number;to:number})=>cards.filter(c=>inWindow(c.date,win)&&briefingItem(c));

export function changes(previous:FeedCard,current:FeedCard){
  const tags=(card:FeedCard)=>new Set([...card.direct.filter(d=>d.confidence>=.6).map(d=>d.name),...card.cves,...card.ttps.map(t=>t.framework+" "+t.id)]);
  const before=tags(previous);
  return [...tags(current)].filter(x=>!before.has(x));
}
export function mentionsVersion(text:string, version?:string){
  const key=version?.trim().toLowerCase().replace(/^v(?=\d)/,"");
  if(!key)return false;
  return text.toLowerCase().split(/[^a-z0-9._-]+/).some(s=>s.replace(/^v(?=\d)/,"").replace(/\.$/,"")===key);
}
export function topCount(values:string[]){
  const counts=new Map<string,number>();
  for(const name of values) counts.set(name,(counts.get(name)??0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
}