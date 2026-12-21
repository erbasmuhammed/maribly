import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { buildNoveltyIndex, makeResolver } from "./analysis";
import { fetchCrosswalk, fetchEquivalence, fetchKbIds, fetchKnownThreats } from "./data";
import { memoByRefs } from "./memo";

const buildNovelty = memoByRefs((known: Awaited<ReturnType<typeof fetchKnownThreats>>, cw: Awaited<ReturnType<typeof fetchCrosswalk>>, ids: Awaited<ReturnType<typeof fetchKbIds>>, equiv: Awaited<ReturnType<typeof fetchEquivalence>>) => {
  const resolve = makeResolver(cw, ids);
  const { idx, unresolved } = buildNoveltyIndex(known, resolve);
  return { resolve, idx, unresolved, known, equiv };
});

/** Loads Baseline threat model known threats + KB crosswalk and returns a resolver and novelty index. */
export function useNovelty(enabled = true) {
  const known = useQuery({ enabled, queryKey: ["known_threats"], queryFn: fetchKnownThreats, staleTime: 60_000 });
  const cw = useQuery({ enabled, queryKey: ["crosswalk"], queryFn: fetchCrosswalk, staleTime: 60_000 });
  const ids = useQuery({ enabled, queryKey: ["kb_ids"], queryFn: fetchKbIds, staleTime: 300_000 });
  const eq = useQuery({ enabled, queryKey: ["equivalence"], queryFn: fetchEquivalence, staleTime: 60_000 });
  return useMemo(() => {
    if (!known.data || !cw.data || !ids.data || !eq.data) return null;
    return buildNovelty(known.data, cw.data, ids.data, eq.data);
  }, [known.data, cw.data, ids.data, eq.data]);
}
