import {useState} from "react";
import {useT} from "@/lib/i18n";
import {scenarioExperience} from "@/lib/scenarioExperience";
import {scenarioDefinition,type ScenarioKind} from "@/lib/scenario";
import {CheckCircle2,Compass} from "lucide-react";

export function DecisionDrill({kind,jump,last,decide}:{decide?:((v:1|2|null)=>void)|undefined;kind:ScenarioKind;jump:(n:number)=>void;last:number}){
  const t=useT(), d=scenarioDefinition(kind), e=scenarioExperience(kind);
  const [level,setLevel]=useState(1);
  const [answers,setAnswers]=useState<number[]>([]);
  const [on,setOn]=useState(false);
  const [next,setNext]=useState(false);
  const rounds=[
    {q:t("What needs checking first?"),cue:e.cue,
      options:[t("Accept the latest reading without checking its source"),t("Cross-check the input against an independent source")],good:1,
      ok:t("Conflicting evidence stays visible for review."),miss:e.boundary},
    {q:t("Which response preserves the evidence?"),cue:e.boundary,
      options:[t("Record the discrepancy and flag the output for review"),t("Replace the original record with a corrected value")],good:0,
      ok:t("The reviewer can reconstruct the decision."),miss:t("The original observation is lost. The discrepancy becomes harder to explain.")},
    {q:t("What can you conclude from this replay?"),cue:e.direct,
      options:[t("The outcome proves that a real vessel was affected"),t("The outcome depends on the assumptions shown")],good:1,
      ok:t("Keep the scenario separate from the incident record."),miss:t("The replay cannot confirm a real incident.")}
  ];
  const index=answers.length-(next?1:0), round=rounds[index];
  const recover=answers.findIndex((a,i)=>a!==rounds[i]!.good);
  const reset=(n:number)=>{decide?.(null);setAnswers([]);setLevel(n);setNext(false);jump(1);};
  return <section className={on?"basis-full rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm":"text-xs"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="inline-flex min-h-8 items-center gap-2 font-semibold text-primary" aria-expanded={on} onClick={()=>{if(!on)reset(level);setOn(!on);}}><Compass className="size-4"/>{on?t("Close exercise"):t("Start decision exercise")}</button>
      {on&&<div className="seg-track">{[t("Beginner"),t("Intermediate"),t("Advanced")].map((l,i)=><button type="button" key={l} className="seg-btn" aria-pressed={i+1===level} onClick={()=>reset(i+1)}>{l}</button>)}</div>}
    </div>
    {on&&<div className="mt-2 space-y-3" aria-live="polite">
      <p className="text-xs text-muted-foreground">{decide?t("Your first choice selects the comparison run. Later choices affect the debrief."):t("Choices change the debrief. The simulation follows its original timeline.")}</p>
      {index<level&&round?<><p className="font-semibold">{index+1} / {level} · {round.q}</p>
        <p>{t(round.cue)}</p>
        {level===1&&<p className="text-xs text-muted-foreground">{t("Input")} · {t(e.source)} → {t(e.decision)}</p>}
        <div className="grid gap-2 sm:grid-cols-2">{round.options.map((o,i)=><button key={i} type="button" className="rounded-lg border bg-card px-3 py-2 text-left text-[13px] enabled:hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary/10" aria-pressed={answers[index]===i} disabled={next} onClick={()=>{if(index===0)decide?.(i===round.good?2:1);setAnswers([...answers,i]);setNext(true);jump(i===round.good?Math.min(index+2,last):Math.max(1,Math.min(index+1,last)));}}>{o}</button>)}</div>
        {next&&<><p className="rounded-lg bg-card p-3">{answers[index]===round.good?t(round.ok):t(round.miss)}</p><button type="button" className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground" onClick={()=>{setNext(false);jump(index+1===level?last:Math.min(last,index+2));}}>{index+1===level?t("Review decisions"):t("Continue")}</button></>}
      </>:<><h4 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4 text-primary"/>{t("Exercise debrief")} · {answers.filter((a,i)=>a===rounds[i]!.good).length} / {level}</h4>
        <ol className="space-y-2">{answers.map((a,i)=>{const r=rounds[i]!;return <li key={i} className="rounded-lg bg-card p-3"><strong>{r.options[a]}</strong><p>{t(a===r.good?r.ok:r.miss)}</p>{a!==r.good&&<p className="text-primary">{r.options[r.good]}</p>}</li>;})}</ol>
        {recover>=0?<div className="space-y-2 rounded-lg border p-3">
          <p>{t("Decision pending. Revisit the first unresolved observation before closing the exercise.")}</p>
          <button type="button" className="rounded-lg bg-primary px-3 py-2 text-primary-foreground" onClick={()=>{setAnswers(answers.slice(0,recover));setNext(false);jump(Math.min(last,recover+1));}}>{t("Revisit decision")} {recover+1}</button></div>:<p className="rounded-lg bg-primary/10 p-3">{t("Decision path complete. Record the observations and assumptions in the handover.")}</p>}
        <p><strong>{t("What to check")} · </strong>{d.mitigations.slice(0,2).map(s=>t(s)).join(" ")}</p>
        <button type="button" className="min-h-9 font-semibold text-primary" onClick={()=>reset(level)}>{t("Try again")}</button></>}
    </div>}
  </section>;
}
