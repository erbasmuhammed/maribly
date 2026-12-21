import { forgetHome } from "@/lib/homePreview";
import { I18nProvider } from "@/lib/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  redirect,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { Toaster } from "@/components/ui/sonner";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";

function NotFoundComponent() {
  return (
    <div className="flex min-h-[calc(var(--vh)*100)] items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  // A page file from the previous build: reload once to get the current one instead of showing this screen.
  if (isChunkError(error)) reloadForNewBuild();
  const router = useRouter();

  return (
    <div className="flex min-h-[calc(var(--vh)*100)] items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

// Old addresses of pages that moved. Redirected here, at the root, so the server answers with a redirect: the
// signed-in pages render only in the browser, and a redirect made there would hydrate the shell for the old address.
const MOVED: Record<string, { to: "/settings" | "/feed"; search: Record<string, string> }> = {
  "/export": { to: "/settings", search: { tab: "export" } },
  "/users": { to: "/settings", search: { tab: "users" } },
  "/sources": { to: "/settings", search: { tab: "sources" } },
  "/reports": { to: "/feed", search: { view: "table" } },
};

export const Route = createRootRouteWithContext<{ queryClient: QueryClient; preloadScreen?: (id: string) => void }>()({
  beforeLoad: ({ location }) => {
    const moved = MOVED[location.pathname.replace(/\/$/, "") || "/"];
    if (moved) throw redirect({ to: moved.to, search: moved.search as never, replace: true });
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Maribly — Maritime CTI mapper" },
      { name: "description", content: "Maribly maps live cyber threat intelligence onto an autonomous-ship architecture and its threat model." },
      { name: "theme-color", content: "#0B1F2D" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      ...(import.meta.env["VITE_SUPABASE_URL"]
        ? [{ rel: "preconnect", href: import.meta.env["VITE_SUPABASE_URL"], crossOrigin: "anonymous" as const }]
        : []),
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

import { UI_SCALE_SCRIPT } from "@/lib/uiScale";
import { isChunkError, reloadForNewBuild } from "@/lib/lazyChunk";
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: UI_SCALE_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  // A slow font service must not block first paint or the authentication screen.
  useEffect(()=>{
    if(document.getElementById("maribly-fonts"))return;
    const link=document.createElement("link");
    link.id="maribly-fonts";
    link.rel="stylesheet";
    link.href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@85..100,400..700&family=JetBrains+Mono:wght@400;500;600&display=swap";
    document.head.appendChild(link);
  },[]);
  // Vite reports a failed preload of a newer/older build's file here; reload once rather than break the page.
  useEffect(() => {
    const onPreload = (e: Event) => { if (reloadForNewBuild()) e.preventDefault(); };
    window.addEventListener("vite:preloadError", onPreload);
    return () => window.removeEventListener("vite:preloadError", onPreload);
  }, []);
  useEffect(() => {
    // Supabase re-emits SIGNED_IN on focus and across tabs. Rechecking
    // the same session must not invalidate an entire fresh workspace.
    let current: string | undefined;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const repeated = event === "SIGNED_IN" && !!current && current === session?.access_token;
      current = session?.access_token;
      if (repeated) {
        // Keep the route's periodic access check without flushing its data.
        void router.invalidate();
        return;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_OUT") { forgetHome(); queryClient.clear(); }
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <div className="ui-zoom"><AppShell><Outlet /></AppShell></div>
        <Toaster richColors position="bottom-right" />
      </I18nProvider>
    </QueryClientProvider>
  );
}
