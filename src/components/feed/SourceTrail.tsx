import { Link } from "@tanstack/react-router";
import type { FeedCard } from "@/lib/useFeed";
import { useT } from "@/lib/i18n";
import { changes } from "@/lib/briefScope";
import { storyIndex } from "@/lib/storyCards";
import { shortSource } from "@/lib/plain";
import { isUnverifiedClaim } from "@/lib/feedViews";

export function SourceTrail({card,cards,reader=false}:{card:FeedCard;cards:FeedCard[];reader?:boolean}){
  const t=useT(), v=card.ext?.validated;
  if(!v||isUnverifiedClaim(card))return null;
  const reports=[...(storyIndex(cards).get(card.item.id)??[card])].filter(c=>c.ext&&!isUnverifiedClaim(c)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  const evidence=[
    ...v.direct_components.map(d=>({label:card.direct.find(x=>x.id===d.component_id)?.name??d.component_id,entry:d})),
    ...v.ttps.map(d=>({label:d.framework+" · "+d.id,entry:d})),
    ...v.cves.map(d=>({label:d.id,entry:d}))
  ];
  if(reports.length<2 && !evidence.length) return null;
  const grouped = new Map<string,{labels:string[];quote:string;verified:boolean}>();
  for (const {label,entry} of evidence) {
    const quote=entry.evidence_text?.trim()??"";
    const key=JSON.stringify([quote,!!entry.evidence_verified]);
    const row=grouped.get(key)??{labels:[],quote,verified:!!entry.evidence_verified};
    if(!row.labels.includes(label)) row.labels.push(label);
    grouped.set(key,row);
  }
  return <section className={reader?"news-trail space-y-6":"space-y-3"}>
    {reports.length>1&&<details className={reader?"":"card-surface p-4"} open>
      <summary className="cursor-pointer font-semibold">{t("What changed between reports?")}</summary>
      <p className="mt-2 text-xs text-muted-foreground">{t("New mentions compared with the preceding article. Publication dates do not establish when an incident occurred.")}</p>
      <ol className="ml-1 mt-4 border-l border-primary/40 pl-4">{reports.map((r,i)=>{
        const added=i?changes(reports[i-1]!,r):[];
        return <li key={r.item.id} className="relative pb-4 text-sm last:pb-0"><span className="absolute -left-[21px] top-1 size-2 rounded-full bg-primary"/>
          <span className="text-xs text-muted-foreground">{r.date.slice(0,10)} · {shortSource(r.source?.name)}{!r.item.published_at&&" · "+t("Collection date")}</span>
          <Link className="mt-1 block font-medium hover:text-primary" to="/news/$id" params={{id:r.item.id}}>{r.item.title}</Link>
          {i>0&&<p className="mt-1 text-xs text-primary">{added.length?"+ "+added.join(" · "):t("No new system, technique or CVE in the mapping")}</p>}
        </li>;
      })}</ol>
    </details>}
    {!!evidence.length&&<details className={reader?"":"card-surface p-4"} open={reader}><summary className="cursor-pointer font-semibold">{t("Evidence explorer")} · {evidence.length}</summary>
      <p className="my-3 text-xs text-muted-foreground">{t("A text match confirms wording. Review the interpretation separately.")}</p>
      {Array.from(grouped.values()).map(({labels,quote,verified},i)=><div className="border-t py-3 text-sm" key={i}>
        <strong>{labels.join(" · ")}</strong> · <span className="text-xs text-muted-foreground">{verified?t("Source text matched"):t("Text match unverified")}</span>
        {quote&&<blockquote className="mt-2 border-l-2 border-primary/60 pl-3 leading-relaxed">{quote}</blockquote>}
      </div>)}
      <Link to="/news/$id" params={{id:card.item.id}} search={{view:"analysis"}} className="text-sm font-medium text-primary">{t("Full analysis")} →</Link>
    </details>}
  </section>;
}
