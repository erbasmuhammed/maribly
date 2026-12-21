import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Bookmark, Eye, ChevronDown, Compass, MapPin, MoreHorizontal, Newspaper, Radio, ShieldAlert, Ship, Star, Warehouse, X } from "lucide-react";
import { useWatch, WatchButton } from "@/components/Watch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PartTile } from "./PartTile";
import { useT } from "@/lib/i18n";
import { leadSummary } from "@/lib/newsDesk";
import "./newsDesk.css";

const mainTopics = [
  ["all","All news",Newspaper], ["mine","For you",Star], ["ship","Ship systems",Ship],
  ["navigation","GNSS & AIS",Radio], ["shore","Ports & companies",Warehouse],
  ["attacks","Cyberattacks",ShieldAlert], ["areas","My areas",MapPin], ["later","Read later",Bookmark],
] as const;
const moreTopics = [["recent","Since your last visit"],["research","Research papers"],["claims","Unverified claims"]] as const;
export type ReaderTopic = (typeof mainTopics)[number][0] | (typeof moreTopics)[number][0];

export function NewsTopics({active, choose, previous}: {active: ReaderTopic | null; choose: (v:ReaderTopic)=>void; previous:number}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    // Reveal the chosen topic without moving the page or changing keyboard focus.
    const row = strip.current;
    const selected = row?.querySelector("button[aria-pressed=true]");
    if (!row || !selected) return;
    const bounds = row.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.right > bounds.right) row.scrollLeft += item.right - bounds.right + 4;
    else if (item.left < bounds.left) row.scrollLeft -= bounds.left - item.left + 4;
  },[active]);
  const extra = moreTopics.find(([key]) => key === active);
  return <div role="group" aria-label={t("News topics")} className="desk-topics">
    <div className="desk-scroll" ref={strip}>
      {mainTopics.map(([key,label,Icon]) => <button key={key} type="button" aria-pressed={key === active}
        onClick={() => choose(key)}><Icon aria-hidden className="size-4"/>{t(label)}</button>)}
    </div>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button type="button" className="desk-extra" aria-label={t("More topics")} title={t("More topics")} aria-pressed={!!extra}>
        {extra?t(extra[1]):t("More topics")}<ChevronDown className="size-4 shrink-0"/></button></PopoverTrigger>
      <PopoverContent align="end" className="w-60 max-h-[min(70dvh,var(--radix-popover-content-available-height))] overflow-y-auto p-1.5">
        {[...moreTopics,...mainTopics].map(([key,label])=><button type="button" key={key} aria-pressed={active===key}
          disabled={key==="recent"&&!previous} title={key==="recent"&&!previous?t("Available on your next visit"):undefined}
          onClick={()=>{choose(key);setOpen(false);}}
          className="block min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-muted disabled:opacity-50 aria-pressed:bg-primary/10">{t(label)}</button>)}
      </PopoverContent>
    </Popover>
  </div>;
}

export function PersonaliseNews({showMine}: {showMine: ()=>void}) {
  const {accountKey, ready, configured} = useWatch();
  const [hidden, hide] = useState("");
  const t = useT();
  if (!ready || !accountKey || configured || hidden===accountKey) return null;
  try { if (localStorage.getItem(accountKey+":intro")==="skip") return null; } catch { /* session only */ }
  return <aside className="desk-invite">
    <Compass className="size-6 shrink-0 text-primary" aria-hidden/>
    <span className="flex-1 text-[13px]">{t("Follow your vessel type, sea areas and ship systems.")}</span>
    <WatchButton setup="personal" onSaved={showMine}/>
    <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-muted" aria-label={t("Not now")}
      onClick={()=>{hide(accountKey);try{localStorage.setItem(accountKey+":intro","skip");}catch{ /* session only */ }}}><X className="size-4"/></button>
  </aside>;
}

type StoryProps = {
  lead:boolean; idx:number; focused:boolean; title:string; summary:string; photo:string | null;
  parts:string[]; source:string; date:string; depth:string; area:string; saved:boolean; enabled:boolean;
  toggle:()=>void; preview:()=>void; read:()=>void; details:ReactNode; tools:ReactNode; onShip:ReactNode;
  status:string; urgent:boolean; unread:boolean;
};
export function CoverStory(p: StoryProps) {
  const t = useT();
  const [failed,setFailed] = useState<string|null>(null);
  const [menu,setMenu] = useState(false);
  const src = p.photo && p.photo!==failed ? p.photo : null;
  return <article className={p.lead?"desk-cover":"desk-side"} data-idx={p.idx} data-current={p.focused}>
    <div aria-hidden className="desk-visual">
      {src ? <img src={src} alt="" decoding="async" referrerPolicy="no-referrer" fetchPriority={p.lead?"high":"auto"}
        onLoad={e=>{const img=e.currentTarget;if(img.naturalWidth<(p.lead?540:160)||img.naturalHeight<(p.lead?270:90))setFailed(src);}}
        onError={()=>setFailed(src)}/> : p.parts.length ? <PartTile parts={p.parts} className="h-full w-full"/> :
        <div className="desk-compass"><Compass strokeWidth={0.75} className="size-20"/></div>}
    </div>
    <div className="desk-copy">
      <div className="desk-meta">
        {p.unread&&<span className="size-1.5 shrink-0 rounded-full bg-teal-400" aria-label={t("Unread")}/>}
        <span className="truncate" title={p.source}>{p.source}</span><span>·</span><span className="shrink-0">{p.date}</span>
      </div>
      <h3><button type="button" onClick={p.read} title={t("Read more")}>{p.title}</button></h3>
      {p.lead&&p.summary&&<p>{leadSummary(p.summary)}</p>}
      <div className="desk-caption">
        {p.urgent&&<strong>{p.status}</strong>}
        {p.area&&p.lead&&<span className="inline-flex items-center gap-1"><MapPin className="size-3"/>{p.area}</span>}
        <span>{p.depth}</span>
      </div>
      <div className="desk-actions">
        <button type="button" onClick={p.read}>{t("Read more")}<ArrowUpRight className="size-3.5"/></button>
        {p.lead&&<button type="button" onClick={p.preview}><Eye className="size-4"/>{t("Quick view")}</button>}
        {p.onShip}
        <button type="button" onClick={p.toggle} disabled={!p.enabled} aria-pressed={p.saved}
          aria-label={p.saved?t("In reading list"):t("Read later")} title={p.saved?t("In reading list"):t("Read later")}>
          <Bookmark className="size-4" fill={p.saved?"currentColor":"none"}/></button>
        <Popover open={menu} onOpenChange={setMenu}>
          <PopoverTrigger asChild><button type="button" aria-label={t("More actions")}><MoreHorizontal className="size-4"/></button></PopoverTrigger>
          <PopoverContent align="end" className="desk-options w-80 max-w-[90vw] space-y-3">
            <button type="button" className="font-semibold text-primary" onClick={()=>{setMenu(false);p.preview();}}>{t("Quick view")}</button>
            <div className="text-sm">{p.status}</div>
            {p.details}
            <div onClick={()=>setMenu(false)}>{p.tools}</div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  </article>;
}
