import { useIsPhone } from "@/lib/useIsPhone";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { fetchComponents, fetchReportsLite } from "@/lib/data";
import { fetchNow } from "@/lib/feed.functions";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Bell, Search, X as XIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWatch } from "@/components/Watch";
import { arrival } from "@/lib/watch";
import { useAlerts } from "@/lib/useAlerts";
import { useQuery } from "@tanstack/react-query";
import { fetchScheduleHealth } from "@/lib/feedData";
import { useRole } from "@/lib/useRole";
import { useT } from "@/lib/i18n";

type Cmd = { id: string; label: string; hint: string; run: () => void };
const fuzzy = (q: string, s: string) => { q = q.toLowerCase(); s = s.toLowerCase(); if (s.includes(q)) return 2; let i = 0; for (const c of s) if (c === q[i]) i++; return i === q.length ? 1 : 0; };
const RECENT_KEY = "palette-recent";

/** Global search + command palette (Ctrl/Cmd+K): search submits to the Feed; commands navigate or run actions. */
export function GlobalSearch() {
  const navigate = useNavigate();
  const tr = useT();
  const loc = useRouterState({ select: (s) => s.location });
  const urlQ = loc.pathname === "/feed" ? ((loc.search as { q?: string }).q ?? "") : "";
  const [q, setQ] = useState(urlQ);
  const [open, setOpen] = useState(false), [idx, setIdx] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const [isMac, setIsMac] = useState(false);
  const phone = useIsPhone();
  useEffect(() => { setIsMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)); }, []);
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const reps = useQuery({ queryKey: ["reports"], queryFn: fetchReportsLite, enabled: open });
  const doFetch = useServerFn(fetchNow);
  const { isOwner } = useRole();
  useEffect(() => setQ(urlQ), [urlQ]);
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")); } catch { /* ignore */ } }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); ref.current?.select(); setOpen(true); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  const search = (text: string) => {
    const prev = loc.pathname === "/feed" ? (loc.search as Record<string, unknown>) : {};
    const f = typeof prev["f"] === "string" ? prev["f"] : undefined;
    navigate({ to: "/feed", search: text.trim() ? { f, q: text.trim(), scope: typeof prev["scope"] === "string" ? prev["scope"] : undefined } : { f } });
  };
  const go = (to: string) => () => navigate({ to });
  const all: Cmd[] = useMemo(() => {
    const c: Cmd[] = [
      { id: "nav:/", label: "Open Dashboard", hint: "Go", run: go("/") }, { id: "nav:/feed", label: "Open Feed", hint: "Go", run: go("/feed") },
      { id: "nav:/gaps", label: "Model comparison", hint: "Go", run: go("/gaps") }, { id: "nav:/priorities", label: "Open Priorities", hint: "Go", run: go("/priorities") },
      { id: "nav:/coverage", label: "Open Coverage", hint: "Go", run: go("/coverage") }, { id: "nav:/architecture", label: "Open Architecture (3D ship)", hint: "Go", run: go("/architecture") },
      { id: "nav:/reports", label: "Open Reports", hint: "Go", run: go("/reports") },
      ...(isOwner ? [{ id: "act:fetch", label: "Fetch now", hint: "Action", run: () => { toast.promise(doFetch(), { loading: "Fetching sources…", success: "Fetch finished", error: (e: Error) => e.message }); } }] : []),
      { id: "act:theme", label: "Toggle theme", hint: "Action", run: () => { const d = !document.documentElement.classList.contains("dark"); document.documentElement.classList.toggle("dark", d); try { localStorage.setItem("theme", d ? "dark" : "light"); } catch { /* ignore */ } } },
      ...(isOwner ? [
      { id: "nav:/sources", label: "Open Sources", hint: "Go", run: go("/sources") },
      { id: "act:url", label: "New report from URL", hint: "Action", run: () => window.dispatchEvent(new Event("open-add-from-url")) },
      { id: "nav:/reports/new", label: "New report", hint: "Action", run: go("/reports/new") },
      ] : []),
    ];
    for (const k of comps.data ?? []) {
      c.push({ id: `comp:${k.id}`, label: `Open component ${k.id} ${k.short_name || k.name}`, hint: k.name, run: () => navigate({ to: "/component/$id", params: { id: k.id } }) });
      c.push({ id: `feed:${k.id}`, label: `Go to ${k.short_name || k.name} feed (${k.id})`, hint: "Feed", run: () => navigate({ to: "/feed", search: { component: k.id } }) });
    }
    for (const r of reps.data ?? []) c.push({ id: `ship:${r.id}`, label: `Show ${r.title.slice(0, 70)} on ship`, hint: "3D ship", run: () => navigate({ to: "/architecture", search: { item: r.id } }) });
    return c;
  }, [comps.data, reps.data, isOwner]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = q.trim();
  const techMatch = /^(T\d{4}(\.\d{3})?|AML\.T\d{4}(\.\d{3})?|TID-\d{3})$/i.exec(t);
  const results: Cmd[] = [
    ...(t ? [{ id: "search", label: `Search intel for “${t}”`, hint: "Enter", run: () => search(t) }] : []),
    ...(techMatch ? [{ id: `tech:${t.toUpperCase()}`, label: `Open technique ${t.toUpperCase()}`, hint: "Technique", run: () => navigate({ to: "/technique/$id", params: { id: t.toUpperCase().replace(/^AML\.T/, "AML.T") } }) }] : []),
    ...(t ? all.map((c) => ({ c, s: fuzzy(t, c.label) })).filter((x) => x.s).sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.c)
      : recent.map((id) => all.find((c) => c.id === id)).filter((c): c is Cmd => !!c).concat(all.filter((c) => !recent.includes(c.id)).slice(0, 8)).slice(0, 10)),
  ];
  const exec = (c: Cmd) => {
    if (c.id !== "search") { const r = [c.id, ...recent.filter((x) => x !== c.id)].slice(0, 6); setRecent(r); try { localStorage.setItem(RECENT_KEY, JSON.stringify(r)); } catch { /* ignore */ } if (!c.id.startsWith("search")) setQ(""); }
    c.run(); setOpen(false); ref.current?.blur();
  };
  return (
    <form className="group relative mx-auto w-full min-w-0 max-w-[560px]" role="search" onSubmit={(e) => { e.preventDefault(); const c = results[idx]; if (c) exec(c); else { search(q); ref.current?.blur(); } }}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground ease-ui group-focus-within:text-primary" />
      <input id="global-search" ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "Escape") { setOpen(false); ref.current?.blur(); } else if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(results.length - 1, i + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); } }}
        role="combobox" aria-expanded={open} aria-controls="palette-list" aria-activedescendant={open && results[idx] ? `pal-${idx}` : undefined}
        placeholder={phone ? tr("Search") : tr("Search news, techniques, CVEs, components…")} title={tr('Tips: "exact phrase", component:1.3.4, T0856, or a command such as Fetch now')}
        aria-label={tr("Search intel or run a command")} className="h-9 w-full rounded-lg border border-border/70 bg-muted/40 pl-9 pr-3 text-[13.5px] sm:pr-20 outline-none ease-ui placeholder:text-muted-foreground/75 hover:border-border hover:bg-muted/60 focus:border-primary/50 focus:bg-card focus:ring-[3px] focus:ring-primary/15" />
      <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 sm:flex items-center gap-0.5 ease-ui group-focus-within:opacity-0">
        <kbd className="grid h-5 min-w-5 place-items-center rounded border border-border/80 bg-card px-1 font-sans text-[10.5px] font-medium text-muted-foreground shadow-[0_1px_0_var(--color-border)]">{isMac ? "⌘" : "Ctrl"}</kbd>
        <kbd className="grid h-5 min-w-5 place-items-center rounded border border-border/80 bg-card px-1 font-sans text-[10.5px] font-medium text-muted-foreground shadow-[0_1px_0_var(--color-border)]">K</kbd>
      </span>
      {open && results.length > 0 && (
        <ul id="palette-list" role="listbox" className="absolute left-0 right-0 top-11 z-50 max-h-96 overflow-auto rounded-xl border bg-popover p-1.5 text-sm shadow-xl">
          {!t && <li className="px-2 py-1 text-[11.5px] text-muted-foreground">{recent.length ? tr("Recent and suggested") : tr("Suggested")}</li>}
          {results.map((c, i) => (
            <li key={c.id} id={`pal-${i}`} role="option" aria-selected={i === idx} onMouseDown={(e) => { e.preventDefault(); exec(c); }} onMouseEnter={() => setIdx(i)}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 ${i === idx ? "bg-muted" : ""}`}>
              <span className="min-w-0 flex-1 truncate">{tr(c.label)}</span><span className="shrink-0 text-[10px] text-muted-foreground">{tr(c.hint)}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

const DISMISS_KEY = "dismissed-alerts";
function useDismissed() {
  const [d, setD] = useState<string[]>([]);
  useEffect(() => { try { setD(JSON.parse(localStorage.getItem(DISMISS_KEY) ?? "[]")); } catch { /* ignore */ } }, []);
  const dismiss = (k: string) => setD((x) => { const n = [...new Set([...x, k])].slice(-300); try { localStorage.setItem(DISMISS_KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  return [new Set(d), dismiss] as const;
}

/** Bell: grouped, dismissible notifications; count = unread actionable items only. */
export function NotificationBell() {
  const { notifications, markSeen } = useAlerts();
  const {important,previous}=useWatch();
  const { isOwner } = useRole();
  const sched = useQuery({ enabled: isOwner, queryKey: ["schedule_health"], queryFn: fetchScheduleHealth, refetchInterval: 5 * 60_000 });
  const [dismissed, dismiss] = useDismissed();
  const tr = useT();
  const problems = isOwner ? [...(sched.data?.stale ? ["No recent scheduled ingestion run has succeeded"] : []), ...(sched.data?.problems ?? [])].filter((p) => !dismissed.has(p)) : [];
  const items = notifications.filter((x) => !dismissed.has(x.key + x.itemId));
  const groups = new Map<string, typeof items>();
  for (const x of items) groups.set(x.label, [...(groups.get(x.label) ?? []), x]);
  const match=important.filter(c=>arrival(c)>(previous||Date.now()-86400e3)&& !dismissed.has("watch:"+c.item.id)&&!items.some(n=>n.itemId===c.item.id));
  const n = items.length + problems.length+match.length;
  const X = ({ k }: { k: string }) => <button aria-label={tr("Close")} title={tr("Close")} onClick={() => dismiss(k)} className="ml-auto shrink-0 rounded p-0.5 text-muted-foreground ease-ui hover:bg-muted hover:text-foreground"><XIcon className="h-3.5 w-3.5" /></button>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button aria-label={n ? tr("Notifications ({n} unread)", { n }) : tr("Notifications")} title={tr("Notifications")} className="relative grid h-9 w-9 place-items-center rounded-lg text-muted-foreground ease-ui hover:bg-muted hover:text-foreground">
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
          {n > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9.5px] font-semibold tabular-nums text-primary-foreground ring-2 ring-background">{n > 9 ? "9+" : n}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,92vw)] p-0 text-xs">
        <div className="flex items-center border-b px-3 py-2 font-medium">{tr("Notifications")}{n > 0 && <button className="ml-auto text-[11px] font-normal text-primary hover:underline" onClick={() => { match.forEach(c=>dismiss("watch:"+c.item.id)); if(items.length)void markSeen(); }}>{tr("Mark all read")}</button>}</div>
        <div className="max-h-[28rem] overflow-auto">
          {match.length>0&&<div className="border-b p-3"><strong>{tr("My watchlist")}</strong>{match.map(c=><div key={c.item.id} className="flex items-start gap-2 py-2"><Link to="/news/$id" params={{id:c.item.id}}>{c.item.title}</Link><X k={"watch:"+c.item.id}/></div>)}</div>}
          {problems.length > 0 && <div className="border-b">
            <div className="px-3 pt-2 text-[11px] font-medium text-muted-foreground">{tr("Pipeline")}</div>
            {problems.map((p) => <div key={p} className="flex items-start gap-2 px-3 py-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" /><Link to="/sources" className="hover:underline">{tr(p)}</Link><X k={p} /></div>)}
          </div>}
          {n === 0 ? <p className="p-3 text-muted-foreground">{tr("You're all caught up. Turn on “Alerts” on any feed to be notified about new attack paths, KEV CVEs or high relevance.")}</p> :
            [...groups.entries()].map(([label, xs]) => (
              <div key={label} className="border-b last:border-0">
                <div className="px-3 pt-2 text-[11px] font-medium text-muted-foreground">{tr(label)} · {xs.length}</div>
                <ul>{xs.slice(0, 8).map((x) => (
                  <li key={x.key + x.itemId} className="flex items-start gap-2 px-3 py-2">
                    <div className="min-w-0">
                      {x.reportId ? <Link to="/reports/$id" params={{ id: x.reportId }} className="line-clamp-2 font-medium hover:underline">{x.title}</Link> : <a href={x.url} target="_blank" rel="noreferrer" className="line-clamp-2 font-medium hover:underline">{x.title}</a>}
                      <div className="text-[11px] text-muted-foreground">{x.reasons.join(" · ")}</div>
                    </div>
                    <X k={x.key + x.itemId} />
                  </li>
                ))}</ul>
              </div>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
