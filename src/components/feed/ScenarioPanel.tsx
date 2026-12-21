import { isMemberView, memberIndex } from "@/lib/accessMode";
import { readArticle } from "@/lib/memberView";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Eye, Loader2, Maximize2, Minimize2, Minus, Pause, Play, Plus, RotateCcw, ShieldAlert, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { myRole } from "@/lib/users.functions";
import { generateScenario, type ScenarioContent } from "@/lib/scenario.functions";
import { fmtClock, scenarioDefinition, scenarioState, scenarioSteps, stripStepTitle, type ScenarioPick, type ScenarioKind, type ScenarioStep } from "@/lib/scenario";
import { Badge, Skeleton } from "@/components/Flag";
import { cn } from "@/lib/utils";
import { LOCALE, useI18n } from "@/lib/i18n";
import { scenarioExperience, type ScenarioBranch } from "@/lib/scenarioExperience";
import { EncounterLab } from "./EncounterLab";
import { DecisionDrill } from "./DecisionDrill";
import { ReplayGauge } from "./ReplayGauge";
import { ScenarioInstrument } from "./ScenarioInstrument";
import { scenarioIcon } from "./scenarioMeta";
import { lazyChunk } from "@/lib/lazyChunk";
import { SceneBoundary } from "@/components/ship/SceneBoundary";

const ScenarioScene = lazyChunk(() => import("@/components/ship/ScenarioScene"));
/** Wall-clock length of one replay at 1× speed, whatever the illustrated scenario duration. */
const PLAY_SECONDS = 45;
const SPEEDS = [0.5, 1, 2] as const;

type Stored = { content: ScenarioContent; model: string; created_at: string } | null;

/** Hypothetical scenario for one news item or library entry: fixed timeline, 3D / instrument replay and
 * optional AI narration. Never a finding. `defaultOpen` mounts the replay straight away (library). */
export function ScenarioPanel({ itemId, picks, name, dark, webgl, defaultOpen = false, eyebrow, extra, playSignal = 0 }: {
  itemId?: string; picks: ScenarioPick[]; name: (id: string) => string; dark: boolean; webgl: boolean; defaultOpen?: boolean; eyebrow?: ReactNode;
  /** Each increase opens the replay and starts it (the "Play the scenario" button on a news item). */
  playSignal?: number;
  /** Extra header content for the selected family, e.g. a link to the scenario library (needs a router). */
  extra?: (kind: ScenarioKind) => ReactNode;
}) {
  const qc = useQueryClient();
  const { t: tr, lang } = useI18n();
  const [selectedKind, setSelectedKind] = useState<ScenarioKind>(picks[0]!.kind);
  const pick = picks.find((p) => p.kind === selectedKind) ?? picks[0]!;
  const kind = pick.kind;
  const def = scenarioDefinition(kind);
  const experience = scenarioExperience(kind);
  const Icon = scenarioIcon(kind);
  const [branch, setBranch] = useState<ScenarioBranch>("direct");
  const activeBranch = experience.escalation ? branch : "direct";
  const [display, setDisplay] = useState<"sea" | "system">(experience.view);
  const [comparison,compare]=useState(false);
  const [choice,decide]=useState<1|2|null>(null);
  const [camera,setCamera]=useState<"Follow"|"Bridge"|"Top-down"|"Target"|"Free">("Follow");
  const [slow,slowDown]=useState(false);
  const pilot=kind==="gnss_spoofing"||experience.escalation?.incident==="collision"||experience.escalation?.incident==="grounding"||experience.escalation?.incident==="near_miss";
  const comparing=pilot&&comparison;
  const duration = def.duration;
  const steps = useMemo(() => scenarioSteps(kind, name, pick.components, activeBranch), [kind, name, pick.components, activeBranch]);
  const getRole = useServerFn(myRole);
  const role = useQuery({ queryKey: ["myRole"], queryFn: () => getRole(), staleTime: 5 * 60_000 });
  const canEdit = !isMemberView() && !!itemId && role.data?.role === "owner";
  const stored = useQuery({
    queryKey: ["item_scenario", itemId, kind],
    enabled: !!itemId,
    queryFn: async (): Promise<Stored> => {
      if (!itemId) return null;
      if(isMemberView()){
        const reportId=memberIndex()?.items.find(i=>i.id===itemId)?.report_id;
        const row=reportId?(await readArticle(reportId)).scenarios.find(s=>s.kind===kind):null;
        return row?{content:row.content as unknown as ScenarioContent,model:"",created_at:row.created_at}:null;
      }
      const { data, error } = await supabase.from("item_scenarios").select("kind,content,model,created_at").eq("item_id", itemId).eq("kind", kind).maybeSingle();
      if (error || !data || data.kind !== kind) return null; // never reuse GNSS narration for a different family
      return { content: data.content as unknown as ScenarioContent, model: data.model, created_at: data.created_at };
    },
  });
  const write = useServerFn(generateScenario);
  const [writing, setWriting] = useState(false);
  const narrate = async () => {
    if (!itemId) return;
    setWriting(true);
    try { await write({ data: { itemId, kind } }); await qc.invalidateQueries({ queryKey: ["item_scenario", itemId] }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setWriting(false); }
  };

  const [open, setOpen] = useState(defaultOpen);
  const [t, setT] = useState(0);
  const [playing, setPlayingState] = useState(false);
  // The animation frame reads this ref, so a reset stops it at once rather than one frame later.
  const playingRef = useRef(false);
  const setPlaying = (v: boolean) => { playingRef.current = v; setPlayingState(v); if (!v) setT(tRef.current); };
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const last = useRef<number | null>(null);
  const tRef = useRef(0);
  const lastUi = useRef(0);
  const seek = (at: number) => { const v = Math.min(duration, Math.max(0, at)); tRef.current = v; setT(v); };
  useEffect(() => { setPlaying(false); setT(0); tRef.current = 0; last.current = null; }, [itemId, kind, activeBranch]);
  useEffect(() => { compare(false);decide(null);setCamera("Follow");setBranch("direct"); setDisplay(scenarioExperience(kind).view); setZoom(1); setOrbit({ yaw: 0, pitch: 0 }); }, [kind]);
  // Zoom: 1 = the whole encounter, smaller = closer to the own ship. Wheel, pinch or the +/− buttons.
  const [zoom, setZoom] = useState(1);
  const clampZoom = (z: number) => Math.min(1.6, Math.max(0.3, z));
  const view = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLDivElement>(null);
  // Orbit: drag to turn the camera around the encounter (yaw) and tilt it (pitch); it keeps following the story.
  const [orbit, setOrbit] = useState({ yaw: 0, pitch: 0 });
  const clampPitch = (p: number) => Math.min(0.95, Math.max(-0.38, p));
  const pinch = useRef<{ pts: Map<number, { x: number; y: number }>; d0: number; z0: number; drag: { x: number; y: number; yaw: number; pitch: number } | null }>({ pts: new Map(), d0: 0, z0: 1, drag: null });
  // Wheel zoom: once the replay has been clicked or dragged (until the pointer leaves it), or with Ctrl/⌘ / a
  // trackpad pinch at any time. Until then plain scrolling keeps scrolling the page.
  const engaged = useRef(false);
  const [wheelHint, setWheelHint] = useState(false);
  const hintTimer = useRef(0);
  useEffect(() => {
    const el = view.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (display !== "sea" || !open) return;
      if (!(e.ctrlKey || e.metaKey || engaged.current || el.contains(document.activeElement))) {
        setWheelHint(true); window.clearTimeout(hintTimer.current); hintTimer.current = window.setTimeout(() => setWheelHint(false), 1600);
        return;
      }
      e.preventDefault(); setWheelHint(false); setZoom((z) => clampZoom(z * Math.exp(e.deltaY * 0.0015)));
    };
    const leave = () => { engaged.current = false; };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("pointerleave", leave); };
  }, [open, display]);
  const gap = () => { const [a, b] = [...pinch.current.pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const onPointerDown = (e: React.PointerEvent) => {
    engaged.current = true;
    const p0 = pinch.current;
    p0.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (p0.pts.size === 2) { p0.d0 = gap(); p0.z0 = zoom; p0.drag = null; }
    else if (display === "sea" && open && (e.pointerType !== "mouse" || e.button === 0) && !(e.target as HTMLElement).closest("button")) {
      p0.drag = { x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch };
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p0 = pinch.current; if (!p0.pts.has(e.pointerId)) return;
    p0.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (p0.pts.size === 2 && p0.d0 > 0) { setZoom(clampZoom(p0.z0 * (p0.d0 / Math.max(1, gap())))); return; }
    const d = p0.drag; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    // Touch: only sideways drags turn the view, so vertical swipes still scroll the page.
    setCamera("Free");setOrbit({ yaw: d.yaw - dx * 0.006, pitch: e.pointerType === "touch" ? d.pitch : clampPitch(d.pitch + dy * 0.004) });
  };
  const onPointerUp = (e: React.PointerEvent) => { pinch.current.pts.delete(e.pointerId); if (!pinch.current.pts.size) pinch.current.drag = null; };
  const moved = zoom !== 1 || orbit.yaw !== 0 || orbit.pitch !== 0;
  const resetView = () => { setCamera("Follow");setZoom(1); setOrbit({ yaw: 0, pitch: 0 }); };
  useEffect(() => {
    if (!playing) { last.current = null; return; }
    last.current = null;
    lastUi.current = 0;
    let raf = 0;
    const tick = (now: number) => {
      if (!playingRef.current) return;
      const dt = last.current === null ? 0 : Math.min(0.1, Math.max(0, (now - last.current) / 1000));
      last.current = now;
      const next = Math.min(duration, tRef.current + dt * (duration / PLAY_SECONDS) * speed * (slow&&tRef.current/duration>=.78&&tRef.current/duration<.99?.3:1));
      tRef.current = next;
      // The canvas reads the live ref each frame; React captions/readouts only need 10 updates per second.
      if (now - lastUi.current >= 100 || next >= duration) { setT(next); lastUi.current = now; }
      if (next >= duration) { playingRef.current = false; setPlayingState(false); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration, kind, speed,slow]);
  useEffect(() => {
    const hide = () => { if (document.hidden) { playingRef.current = false; setPlayingState(false); setT(tRef.current); } };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  const start = () => {
    if (!fullscreen && window.innerWidth<768 && player.current) {
      const area=player.current.getBoundingClientRect();
      if(area.top>106 || area.top<60) player.current.scrollIntoView({block:"start",behavior:"instant"});
    }
    setOpen(true);
    if (tRef.current >= duration) seek(0);
    setPlaying(true);
  };
  const toggle = () => (playing ? setPlaying(false) : start());
  useEffect(() => { if (playSignal > 0) start(); }, [playSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  const onStageKey = (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); setOpen(true); setPlaying(false); seek(tRef.current + (e.key === "ArrowRight" ? 1 : -1) * duration / 20); }
  };
  // Fullscreen covers the stage together with its controls, so the replay stays operable.
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullscreen(!!player.current && document.fullscreenElement === player.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const canFullscreen = typeof document !== "undefined" && !!document.fullscreenEnabled;
  const toggleFullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void player.current?.requestFullscreen?.().catch(() => {}); };

  const s = scenarioState(kind, t, activeBranch);
  const current = steps.reduce((k, st, i) => (st.at <= t ? i : k), 0);
  const ai = itemId && activeBranch === "direct" ? stored.data?.content : undefined;
  const textOf = (at: number, title: string) => { const x = ai?.steps.find((st) => st.at === at)?.text; return x ? stripStepTitle(x, title) : undefined; };
  const mitigations = ai?.mitigations.length ? ai.mitigations : def.mitigations;
  const readouts = display === "system" && activeBranch === "direct" && experience.view === "system" ? [
    { label: "Affected function", value: experience.output, warn: s.progress > 0 },
    { label: "Replay stage", value: `${current + 1} / ${steps.length}` },
    { label: "Vessel control", value: "No change assumed" },
    { label: "Independent check", value: s.progress > 0 ? "Required" : "Ready", warn: s.progress > 0 },
  ] : s.readouts;
  const ended = open && !playing && t >= duration;
  const poster = !playing && t === 0;
  const jump = (i: number) => {
    const target = steps[i];
    if (!target) return;
    setOpen(true);
    setPlaying(false);
    seek(target.at);
  };

  return (
    <section className="scn-panel relative overflow-hidden rounded-2xl border bg-card shadow-card">
      <div aria-hidden className="scn-hatch h-[3px]" />
      <div className="space-y-2.5 p-3 sm:p-4">
        <header className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.11em] text-primary">{eyebrow ?? tr("What could happen on an autonomous ship")}</span>
            <Badge tone="inferred" title={itemId ? tr("An illustration built from a fixed template. The article does not describe this sequence of events.") : tr("Training simulation")}>{itemId ? tr("Hypothetical, not in the article") : tr("Training simulation")}</Badge>
            {extra && <span className="ml-auto">{extra(kind)}</span>}
          </div>
          {picks.length > 1 && <div role="radiogroup" aria-label={tr("Attack scenario")} className="seg-track max-w-full">
            {picks.map((p) => { const PIcon = scenarioIcon(p.kind); return (
              <button key={p.kind} type="button" role="radio" aria-checked={p.kind === kind} className="seg-btn" onClick={() => setSelectedKind(p.kind)}>
                <PIcon className="h-3.5 w-3.5" />{tr(scenarioDefinition(p.kind).label)}
              </button>
            ); })}
          </div>}
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20"><Icon className="h-5 w-5" /></span>
            <div className="min-w-0 space-y-1">
              <h3 key={kind} className="scn-fade text-[19px] sm:text-[22px] font-semibold leading-tight tracking-[-0.025em]">{tr(def.label)}</h3>
              <p className="max-w-[74ch] text-[13px] leading-snug text-foreground/85">{ai?.headline || def.headline}</p>
            </div>
          </div>
          <p className={itemId ? "border-l-2 border-primary/40 pl-3 text-xs leading-relaxed text-muted-foreground" : "sr-only"}>{itemId ? tr("Chosen by fixed rules because {reasons}.", { reasons: pick.reasons.join(` ${tr("and")} `) }) : tr("Library example selected for training. It is not linked to a news item or evidence of an attack on this ship.")} {ai?.grounding}</p>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border/60 py-1">
          {pilot&&<button type="button" className="lab-button" aria-pressed={comparing} onClick={()=>{setPlaying(false);compare(!comparing);}}>{tr(comparing?"Back to replay":"Compare outcomes")}</button>}
          <DecisionDrill key={kind+activeBranch+(itemId??"")} kind={kind} jump={jump} last={steps.length-1} decide={pilot?(v)=>{setPlaying(false);decide(v);compare(v!==null);}:undefined}/>
        </div>
        {comparing?<EncounterLab key={kind} kind={kind} choice={choice}/>:<>
        <div className="scn-switch flex flex-wrap items-center justify-between gap-2">
          {experience.escalation && <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">{tr("Outcome branch")}</span>
            <div className="seg-track">
              <button type="button" className="seg-btn" aria-pressed={activeBranch === "direct"} onClick={() => { setBranch("direct"); setDisplay(experience.view); }}>{tr("Direct effect")}</button>
              <button type="button" className="seg-btn" aria-pressed={activeBranch === "escalation"} onClick={() => { setBranch("escalation"); setDisplay("sea"); setOpen(true); }}>{tr("If further safeguards fail")}</button>
            </div>
          </div>}
          <div className="flex flex-wrap items-center gap-2" aria-label={tr("Replay view")}>
            <span className="text-xs text-muted-foreground">{tr("Replay view")}</span>
            <div className="seg-track">
              <button type="button" className="seg-btn" aria-pressed={display === "sea"} onClick={() => setDisplay("sea")}>{tr("Sea view")}</button>
              <button type="button" className="seg-btn" aria-pressed={display === "system"} onClick={() => setDisplay("system")}>{tr("System view")}</button>
            </div>
          </div>
        </div>
        {activeBranch === "escalation" && <p className="scn-fade rounded-lg border border-mismatch/40 bg-mismatch/5 px-3 py-2 text-xs leading-relaxed"><strong>{tr("Additional assumptions:")}</strong> {experience.escalation!.condition}</p>}

        <div ref={player} className={cn("@container scn-player space-y-3 scroll-mt-20", fullscreen && "flex h-full flex-col overflow-y-auto bg-background p-3")}>
          <div ref={view} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onStageKey}
            tabIndex={0} role="group" aria-label={tr("Scenario replay")} title={tr("Space plays or pauses; arrow keys step through the replay.")}
            style={{ touchAction: "pan-y" }}
            onDoubleClick={() => display === "sea" && resetView()}
            className={cn("scn-stage relative overflow-hidden rounded-xl border border-border/60 bg-[#081c2a]", display === "sea" && open && "cursor-grab active:cursor-grabbing", fullscreen ? "min-h-0 flex-1" : "h-[clamp(278px,calc(var(--vh)*42),380px)] sm:h-[clamp(360px,calc(var(--vh)*52),580px)]")}>
            {display === "system" ? <ScenarioInstrument components={pick.components} kind={kind} time={t} branch={activeBranch} />
              : !open ? <SeaPoster />
              : webgl ? <SceneBoundary key={`${kind}-${activeBranch}`} fallback={<SceneFallback onSystem={() => setDisplay("system")} label={tr("The 3D replay could not start on this device. The system view and the timeline show the same replay.")} button={tr("System view")} />}><Suspense fallback={<Skeleton className="absolute inset-0 rounded-none" />}><ScenarioScene mode={camera} playing={playing} kind={kind} t={t} playhead={tRef} dark={dark} zoom={zoom} yaw={orbit.yaw} pitch={orbit.pitch} branch={activeBranch} /></Suspense></SceneBoundary>
              : <ScenarioInstrument components={pick.components} kind={kind} time={t} branch={activeBranch} />}
            {display === "sea" && webgl && open && <div className="pointer-events-none absolute left-3 top-3 max-w-[90%] rounded-lg bg-background/85 px-2.5 py-1.5 font-mono text-[12px] tabular-nums shadow-sm backdrop-blur-sm">{fmtClock(t)} / {fmtClock(duration)}<span className={cn("ml-2 font-sans", s.progress > 0 ? "text-mismatch-foreground" : "text-muted-foreground")}>· {tr(s.status)}</span></div>}
            {display === "sea" && webgl && open && !poster && wheelHint && <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-background/90 px-3 py-2 text-xs">{tr("Click the replay, then scroll to zoom")}</div>}
            {poster && <button type="button" onClick={start} aria-label={tr("Play the scenario")}
              className="scn-poster group absolute inset-0 z-10 flex items-end max-sm:items-center justify-center bg-gradient-to-t from-[#04111b]/85 via-transparent to-transparent pb-5 text-white">
              <span className="inline-flex items-center gap-3 rounded-full border border-white/25 bg-[#081f31]/90 py-1.5 pl-1.5 pr-5 shadow-xl backdrop-blur-sm">
                <span className="scn-play grid h-10 w-10 place-items-center rounded-full bg-white/95 text-[#0b2233] shadow-[0_10px_40px_-8px_rgba(0,0,0,0.6)]"><Play className="ml-0.5 h-5 w-5 fill-current" /></span>
                <span className="flex flex-col items-start"><span className="text-sm font-semibold">{tr("Play the scenario")}</span>
                <span className="text-xs text-white/70">{tr("{n} s replay · hypothetical", { n: Math.round(PLAY_SECONDS / speed) })}</span></span>
              </span>
            </button>}
          </div>
          {display === "sea" && webgl && open && !poster && <ReplayGauge kind={kind} state={s} stage={current} />}
          {ended && <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-sm">
            <span className="font-medium">{tr(steps[current]!.title)}</span>
            <button type="button" onClick={start} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"><RotateCcw className="size-3.5"/>{tr("Watch again")}</button>
          </div>}

          {display==="sea"&&webgl&&open&&<div className="flex flex-wrap items-center gap-2 text-xs">
              <select aria-label={tr("Camera")} className="rounded-lg border bg-card px-2 py-1.5" value={camera} onChange={e=>{resetView();setCamera(e.target.value as typeof camera);}}>
                {(["Follow","Bridge","Top-down","Target","Free"] as const).filter(n=>n!=="Target"||experience.escalation?.incident==="collision"||kind==="gnss_spoofing"||experience.instrument==="traffic"||experience.instrument==="radar").map(n=><option key={n} value={n}>{tr(n)}</option>)}
              </select>
              {pilot&&<button type="button" className="lab-button" aria-pressed={slow} onClick={()=>slowDown(!slow)}>{tr("Slow motion")}</button>}
              <span className="ml-auto text-muted-foreground sm:hidden">{tr("A · Own ship   B · Target")}</span>
            </div>}
            {display === "sea" && !webgl && open && <p className="text-xs text-muted-foreground">{tr("The 3D replay needs WebGL. The system diagram follows the same timeline.")}</p>}
          <div className="scn-controls scroll-mb-24 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" onClick={toggle} aria-label={playing ? tr("Pause") : tr("Play")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm ease-ui hover:brightness-110 active:scale-95">
              {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
            </button>
            <span className="font-mono text-[12px] tabular-nums text-muted-foreground"><span className="text-foreground">{fmtClock(t)}</span> / {fmtClock(duration)}</span>
            <Scrubber t={t} duration={duration} onset={def.onset} steps={steps} label={tr("Scenario time")} onSeek={(at) => { setOpen(true); setPlaying(false); seek(at); }} />
            <div className="flex items-center gap-1.5">
              <div className="seg-track" role="group" aria-label={tr("Replay speed")}>
                {SPEEDS.map((v) => <button key={v} type="button" className="seg-btn !px-2 font-mono" aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}×</button>)}
              </div>
              <button type="button" onClick={() => { seek(0); setPlaying(false); }} aria-label={tr("Restart")} title={tr("Restart")} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground ease-ui hover:bg-muted hover:text-foreground"><RotateCcw className="h-3.5 w-3.5" /></button>
              {display === "sea" && webgl && open && <span className="inline-flex items-center rounded-lg border">
                <button type="button" onClick={() => setZoom((z) => clampZoom(z / 1.35))} aria-label={tr("Zoom in")} title={tr("Zoom in (or scroll on the replay after clicking it, or pinch)")} className="grid h-8 w-8 place-items-center ease-ui hover:bg-muted"><Plus className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setZoom((z) => clampZoom(z * 1.35))} aria-label={tr("Zoom out")} title={tr("Zoom out")} className="grid h-8 w-8 place-items-center border-l ease-ui hover:bg-muted"><Minus className="h-3.5 w-3.5" /></button>
                {moved && <button type="button" onClick={resetView} title={tr("Back to the default camera")} className="h-8 border-l px-2 text-[12px] ease-ui hover:bg-muted">{tr("Fit")}</button>}
              </span>}
              {canFullscreen && <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? tr("Exit full screen") : tr("Full screen")} title={fullscreen ? tr("Exit full screen") : tr("Full screen")} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground ease-ui hover:bg-muted hover:text-foreground">{fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}</button>}
            </div>
          </div>

          <div className="scn-current rounded-xl border border-primary/20 bg-primary/[0.055] p-3">
            <div className="mb-1 flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-primary">{tr("Stage {n} of {total}", { n: current+1, total: steps.length })}</span>
              <div className="flex gap-1">
                <button type="button" className="scenario-skip" disabled={current === 0} onClick={() => jump(current-1)} aria-label={tr("Previous stage")}><ChevronLeft className="size-4"/></button>
                <button type="button" className="scenario-skip" disabled={current === steps.length-1} onClick={() => jump(current+1)} aria-label={tr("Next stage")}><ChevronRight className="size-4"/></button>
              </div>
            </div>
            <div aria-live="polite" className="text-[13.5px] leading-relaxed">
            <div key={`${kind}-${activeBranch}-${current}`} className="scn-caption">
              <strong>{tr(steps[current]?.title ?? "")}</strong>
              <p className="mt-0.5 text-foreground/80">{textOf(steps[current]?.at ?? -1, steps[current]?.title ?? "") ?? steps[current]?.detail}</p>
            </div>
          </div>
          </div>
          {open && <dl className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/25 p-2 text-xs tabular-nums sm:grid-cols-4">
            {readouts.map((r) => <Readout key={r.label} {...r} label={tr(r.label)} value={tr(r.value)} {...("hint" in r && r.hint ? { hint: tr(r.hint) } : {})} />)}
          </dl>}
          <p className="text-[11px] text-muted-foreground">{tr("Fixed training replay. Times, percentages and distances are illustrative; they are not measurements or predictions from the article.")}</p>
        </div>

        <div className="scn-flow" aria-label={tr("Scenario sequence")}>
          {[experience.source, experience.decision, experience.output].map((value, i) =>
            <div className="min-w-0" key={i}>
              <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">{[tr("Input"),tr("Decision point"),tr("System response")][i]}</span>
              <p className="mt-1 text-[13.5px] font-semibold leading-snug">{tr(value)}</p>
              {i < 2 && <ChevronRight className="size-4 text-primary" aria-hidden />}
            </div>)}
        </div>
        <div className="grid gap-2 text-[13px] md:grid-cols-3">
          {([[Eye, tr("What to watch"), experience.cue], [ShieldAlert, tr("Boundary crossed"), experience.boundary], [Zap, tr("Direct consequence"), experience.direct]] as const).map(([CueIcon, label, detail]) => (
            <div key={label} className="scn-cue rounded-xl bg-muted/40 p-3">
              <p className="mb-1 flex items-center gap-1.5 font-medium text-primary"><CueIcon className="h-3.5 w-3.5" />{label}</p>
              <p className="leading-relaxed text-foreground/80">{detail}</p>
            </div>
          ))}
        </div>


        <div className="grid gap-5 border-t pt-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-2">
            <p className="text-base font-semibold">{tr("Timeline")}</p>
            <ol className="relative">
              {steps.map((st, i) => {
                const done = open && st.at <= t, now = open && i === current, nextDone = open && (steps[i + 1]?.at ?? Infinity) <= t;
                return (
                  <li key={st.at} className="relative pl-7">
                    {i < steps.length - 1 && <span aria-hidden className={cn("absolute bottom-0 left-[10.5px] top-[22px] w-px transition-colors duration-300", nextDone ? "bg-primary" : "bg-border")} />}
                    <span aria-hidden className={cn("absolute left-[5px] top-[12px] h-3 w-3 rounded-full border-2 transition-colors duration-300", now ? "scn-pulse border-primary bg-primary" : done ? "border-primary bg-primary" : "border-muted-foreground/40 bg-card")} />
                    <button type="button" onClick={() => { setOpen(true); setPlaying(false); seek(st.at); }}
                      className={cn("w-full rounded-lg px-3 py-2 text-left ease-ui hover:bg-muted/60", now && "bg-accent/60")}>
                      <div className="flex items-baseline gap-2"><span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">{fmtClock(st.at)}</span><span className="text-[13px] font-medium">{tr(st.title)}</span></div>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-foreground/75">{textOf(st.at, st.title) ?? st.detail}</p>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-base font-semibold"><ShieldCheck className="size-4 text-success"/>{tr("Safeguards to review")}</p>
            <p className="text-xs text-muted-foreground">{tr("Mark each check as you discuss it. Selections stay in this exercise.")}</p>
            <ul key={`${itemId}-${kind}-${activeBranch}`} className="space-y-2">{mitigations.map((m) => <li key={m}><label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-background/50 p-3 text-[13px] leading-relaxed hover:border-primary/40 has-checked:border-success/40 has-checked:bg-success/5"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--success)]"/>{m}</label></li>)}</ul>
            <p className="rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground"><span className="font-medium">{tr("Assumptions:")}</span> {[...new Set([...def.assumptions, ...ai?.assumptions ?? []])].join(" · ")}</p>
          </div>
        </div>

        </>}
        <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
          <span>{tr("Illustration only: not a finding, not counted in statistics, gaps or exports.")}</span>
          {itemId && stored.data?.model && <span>{tr("AI narration by {model}", { model: stored.data.model })} · {new Date(stored.data.created_at).toLocaleString(LOCALE[lang])}</span>}
          {canEdit && activeBranch === "direct" && <button type="button" className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium text-foreground ease-ui hover:bg-muted disabled:opacity-50" disabled={writing} onClick={narrate}>{writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}{stored.data ? tr("Rewrite with AI") : tr("Tie it to this article with AI")}</button>}
        </div>
      </div>
    </section>
  );
}

/** Native range input for keyboard and assistive tech, drawn as a track with the attack window and step markers. */
function Scrubber({ t, duration, onset, steps, label, onSeek }: { t: number; duration: number; onset: number; steps: ScenarioStep[]; label: string; onSeek: (at: number) => void }) {
  const pct = (v: number) => `${(Math.min(duration, Math.max(0, v)) / duration) * 100}%`;
  return (
    <div className="scn-scrub relative h-7 min-w-[160px] flex-1 @max-2xl:order-first @max-2xl:basis-full">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/10">
        <div className="absolute inset-y-0 right-0 bg-mismatch/25" style={{ left: pct(onset) }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: pct(t) }} />
      </div>
      {steps.map((st) => <span key={st.at} aria-hidden className={cn("pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card transition-colors", st.at <= t ? "bg-primary" : "bg-muted-foreground/45")} style={{ left: pct(st.at) }} />)}
      <span aria-hidden className="scn-thumb pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary shadow ring-4 ring-primary/20" style={{ left: pct(t) }} />
      <input type="range" min={0} max={duration} step={1} value={Math.round(t)} aria-label={label} aria-valuetext={fmtClock(t)}
        onChange={(e) => onSeek(Number(e.target.value))} className="absolute inset-y-0 -left-2 -right-2 h-full w-[calc(100%+16px)] cursor-pointer opacity-0" />
    </div>
  );
}

function SceneFallback({ label, button, onSystem }: { label: string; button: string; onSystem: () => void }) {
  return <div className="grid h-full place-items-center p-6 text-center text-sm text-slate-300"><div className="max-w-sm space-y-3"><p>{label}</p><button type="button" onClick={onSystem} className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10">{button}</button></div></div>;
}

/** Lightweight stand-in for the 3D replay until it is played, so a news page does not load WebGL up front. */
function SeaPoster() {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,#1d4a63_0%,#0b2637_55%,#06131d_100%)]">
      <svg className="absolute inset-x-0 bottom-0 h-1/2 w-full opacity-50" viewBox="0 0 600 140" preserveAspectRatio="none">
        {[0, 1, 2, 3].map((i) => <path key={i} d={`M0 ${30 + i * 28} Q75 ${18 + i * 28} 150 ${30 + i * 28} T300 ${30 + i * 28} T450 ${30 + i * 28} T600 ${30 + i * 28}`} fill="none" stroke="#57c9ee" strokeOpacity={0.18 - i * 0.03} strokeWidth={1.5} />)}
      </svg>
      <svg className="absolute left-1/2 top-[76%] w-[140px] -translate-x-1/2 opacity-60" viewBox="0 0 180 40"><path d="M10 22 L140 22 L170 28 L140 34 L10 34 Z" fill="#e6eff3" /><rect x="22" y="12" width="26" height="10" rx="2" fill="#e6eff3" /><path d="M0 36 Q60 40 120 36" stroke="#57c9ee" strokeOpacity="0.35" fill="none" /></svg>
    </div>
  );
}

function Readout({ label, value, warn, hint }: { label: string; value: string; warn?: boolean; hint?: string }) {
  return (
    <div title={hint} className={cn("rounded-xl border bg-background/60 px-3 py-2 transition-colors duration-300", warn && "border-mismatch/60 bg-mismatch/5")}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 font-mono text-[13px] tabular-nums transition-colors duration-300", warn && "text-mismatch-foreground")}>{value}</dd>
    </div>
  );
}
