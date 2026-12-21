import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ScenarioInstrument } from "@/components/feed/ScenarioInstrument";
import ScenarioScene from "@/components/ship/ScenarioScene";
import { scenarioDefinition, scenarioSteps, SCENARIO_KINDS, type ScenarioKind } from "@/lib/scenario";
import { scenarioExperience, type ScenarioBranch } from "@/lib/scenarioExperience";
import "@/styles.css";

export function Review() {
  const [kind, setKind] = useState<ScenarioKind>("collision_avoidance_tampering"), [time, setTime] = useState(600);
  const [branch, setBranch] = useState<ScenarioBranch>("direct"), [sea, setSea] = useState(false), [gallery, setGallery] = useState(false);
  const [page, setPage] = useState(0);
  const e = scenarioExperience(kind), def = scenarioDefinition(kind), steps = scenarioSteps(kind, (id) => id, [], branch);
  return <main style={{ maxWidth: 1440, margin: "auto", padding: 24 }}>
    <h1 style={{ fontSize: 24, marginBottom: 14 }}>Maribly · scenario visual QA</h1>
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 18 }}>
      <select aria-label="Review family" value={kind} onChange={(ev) => { setKind(ev.target.value as ScenarioKind); setBranch("direct"); }} style={{ background: "#143044", padding: 10, maxWidth: "100%" }}>{SCENARIO_KINDS.map((k, i) => <option key={k} value={k}>{i + 1}. {scenarioDefinition(k).label}</option>)}</select>
      <label><input type="checkbox" checked={sea} onChange={(ev) => setSea(ev.target.checked)} /> Sea view</label>
      <label><input type="checkbox" checked={gallery} onChange={(ev) => setGallery(ev.target.checked)} /> Gallery of all 39</label>
      {gallery && <select aria-label="Review page" value={page} onChange={(ev) => setPage(Number(ev.target.value))}>{Array.from({ length: 7 }, (_, i) => <option key={i} value={i}>{i * 6 + 1}–{Math.min(39, i * 6 + 6)}</option>)}</select>}
      {e.escalation && <label><input aria-label="Additional failure branch" type="checkbox" checked={branch === "escalation"} onChange={(ev) => setBranch(ev.target.checked ? "escalation" : "direct")} /> Additional failure branch</label>}
      <input aria-label="Review time" type="range" min={0} max={def.duration} value={time} onChange={(ev) => setTime(Number(ev.target.value))} /> <span>{time}s</span>
    </div>
    {gallery ? <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}>{SCENARIO_KINDS.slice(page * 6, page * 6 + 6).map((k, i) => <article key={k} style={{ border: "1px solid #345061", borderRadius: 10, overflow: "hidden" }}><h2 style={{ padding: 10, fontSize: 13 }}>{page * 6 + i + 1}. {scenarioDefinition(k).label}</h2><div style={{ height: 300 }}><ScenarioInstrument kind={k} time={scenarioDefinition(k).duration * time / def.duration} branch="direct" /></div></article>)}</div>
      : <><div style={{ height: 470, border: "1px solid #345061", borderRadius: 12, overflow: "hidden" }}>{sea ? <ScenarioScene kind={kind} t={time} dark branch={branch} /> : <ScenarioInstrument kind={kind} time={time} branch={branch} />}</div><p style={{ padding: "14px 0", color: "#96bacb" }}>{e.cue}</p>{branch === "escalation" && <p style={{ padding: 14, border: "1px solid #9c594c" }}>{e.escalation?.condition}</p>}<div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>{steps.map((s) => <button key={s.at} onClick={() => setTime(s.at)} style={{ padding: 10, border: "1px solid #345061", borderRadius: 6 }}>{s.at}s · {s.title}</button>)}</div><p>{branch === "escalation" ? e.escalation?.outcome : e.direct}</p></>}
  </main>;
}
const reviewRoot = createRoot(document.getElementById("root")!);
reviewRoot.render(<Review />);
// Editing the isolated QA entry must release its old React root before Vite replaces the module.
if (import.meta.hot) import.meta.hot.dispose(() => reviewRoot.unmount());
