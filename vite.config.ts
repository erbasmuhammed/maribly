// Plain Vite configuration for TanStack Start (React 19), Tailwind v4 and Nitro.
// Deploy target: set NITRO_PRESET (Vercel uses `vercel`; `node-server` runs anywhere). Without it Nitro picks its
// own default for the environment.
import { defineConfig, loadEnv, type PluginOption, type UserConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { execSync } from "node:child_process";
import path from "node:path";

const commit = (() => {
  if (process.env["GIT_COMMIT"]) return process.env["GIT_COMMIT"].slice(0, 12);
  try { return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "unknown"; }
})();

export default defineConfig(async ({ command, mode }): Promise<UserConfig> => {
  const plugins: PluginOption[] = [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // Server-only modules can never be bundled into the browser.
      importProtection: { behavior: "error", client: { files: ["**/server/**"], specifiers: ["server-only"] } },
      // TanStack Start's server entry is src/server.ts (our SSR error wrapper).
      server: { entry: "server" },
    }),
  ];
  if (command === "build") {
    const { nitro } = await import("nitro/vite");
    plugins.push(nitro());
  }
  plugins.push(viteReact());

  // VITE_* variables are available to server code as well as the browser bundle.
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const envDefine = Object.fromEntries(Object.entries(env).map(([k, v]) => [`import.meta.env.${k}`, JSON.stringify(v)]));

  return {
    plugins,
    define: { ...envDefine, __APP_COMMIT__: JSON.stringify(commit) },
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": path.resolve(process.cwd(), "src") },
      // One copy of React and React Query, also for the 3D libraries.
      dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
    },
    // Pre-bundle the 3D libraries up front so loading the ship view never triggers a mid-session dependency
    // re-optimisation (which leaves two React copies and crashes with "useContext of null").
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime",
        "three", "@react-three/fiber", "@react-three/drei", "@react-three/postprocessing", "@radix-ui/react-popover", "@radix-ui/react-dialog"],
    },
    server: { host: "::", port: 8080 },
  };
});
