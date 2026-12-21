import { useEffect, useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type { MemberIndex } from "@/lib/accessMode";
import { reviewerKey, leaveReview } from "@/lib/reviewSession";
import { openReview } from "@/lib/reviewer.functions";
import { accessMode, canExport, isMemberView, previewRequested, setAccess, subscribeAccess } from "@/lib/accessMode";
import { memberNavigation } from "@/lib/workspace.functions";
import { clearArticleCache } from "@/lib/memberView";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PageSkeleton } from "@/components/PageSkeleton";
import { startReaderSession, endReaderSession } from "@/lib/readerVersions";
import { clearTitles, readsArchive, readTitles } from "@/lib/readerStartup";
import { readHome } from "@/lib/homePreview";
import { fetchMutes } from "@/lib/feedStore";
import { recentReaderRows, fetchFeedItems, fetchSources } from "@/lib/feedData";
import { fetchComponents, fetchExtractions } from "@/lib/data";
import { needsSecondStep } from "@/lib/mfa";

/** The user is confirmed with the auth server on the first page load and at most every five minutes after that;
 * other navigations read the local session instead of waiting for a network round trip. Data access is enforced
 * by row-level security on the server either way, so this check only decides which screen to show. */
let verifiedAt = 0;
let verifiedAccount = "";
let listening = false;
function checkPage(path:string){
  if(isMemberView() && ["/evaluation","/reports/new","/export","/users","/sources"].includes(path.replace(/\/$/,"")))
    throw redirect({to:"/feed",replace:true});
}
const RECHECK_MS = 5 * 60_000;
// Register only in the executed route. Lazy route chunks may also evaluate
// module-level code, but they never own this account's verification cache.
function watchAccount(){
  if(listening) return;
  listening=true;
  supabase.auth.onAuthStateChange((event,session)=>{
    if(event==="SIGNED_OUT" || (verifiedAccount && session?.user?.id && session.user.id!==verifiedAccount)){
      endReaderSession();
      clearTitles();
      verifiedAt=0;
      setAccess("pending");
      clearArticleCache();
    }
  });
}

function seedDisplay(qc:QueryClient,index:MemberIndex){
  for(const [key,value] of Object.entries({
    feed_items:index.items, reports:index.reports, extractions:index.extractions,
    feed_sources:index.sources, components:index.components, edges:index.edges, reviews:[],
    known_threats:index.known, crosswalk:index.crosswalk, equivalence:index.equivalent,
    kb_sync:index.sync, kb_techniques_full:index.kb
  }))qc.setQueryData([key],value);
}

function Workspace(){
  const mode = useSyncExternalStore(subscribeAccess, accessMode, () => "pending" as const);
  useEffect(()=>{
    const key=reviewerKey();
    if(!key)return;
    let active=true;
    async function check(){
      try{
        const valid=await openReview({data:key!});
        if(active&&!valid)leaveReview();
      }catch{if(active)leaveReview();}
    }
    const timer=setInterval(()=>void check(),60000);
    return ()=>{active=false;clearInterval(timer);};
  },[]);
  // During logout the shell drops its data providers before the redirect completes.
  return mode === "pending" ? <PageSkeleton/> : <Outlet/>;
}

function prepareReader(qc: QueryClient, path: string, owner: string) {
  if (!readsArchive(path)) return;
  const news = path.replace(/\/$/, "") === "/feed";
  if (news) void qc.prefetchQuery({queryKey:["mutes"],queryFn:fetchMutes});
  const cold = !qc.getQueryData(["feed_items"]) || !qc.getQueryData(["extractions"]);
  const start = performance.now();
  const firstHome = path === "/" && !readHome("owner:" + owner)?.latest.length;
  if (cold && ((news && !readTitles(owner).length) || firstHome)) {
    void qc.prefetchQuery({queryKey:["reader-window",owner],queryFn:recentReaderRows,retry:false,staleTime:60000});
  }
  void Promise.all([
    qc.prefetchQuery({queryKey:["feed_sources"],queryFn:fetchSources}),
    qc.prefetchQuery({queryKey:["components"],queryFn:fetchComponents}),
    qc.prefetchQuery({queryKey:["feed_items"],queryFn:fetchFeedItems}),
    qc.prefetchQuery({queryKey:["extractions"],queryFn:fetchExtractions}),
  ]).then(()=>{
    if(cold && qc.getQueryData(["feed_items"]) && qc.getQueryData(["extractions"])){
      try{performance.measure("maribly:reader-data",{start,end:performance.now()});}catch{/* optional */}
    }
  });
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({context,location,matches}) => {
    const screen = matches.at(-1);
    if (screen) context.preloadScreen?.(screen.routeId);
    const token=reviewerKey();
    if(token){
      const qc=context.queryClient;
      const guest={id:"reviewer"};
      if(verifiedAccount!==guest.id || !isMemberView() || Date.now()-verifiedAt>=RECHECK_MS){
        if(!await openReview({data:token})){
          leaveReview();
          throw redirect({to:"/review",replace:true});
        }
        const index=await memberNavigation();
        if(verifiedAccount!==guest.id)qc.clear();
        clearArticleCache();
        verifiedAccount=guest.id;
        verifiedAt=Date.now();
        qc.setQueryData(["me"],guest);
        qc.setQueryData(["my-role"],{role:"viewer"});
        seedDisplay(qc,index);
        setAccess("member",index);
      }
      if(location.pathname.replace(/\/$/,"")==="/settings")throw redirect({to:"/",replace:true});
      checkPage(location.pathname);
      return {user:guest};
    }
    watchAccount();
    if (Date.now() - verifiedAt < RECHECK_MS) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user && data.session.user.id === verifiedAccount && (canExport() || isMemberView())) {
        if (await needsSecondStep()) throw redirect({ to: "/auth", search: { step: "code" } });
        checkPage(location.pathname);
        if (canExport() && !context.queryClient.getQueryData(["feed_items"])) {
          prepareReader(context.queryClient, location.pathname, verifiedAccount);
        }
        return { user: data.session.user };
      }
    }
    // The local id is only a query filter. Verify it against the server result
    // before consuming the role, starting any data fetch or showing the workspace.
    const session = (await supabase.auth.getSession()).data.session;
    const localId = session?.user.id;
    if (!localId) { verifiedAt = 0; throw redirect({ to: "/auth" }); }
    const [{ data, error }, membership, secondStep] = await Promise.all([
      supabase.auth.getUser(session.access_token),
      supabase.from("user_roles").select("role").eq("user_id", localId),
      needsSecondStep(),
    ]);
    if (error || !data.user) { verifiedAt = 0; throw redirect({ to: "/auth" }); }
    // A password (or Google) sign-in alone is not enough for an account with an authenticator app.
    if (secondStep) throw redirect({ to: "/auth", search: { step: "code" } });
    if (data.user.id !== localId) { verifiedAt = 0; throw redirect({ to: "/auth" }); }
    if ((await supabase.auth.getSession()).data.session?.user.id !== localId) throw redirect({to:"/auth"});
    if (membership.error) throw new Error("Workspace access unavailable");
    if(!membership.data.length) throw redirect({to:"/contact",replace:true});
    const preview=membership.data.some(row=>row.role==="owner") && previewRequested();
    const owner=membership.data.some(row=>row.role==="owner") && !preview;
    const qc=context.queryClient;
    if(verifiedAccount && (verifiedAccount!==data.user.id || owner!==canExport()))qc.clear();
    verifiedAccount=data.user.id;
    if(!owner){
      endReaderSession();
      const index=await memberNavigation();
      const session=(await supabase.auth.getSession()).data.session;
      if(!session || session.user.id!==data.user.id) throw redirect({to:"/auth"});
      clearArticleCache();
      verifiedAt=Date.now();
      qc.setQueryData(["me"],data.user);
      qc.setQueryData(["my-role"],{role:"viewer"});
      seedDisplay(qc,index);
      setAccess(preview?"preview":"member",index);
      checkPage(location.pathname);
      return { user:data.user };
    }
    qc.setQueryData(["me"],data.user);
    qc.setQueryData(["my-role"],{role:"owner"});
    startReaderSession(data.user.id, session.access_token);
    setAccess("owner");
    prepareReader(qc, location.pathname, data.user.id);
    verifiedAt = Date.now();
    return { user: data.user };
  },
  pendingComponent: PageSkeleton,
  component: Workspace,
});
