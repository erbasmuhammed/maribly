/**
 * Captures the documentation screenshots and the manuscript figure images from the local demo stack (127.0.0.1 only),
 * signed in as the demo owner "Analyst".
 *   node scripts/dev/demo-stack/capture-screenshots.mjs --out <dir> [--figures <dir>] [--login /tmp/maribly-demo/demo-login.txt] [--only feed,news-item]
 * Needs Playwright (PLAYWRIGHT_CORE=<path to playwright or playwright-core>, default "playwright") and a Chromium build
 * (CHROMIUM; Playwright's own browser when unset). Item ids are looked up by title through the demo gateway, so no ids
 * need to be passed. Documentation images: PNG at 1568 × 744, converted to JPEG afterwards. Figures: PNG at 2× scale.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright");

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const out = arg("--out", "docs/screenshots");
const figures = arg("--figures", "");
const only = arg("--only", "")?.split(",").filter(Boolean);
const [email, password] = readFileSync(arg("--login", "/tmp/maribly-demo/demo-login.txt"), "utf8").trim().split("\n");
const base = arg("--base", "http://127.0.0.1:8080");
const gateway = process.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(gateway))
  throw new Error("Screenshots are captured from the local demo stack only.");
mkdirSync(out, { recursive: true });
if (figures) mkdirSync(figures, { recursive: true });

// The CISA lwIP/MQTT advisory ICSA-26-265-01 (use case 1, manuscript figures 3-5): its feed item and report ids.
async function lwip() {
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
  const r = await fetch(`${gateway}/rest/v1/feed_items?select=id,report_id&title=eq.${encodeURIComponent("lwIP TCP/IP Stack MQTT Client Application")}`, { headers: { apikey: key, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY ?? key}` } });
  const [row] = await r.json();
  if (!row) throw new Error("The lwIP/MQTT item is not in the demo database; run seed-demo.ts first.");
  return { item: row.id, report: row.report_id };
}
const ids = await lwip();

const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function signedIn(viewport, deviceScaleFactor) {
  const page = await browser.newPage({ viewport, deviceScaleFactor, colorScheme: "dark", locale: "en-GB", timezoneId: "Europe/Tallinn" });
  page.on("pageerror", (e) => console.error("pageerror:", e.message.split("\n")[0]));
  // Nothing outside the local stack is loaded except the app's own web fonts (no publisher images or tiles).
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost|fonts\.googleapis\.com|fonts\.gstatic\.com)/, (r) => r.abort());
  await page.goto(`${base}/auth`);
  await page.waitForLoadState("networkidle"); await page.waitForTimeout(3000); // let the form hydrate
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  try { await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 45000 }); }
  catch (e) { await page.screenshot({ path: `${out}/_signin-failed.png` }); throw e; }
  // Dismiss the first-run tour; keep the navigation open as in the earlier documentation screenshots.
  await page.waitForTimeout(3000);
  const skip = page.getByRole("button", { name: "Skip" });
  if (await skip.count()) await skip.first().click();
  return page;
}

const docs = [
  { name: "dashboard", path: "/", wait: 7000 },
  { name: "feed", path: "/feed", wait: 6000 },
  { name: "news-item", path: `/news/${ids.item}`, wait: 9000 },
  { name: "new-attack-paths", path: "/gaps", wait: 6000 },
  { name: "ship", path: `/architecture?item=${ids.report}`, wait: 12000 },
  { name: "incident-map", path: "/map", wait: 8000 },
  { name: "pipeline", path: "/settings?tab=pipeline", wait: 6000 },
  { name: "scenario-ais", path: "/scenarios?s=ais_spoofing", wait: 6000, play: 9000 },
  { name: "scenario-propulsion", path: "/scenarios?s=propulsion_tampering", wait: 6000, play: 12000 },
];
const page = await signedIn({ width: 1568, height: 744 }, 1);
const pin = page.locator('button[title="Keep navigation open"]');
if (await pin.count()) await pin.first().click();
await page.waitForTimeout(800);
for (const s of docs) {
  if (only?.length && !only.includes(s.name)) continue;
  await page.goto(`${base}${s.path}`);
  await page.waitForTimeout(s.wait);
  if (s.play) {
    const play = page.getByRole("button", { name: "Play", exact: true });
    if (await play.count()) { await play.first().scrollIntoViewIfNeeded(); await play.first().click(); await page.waitForTimeout(s.play); }
    const pause = page.getByRole("button", { name: "Pause", exact: true });
    if (await pause.count()) await pause.first().click();
    // Frame the replay: its canvas in the middle of the view.
    const canvas = page.locator("main canvas").first();
    if (await canvas.count()) await canvas.evaluate((n) => n.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(1200);
  }
  await page.screenshot({ path: `${out}/${s.name}.png` });
  console.log(`captured ${s.name} (${s.path})`);
}
await page.close();

// Manuscript figures (same item, current interface): main content only, without the navigation rail.
if (figures) {
  const fig = await signedIn({ width: 1440, height: 860 }, 2);
  const shots = [
    { name: "fig3-news-reader", path: `/news/${ids.item}`, wait: 10000 },
    { name: "fig4-ship-replay", path: `/architecture?item=${ids.report}`, wait: 14000, scrollTo: "main canvas" },
    { name: "fig5-evidence-baseline", path: `/news/${ids.item}?view=analysis`, wait: 9000, scrollTo: "text=Report text" },
  ];
  for (const s of shots) {
    await fig.goto(`${base}${s.path}`);
    await fig.waitForTimeout(s.wait);
    if (s.scrollTo) { const el = fig.locator(s.scrollTo).first(); if (await el.count()) { await el.evaluate((n) => n.scrollIntoView({ block: "start" })); await fig.evaluate(() => window.scrollBy(0, -90)); await fig.waitForTimeout(1500); } }
    const main = await fig.locator("main").first().boundingBox();
    const x = Math.max(0, Math.round(main?.x ?? 0));
    await fig.screenshot({ path: `${figures}/${s.name}.png`, clip: { x, y: 64, width: 1440 - x, height: 860 - 64 } });
    console.log(`captured ${s.name} (${s.path})`);
  }
}
await browser.close();
