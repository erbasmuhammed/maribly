import { PageSymbol } from "./WorkspaceDesign";
import { reviewerKey, leaveReview } from "@/lib/reviewSession";
import { accessMode, preview, previewRequested, subscribeAccess } from "@/lib/accessMode";
import { Link, useRouterState } from "@tanstack/react-router";
import { useSyncExternalStore, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis, Info, Mail, ChartNoAxesCombined, Star, Anchor, CalendarDays, MapPinned, Bookmark, ClipboardCheck, Newspaper, ShieldAlert, Siren, TrendingUp, UserRound, Clapperboard, Languages, Home, Database, FilePlus2, LayoutDashboard, Menu, Moon, SearchCheck, Sun, X, Rss, LogOut, Ship, Settings, Pin, PinOff, Crosshair, Grid3x3, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useFeedFreshness } from "@/lib/useFeedFreshness";
import { useServerFn } from "@tanstack/react-start";
import { myRole } from "@/lib/users.functions";
import { supabase } from "@/integrations/supabase/client";
import { AddMenu } from "@/components/AddMenu";
import { GlobalSearch, NotificationBell } from "@/components/feed/TopBarTools";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WorkspaceHelp } from "@/components/WorkspaceHelp";
import { MariblyMark, MariblyWordmark, SeaWaves } from "@/components/Brand";
import { WatchProvider } from "@/components/Watch";
import { LANGS, useI18n } from "@/lib/i18n";

const GROUPS = [
  { label: "Main", items: [
    { to: "/", label: "Home", icon: Home, owner: false },
    { to: "/feed", label: "News", icon: Rss, owner: false },
    { to: "/incidents", label: "Incidents", icon: Siren, owner: false },
    { to: "/architecture", label: "Ship", icon: Ship, owner: false },
    { to: "/scenarios", label: "Scenario library", hint: "Explore hypothetical attack mechanisms", icon: Clapperboard, owner: false },
  ] },
  { label: "Analysis", items: [
    { to: "/priorities", label: "Priorities", hint: "Which parts to check first", icon: Crosshair, owner: false },
    { to: "/gaps", label: "Model comparison", hint: "Attacks in the news the reference model does not expect yet", icon: SearchCheck, owner: false },
    { to: "/coverage", label: "Coverage", hint: "News vs. the reference model, per technique", icon: Grid3x3, owner: false },
    { to: "/trends", label: "Trends", hint: "What is rising in the news", icon: TrendingUp, owner: false },
    { to: "/actors", label: "Threat actors", hint: "Groups and malware in the news", icon: UserRound, owner: false },
    { to: "/vulnerabilities", label: "Vulnerabilities", hint: "CVEs, known exploited, EPSS", icon: ShieldAlert, owner: false },
    { to: "/compliance", label: "Compliance", hint: "IEC 62443 / IACS E26–E27 areas", icon: ClipboardCheck, owner: false },
    { to: "/kb", label: "Knowledge base", hint: "MITRE catalogs used for checks", icon: Database, owner: false },
  ] },
  { label: "Workspace", items: [
    { to: "/weekly", label: "This week at sea", icon: CalendarDays, owner: false },
    { to: "/boards", label: "Boards", hint: "Your collections of news", icon: Bookmark, owner: false },
    { to: "/settings", label: "Settings", icon: Settings, owner: false },
  ] },
  { label: "More", items: [
    { to: "/overview", label: "Overview", icon: LayoutDashboard, owner: false },
    { to: "/map", label: "Incident map", icon: MapPinned, owner: false },
    { to: "/vessel", label: "My ship", hint: "Equipment fitted on your vessel", icon: Anchor, owner: false },
    { to: "/briefs", label: "Brief", icon: Newspaper, owner: false },
  ] },
] as const;
const pairs = [["/", "/overview"], ["/incidents","/map"], ["/architecture","/vessel"], ["/weekly","/briefs"]] as const;
const pages = GROUPS.flatMap(g => [...g.items]);
type Page = (typeof pages)[number];
const labelFor = (p: Page) => p.to === "/scenarios" ? "Scenarios" : p.to === "/weekly" ? "Weekly highlights" : p.to === "/briefs" ? "All analysed reports" : p.label;

const railItem = "rail-item group relative mx-2 flex h-10 items-center gap-4 rounded-lg px-3 text-sidebar-foreground/90 hover:text-sidebar-accent-foreground";

export function AppShell({ children }: { children: ReactNode }) {
  // Resolved location: during a pending navigation the old page is still on screen, so keying/remounting on the
  // pending path would remount it (and an auth page that navigates on mount would loop).
  const path = useRouterState({ select: (s) => (s.resolvedLocation ?? s.location).pathname });
  // The page is keyed on the path of the matches being rendered, which change in the same render as <Outlet />.
  // Keying on `path` (resolvedLocation updates one render later) mounted every page twice per navigation.
  const pageKey = useRouterState({ select: (s) => s.matches[s.matches.length - 1]?.pathname ?? "" });
  const getRole = useServerFn(myRole);
  const reviewPage = path.replace(/\/$/, "") === "/review" || pageKey.replace(/\/$/, "") === "/review";
  const access=useSyncExternalStore(subscribeAccess, accessMode, ()=>"pending" as const);
  // Let the route seed identity and permissions before starting dependent queries.
  const verified = access !== "pending";
  // Use the same pending shell on the server and during hydration. Read tab-only
  // flags once Workspace has resolved the access mode for this navigation.
  const reviewing = verified && Boolean(reviewerKey());
  const role = useQuery({ queryKey: ["my-role"], queryFn: () => getRole(), enabled: verified && !reviewPage && !reviewing });
  const previewing=verified && (access==="preview" || previewRequested());
  const isOwner = access === "owner" && !reviewing && !previewing && role.data?.role==="owner";
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const [moreOpen,setMoreOpen]=useState(false);
  const [phone,setPhone]=useState(false);
  const [pins,setPins]=useState<string[]>([]);
  const profile=useQuery({queryKey:["me"],queryFn:async()=>(await supabase.auth.getUser()).data.user,staleTime:300000,enabled:verified && !reviewPage && !reviewing});
  const pinKey=profile.data?.id ? "maribly:shortcuts:"+profile.data.id : "";
  useEffect(()=>{
    try {const saved:unknown=JSON.parse((pinKey && localStorage.getItem(pinKey))||"[]");setPins(Array.isArray(saved)?saved.filter(p=>pages.some(n=>n.to===p)).slice(0,4):[]);}
    catch {setPins([]);}
  },[pinKey]);
  const pinPage=(to:string)=>{
    const next=pins.includes(to)?pins.filter(p=>p!==to):[to,...pins].slice(0,4);
    setPins(next);try{if(pinKey)localStorage.setItem(pinKey,JSON.stringify(next));}catch{/* session only */}
  };
  const more=useRef<HTMLButtonElement>(null);
  const rail=useRef<HTMLElement>(null);
  const pair=pairs.find(pair=>pair.some(p=>p===pageKey));
  const active=pages.find(n=>n.to===pageKey);
  const extra=GROUPS[3].items.some(n=>n.to===pageKey);
  const research=GROUPS[1].items.some(n=>n.to===path);
  useEffect(()=>{
    const mq=window.matchMedia("(max-width: 767px)");
    const update=()=>{setPhone(mq.matches);if(!mq.matches)setOpen(false);};
    update();mq.addEventListener("change",update);return ()=>mq.removeEventListener("change",update);
  },[]);
  useEffect(()=>{
    if(!open)return;
    const before=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const trigger=more.current;
    const menu=rail.current;
    menu?.querySelector<HTMLElement>("button")?.focus();
    menu?.querySelector('[data-status="active"]')?.scrollIntoView({block:"nearest"});
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){e.preventDefault();setOpen(false);}
      if(e.key!=="Tab"||!menu)return;
      const list=[...menu.querySelectorAll<HTMLElement>("a,button:not(:disabled)")].filter(n=>n.getClientRects().length);
      const edge=e.shiftKey?list[0]:list.at(-1);
      if(document.activeElement===edge){e.preventDefault();(e.shiftKey?list.at(-1):list[0])?.focus();}
    };
    document.addEventListener("keydown",key);
    return ()=>{document.body.style.overflow=before;document.removeEventListener("keydown",key);trigger?.focus({preventScroll:true});};
  },[open]);
  const [justNavigated,setJustNavigated] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); try { setPinned(localStorage.getItem("rail-pinned") === "true"); } catch { /* storage unavailable */ } }, []);
  useEffect(() => {setOpen(false);setExpanded(research);setMoreOpen(extra);}, [path,research,extra]);
  // One highlight glides to the active page instead of each item switching its own background.
  const navRef = useRef<HTMLElement>(null);
  const started=useRef<{at:number;path:string}|null>(null);
  useLayoutEffect(()=>{
    const request=started.current;
    if(!request||request.path!==pageKey)return;
    started.current=null;
    const frame=requestAnimationFrame(()=>{
      try{performance.measure("maribly:navigation",{start:request.at,end:performance.now()});}catch{/* optional */}
    });
    return ()=>cancelAnimationFrame(frame);
  },[pageKey]);
  const [mark, setMark] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const place = () => {
      const a = nav.querySelector<HTMLElement>('a[data-status="active"]');
      setMark(a ? { top: a.offsetTop, height: a.offsetHeight } : null);
    };
    place();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(nav);
    // Links mark themselves active from the router location, which can change a render before `path`.
    const mo = new MutationObserver(place);
    mo.observe(nav, { subtree: true, attributes: true, attributeFilter: ["data-status"], childList: true });
    return () => { ro?.disconnect(); mo.disconnect(); };
  }, [path, isOwner, t, expanded, moreOpen, phone, pins, verified]);
  const standalone = ["/auth","/reset-password","/about","/contact","/reader","/review"].includes(pageKey.replace(/\/$/,""));
  // Refetch feed data when an ingestion run starts or finishes, instead of polling it on a timer.
  useFeedFreshness(!standalone && isOwner);
  const navLabel = GROUPS.flatMap((g) => [...g.items]).find((n) => n.to === path)?.label;
  const title = path === "/" ? t("Welcome") : navLabel ? t(active?labelFor(active):navLabel)
    : path.startsWith("/news/") ? t("News") : path === "/reports/new" ? t("New report") : path === "/evaluation" ? t("Evaluation") : path.startsWith("/component/") ? t("Component {id}", { id: path.split("/")[2] ?? "" }) : path.startsWith("/technique/") ? t("Technique {id}", { id: decodeURIComponent(path.split("/")[2] ?? "") }) : t("Report analysis");
  const crumb = t(GROUPS.find((g) => g.items.some((n) => n.to === path))?.label ?? (path === "/reports/new" || path === "/evaluation" ? "Workspace" : path.startsWith("/news/") || path.startsWith("/reports") ? "Read" : "Research"));
  if (standalone) return <>{children}</>;
  const togglePin = () => { setPinned(!pinned); try { localStorage.setItem("rail-pinned", String(!pinned)); } catch { /* storage unavailable */ } };
  const toggleTheme = () => {
    // Colours cross-fade for a moment instead of snapping; the class is removed again right after.
    const root = document.documentElement;
    root.classList.add("theme-fade");
    window.setTimeout(() => root.classList.remove("theme-fade"), 360);
    setDark(!dark); root.classList.toggle("dark", !dark); try { localStorage.setItem("theme", !dark ? "dark" : "light"); } catch { /* storage unavailable */ }
  };

  return (
    <WorkspaceWatch active={verified}><TooltipProvider delayDuration={200}>
      <div className="flex min-h-[calc(var(--vh)*100)]">
        <a href="#main-content" className="sr-only z-[100] rounded-lg bg-card p-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">{t("Skip to content")}</a>
        {open && <Button tabIndex={-1} aria-label={t("Close menu")} className="fixed inset-0 z-30 h-full w-full rounded-none bg-foreground/30 backdrop-blur-[2px] md:hidden" onClick={() => setOpen(false)} />}
        <aside ref={rail} inert={phone&&!open} onPointerLeave={()=>setJustNavigated(false)} data-dismissed={justNavigated} data-pinned={pinned} className={cn("app-rail fixed inset-y-0 left-0 z-40 flex flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
          <div className="pointer-events-none absolute inset-0 opacity-30"><SeaWaves /></div>
          <div className="relative flex h-16 shrink-0 items-center px-4"><Link to="/" className="flex min-w-0 items-center gap-3 text-sidebar-accent-foreground" title={t("Maribly home")}>
            <span className="shrink-0"><MariblyMark /></span>
            <MariblyWordmark className="rail-label whitespace-nowrap" /></Link>
            <Button variant="ghost" size="icon" className="ml-auto text-sidebar-foreground hover:bg-sidebar-accent md:hidden" aria-label={t("Close menu")} onClick={(e) => { e.preventDefault(); setOpen(false); }}><X /></Button>
          </div>
          <nav ref={navRef} className="relative flex-1 space-y-2 overflow-y-auto overflow-x-hidden py-3" aria-label={t("Main")}>
            <span aria-hidden className="rail-mark" style={mark ? { transform: `translateY(${mark.top}px)`, height: mark.height, opacity: 1 } : { opacity: 0 }} />
            {[...GROUPS,{label:"Pinned",items:pins.flatMap(to=>pages.filter(n=>n.to===to&&!GROUPS[0].items.some(p=>p.to===to)))}].map((g,gi)=>(
              g.items.length>0&&<div key={g.label} data-group={g.label}>
                {gi===1 ? <button type="button" className={cn(railItem,"w-[calc(100%-1rem)]",research&&"text-sidebar-primary")} title={t("Analysis")} onClick={()=>{setJustNavigated(false);setExpanded(!expanded);}} aria-expanded={expanded}>
                  <ChartNoAxesCombined size={18} className="shrink-0"/><span className="rail-label text-[13px]">{t("Analysis")}</span><ChevronRight className={cn("rail-label ml-auto size-4 transition-transform",expanded&&"rotate-90")}/>
                </button> : gi===3&&!phone ? <button type="button" className={cn(railItem,"w-[calc(100%-1rem)]",extra&&"text-sidebar-primary")} title={t("More pages")} aria-expanded={moreOpen} onClick={()=>{setJustNavigated(false);setMoreOpen(!moreOpen);}}>
                  <Ellipsis size={18} className="shrink-0"/><span className="rail-label text-[13px]">{t("More pages")}</span><ChevronRight className={cn("rail-label ml-auto size-4 transition-transform",moreOpen&&"rotate-90")}/>
                </button> : gi!==0&&<div className="rail-label h-6 px-5 pt-1 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/65">{t(g.label)}</div>}
                {(gi!==1||expanded)&&(gi!==3||phone||moreOpen)&&g.items.filter(n=>n.to!=="/gaps" && (n.to!=="/settings"||verified&&!reviewing)).map((n:Page)=>(
                  <Link key={n.to} to={n.to} onClick={(event)=>{if(!event.ctrlKey&&!event.metaKey&&pageKey!==n.to)started.current={at:performance.now(),path:n.to};if(event.detail>0&&!pinned)setJustNavigated(true);setOpen(false);}}
                    title={"hint" in n ? t(labelFor(n))+" · "+t(n.hint) : t(labelFor(n))}
                    activeOptions={{ exact:true,includeSearch:false }} className={cn(railItem,gi===1&&"text-sidebar-foreground/80",!moreOpen&&!phone&&g.label!=="Pinned"&&pair&&pair[0]===n.to&&pair[1]===pageKey&&"bg-sidebar-accent text-sidebar-primary")}
                    activeProps={{ className:"!text-sidebar-accent-foreground [&_svg]:text-sidebar-primary" }}>
                    <n.icon className="size-[18px] shrink-0" strokeWidth={1.75}/>
                    <span className="rail-label truncate text-[13px]">{t(labelFor(n))}</span>
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="relative space-y-1 border-t border-sidebar-border/60 py-2">
            <Link to="/about" className={railItem} title={t("About")}><Info size={18} className="shrink-0"/><span className="rail-label text-[13px]">{t("About")}</span></Link>
            <Link to="/contact" className={railItem} title={t("Contact")}><Mail size={18} className="shrink-0"/><span className="rail-label text-[13px]">{t("Contact")}</span></Link>
            {isOwner && <><Link to="/reports/new" title={t("New report")} className={railItem}><FilePlus2 className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} /><span className="rail-label whitespace-nowrap text-[13px]">{t("New report")}</span></Link></>}
            <button type="button" title={pinned ? t("Unpin navigation") : t("Keep navigation open")} aria-pressed={pinned} onClick={togglePin} className={cn(railItem, "hidden w-[calc(100%-1rem)] bg-primary/10 text-primary md:flex")}>
              {pinned ? <PinOff className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} /> : <Pin className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />}
              <span className="rail-label whitespace-nowrap text-[13px]">{pinned ? t("Unpin navigation") : t("Keep navigation open")}</span>
            </button>
          </div>
        </aside>
        <div inert={open} className="rail-content flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-pinned={pinned}>
          <header className="sticky top-0 z-20 grid h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 bg-background/80 px-4 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] md:gap-4 md:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)_auto] xl:grid-cols-[minmax(0,1fr)_minmax(0,480px)_auto]">
            <div className="flex min-w-0 items-center gap-2">
              <Link to="/" aria-label={t("Home")} className="md:hidden"><MariblyMark className="h-7 w-7" /></Link>
              <nav aria-label={t("Breadcrumb")} className="hidden min-w-0 items-center gap-1.5 text-[13.5px] sm:flex">
                <span className="hidden shrink-0 text-muted-foreground lg:inline">{crumb}</span><ChevronRight aria-hidden className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground/50 lg:block" />
                <h1 className="truncate font-semibold tracking-[-0.01em]" title={title}>{title}</h1>
              </nav>
              {active&&pinKey&&!GROUPS[0].items.some(p=>p.to===pageKey)&&<button type="button" title={t("Pin page")} aria-label={t("Pin page")} aria-pressed={pins.includes(pageKey)} onClick={()=>pinPage(pageKey)} className="hidden p-1 text-muted-foreground aria-pressed:text-primary md:block"><Star className="size-4" fill={pins.includes(pageKey)?"currentColor":"none"}/></button>}
            </div>
            {verified && <GlobalSearch />}
            <div className="flex shrink-0 items-center justify-end gap-1 [&_button:not([data-account])]:text-muted-foreground [&_button:not([data-account]):hover]:text-foreground [&_button_svg]:size-[18px]">
              <span className="hidden items-center gap-1 sm:flex">{isOwner && <AddMenu />}<WorkspaceHelp /></span>{verified && <NotificationBell />}
              <span aria-hidden className="mx-1 h-5 w-px bg-border" />
              {reviewing ? <button className="text-sm font-medium hover:underline" onClick={leaveReview}>{t("Exit review")}</button> : verified && <AccountMenu dark={dark} onToggleTheme={toggleTheme} role={isOwner?"owner":previewing?"viewer":role.data?.role} previewing={previewing} />}
            </div>
          </header>
          <main tabIndex={-1} id="main-content" key={pageKey} data-desk={pageKey==="/feed"?undefined:active?.to??(pageKey==="/reports/new"?pageKey:undefined)} data-section={research?"analysis":undefined} className="page-enter min-w-0 flex-1 px-4 py-5 md:px-6 lg:px-8 lg:py-7">
            {verified && ["/priorities","/gaps","/coverage","/trends","/actors","/vulnerabilities","/compliance","/overview","/weekly","/briefs","/kb"].includes(pageKey) &&
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="rounded-full border bg-card px-2.5 py-1 font-medium">{isOwner?t("Owner workspace"):t("Read-only · shared reports")}</span>
                {pageKey==="/weekly"?t("Selected maritime and port news. Unverified claims are excluded."):
                  pageKey==="/briefs"?t("All analysed maritime reports, including unverified claims."):
                  pageKey==="/coverage"?t("The selector counts reports in this analysis, while News groups stories."):
                  pageKey==="/kb"?t("Reference catalogues"):t("Counts reflect the reports available in this view and the selected filters.")}
              </div>}
            {previewing&&<button type="button" className="mb-4 rounded-lg border px-3 py-2 text-sm text-primary hover:bg-muted" onClick={()=>preview(false)}>{t("Exit guest preview")}</button>}
            {pair&&<nav aria-label={t("Related pages")} className="desk-pair">
              {pair.map(to=>{
                const link=pages.find(p=>p.to===to)!;
                return <Link key={to} to={to} activeOptions={{exact:true,includeSearch:false}} activeProps={{"aria-current":"page"}}>
                  <link.icon aria-hidden size={16}/>{t(labelFor(link))}
                </Link>;
              })}
            </nav>}
            <PageSymbol.Provider value={active?.icon??(pageKey==="/reports/new"?FilePlus2:null)}>{children}</PageSymbol.Provider>
          </main>
        </div>
        
        <nav inert={open} className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t bg-background/90 backdrop-blur-md md:hidden" aria-label={t("Quick")}>
          {GROUPS[0].items.filter((n) => ["/", "/feed", "/architecture","/scenarios"].includes(n.to)).map((n) => <Link key={n.to} to={n.to} title={t(n.label)} activeOptions={{ exact: true, includeSearch: false }} className="flex flex-col items-center gap-1 text-[11px] text-muted-foreground" activeProps={{ className: "!text-primary" }}><n.icon className="h-5 w-5" strokeWidth={1.75} />{t(labelFor(n))}</Link>)}
          <button ref={more} type="button" aria-expanded={open} aria-label={t("More pages")} onClick={() => setOpen(true)} className="flex flex-col items-center gap-1 text-[11px] text-muted-foreground"><Menu className="h-5 w-5" strokeWidth={1.75} />{t("More")}</button>
        </nav>
      </div>
    </TooltipProvider></WorkspaceWatch>
  );
}

/** Keep the watchlist and its feed queries inactive until access is verified. */
function WorkspaceWatch({ active, children }: { active: boolean; children: ReactNode }) {
  return active ? <WatchProvider>{children}</WatchProvider> : <>{children}</>;
}

/** Signed-in user: initials avatar with theme switch and sign-out. */
function AccountMenu({ dark, onToggleTheme, role, previewing }: { previewing: boolean; dark: boolean; onToggleTheme: () => void; role: string | undefined }) {
  const { t, lang, setLang } = useI18n();
  const me = useQuery({ queryKey: ["me"], queryFn: async () => (await supabase.auth.getUser()).data.user, staleTime: 5 * 60_000 });
  const email = me.data?.email ?? "";
  const initials = (email.split("@")[0] ?? "").split(/[._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button data-account aria-label={t("Account")} title={email || t("Account")} className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-primary/80 to-teal/80 text-[11.5px] font-semibold text-primary-foreground ring-2 ring-background ease-ui hover:ring-primary/30 focus-visible:outline-none focus-visible:ring-primary/50">
          {initials}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-[13px] font-medium">{email || t("Signed in")}</div>
          {role && <div className="text-[11.5px] capitalize text-muted-foreground">{t(role)}</div>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={(e) => { e.preventDefault(); onToggleTheme(); }}>{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{dark ? t("Light theme") : t("Dark theme")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="flex items-center gap-2 text-[11.5px] font-normal text-muted-foreground"><Languages className="h-3.5 w-3.5" />{t("Language")}</DropdownMenuLabel>
        <div role="radiogroup" aria-label={t("Language")} className="grid grid-cols-3 gap-1 px-2 pb-1.5">
          {LANGS.map((l) => <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} title={l.label} onClick={() => setLang(l.code)}
            className={cn("rounded-md border px-2 py-1 text-[12px] ease-ui", lang === l.code ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted")}>{l.label}</button>)}
        </div>
        {previewing && <DropdownMenuItem onSelect={()=>preview(false)}>{t("Exit guest preview")}</DropdownMenuItem>}
        {role==="owner" && <DropdownMenuItem onSelect={()=>preview(true)}>{t("Preview as guest")}</DropdownMenuItem>}
        <DropdownMenuItem asChild><Link to="/settings"><Settings className="h-4 w-4" />{t("Settings")}</Link></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => supabase.auth.signOut({ scope: "local" })}><LogOut className="h-4 w-4" />{t("Sign out")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
