// Local visual QA only: no authentication, data access or production route.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import path from "node:path";
export default defineConfig({
  root: path.resolve(import.meta.dirname),
  plugins: [react(), tailwind()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../src") }, dedupe: ["react", "react-dom", "react/jsx-runtime", "three", "@react-three/fiber"] },
  server: { host: "127.0.0.1", port: 4173, strictPort: true, fs: { allow: [path.resolve(import.meta.dirname, "..")] } },
});
