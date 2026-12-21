import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useFeed } from "./useFeed";
const {fetchItems,reports,components,refresh,comparison}=vi.hoisted(()=>({
  fetchItems:vi.fn(),reports:vi.fn(async()=>[]),components:vi.fn(async()=>[]),refresh:vi.fn(async()=>[]),comparison:vi.fn(async()=>[])
}));
vi.mock("./feedData",()=>({fetchFeedItems:fetchItems,fetchSources:async()=>[],fetchRejectedItems:async()=>[]}));
vi.mock("./data",()=>({fetchComponents:components,refreshExtractions:refresh,fetchReportsLite:reports,fetchReviews:async()=>[],latestByReport:()=>new Map(),fetchCrosswalk:comparison,fetchEquivalence:comparison,fetchKnownThreats:comparison,fetchKbIds:async()=>new Set()}));
it("observers only share results and the model begins after the list",async()=>{
  let finish!: (v:never[])=>void;
  fetchItems.mockImplementation(()=>new Promise(r=>finish=r));
  const cache=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:60000}}});
  function wrapper({children}:{children:ReactNode}){return <QueryClientProvider client={cache}>{children}</QueryClientProvider>}
  const observer=renderHook(()=>useFeed({passive:true}),{wrapper});
  await waitFor(()=>expect(components).toHaveBeenCalledOnce());
  expect(fetchItems).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  const active=renderHook(()=>useFeed(),{wrapper});
  await waitFor(()=>expect(refresh).toHaveBeenCalledOnce());
  expect(reports).not.toHaveBeenCalled();
  expect(comparison).not.toHaveBeenCalled();
  finish([]);
  await waitFor(()=>expect(active.result.current.analysisLoading).toBe(false));
  expect(reports).toHaveBeenCalledOnce();
  expect(comparison).toHaveBeenCalledTimes(3);
  expect(observer.result.current.cards).toBe(active.result.current.cards);
  expect(fetchItems).toHaveBeenCalledOnce();
  active.unmount();observer.unmount();cache.clear();
});
