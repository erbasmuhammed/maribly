import type { FeedCard } from "./useFeed";
import { isMaritimeCyberNews } from "./topicFilter";
import { isPaperSource, isUnverifiedClaim } from "./feedViews";
import { storyIndex, collapseStories } from "./storyCards";
import { memoBySnapshot } from "./memo";
import { headline } from "./headline";
import { eventType } from "./incidentMap";

// A separate reading layer. It does not contribute to any incident totals.
export const mapNews=memoBySnapshot((cards:FeedCard[])=>{
  const pool=cards.filter(c=>["done","relevant","extracting"].includes(c.item.status)
    && !isPaperSource(c.source) && !isUnverifiedClaim(c) && isMaritimeCyberNews(c.item));
  const {leads,also}=collapseStories(pool,storyIndex(pool));
  return leads.map(c=>{
    const group=[c,...(also.get(c.item.id)??[])];
    const text=group.map(x=>[x.item.title,x.item.summary].join("\n")).join("\n");
    return {id:c.item.id,title:headline(c.item.title).text,text,date:group.map(x=>x.date).sort().at(-1)!,
      source:c.source?.name,type:eventType(text,c.item.triage_criterion==="shore"),
      reports:group.length,outlets:new Set(group.map(x=>x.source?.name)).size};
  });
});
