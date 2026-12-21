import { createHash } from "node:crypto";
import { serverDb } from "./db.server";
import { demoMode } from "./demo";
import { fetchPublicSource } from "./source-http.server";
import { archiveDigest, normalizeEdition, pageSize, equipment } from "./historicalArchive";

export async function importEdition(){
  if(demoMode()) throw Error("Research archive disabled");
  const db=serverDb();
  const existing=await db.from("historical_incidents").select("source_id",{count:"exact",head:true}).eq("archive","ADMIRAL");
  if(existing.error)throw Error("Archive unavailable");
  if(existing.count===473)return 473;
  const {response}=await fetchPublicSource("https://www.m-cert.fr/admiral/admiral.json",{
    signal:AbortSignal.timeout(20000),maxBytes:400000,followRedirects:false
  });
  if(!response.ok)throw Error("Archive source unavailable");
  const bytes=Buffer.from(await response.arrayBuffer());
  if(createHash("sha256").update(bytes).digest("hex")!==archiveDigest)throw Error("Unreviewed source edition");
  const entries=normalizeEdition(JSON.parse(bytes.toString("utf8")));
  const parts=await db.from("components").select("id");
  if(parts.error || Object.keys(equipment).some(key=>!parts.data.some(c=>c.id===key)))throw Error("Unexpected reference architecture");
  // One transaction. No updates, deletions, scheduled jobs or live feed writes.
  const result=await db.from("historical_incidents").upsert(entries,{onConflict:"archive,source_id",ignoreDuplicates:true});
  if(result.error)throw Error("Archive insert failed");
  return entries.length;
}

export async function readPage(input:{page:number;year:number|null;component:string;q:string}){
  const db=serverDb();
  const clean=input.q.replace(/[^\p{L}\p{N} -]/gu," ").trim().replace(/\s+/g," ");
  let q=db.from("historical_incidents")
    .select("source_id,event_year,sector,incident_type,country,narrative,component_ids,evidence",{count:"exact"})
    .eq("archive","ADMIRAL");
  if(input.year)q=q.eq("event_year",input.year);
  if(input.component==="linked")q=q.neq("evidence","");
  else if(input.component==="none")q=q.eq("evidence","");
  else if(input.component!=="all")q=q.contains("component_ids",[input.component]);
  if(clean){
    if(/^\d{4} \d{3}$/.test(clean))q=q.eq("source_id",clean.replace(" ","_"));
    else q=q.or(["sector","incident_type","country","narrative"].map(k=>k+".ilike.%"+clean+"%").join(","));
  }
  const start=input.page*pageSize;
  const [results,total,linked]=await Promise.all([
    q.order("source_id",{ascending:false}).range(start,start+pageSize-1),
    db.from("historical_incidents").select("source_id",{count:"exact",head:true}).eq("archive","ADMIRAL"),
    db.from("historical_incidents").select("source_id",{count:"exact",head:true}).eq("archive","ADMIRAL").neq("evidence","")
  ]);
  if(results.error||total.error||linked.error)throw Error("Archive unavailable");
  return {rows:results.data, count:results.count??0,total:total.count??0,linked:linked.count??0};
}
