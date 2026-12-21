import { canExport } from "@/lib/accessMode";
import { useEffect, useMemo, useState } from "react";
import { Bookmark, ChevronRight, GraduationCap, Eye, EyeOff, Inbox, PanelLeftClose, PanelLeftOpen, Plus, RotateCcw, Search, Sparkles, Star, Sun, Trash2, X } from "lucide-react";
import { Grip, SortableList, type Handle } from "@/components/Sortable";
import { applyOrder, mergeVisible, useOrder, useOrderGroup } from "@/lib/useOrder";
import { cn } from "@/lib/utils";
import type { TreeNode } from "@/lib/feedViews";
import type { AiFeed, BoardRow } from "@/lib/feedStore";

type Props = {
  active: string; onSelect: (key: string) => void; counts: Record<string, number>; tree: TreeNode[];
  aiFeeds: AiFeed[]; boards: BoardRow[]; onNewFeed: () => void; onEditFeed: (f: AiFeed) => void; onNewBoard: () => void; onDeleteBoard: (b: BoardRow) => void;
  collapsed: boolean; onToggle: () => void; drawer?: boolean;
};

/** One accent per architecture layer, shared with the layer badges. */
export const LAYER_TONE: Record<string, string> = { "1": "#5aa9e6", "2": "#a58cf0", "3": "#3fbf9f" };
const VIEWS = [["all", Inbox, "All news"], ["today", Sun, "Today"], ["saved", Star, "Saved"], ["papers", GraduationCap, "Research papers"]] as const;

function usePersisted(key: string, initial: boolean) {
  const [v, setV] = useState(initial);
  useEffect(() => { try { const s = localStorage.getItem(key); if (s !== null) setV(s === "true"); } catch { /* storage unavailable */ } }, [key]);
  return [v, (n: boolean) => { setV(n); try { localStorage.setItem(key, String(n)); } catch { /* storage unavailable */ } }] as const;
}

const leaves = (n: TreeNode): TreeNode[] => (n.children.length ? n.children.flatMap(leaves) : [n]);
const contains = (n: TreeNode, key: string): boolean => n.key === key || n.children.some((c) => contains(c, key));
const SECTIONS = ["layers", "ai", "boards"] as const;
const GRIP = "absolute left-0 top-1/2 z-10 h-6 -translate-y-1/2";

/** A list in the user's own order; dropping saves it. Hidden (filtered) items keep their slots. */
function useOrdered<T>(key: string, all: readonly T[], id: (x: T) => string) {
  const [order, setOrder] = useOrder(`feeds:${key}`);
  const sorted = applyOrder(all, order, id);
  return { sorted, save: (visible: string[]) => setOrder(mergeVisible(sorted.map(id), visible)) };
}

export function FeedSidebar(p: Props) {
  const views = useOrdered("views", VIEWS, (v) => v[0]);
  const layers = useOrdered("layers", p.tree, (l) => l.key);
  const sections = useOrdered("sections", SECTIONS, (x) => x);
  const ai = useOrdered("ai", p.aiFeeds, (f) => f.id);
  const boards = useOrdered("boards", p.boards, (b) => b.id);
  const { custom, reset } = useOrderGroup("feeds:");
  if (p.collapsed && !p.drawer) {
    return (
      <aside className="hidden w-12 shrink-0 lg:block">
        <div className="sticky top-20 flex flex-col items-center gap-1">
          <button onClick={p.onToggle} aria-label="Expand feeds" title="Expand feeds" className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"><PanelLeftOpen className="h-4 w-4" /></button>
          {views.sorted.map(([k, I, l]) => (
            <button key={k} title={l} aria-label={l} onClick={() => p.onSelect(k)} className={cn("relative rounded-lg p-2 hover:bg-muted", p.active === k ? "bg-primary/12 text-primary" : "text-muted-foreground")}>
              <I className="h-4 w-4" />{(p.counts[k] ?? 0) > 0 && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />}
            </button>
          ))}
          <div className="my-1 h-px w-6 bg-border" />
          {layers.sorted.map((l) => <button key={l.key} title={l.label} onClick={() => p.onSelect(l.key)} className={cn("rounded-lg p-1.5 hover:bg-muted", p.active === l.key && "bg-muted")}><LayerBadge id={l.id ?? ""} /></button>)}
        </div>
      </aside>
    );
  }
  return (
    <aside className={p.drawer ? "w-full" : "hidden w-[250px] shrink-0 lg:block xl:w-[268px]"}>
      <div className={cn("space-y-4 text-[13px]", !p.drawer && "sticky top-20 max-h-[calc(var(--vh)*100-6rem)] overflow-y-auto overscroll-contain pb-6 pr-3 [scrollbar-width:thin]")}>
        <div className="flex items-center justify-between px-1">
          <span className="text-[15px] font-semibold tracking-[-0.01em]">Feeds</span>
          <span className="flex items-center gap-0.5">
            {custom && <button onClick={reset} title="Put feeds back in their original order" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"><RotateCcw className="h-3 w-3" />Reset order</button>}
            {!p.drawer && <button onClick={p.onToggle} aria-label="Collapse feeds" title="Collapse feeds" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><PanelLeftClose className="h-4 w-4" /></button>}
          </span>
        </div>
        <nav className="space-y-0.5" aria-label="Views">
          <SortableList items={views.sorted} id={(v) => v[0]} onReorder={views.save}>
            {([k, I, l], h) => <><Grip handle={h} className={GRIP} /><Row k={k} icon={<I className="h-4 w-4" />} label={l} {...p} /></>}
          </SortableList>
        </nav>
        <div className="space-y-5 border-t pt-4">
          <SortableList items={sections.sorted.filter(id=>id==="layers"||canExport())} id={(x) => x} onReorder={sections.save} handleOnly label="Drag to move this section">
            {(id, h) => id === "layers" ? <ShipLayers {...p} layers={layers} handle={h} />
              : id === "ai" ? (
                <Section id="ai" title="Saved searches" handle={h} action={<IconBtn label="New saved search" onClick={p.onNewFeed}><Plus className="h-3.5 w-3.5" /></IconBtn>}>
                  {p.aiFeeds.length === 0 && <button onClick={p.onNewFeed} className="w-full px-3 py-2 text-left text-xs text-muted-foreground hover:text-primary">Save a search</button>}
                  <SortableList items={ai.sorted} id={(f) => f.id} onReorder={ai.save}>
                    {(f, fh) => (
                      <div className="group/row flex items-center">
                        <Grip handle={fh} className={GRIP} />
                        <Row k={`ai:${f.id}`} icon={<Sparkles className="h-4 w-4" />} label={f.name} {...p} />
                        <button onClick={() => p.onEditFeed(f)} className="invisible ml-0.5 rounded px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-muted group-hover/row:visible">Edit</button>
                      </div>
                    )}
                  </SortableList>
                </Section>
              ) : (
                <Section id="boards" title="Boards" handle={h} action={<IconBtn label="New board" onClick={p.onNewBoard}><Plus className="h-3.5 w-3.5" /></IconBtn>}>
                  {p.boards.length === 0 && <p className="px-2.5 text-xs leading-relaxed text-muted-foreground">Collect items into boards with <kbd className="rounded border px-1 font-mono text-[10px]">s</kbd> or the bookmark button.</p>}
                  <SortableList items={boards.sorted} id={(b) => b.id} onReorder={boards.save}>
                    {(b, bh) => (
                      <div className="group/row flex items-center">
                        <Grip handle={bh} className={GRIP} />
                        <Row k={`b:${b.id}`} icon={<Bookmark className="h-4 w-4" />} label={b.name} {...p} />
                        <button onClick={() => p.onDeleteBoard(b)} aria-label={`Delete ${b.name}`} className="invisible ml-0.5 rounded p-1.5 text-muted-foreground hover:bg-muted group-hover/row:visible"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    )}
                  </SortableList>
                </Section>
              )}
          </SortableList>
        </div>
      </div>
    </aside>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} aria-label={label} title={label} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">{children}</button>;
}

function Section({ id, title, action, children, handle }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode; handle?: Handle }) {
  const [open, setOpen] = usePersisted(`feeds-section-${id}`, true);
  return (
    <section>
      <div {...handle?.drag} className={cn("relative mb-1 flex items-center gap-1 px-1", handle && "cursor-grab active:cursor-grabbing")}>
        {handle && <Grip handle={handle} className="absolute -left-0.5 top-1/2 h-5 -translate-y-1/2" />}
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex flex-1 items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground hover:text-foreground">
          <ChevronRight className={cn("h-3 w-3 transition-transform", open && "rotate-90")} />{title}
        </button>
        {action}
      </div>
      {open && <div className="space-y-0.5">{children}</div>}
    </section>
  );
}

function Count({ n, active, title }: { n: number; active?: boolean; title?: string }) {
  if (!n) return null;
  return <span title={title} className={cn("ml-auto shrink-0 px-1 text-right text-xs font-medium tabular-nums", active ? "text-primary" : "text-muted-foreground")}>{n}</span>;
}

function Row({ k, icon, label, active, onSelect, counts, indent = 0 }: { k: string; icon?: React.ReactNode; label: string; indent?: number } & Pick<Props, "active" | "onSelect" | "counts">) {
  const on = active === k;
  return (
    <button onClick={() => onSelect(k)} style={{ paddingLeft: 14 + indent * 14 }} aria-current={on ? "page" : undefined}
      className={cn("relative flex h-8 w-full min-w-0 items-center gap-2.5 rounded-lg pr-2.5 text-left ease-ui hover:bg-muted/70", on ? "bg-primary/10 font-medium text-foreground" : "text-foreground/85")}>
      {on && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-primary" />}
      {icon && <span className={cn("shrink-0", on ? "text-primary" : "text-muted-foreground")}>{icon}</span>}
      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      <Count n={counts[k] ?? 0} active={on} title={`${counts[k] ?? 0} unread`} />
    </button>
  );
}

export function LayerBadge({ id, className }: { id: string; className?: string }) {
  const c = LAYER_TONE[id] ?? "#7cc4e8";
  return <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md text-[10.5px] font-bold", className)} style={{ background: `color-mix(in oklch, ${c} 18%, transparent)`, color: c, boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${c} 35%, transparent)` }}>L{id}</span>;
}

/** The architecture as feeds: three layer cards, each opening into subsystems and components.
 * Quiet components (no unread news) are tucked away by default so the list stays short. */
function ShipLayers({ layers, handle, ...p }: Props & { layers: { sorted: TreeNode[]; save: (ids: string[]) => void }; handle: Handle }) {
  const [quiet, setQuiet] = usePersisted("feeds-show-quiet", false);
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const match = (n: TreeNode) => !q || [n.label, n.short, n.id].some((s) => s?.toLowerCase().includes(q));
  const keep = (n: TreeNode): boolean => n.children.length ? n.children.some(keep) : match(n) && (!!q || quiet || (p.counts[n.key] ?? 0) > 0 || n.key === p.active);
  const total = useMemo(() => p.tree.reduce((s, l) => s + leaves(l).length, 0), [p.tree]);
  const hidden = useMemo(() => p.tree.reduce((s, l) => s + leaves(l).filter((x) => !keep(x)).length, 0), [p.tree, p.counts, quiet, q, p.active]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Section id="layers" title="Ship layers" handle={handle} action={<IconBtn label={quiet ? "Hide quiet components" : "Show quiet components"} onClick={() => setQuiet(!quiet)}>{quiet ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</IconBtn>}>
      <label className="relative mb-2 block">
        <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Find among ${total} components`} aria-label="Find a component"
          className="h-9 w-full border-b bg-transparent pl-8 pr-7 text-[12.5px] outline-none placeholder:text-muted-foreground focus:border-primary" />
        {find && <button aria-label="Clear" onClick={() => setFind("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted"><X className="h-3 w-3" /></button>}
      </label>
      <div className="space-y-1">
        <SortableList items={layers.sorted} id={(l) => l.key} onReorder={layers.save}>
          {(l, h) => <LayerRow layer={l} keep={keep} forceOpen={!!q} handle={h} {...p} />}
        </SortableList>
      </div>
      {hidden > 0 && !q && <button onClick={() => setQuiet(true)} className="mt-1.5 w-full rounded-lg px-2.5 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-muted/70 hover:text-foreground">Show {hidden} quiet component{hidden === 1 ? "" : "s"}</button>}
    </Section>
  );
}

function LayerRow({ layer, keep, forceOpen, handle, ...p }: { layer: TreeNode; keep: (n: TreeNode) => boolean; forceOpen: boolean; handle: Handle } & Props) {
  const all = leaves(layer); const withNews = all.filter((x) => (p.counts[x.key] ?? 0) > 0).length;
  const n = p.counts[layer.key] ?? 0; const on = p.active === layer.key;
  const [open, setOpen] = useState(() => n > 0 || contains(layer, p.active));
  useEffect(() => { if (contains(layer, p.active) && p.active !== layer.key) setOpen(true); }, [p.active, layer]);
  const shown = forceOpen || open;
  const tone = LAYER_TONE[layer.id ?? ""] ?? "#7cc4e8";
  const kids = useOrdered(`in:${layer.key}`, layer.children, (c) => c.key);
  const visible = kids.sorted.filter(keep);
  return (
    <div>
      <div className={cn("relative flex items-center rounded-lg ease-ui hover:bg-muted/60", on && "bg-primary/10")}>
        <Grip handle={handle} className="absolute left-0 top-1/2 z-10 h-8 -translate-y-1/2" />
        <button onClick={() => p.onSelect(layer.key)} aria-current={on ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left">
          <LayerBadge id={layer.id ?? ""} />
          <span className="min-w-0 flex-1">
            <span className={cn("block text-[13px] leading-tight", on ? "font-semibold" : "font-medium")} title={layer.label}>{layer.title ?? layer.label}</span>
            <span className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
              <span className="h-1 w-12 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${(withNews / Math.max(1, all.length)) * 100}%`, background: tone }} /></span>
              {withNews}/{all.length} with news
            </span>
          </span>
          <Count n={n} active={on} title={`${n} unread items across this layer`} />
        </button>
        <button onClick={() => setOpen(!open)} aria-expanded={shown} aria-label={shown ? "Collapse layer" : "Expand layer"} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", shown && "rotate-90")} />
        </button>
      </div>
      {shown && visible.length > 0 && (
        <div className="space-y-0.5 ml-1 border-l border-border/70 pl-1 py-1">
          <SortableList items={visible} id={(c) => c.key} onReorder={kids.save}>
            {(c, h) => <><Grip handle={h} className={c.children.length ? "absolute left-0 top-4 z-10 h-6 -translate-y-1/2" : GRIP} />{c.children.length ? <Group node={c} keep={keep} forceOpen={forceOpen} tone={tone} {...p} /> : <Leaf node={c} tone={tone} {...p} />}</>}
          </SortableList>
        </div>
      )}
      {shown && visible.length === 0 && <p className="border-t border-border/60 px-3 py-2 text-[11.5px] text-muted-foreground">No unread news for this layer.</p>}
    </div>
  );
}

function Group({ node, keep, forceOpen, tone, ...p }: { node: TreeNode; keep: (n: TreeNode) => boolean; forceOpen: boolean; tone: string } & Props) {
  const n = p.counts[node.key] ?? 0; const on = p.active === node.key;
  const [open, setOpen] = useState(() => n > 0 || contains(node, p.active));
  const shown = forceOpen || open;
  const kids = useOrdered(`in:${node.key}`, node.children, (c) => c.key);
  const visible = kids.sorted.filter(keep);
  return (
    <div>
      <div className={cn("flex h-8 items-center rounded-lg hover:bg-muted/70", on && "bg-primary/10")}>
        <button onClick={() => setOpen(!open)} aria-expanded={shown} aria-label={shown ? "Collapse" : "Expand"} className="ml-2 rounded p-1 text-muted-foreground hover:text-foreground">
          <ChevronRight className={cn("h-3 w-3 transition-transform", shown && "rotate-90")} />
        </button>
        <button onClick={() => p.onSelect(node.key)} aria-current={on ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2 pr-2.5 text-left">
          <span className={cn("min-w-0 flex-1 truncate", on ? "font-semibold" : "font-medium text-foreground/90")} title={node.label}>{node.title ?? node.label}</span>
          <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground/80">{node.id}</span>
          <Count n={n} active={on} />
        </button>
      </div>
      {shown && visible.length > 0 && <SortableList items={visible} id={(c) => c.key} onReorder={kids.save}>
        {(c, h) => <><Grip handle={h} className="absolute left-4 top-1/2 z-10 h-6 -translate-y-1/2" /><Leaf node={c} tone={tone} indent {...p} /></>}
      </SortableList>}
    </div>
  );
}

function Leaf({ node, tone, indent, ...p }: { node: TreeNode; tone: string; indent?: boolean } & Props) {
  const n = p.counts[node.key] ?? 0; const pot = p.counts[`pot:${node.key}`] ?? 0; const on = p.active === node.key;
  return (
    <button onClick={() => p.onSelect(node.key)} aria-current={on ? "page" : undefined} title={`${node.id} ${node.label}${pot ? ` · ${pot} more only through dependencies` : ""}`}
      className={cn("relative flex h-8 w-full min-w-0 items-center gap-2 rounded-lg pr-2.5 text-left ease-ui hover:bg-muted/70", indent ? "pl-8" : "pl-3.5", on ? "bg-primary/10 font-medium" : n ? "text-foreground/90" : "text-muted-foreground")}>
      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: n ? tone : "transparent", boxShadow: n ? "none" : `inset 0 0 0 1px color-mix(in oklch, ${tone} 55%, transparent)` }} />
      <span className="min-w-0 flex-1 truncate">{node.short ?? node.label}</span>
      <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground/70">{node.id}</span>
      <Count n={n} active={on} />
    </button>
  );
}
