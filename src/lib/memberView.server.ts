import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { serverDb } from "./db.server";
import { makeResolver, type Validated, type KnownThreatRow, type Component, type PropagationPath } from "./analysis";
import type { ExtractionRow, Report } from "./data";
import type { FeedItem, FeedSource } from "./feedData";
import type { MemberIndex } from "./accessMode";
import { gpsUrl, lwipTitle, paperKey } from "./paperExamples";
import { hasVesselSubject } from "./topicFilter";
import { readerStory } from "./shipThreat";

// Fixed read models, never a forwarding proxy for PostgREST parameters.
const rows = <T>(r:{data:T[]|null;error:unknown})=>{
  if(r.error || !r.data) throw new Error("Workspace temporarily unavailable");
  return r.data;
};
const pick = <T extends object,K extends keyof T>(row:T, keys:K[]) =>
  Object.fromEntries(keys.map(k=>[k,row[k]])) as Pick<T,K>;

export function projectAnalysis(v:Validated, detail:boolean):Validated {
  const quote=(s:string)=>detail?s:"";
  const names=(entries:Validated["malware"])=>(entries??[]).map(e=>({
    name:e.name, evidence_verified:e.evidence_verified, evidence_text:quote(e.evidence_text)
  }));
  return {
    direct_components:v.direct_components.map(d=>({
      ...pick(d,["component_id","component_known","confidence","evidence_type","evidence_verified"]),
      evidence_text:quote(d.evidence_text),rationale:detail?d.rationale:""
    })),
    ttps:v.ttps.map(t=>({
      ...pick(t,["id","framework","name","official_name","mapping_type","component_ids","id_valid","status","evidence_type","evidence_verified"]),
      evidence_text:quote(t.evidence_text),
      ...(detail?pick(t,["rationale","evidence_sentences","official_tactics","replaced_by","ics_equivalent_id","evidence_status"]):{})
    })),
    cves:v.cves.map(c=>({
      ...pick(c,["id","id_valid","status","evidence_verified"]),evidence_text:quote(c.evidence_text),
      ...(detail?pick(c,["nvd_description","evidence_status"]):{})
    })),
    threat_actors:names(v.threat_actors),malware:names(v.malware),affected_technologies:names(v.affected_technologies)
  };
}

async function listStories(reportId?:string){
  const db=serverDb();
  const request=()=>db.from("feed_items")
    .select("id,source_id,report_id,title,title_en,summary,summary_en,ai_summary,url,published_at,fetched_at,integrated_at,image_url,triage_criterion,status,relevance,feed_sources!inner(name,kind,content_policy,category,monitoring_started_at),reports!inner(is_synthetic)")
    .eq("status","done").is("duplicate_of",null)
    .or("user_feedback.is.null,user_feedback.neq.not_relevant")
    .neq("feed_sources.kind","manual").eq("reports.is_synthetic",false).like("url","https://%")
    .order("fetched_at",{ascending:false}).order("id");
  // Look up the two cited public examples separately so they survive index pagination.
  // Detail and index pass through the same eligibility check and field projection below.
  const items = reportId
    ? rows(await request().eq("report_id",reportId).limit(1))
    : await Promise.all([
        request().in("triage_criterion",["maritime","shore"]).limit(1000),
        request().eq("title",lwipTitle).limit(5),
        request().eq("url",gpsUrl).limit(1)
      ]).then(([regular,cisa,gps])=>{
        const combined = [...rows(regular), ...rows(cisa).filter(r=>paperKey(r)==="lwip"), ...rows(gps).filter(r=>paperKey(r)==="gps")];
        return [...new Map(combined.map(row=>[row.id,row])).values()];
      });
  const ids=[...new Set(items.flatMap(i=>i.report_id?[i.report_id]:[]))];
  const pages=await Promise.all(Array.from({length:Math.ceil(ids.length/40)},(_,i)=>
    db.from("extractions").select("id,report_id,created_at,updated_at,validated,propagation")
      .in("report_id",ids.slice(i*40,i*40+40)).order("created_at",{ascending:false}).order("id")));
  const latest=new Map<string,ExtractionRow>();
  for(const page of pages) for(const x of rows(page)){
    if(latest.has(x.report_id) || !x.validated) continue;
    const validated=x.validated as unknown as Validated;
    const paths=((x.propagation??[]) as unknown as PropagationPath[]).map(p=>pick(p,["component_id","from_component_id","path","depth"]));
    latest.set(x.report_id,{id:x.id,report_id:x.report_id,model:"",created_at:x.created_at,
      updated_at:x.updated_at,validated:projectAnalysis(validated,!!reportId),propagation:paths});
  }
  const sources=new Map<string,FeedSource>();
  const entries:FeedItem[]=[],reports:Report[]=[],extractions:ExtractionRow[]=[];
  for(const row of items){
    const ext=row.report_id?latest.get(row.report_id):undefined;
    if(!ext)continue;
    const title=row.title_en || row.title;
    const screenedForReader = readerStory({item:{title,summary:row.summary_en||row.summary,status:row.status,triage_criterion:row.triage_criterion} as FeedItem,ext});
    if(!paperKey({url:row.url,title}) && !screenedForReader)continue;
    const source=row.feed_sources;
    if(!source || source.kind==="manual" || row.reports?.is_synthetic!==false) continue;
    sources.set(row.source_id,{id:row.source_id,name:source.name,kind:source.kind,category:source.category,monitoring_started_at:source.monitoring_started_at,
      url:URL.canParse(row.url)?new URL(row.url).origin:"", content_policy:source.content_policy,enabled:true} as FeedSource);
    entries.push({
      ...pick(row,["id","source_id","report_id","url","published_at","fetched_at","integrated_at","triage_criterion","relevance","status"]),
      image_url:row.image_url?.startsWith("https://")?row.image_url:null,title,
      screenedForReader,vesselSubject:hasVesselSubject(`${title}\n${row.summary_en || row.summary || ""}`),summary:"",ai_summary:row.ai_summary?.slice(0,reportId?1800:240)??null,
      is_read:false,starred:false,also_reported_by:[],matched_terms:[],
      keyword_score:null,relevance_reason:null,triage_model:null,triaged_at:null,duplicate_of:null,
      extraction_model:null,prompt_version:null,processing_started_at:null,processed_at:null,processing_ms:null,
      attempts:0,error:null,user_feedback:null,feedback_at:null,
    });
    extractions.push(ext);
    reports.push({id:ext.report_id,source:source.name,title,url:row.url,published_date:row.published_at,created_at:ext.created_at,content:""});
  }
  return {items:entries,reports,extractions,sources:[...sources.values()]};
}

async function buildIndex():Promise<MemberIndex>{
  const db=serverDb();
  const [stories,components,edges,cw,eq,sync,knownPages]=await Promise.all([
    listStories(),
    db.from("components").select("id,name,short_name,layer,description,keywords,upstream,downstream,category,component_class,risk_summary,baseline_mitigations,baseline_risk_record_count,sort_order").order("sort_order").order("id"),
    db.from("arch_edges").select("from_id,to_id,relation"),
    db.from("kb_crosswalk").select("framework,old_id,new_id,relation,old_name,new_name"),
    db.from("technique_equivalence").select("enterprise_id,ics_id,relation,source"),
    db.from("kb_sync").select("framework,kb_version,technique_count,source_url,synced_at"),
    baseline(),
  ]);
  const ids=new Set(stories.extractions.flatMap(x=>x.validated.ttps.map(t=>t.id)));
  const equivalent=rows(eq).filter(e=>ids.has(e.enterprise_id)||ids.has(e.ics_id)).map(e=>({...e,notes:""}));
  equivalent.forEach(e=>{ids.add(e.enterprise_id);ids.add(e.ics_id);});
  const all=rows(cw), resolve=makeResolver(all,new Set<string>());
  for(const c of all) if(ids.has(c.old_id))ids.add(resolve(c.framework,c.old_id).canonical.split("|").at(-1)!);
  const related=(framework:string,id:string)=>ids.has(id)||ids.has(resolve(framework,id).canonical.split("|").at(-1)!);
  const crosswalk=all.filter(c=>related(c.framework,c.old_id));
  const known=knownPages.filter(k=>related(k.framework,k.threat_id));
  const keys=[...ids];
  const kb=(await Promise.all(Array.from({length:Math.ceil(keys.length/50)},(_,i)=>
    db.from("kb_techniques").select("framework,technique_id,name,tactics,deprecated,replaced_by")
       .in("technique_id",keys.slice(i*50,i*50+50))))).flatMap(r=>rows(r).map(k=>({...k, description_short:""})));
  return {...stories,components:rows(components).map(c=>({...c,baseline_risk_ids:[]})) as unknown as Component[],
    edges:rows(edges).map(e=>({...e,notes:""})),known,crosswalk,equivalent,kb,sync:rows(sync)};
}

async function baseline(){
  const result:KnownThreatRow[]=[];
  // Overlap the two usual ranges, retaining deterministic ordering and any later pages.
  const range = (start:number) => serverDb().from("baseline_threats")
    .select("component_id,threat_id,framework,consequence,max_residual_risk,records")
    .order("id").range(start,start+999);
  for (let offset=0;;offset+=2000) {
    const pair = await Promise.all([range(offset), range(offset+1000)]);
    for (const response of pair) {
      const page = rows(response);
      result.push(...page);
      if (page.length < 1000) return result;
    }
  }
}

// The shared cache holds only the display index. Always authorize before reading it.
let cache:{until:number; data:Promise<MemberIndex>}|undefined;
export function displayIndex(){
  if(!cache || Date.now()>cache.until){
    const data=buildIndex();
    cache={until:Date.now()+90000,data};
    void data.catch(()=>{if(cache?.data===data)cache=undefined;});
  }
  return cache.data;
}

export async function displayArticle(id:string){
  const story=await listStories(id);
  const item=story.items[0],report=story.reports[0],extraction=story.extractions[0];
  if(!item||!report||!extraction) throw new Error("Article unavailable");
  const db=serverDb();
  const [source,scenarios]=await Promise.all([
    db.from("reports").select("content").eq("id",id).eq("is_synthetic",false).single(),
    db.from("item_scenarios").select("kind,content,created_at").eq("item_id",item.id),
  ]);
  if(!source.data||source.error)throw new Error("Article unavailable");
  return {report:{...report,date_flag:null,is_synthetic:false,content:source.data.content.slice(0,6000)},extraction,summary:item.ai_summary,scenarios:rows(scenarios)};
}

export async function catalog(query:string,framework:string){
  const q=query.replace(/[^\p{L}\p{N} .-]/gu,"").trim();
  if(q.length<2)return [];
  const search=serverDb().from("kb_techniques").select("framework,technique_id,name,tactics,deprecated")
    .or(`technique_id.ilike.%${q}%,name.ilike.%${q}%`).order("technique_id").limit(30);
  return rows(await(framework?search.eq("framework",framework):search));
}

export async function gate(user:string,scope:"navigation"|"article"|"catalog"){
  setResponseHeader("Cache-Control","private, no-store");
  const req=getRequest();
  if(req.headers.get("sec-fetch-site")!=="same-origin" || req.headers.get("sec-fetch-dest")!=="empty")
    throw new Response("Workspace requests only",{status:403});
  const result=await serverDb().rpc("maribly_view_gate",{account_id:user,scope_name:scope});
  if(result.error || result.data!==true)throw new Response("Workspace limit or membership check failed",{status:429});
}
