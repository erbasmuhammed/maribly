import { canExport } from "@/lib/accessMode";
import { ResetFilters } from "@/components/WorkspaceDesign";
import { TrainingShelf } from "@/components/TrainingShelf";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Bookmark, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { createBoard, deleteBoard, fetchBoardItems, fetchBoards, removeFromBoard } from "@/lib/feedStore";
import { useFeed } from "@/lib/useFeed";
import { shortSource } from "@/lib/plain";
import { LOCALE, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/boards")({
  head: () => ({ meta: [{ title: "Boards — Maribly" }] }),
  component: BoardsPage,
});

function BoardsPage() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const { cards } = useFeed();
  const boards = useQuery({ queryKey: ["boards"], queryFn: fetchBoards });
  const items = useQuery({ queryKey: ["board_items"], queryFn: fetchBoardItems });
  const [query,search]=useState("");
  const [name, setName] = useState("");
  const refresh = () => { qc.invalidateQueries({ queryKey: ["boards"] }); qc.invalidateQueries({ queryKey: ["board_items"] }); };
  const create = async (e: React.FormEvent) => { e.preventDefault(); if (!name.trim()) return; try { await createBoard(name.trim()); setName(""); refresh(); } catch (err) { toast.error((err as Error).message); } };
  const byId = new Map(cards.map((c) => [c.item.id, c]));
  const needle=query.trim().toLowerCase();
  const matches=(boards.data??[]).filter(b=>!needle||b.name.toLowerCase().includes(needle)||
    items.data?.some(row=>row.board_id===b.id&&byId.get(row.item_id)?.item.title.toLowerCase().includes(needle)));
  return (
    <div className="page-read space-y-5">
      <PageHeader eyebrow={t("Workspace")} title={t("Boards")} description={!canExport()?t("Browse the suggested topics to explore the news in read-only mode."):t("Collections of news items you put together, for a topic, a report or a meeting. Add items from the news with the bookmark button.")} />
      <div className="flex flex-wrap items-center gap-2 text-xs"><span className="font-medium">{t("Board starters")}</span>
        {[["GNSS","Baltic Sea · GNSS"],["AIS","AIS"],["Ransomware","Ransomware"]].map(([q,l])=><div key={q} className="flex items-center divide-x rounded-lg border bg-card">{canExport()?<button className="p-2 hover:text-primary" type="button" onClick={()=>setName(l!)}>{l}</button>:<span className="p-2">{l}</span>}<Link className="p-2 text-primary" to="/feed" search={{q:q!}}>{t("News")} ↗</Link></div>)}
      </div>
      <TrainingShelf/>
      {canExport()&&<form onSubmit={create} className="toolbar">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("New board name")} aria-label={t("New board name")} className="h-8 min-w-[220px] flex-1 rounded-md border bg-background px-2 text-[13px] outline-none focus:border-primary/50" />
        <Button size="sm" type="submit" disabled={!name.trim()}><Plus className="h-4 w-4" />{t("Create board")}</Button>
      </form>}
      {!!boards.data?.length&&<div className="desk-inline desk-board-search">
        <input type="search" aria-label={t("Search boards and headlines")} placeholder={t("Search boards and headlines")} value={query} onChange={e=>search(e.target.value)}/>
        <span className="text-xs tabular-nums text-muted-foreground">{matches.length} / {boards.data.length}</span>
        {query&&<ResetFilters onReset={()=>search("")}/>}
      </div>}
      {boards.isLoading ? <Skeleton className="h-64 rounded-xl" /> : !boards.data?.length ? <div className="card-surface"><EmptyState icon={<Bookmark className="h-5 w-5" />} title={t("No boards yet")}>{canExport()?t("Create a board, then use the bookmark button on a news item to add it."):t("Choose a topic above or open the news stream.")}<div className="mt-3"><Link className="font-medium text-primary hover:underline" to="/feed">{t("Open News")} →</Link></div></EmptyState></div> : !matches.length ? <EmptyState title={t("No matching results")}/> : (
        <div className="grid gap-3 md:grid-cols-2">
          {matches.map((b) => { const list = (items.data ?? []).filter((x) => x.board_id === b.id).sort((a, c) => c.added_at.localeCompare(a.added_at)); return (
            <section key={b.id} className="desk-board card-surface overflow-hidden">
              <header className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
                <Bookmark className="h-4 w-4 text-primary" /><h3 className="min-w-0 flex-1 text-[15px] font-semibold">{b.name}</h3>
                <span className="text-xs text-muted-foreground">{t("{n} items", { n: list.length })}</span>
                <Link to="/feed" search={{ f: `b:${b.id}` }} className="text-xs text-primary hover:underline">{t("Open in News")}</Link>
                <button type="button" aria-label={t("Delete board")} onClick={async () => { if (!window.confirm(t("Delete board “{name}”? Items stay in the news.", { name: b.name }))) return; await deleteBoard(b.id); refresh(); }} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
              </header>
              {!list.length ? <p className="px-4 py-4 text-xs text-muted-foreground">{t("Empty. Add items from the news with the bookmark button.")}</p> : (
                <ul className="divide-y text-[12.5px]">{list.slice(0, 12).map((x) => { const c = byId.get(x.item_id); return (
                  <li key={x.item_id} className="group flex items-start gap-2 px-4 py-2">
                    <div className="min-w-0 flex-1">
                      {c ? <Link to="/news/$id" params={{ id: c.item.id }} className="font-medium hover:text-primary hover:underline">{c.item.title}</Link> : <span className="text-muted-foreground">{t("Item no longer available")}</span>}
                      <div className="text-[11px] text-muted-foreground">{c && `${shortSource(c.source?.name)} · ${new Date(c.date).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" })}`}{x.note && <span className="ml-1 italic">“{x.note}”</span>}</div>
                    </div>
                    <button type="button" aria-label={t("Remove from board")} onClick={async () => { await removeFromBoard(b.id, x.item_id); refresh(); }} className="grid h-6 w-6 shrink-0 place-items-center rounded text-muted-foreground opacity-0 hover:bg-muted group-hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
                  </li>
                ); })}</ul>
              )}
            </section>
          ); })}
        </div>
      )}
    </div>
  );
}
