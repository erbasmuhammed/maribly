import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { PageSkeleton } from "./components/PageSkeleton";

export const getRouter = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, gcTime: 30 * 60_000, retry: 1, refetchOnWindowFocus: false } } });

  // Download only the matched screen's JS while the server verifies the
  // account. This never runs loaders, mounts a screen, or requests data.
  function preloadScreen(id: string): void {
    const route = router.routesById[id as keyof typeof router.routesById];
    if (route) void router.loadRouteChunk(route)?.catch(() => { /* handled by the route boundary */ });
  }
  const router = createRouter({
    routeTree,
    context: { queryClient, preloadScreen },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Hovering or focusing a link loads that page's code ahead of the click; data comes from the warm query cache.
    defaultPreload: "intent",
    defaultPreloadDelay: 50,
    defaultPendingComponent: PageSkeleton,
    defaultPendingMs: 150,
    defaultPendingMinMs: 0,
  });

  return router;
};
