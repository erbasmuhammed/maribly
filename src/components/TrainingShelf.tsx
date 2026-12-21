import {useEffect,useState} from "react";
import {Link} from "@tanstack/react-router";
import {useWatch} from "./Watch";
import {scenarioDefinition,isScenarioKind,type ScenarioKind} from "@/lib/scenario";
import {useT} from "@/lib/i18n";
import {Bookmark,Trash2} from "lucide-react";
import {toast} from "sonner";

type Row={kind:ScenarioKind; part:string};
function valid(r:unknown):r is Row {
  if(!r||typeof r!=="object"||!("kind" in r)||typeof r.kind!=="string"||!isScenarioKind(r.kind)||!("part" in r)||typeof r.part!=="string")return false;
  return !r.part||scenarioDefinition(r.kind).components.some(c=>c===r.part);
}
export function TrainingShelf({kind,home=false}:{kind?:ScenarioKind;home?:boolean}){
  const t=useT(), {accountKey}=useWatch();
  const key=accountKey?accountKey+":training":"";
  const [cache,setCache]=useState<{key:string;rows:Row[];recent:ScenarioKind|null}>({key:"",rows:[],recent:null});
  const [part,choose]=useState("");
  useEffect(()=>{
    choose("");
    if(!key)return;
    try{
      const data:unknown=JSON.parse(localStorage.getItem(key)??"[]");
      const recent=localStorage.getItem(key+":latest");
      setCache({key,rows:Array.isArray(data)?data.filter(valid):[],recent:recent&&isScenarioKind(recent)?recent:null});
      if(kind)localStorage.setItem(key+":latest",kind);
    }catch{setCache({key,rows:[],recent:null});}
  },[key,kind]);
  const save=(rows:Row[])=>{
    try{localStorage.setItem(key,JSON.stringify(rows));setCache({...cache,rows});}
    catch{toast.error(t("Storage unavailable"));}
  };
  if(!key||cache.key!==key)return null;
  if(home)return cache.recent?<Link className="lab-button" to="/scenarios" search={{s:cache.recent}}>{t("Continue exploring")} · {t(scenarioDefinition(cache.recent).label)} →</Link>:null;
  if(kind){
    const picked=cache.rows.some(r=>r.kind===kind&&r.part===part);
    return <div className="flex flex-wrap items-center gap-2 text-xs">
      <select aria-label={t("Ship part")} className="max-w-40 rounded-lg border bg-card p-2" value={part} onChange={e=>choose(e.target.value)}>
        <option value="">{t("All components")}</option>
        {scenarioDefinition(kind).components.map(id=><option key={id} value={id}>{id}</option>)}
      </select>
      <button type="button" className="lab-button" aria-pressed={picked} onClick={()=>save(picked?cache.rows.filter(r=>r.kind!==kind||r.part!==part):[{kind,part},...cache.rows])}><Bookmark size={14}/>{t(picked?"Scenario saved":"Save exercise")}</button>
      <Link to="/boards" className="text-primary">{t("Boards")} →</Link>
    </div>;
  }
  return <section className="card-surface space-y-3 p-4 text-sm">
    <h3 className="font-semibold">{t("Training collection")} · {cache.rows.length}</h3>
    <p className="text-xs text-muted-foreground">{t("Saved on this device for your account")}</p>
    {cache.rows.map((r,i)=><div key={r.kind+r.part} className="flex items-center gap-3 border-t pt-2">
      <Link className="flex-1 text-primary" to="/scenarios" search={{s:r.kind}}>{t(scenarioDefinition(r.kind).label)}</Link>
      {r.part&&<Link to="/component/$id" params={{id:r.part}}>{r.part} ↗</Link>}
      <button className="p-2" type="button" aria-label={t("Remove")+" · "+t(scenarioDefinition(r.kind).label)} onClick={()=>save(cache.rows.filter((_,n)=>n!==i))}><Trash2 size={15}/></button>
    </div>)}
    <Link to="/scenarios" className="lab-button">{t("Scenario library")} →</Link>
  </section>;
}
