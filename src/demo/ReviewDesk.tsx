import { lazy, Suspense, useEffect, useState } from "react";
import { Anchor, BookOpen, ExternalLink, Globe2, Newspaper, PlayCircle, Ship } from "lucide-react";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { SceneBoundary } from "@/components/ship/SceneBoundary";
import { useT } from "@/lib/i18n";
import { PAST_INCIDENTS } from "@/lib/pastIncidents";
import { WORLD_LAND_PATH } from "@/components/story/worldLand";
import { SCENARIO_KINDS, SCENARIOS, type ScenarioKind } from "@/lib/scenarioCatalog";
import { fmtClock, scenarioState, scenarioSteps } from "@/lib/scenario";
import type { Sample } from "./sample";

const Vessel = lazy(() => import("@/components/ship/ShipScene"));
const Encounter = lazy(() => import("@/components/ship/ScenarioScene"));
const box = "rounded-2xl border border-slate-700/80 bg-slate-900 p-5";
const button =
  "rounded-lg border border-slate-600 px-3 py-2 text-sm hover:bg-slate-700 aria-pressed:border-cyan-400 aria-pressed:bg-cyan-400/10 aria-pressed:text-cyan-200";
const select = "w-full rounded-lg border border-slate-600 bg-slate-900 p-3 text-sm text-slate-100";
const hint = "text-sm leading-6 text-slate-300";
const split = "grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(265px,1fr)]";
const stage =
  "relative min-h-80 h-[53vh] overflow-hidden rounded-xl border border-slate-700 bg-[#0b2436]";

function Scene({ children }: { children: React.ReactNode }) {
  const t = useT();
  const [capable] = useState(() => !!document.createElement("canvas").getContext("webgl2"));
  const fallback = (
    <p className="p-6">{t("3D requires WebGL 2. The details remain available below.")}</p>
  );
  return (
    <div className={stage}>
      <SceneBoundary fallback={fallback}>
        <Suspense fallback={<p className="p-6">{t("Loading 3D view…")}</p>}>
          {capable ? children : fallback}
        </Suspense>
      </SceneBoundary>
    </div>
  );
}

export function ReviewDesk({ sample }: { sample: Sample }) {
  const t = useT();
  const [page, go] = useState(0);
  const [current, choose] = useState(0);
  const [component, focus] = useState("2.6");
  const report = sample.reports[current]!;
  const node = sample.nodes.find((n) => n.id === component)!;
  const name = (id: string) => sample.nodes.find((n) => n.id === id)?.name ?? id;
  const tabs = [t("News"), t("Full analysis"), t("Ship"), t("Scenarios"), t("Incident map")];
  const icons = [Newspaper, BookOpen, Ship, PlayCircle, Globe2];
  const labels: Record<string, string> = {
    ALREADY_MODELLED: t("Already expected"),
    COVERED_BY_EQUIVALENT: t("Expected (similar)"),
    NEW_TO_MODEL: t("New threat"),
    NEW_FOR_COMPONENT: t("New for this part"),
  };
  function showReport(i: number) {
    choose(i);
    const item = sample.reports[i]!;
    focus(item.rows[0]?.component ?? item.direct[0] ?? "2.6");
    go(1);
  }
  return (
    <main className="dark min-h-screen bg-[#07111e] text-slate-100">
      <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-9">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Anchor className="text-cyan-300" />
            <strong className="text-2xl tracking-tight">Maribly</strong>
            <span className="rounded-full bg-cyan-900/50 px-3 py-1 text-xs text-cyan-200">
              {t("Read-only demo")}
            </span>
          </div>
          <LanguageSwitch />
        </header>
        <nav className="my-5 flex flex-wrap gap-2 border-b border-slate-700 pb-5">
          {tabs.map((label, i) => {
            const Icon = icons[i]!;
            return (
              <button
                key={i}
                className={button + " inline-flex items-center gap-2"}
                aria-pressed={page === i}
                onClick={() => go(i)}
              >
                <Icon size={16} />
                {label}
              </button>
            );
          })}
        </nav>
        {page === 0 && (
          <>
            <h1 className="text-2xl font-semibold">{t("Maritime threat intelligence")}</h1>
            <p className={hint + " mb-5 mt-2"}>
              {t(
                "Frozen research sample · {reports} reports · {nodes} components · {findings} findings for review",
                {
                  reports: sample.reports.length,
                  nodes: sample.nodes.length,
                  findings: sample.findings,
                },
              )}
            </p>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {sample.reports.map((r, i) => (
                <button
                  key={r.id}
                  onClick={() => showReport(i)}
                  className={box + " flex min-h-44 flex-col gap-3 text-left hover:border-cyan-400"}
                >
                  <span className="text-xs font-medium text-cyan-300">
                    {r.source} · {r.date}
                  </span>
                  <strong className="grow text-base leading-snug">{r.title}</strong>
                  <span className={hint}>
                    {r.rows
                      .map((f) => f.technique)
                      .filter((v, j, a) => a.indexOf(v) === j)
                      .join(" · ") || t("No qualifying association")}
                  </span>
                  <span className="text-sm text-cyan-300">{tabs[1]} →</span>
                </button>
              ))}
            </div>
          </>
        )}
        {page === 1 && (
          <div className="space-y-4">
            <select
              aria-label={tabs[0]}
              className={select}
              value={current}
              onChange={(e) => showReport(Number(e.target.value))}
            >
              {sample.reports.map((r, i) => (
                <option key={r.id} value={i}>
                  {r.title}
                </option>
              ))}
            </select>
            <article className={box}>
              <a
                target="_blank"
                rel="noreferrer"
                className="text-sm text-cyan-300 underline"
                href={report.url}
              >
                {report.source} · {report.date} <ExternalLink size={14} className="inline" />
              </a>
              <h1 className="my-3 text-2xl font-semibold">{report.title}</h1>
              <p className={hint}>
                {[...report.cves, ...report.checks.map((c) => c.id + " · " + c.status)].join(
                  "  /  ",
                )}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {report.direct.map((id) => (
                  <button
                    key={id}
                    className={button}
                    onClick={() => {
                      focus(id);
                      go(2);
                    }}
                  >
                    {id} · {name(id)} →
                  </button>
                ))}
              </div>
            </article>
            {!report.rows.length && <p className={box}>{t("No qualifying association")}</p>}
            {report.rows.map((f) => (
              <article key={f.framework + f.technique + f.component} className={box + " space-y-3"}>
                <div className="flex flex-wrap justify-between gap-3">
                  <h2 className="font-semibold">
                    {f.framework} · {f.technique} {f.name}
                  </h2>
                  <span className={f.review ? "text-amber-300" : "text-cyan-200"}>
                    {labels[f.status]} {f.via && " · " + f.via}
                  </span>
                </div>
                <div className={hint}>
                  {f.type.replaceAll("_", " ")} · {t("Component score")} {f.score.toFixed(2)} ·{" "}
                  {f.context ? t("Context only") : f.review ? t("For review") : t("Covered")}
                </div>
                {f.evidence && (
                  <blockquote className="border-l-2 border-cyan-400 pl-4 text-slate-200">
                    {f.evidence}
                  </blockquote>
                )}
                <button
                  className={button}
                  onClick={() => {
                    focus(f.component);
                    go(2);
                  }}
                >
                  {f.component} · {name(f.component)} →
                </button>
              </article>
            ))}
          </div>
        )}
        {page === 2 && (
          <div className={split}>
            <div>
              <Scene>
                <Vessel
                  nodes={sample.nodes}
                  edges={sample.edges}
                  selected={component}
                  onSelect={focus}
                  dark
                  interactive
                  labels
                  pulse={new Set(report.rows.map((f) => f.component))}
                  colorOf={(id) =>
                    id === component ? "#fbbf24" : id.startsWith("1") ? "#38bdf8" : "#a78bfa"
                  }
                />
              </Scene>
              <p className={hint + " mt-3"}>
                {t("Selected report")} · {report.title}
              </p>
            </div>
            <aside className={box + " space-y-4"}>
              <select
                aria-label={tabs[2]}
                className={select}
                value={component}
                onChange={(e) => focus(e.target.value)}
              >
                {sample.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.id} · {n.name}
                  </option>
                ))}
              </select>
              <h2 className="text-lg font-semibold">{node.name}</h2>
              <p className={hint}>{node.description}</p>
              <h3 className="text-sm text-cyan-200">{t("Connected components")}</h3>
              {sample.edges
                .filter((e) => e.from_id === component || e.to_id === component)
                .map((e, i) => {
                  const out = e.from_id === component,
                    id = out ? e.to_id : e.from_id;
                  return (
                    <button
                      key={i}
                      className={button + " block w-full text-left"}
                      onClick={() => focus(id)}
                    >
                      {out ? "→" : "←"} {id} {name(id)}
                      <small className="block text-slate-400">
                        {e.from_id} · {e.relation} · {e.to_id}
                      </small>
                    </button>
                  );
                })}
              {sample.reports.map(
                (r, i) =>
                  r.rows.some((f) => f.component === component) && (
                    <button
                      key={r.id}
                      className="block text-left text-sm text-cyan-300 underline"
                      onClick={() => showReport(i)}
                    >
                      {r.title}
                    </button>
                  ),
              )}
            </aside>
          </div>
        )}
        {page === 3 && <Scenarios sample={sample} />}
        {page === 4 && <MapPanel />}
      </div>
    </main>
  );
}

function Scenarios({ sample }: { sample: Sample }) {
  const t = useT();
  const [kind, pick] = useState<ScenarioKind>("gnss_spoofing");
  const [time, seek] = useState(0),
    [playing, play] = useState(false);
  const def = SCENARIOS[kind],
    state = scenarioState(kind, time);
  const steps = scenarioSteps(
    kind,
    (id) => sample.nodes.find((n) => n.id === id)?.name ?? id,
    def.components,
  );
  const now = steps.filter((s) => s.at <= time).at(-1);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek((v) => Math.min(v + 1, def.duration)), 100);
    return () => clearInterval(timer);
  }, [playing, def.duration]);
  useEffect(() => {
    if (time >= def.duration) play(false);
  }, [time, def.duration]);
  return (
    <div className={split}>
      <div className="space-y-4">
        <select
          className={select}
          aria-label={t("Scenarios")}
          value={kind}
          onChange={(e) => {
            pick(e.target.value as ScenarioKind);
            play(false);
            seek(0);
          }}
        >
          {SCENARIO_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(SCENARIOS[k].label)}
            </option>
          ))}
        </select>
        <Scene>
          <Encounter kind={kind} t={time} playing={playing} dark />
        </Scene>
        <div className="flex items-center gap-3">
          <button
            className={button + " whitespace-nowrap"}
            onClick={() => {
              if (time >= def.duration) seek(0);
              play(!playing);
            }}
          >
            {playing ? t("Pause") : t("Play")} ×10
          </button>
          <input
            aria-label={t("Scenario time")}
            className="min-w-0 flex-1 accent-cyan-400"
            type="range"
            min={0}
            max={def.duration}
            value={time}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span className="text-sm tabular-nums">
            {fmtClock(time)} / {fmtClock(def.duration)}
          </span>
        </div>
      </div>
      <aside className={box + " space-y-4"}>
        <p className="text-xs uppercase tracking-wider text-cyan-300">
          {t("Hypothetical scenario")}
        </p>
        <h2 className="font-semibold">{t(def.headline)}</h2>
        {state.readouts.map((r) => (
          <p key={r.label} className={hint + " flex justify-between gap-3"}>
            {t(r.label)}
            <strong className={r.warn ? "text-amber-300" : "text-cyan-200"}>{t(r.value)}</strong>
          </p>
        ))}
        {steps.map((s) => (
          <button
            key={s.at + s.title}
            className={button + " block w-full text-left"}
            aria-pressed={s === now}
            onClick={() => {
              seek(s.at);
              play(false);
            }}
          >
            {fmtClock(s.at)} · {t(s.title)}
          </button>
        ))}
        {now && <p className={hint}>{t(now.detail)}</p>}
      </aside>
    </div>
  );
}

function MapPanel() {
  const t = useT();
  const [incident, set] = useState(PAST_INCIDENTS[0]!);
  return (
    <div className={split}>
      <div>
        <svg
          viewBox="0 0 1000 500"
          className="w-full rounded-xl border border-slate-700 bg-[#08243a]"
          aria-label={t("Incident map")}
        >
          <path d={WORLD_LAND_PATH} fill="#315870" stroke="#54839b" strokeWidth=".6" />
          {PAST_INCIDENTS.map((p) => (
            <circle
              key={p.id}
              cx={((p.lon + 180) / 360) * 1000}
              cy={((90 - p.lat) / 180) * 500}
              r={incident === p ? 10 : 6}
              stroke="#07111e"
              strokeWidth="2"
              fill={incident === p ? "#fbbf24" : "#67e8f9"}
              className="cursor-pointer"
              onClick={() => set(p)}
            >
              <title>{p.title}</title>
            </circle>
          ))}
        </svg>
        <p className={hint + " mt-3"}>{t("Historical incidents · approximate locations")}</p>
      </div>
      <aside className={box + " space-y-4"}>
        <select
          className={select}
          aria-label={t("Historical incidents")}
          value={incident.id}
          onChange={(e) => set(PAST_INCIDENTS.find((p) => p.id === e.target.value)!)}
        >
          {PAST_INCIDENTS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <p className="text-sm text-cyan-300">
          {incident.place} · {incident.date}
        </p>
        <h2 className="text-xl font-semibold">{incident.title}</h2>
        <p className={hint}>{incident.summary}</p>
        <a
          target="_blank"
          rel="noreferrer"
          className="text-sm text-cyan-300 underline"
          href={incident.source.url}
        >
          {incident.source.name} ↗
        </a>
      </aside>
    </div>
  );
}
