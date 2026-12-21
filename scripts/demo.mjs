// Build an isolated static site. Never expose the development server or repository root.
import { build, preview } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { readFile, writeFile } from "node:fs/promises";

const config = {
  configFile: false,
  root: resolve("demo"),
  envDir: false,
  publicDir: false,
  resolve: { alias: { "@": resolve("src") } },
  build: {
    outDir: resolve("demo/dist"),
    emptyOutDir: true,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  preview: { host: "127.0.0.1", port: 8080, strictPort: true, cors: false },
};
const result = await build({ ...config, plugins: [react(), tailwindcss()] });
// Data URLs keep the file self-contained, including the normally lazy-loaded WebGL scenes.
const dir = config.build.outDir;
let html = await readFile(resolve(dir, "index.html"), "utf8");
for (const file of [result].flat().flatMap((build) => build.output)) {
  if (file.fileName === "index.html") continue;
  const mime = file.type === "chunk" ? "text/javascript" : "text/css";
  if (!/\.(css|js)$/.test(file.fileName) || !html.includes('"/' + file.fileName + '"')) {
    throw new Error("Unbundled demo asset: " + file.fileName);
  }
  const bytes = await readFile(resolve(dir, file.fileName));
  html = html.replace(
    '"/' + file.fileName + '"',
    '"data:' + mime + ";base64," + bytes.toString("base64") + '"',
  );
}
await writeFile(resolve(dir, "Maribly.html"), html);
console.log("Offline file:", resolve(dir, "Maribly.html"));
if (!process.argv.includes("--build-only") && !process.argv.includes("--portable")) {
  const server = await preview(config);
  server.printUrls();
}
