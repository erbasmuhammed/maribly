import { useRouterState } from "@tanstack/react-router";
import { VesselPlan } from "./ship/VesselPlan";
import { Skeleton } from "@/components/Flag";

/** Shown while a page's code or first session check is loading, so the frame never flashes empty. */
export function PageSkeleton() {
  const home = useRouterState({ select: state => state.location.pathname === "/" });
  // This public illustration has no account data. The signed-in page waits for both authentication checks.
  if (home) return (
    <div className="page-wide" aria-busy="true" aria-label="Loading">
      <div className="relative flex min-h-[428px] flex-col overflow-hidden rounded-2xl bg-[#0b2233] lg:justify-center">
        <div className="relative h-56 sm:h-[300px] lg:absolute lg:inset-0 lg:h-auto"><VesselPlan /></div>
        <div className="space-y-4 p-6 text-white lg:w-[46%] lg:p-8">
          <div className="text-[30px] font-semibold tracking-tight lg:text-[40px]">Maribly</div>
          <div className="h-3 w-3/4 rounded bg-white/10" />
          <div className="h-3 w-1/2 rounded bg-white/10" />
        </div>
      </div>
    </div>
  );
  return (
    <div className="page-enter page-wide space-y-5" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-[min(520px,90%)]" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      <Skeleton className="h-[clamp(240px,calc(var(--vh)*40),420px)] rounded-xl" />
    </div>
  );
}
