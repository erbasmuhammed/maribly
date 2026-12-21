import { useMemo, useState } from "react";
import { Bookmark, Check, Clock, Share2, ExternalLink, ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useI18n, LOCALE } from "@/lib/i18n";
import { useWatch } from "@/components/Watch";
import { readingMinutes, previousCases, systemWords } from "@/lib/readerLinks";
import { GlossaryText } from "@/components/story/Story";
import { Headline } from "@/components/Headline";
import type { FeedCard } from "@/lib/useFeed";
import { shortSource } from "@/lib/plain";
import "./articleReader.css";

export function ArticleActions({card,text}:{card:FeedCard;text:string}) {
  const {t}=useI18n();
  const {saved,toggleLater,ready}=useWatch();
  const it=card.item;
  const kept=saved.includes(it.id);
  const share=async()=>{
    // Only the canonical article link is shared. Never include a review/session query.
    const url=new URL("/news/"+encodeURIComponent(it.id),location.origin).href;
    try{
      if(navigator.share){await navigator.share({url});return;}
      await navigator.clipboard.writeText(url);
      toast.success(t("Article link copied"));
    }catch(error){
      if((error as Error).name!=="AbortError") window.prompt(t("Copy article link"),url);
    }
  };
  return <div className="story-actions">
    <span><Clock size={14}/>{t("{n} min read",{n:readingMinutes(text)})}</span>
    <button type="button" disabled={!ready} aria-pressed={kept} onClick={()=>toggleLater(it.id)}>
      {kept?<Check size={15}/>:<Bookmark size={15}/>}{kept?t("In reading list"):t("Read later")}</button>
    <button type="button" onClick={()=>void share()}><Share2 size={15}/>{t("Share")}</button>
    <a href={it.url} target="_blank" rel="noopener noreferrer">{t("Read the original")} <ExternalLink size={14}/></a>
  </div>;
}

export function Publisher({card}:{card:FeedCard}){
  const [failed,setFailed]=useState("");
  const name=shortSource(card.source?.name);
  let icon="";
  try{
    const origin=new URL(card.source?.url??"");
    // Use the source's own icon, with no tracking service or custom report URL.
    if(card.source?.kind!=="manual" && origin.protocol==="https:" && !origin.port && /^[a-z\d.-]+\.[a-z]{2,}$/i.test(origin.hostname))
      icon=origin.origin+"/favicon.ico";
  }catch{ /* manual items */ }
  return <span className="story-publisher"><span aria-hidden>{icon&&icon!==failed
    ? <img src={icon} width={18} height={18} referrerPolicy="no-referrer" alt="" onError={()=>setFailed(icon)}/>
    : name.slice(0,1).toUpperCase()}</span>{name}</span>;
}

export function LinkedSummary({text,systems,focus}:{text:string;systems:{id:string;name:string}[];focus:(id:string)=>void}){
  const pieces=useMemo(()=>systemWords(text,systems),[text,systems]);
  return <>{pieces.map((p,i)=>p.id
    ? <button className="system-word" type="button" key={i} onClick={()=>focus(p.id)} title={systems.find(c=>c.id===p.id)?.name}>{p.text}</button>
    : <GlossaryText key={i} text={p.text}/>)}</>;
}

export function KeepReading({card,next}:{card:FeedCard;next:FeedCard|undefined}){
  const {t,lang}=useI18n();
  const past=useMemo(()=>previousCases(card.item.title+" "+card.text,card.date,card.item.triage_criterion==="shore"),[card]);
  return <>
    {!!past.length&&<section className="story-history">
      <h3>{t("Previous incidents")}</h3>
      <p className="news-note">{t("Earlier cases on the same topic. They are separate events.")}</p>
      {past.map(p=><a target="_blank" rel="noopener noreferrer" key={p.id} href={p.source.url}>
        <time>{p.date}</time><span>{p.title}<small>{p.place} · {p.source.name}</small></span><ExternalLink size={15}/></a>)}
    </section>}
    {next&&<Link className="story-next" to="/news/$id" params={{id:next.item.id}} search={{}}>
      <span>{t("Next article")}<ArrowRight size={17}/></span>
      <strong><Headline title={next.item.title}/></strong>
      <small>{shortSource(next.source?.name)} · {new Date(next.date).toLocaleDateString(LOCALE[lang])}</small>
    </Link>}
  </>;
}
