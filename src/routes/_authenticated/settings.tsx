import { isMemberView } from "@/lib/accessMode";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Radio, Workflow, Database, FileOutput, Users } from "lucide-react";
import { SessionTiming } from "@/components/SessionTiming";
import { WatchButton } from "@/components/Watch";
import { useT } from "@/lib/i18n";
import { PageHeader } from "@/components/PageHeader";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { myRole } from "@/lib/users.functions";
import { SourcesPanel } from "@/components/settings/SourcesPanel";
import { UsersPanel } from "@/components/settings/UsersPanel";
import { ExportPanel } from "@/components/settings/ExportPanel";
import { DataPanel } from "@/components/settings/DataPanel";
import { PipelineSettings } from "@/components/PipelineSettings";
import { TriageAudit } from "@/components/TriageAudit";
import { PrefilterAudit } from "@/components/PrefilterAudit";
import { Skeleton } from "@/components/Flag";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "sources", icon:Radio, label: "Sources", owner: true },
  { id: "pipeline", icon:Workflow, label: "Pipeline", owner: true },
  { id: "data", icon:Database, label: "Data", owner: true },
  { id: "export", icon:FileOutput, label: "Export", owner: true },
  { id: "users", icon:Users, label: "Users & account", owner: false },
] as const;
type Tab = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/_authenticated/settings")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab | undefined } => ({ tab: TABS.some((t) => t.id === s["tab"]) ? (s["tab"] as Tab) : undefined }),
  head: () => ({
    meta: [
      { title: "Settings — Maribly" },
      { name: "description", content: "Sources, pipeline, data import/export, exports and users for the Maribly workspace." },
      { property: "og:title", content: "Settings — Maribly" },
      { property: "og:description", content: "Sources, pipeline, data import/export, exports and users for the Maribly workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const tr=useT();
  const getRole = useServerFn(myRole);
  const role = useQuery({ queryKey: ["my-role"], queryFn: () => getRole() });
  const isOwner = !isMemberView() && role.data?.role === "owner";
  const tabs = TABS.filter((t) => isOwner || !t.owner);
  const search = Route.useSearch(); const navigate = useNavigate({ from: "/settings" });
  const tab: Tab = search.tab && tabs.some((t) => t.id === search.tab) ? search.tab : (tabs[0]?.id ?? "users");
  if (role.isLoading) return <div className="page-wide space-y-3"><Skeleton className="h-9 w-80" /><Skeleton className="h-64" /></div>;
  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow="Workspace" title="Settings" description={isOwner?"Sources, pipeline limits, data import and export, and who can use this workspace.":tr("My account")} />
      <div className="card-surface flex flex-wrap items-center gap-3 p-4 text-sm">
        <h3 className="mr-auto font-semibold">{tr("Personal preferences")}</h3>
        <WatchButton/><Link to="/boards" className="p-2 text-primary">{tr("Boards")} →</Link>
      </div>
      <SessionTiming/>
      <h3 className="font-semibold">{isOwner?tr("Workspace administration"):tr("My account")}</h3>
      <div role="tablist" aria-label="Settings sections" className="desk-tabs">
        {tabs.map((t) => (
          <button key={t.id} role="tab" type="button" onKeyDown={e=>{if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;e.preventDefault();const siblings=e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button");const next=siblings?.[(tabs.indexOf(t)+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length];next?.focus();next?.click();}} aria-selected={tab === t.id} onClick={() => navigate({ search: { tab: t.id } })}
            className={cn("shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm ease-ui", tab === t.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}><t.icon size={16} aria-hidden/>{tr(t.label)}</button>
        ))}
      </div>
      {tab === "sources" && <SourcesPanel />}
      {tab === "pipeline" && <div className="space-y-4">
        <Link to="/evaluation" className="flex items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm ease-ui hover:border-primary/40">
          <span><span className="font-medium">AI accuracy (evaluation)</span><span className="block text-xs text-muted-foreground">Precision and recall of the AI against your own labelled examples. Needed when reporting results; not part of daily reading.</span></span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
        <PipelineSettings /><TriageAudit /><PrefilterAudit /></div>}
      {tab === "data" && <DataPanel />}
      {tab === "export" && <ExportPanel />}
      {tab === "users" && <UsersPanel />}
    </div>
  );
}
