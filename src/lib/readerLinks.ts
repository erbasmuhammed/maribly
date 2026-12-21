import { PAST_INCIDENTS } from "./pastIncidents";
import { eventType } from "./incidentMap";

export function readingMinutes(text:string) {
  return Math.max(1,Math.ceil((text.match(/\S+/g)?.length??0)/210));
}

export function previousCases(text:string, date:string, shore:boolean) {
  const type=eventType(text,shore);
  const topics=[/\bransomware\b/i,/\bmalware\b/i,/\bports?\b/i,/\bterminals?\b/i,/\btransnet\b/i,/\bmaersk\b/i];
  const terms=topics.filter(r=>r.test(text));
  return PAST_INCIDENTS.filter(i=>i.type===type && i.date<date.slice(0,i.date.length))
    .map(i=>({i,score:terms.filter(r=>r.test(i.title+" "+i.summary)).length}))
    .filter(({score})=>score>0 || type==="gnss" || type==="ais" || type==="satcom")
    .sort((a,b)=>b.score-a.score||b.i.date.localeCompare(a.i.date)).slice(0,3).map(({i})=>i);
}

// Link exact system names and acronyms only within an existing article mapping.
// A navigation shortcut never upgrades a mention into security evidence.
export function systemWords(text:string,systems:{id:string; name:string}[]) {
  const aliases = new Map<string,string>();
  for (const {id,name} of systems) {
    for (const word of [name,...(name.match(/\b[A-Z][A-Z0-9]{2,}\b/g)??[])]) {
      if(word.length>=3&&!aliases.has(word.toLowerCase())) aliases.set(word.toLowerCase(),id);
    }
  }
  if(!aliases.size)return [{text,id:""}];
  const terms=[...aliases.keys()].sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));
  const rx=new RegExp("(?<![A-Za-z0-9])(?:"+terms.join("|")+")(?![A-Za-z0-9])","gi");
  const parts:{text:string;id:string}[]=[];
  let start=0;
  for(const m of text.matchAll(rx)){
    if(m.index>start) parts.push({text:text.slice(start,m.index),id:""});
    parts.push({id:aliases.get(m[0].toLowerCase())!,text:m[0]});
    start=m.index+m[0].length;
  }
  if(start<text.length)parts.push({text:text.slice(start),id:""});
  return parts;
}
