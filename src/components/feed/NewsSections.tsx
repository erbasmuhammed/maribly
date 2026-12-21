import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, Network } from "lucide-react";
import type { PropagationPath } from "@/lib/analysis";
import { dependencyTree, sourceSpans, type Branch } from "@/lib/newsReading";
import { useT } from "@/lib/i18n";
import type { ContentDepth } from "@/lib/newsKind";

type ReviewNode = (id:string) => ReactNode;

function Connections({nodes, name, first = false, review}: {
  review?: ReviewNode | undefined;
  nodes: Branch[]; name: (id:string) => string; first?: boolean;
}) {
  const t = useT();
  return <ul className={first ? "news-roots" : "news-branches"}>
    {nodes.map(({id,children})=><li key={id}>
      <div className="news-node">
        <Link to="/component/$id" params={{id}} className="hover:text-primary hover:underline underline-offset-4">{name(id)}</Link>
        {first && <span className="text-xs font-medium text-muted-foreground">{t("Starting point")}</span>}
      </div>
      {!first && review?.(id)}
      {children.length>0 && <Connections nodes={children} name={name} review={review}/>}
    </li>)}
  </ul>;
}

export function LinkedSystems({paths,name,showing,onToggle,review}:{
  review?: ReviewNode | undefined;
  paths: readonly PropagationPath[]; name: (id:string)=>string; showing:boolean; onToggle?:(()=>void) | undefined;
}) {
  const t = useT();
  const roots = useMemo(()=>dependencyTree(paths),[paths]);
  if(!roots.length) return null;
  const count = new Set(paths.map(p=>p.component_id)).size;
  return <section id="news-dependencies" tabIndex={-1} aria-labelledby="dependency-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="dependency-heading">{t("Connected systems")} <span className="news-count">{count}</span></h3>
      {onToggle && <button type="button" className="inline-flex min-h-9 items-center gap-1.5 text-[13px] font-medium text-primary hover:underline underline-offset-4" aria-pressed={showing} aria-controls="news-ship" onClick={onToggle}>
        <Network size={15}/>{showing ? t("Hide links on ship") : t("Show links on ship")}
      </button>}
    </div>
    <p className="news-note">{t("These systems depend on one another in the reference ship design. The article does not confirm any impact on them.")}</p>
    <Connections nodes={roots} name={name} first review={review}/>
  </section>;
}

type ReadingLinks = { onQuote?: ((idx:number)=>void) | undefined; chapters?: Map<number,string> | undefined };
function SourceText({content,evidences,active,onQuote,chapters}: ReadingLinks & {content:string;evidences:string[];active:number|null}) {
  const parts=useMemo(()=>sourceSpans(content,evidences),[content,evidences]);
  return <SourcePassages parts={parts} active={active} onQuote={onQuote} chapters={chapters}/>;
}

export function SourcePassages({parts,active,prefix="nev-",onQuote,chapters}:ReadingLinks & {
  parts:ReturnType<typeof sourceSpans>; active:number|null; prefix?:string;
}) {
  return <div className="news-source-copy">
    {parts.map(p=>{
      const focused=active!==null && p.quotes.includes(active);
      const text=p.strong?<strong>{p.value}</strong>:p.value;
      const idx=p.quotes.find(i=>chapters?.has(i));
      return <span key={p.start} data-reading-part={idx===undefined?undefined:chapters?.get(idx)}>
        {p.heading && p.start>0 && <span className="news-source-break" aria-hidden="true"/>}
        {p.anchors.map(idx=><span className="news-anchor" key={idx} id={prefix+idx} tabIndex={-1}/>)}
        {onQuote && idx!==undefined ?
          <button type="button" className="story-evidence" aria-pressed={focused} onClick={()=>onQuote(idx)}>{text}</button>
          : p.quotes.length?<mark className={focused?"is-selected":undefined}>{text}</mark>:text}
      </span>;
    })}
  </div>;
}

export function ArticleSource({depth,content,evidences,active,url,publisher,onQuote,chapters}:ReadingLinks & {
  depth:ContentDepth;content:string;evidences:string[];active:number|null;url:string;publisher:string;
}) {
  const t=useT();
  return <section id="news-source" tabIndex={-1} aria-labelledby="news-source-title">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 id="news-source-title">{depth==="summary"?t("Publisher’s summary"):depth==="title"?t("Source headline"):t("Article text")}</h3>
      <span className="news-source-name">{publisher}</span>
    </div>
    {depth==="summary" && <p className="news-note">{t("Only the publisher’s summary was available for analysis.")}</p>}
    {depth==="title" && <p className="news-note">{t("Only the headline and link were available for analysis.")}</p>}
    {content.trim()?<SourceText content={content} evidences={evidences} active={active} onQuote={onQuote} chapters={chapters}/>:<p className="news-note">{t("Source text is unavailable.")}</p>}
    <a className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline underline-offset-4" href={url} target="_blank" rel="noreferrer">{t("Read the original")} <ExternalLink size={14}/></a>
  </section>;
}
