// Reader context, not a change to the stored extraction or to expert decisions.
type Summary = { title: string; summary?: string | null };
const fleet = /\b(?:ships?|vessels?|fleets?|shipping|ports?|shipyards?)\b/i;
const share = /(?:\b\d+(?:[.,]\d+)?\s*(?:%|percent\b)|\b(?:more than|over|nearly|almost)\s+half\b)/i;
const topic = (s:string) => /\b(?:gps|gnss)\b/i.test(s) && /\bspoof\w*/i.test(s) ? "position" :
  /\bransomware\b/i.test(s) && /\b(?:rise|up|rose|surge\w*|jump\w*|increase\w*|grow\w*|climb\w*)\b/i.test(s) ? "ransomware" : "";
export function isSectorTrend(title:string) {
  return fleet.test(title) && share.test(title) && !!topic(title)
    && (/\b(?:monitored|surveyed|tracked|worldwide|globally|study|research|report|analysis|survey)\b/i.test(title) ||
       (topic(title)==="ransomware" && /\b(?:ports|shipyards)\b/i.test(title)));
}
const percentages = (s:string) => [...s.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(?:%|percent\b)/gi)].map(m=>Number(m[1]!.replace(",",".")));
export function sameSectorTrend(a:Summary,b:Summary) {
  if(!isSectorTrend(a.title)||!isSectorTrend(b.title)||topic(a.title)!==topic(b.title)) return false;
  const years=(t:string)=>t.match(/\b20\d\d\b/g)?.join("-") ?? "";
  if(years(a.title)!==years(b.title)){
    if (topic(a.title)!=="ransomware" || (years(a.title) && years(b.title))) return false;
    const missing=years(a.title)?b:a;
    const year=years(a.title)||years(b.title);
    // Prefer an explicit data period over the publication year of a later edition.
    const dataYears=missing.summary?.match(/\b(?:incident data (?:from|for)|incidents in|data collected in) 20\d\d\b/gi)?.map(match=>match.slice(-4));
    const summaryYears=new Set(dataYears??missing.summary?.match(/\b20\d\d\b/g)??[]);
    if(summaryYears.size!==1 || !summaryYears.has(year))return false;
  }
  const statsA=percentages(a.title), statsB=percentages(b.title);
  if(statsA.length>1 || statsB.length>1)return false;
  if(topic(a.title)==="ransomware"){
    const sectors=(t:string)=>["port","shipyard","shipping"].filter(x=>t.toLowerCase().includes(x));
    return statsA.length===1 && statsA[0]===statsB[0] && sectors(a.title).filter(x=>sectors(b.title).includes(x)).length>=2;
  }
  if(!years(a.title) || ![a,b].every(d=>/\b(?:monitored|tracked|surveyed)\s+(?:ships|vessels)\b/i.test(d.title)))return false;
  if(statsA.length&&statsB.length)return statsA[0]===statsB[0];
  const pct=statsA[0]??statsB[0], lessPrecise=statsA.length?b:a;
  return pct!==undefined && pct>50 && pct<60 && /\b(?:more than|over) half\b/i.test(lessPrecise.title)
    && (percentages(lessPrecise.summary??"").length===0 || percentages(lessPrecise.summary??"").includes(pct));
}
export type StreamTopic = "all"|"ship"|"shore"|"navigation"|"research"|"claims";
export function navigationStory(article: Summary) {
  return /\b(?:GNSS|GPS|AIS|ECDIS|automatic identification system|satellite navigation)\b/i.test(article.title+" "+(article.summary??""));
}
