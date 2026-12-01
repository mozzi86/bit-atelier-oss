// expose-bilder.mjs — renders the exposé pictures of the saved viewpoints of one project into a folder,
// without anyone clicking in a browser.
//
// It drives the same button as a person would ("Exposé-Bilder der gespeicherten Blickpunkte" in the building
// model of the Komplex-Designer), so the pictures are exactly what the app renders: there is no second renderer.
// The downloads go straight to the target folder instead of the user's Downloads.
//
// In:  --projekt <id>   project id (localStorage `currentProjectId`)
//      --ziel <folder>  target folder (created if missing; existing pictures of the same name are replaced)
//      --praefix <text> file name prefix, default "Expose_"
//      --basis <url>    running app, default http://localhost:5173; if nothing answers there, `npm run dev`
//                       is started for the run and stopped afterwards
// Out: <ziel>/<praefix><viewpoint name>.png (3200 × 2000), one line per picture on stdout, exit 1 on failure.
//
// Usage:  node scripts/expose-bilder.mjs --projekt <id> --ziel <folder> [--praefix BV_] [--basis http://localhost:5173]

import { chromium } from "@playwright/test";
import { spawn, execSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name, fallback = "") => { const i = process.argv.indexOf(`--${name}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; };
const PROJEKT = arg("projekt"), ZIEL = arg("ziel"), PRAEFIX = arg("praefix", "Expose_"), BASIS = arg("basis", "http://localhost:5173").replace(/\/$/, "");
if (!PROJEKT || !ZIEL) { console.error("Usage: node scripts/expose-bilder.mjs --projekt <id> --ziel <folder> [--praefix <text>] [--basis <url>]"); process.exit(1); }

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_LOG = path.join(os.tmpdir(), "expose-bilder-server.log");
const KNOPF = "Exposé-Bilder der gespeicherten Blickpunkte";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const erreichbar = async () => { try { const r = await fetch(BASIS, { signal: AbortSignal.timeout(10000) }); return r.status < 500; } catch { return false; } };

let server = null;
const serverStoppen = () => {
  if (!server) return;
  try { if (process.platform === "win32") execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: "ignore" }); else process.kill(-server.pid, "SIGTERM"); } catch { /* already gone */ }
  server = null;
};

async function lauf() {
  // a dev server that is just starting answers late: ask for 20 s before starting a second one, which would fail on the busy ports
  for (let i = 0; i < 4 && !(await erreichbar()); i += 1) await sleep(5000);
  if (!(await erreichbar())) {
    console.log(`Nothing answers at ${BASIS}: starting "npm run dev" for this run`);
    const log = openSync(SERVER_LOG, "w"); // what the server says, in case it does not come up
    server = spawn("npm run dev", { cwd: WURZEL, shell: true, stdio: ["ignore", log, log], detached: process.platform !== "win32" });
    for (let i = 0; i < 60 && !(await erreichbar()); i += 1) await sleep(2000);
    if (!(await erreichbar())) throw new Error(`The app did not come up at ${BASIS} within 2 minutes; server output: ${SERVER_LOG}`);
  }
  mkdirSync(ZIEL, { recursive: true });
  // a real GPU where there is one: the picture is a 3200 × 2000 WebGL render with shadows and ambient occlusion
  const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
    await context.addInitScript((id) => { try { globalThis.localStorage.setItem("currentProjectId", id); } catch { /* storage blocked */ } }, PROJEKT);
    const page = await context.newPage();
    const fehler = [];
    page.on("pageerror", (e) => fehler.push(String(e)));
    /** @type {Promise<string>[]} */
    const gespeichert = [];
    let letzter = Date.now();
    page.on("download", (d) => {
      letzter = Date.now();
      // "Expose_<name>_<yyyymmdd>.png" → "<praefix><name>.png"
      const name = d.suggestedFilename().replace(/^Expose_/, "").replace(/_\d{8}(?=\.png$)/, "");
      const ziel = path.join(ZIEL, `${PRAEFIX}${name}`);
      gespeichert.push(d.saveAs(ziel).then(() => ziel));
    });
    await page.goto(`${BASIS}/ComplexDesigner?tab=bim`, { waitUntil: "domcontentloaded", timeout: 180_000 }); // a freshly started dev server bundles on the first request
    const knopf = page.getByRole("button", { name: KNOPF });
    await knopf.waitFor({ state: "visible", timeout: 120_000 });
    await sleep(3000); // the 3D scene builds after the panel is there
    await knopf.click();
    // done when at least one picture arrived and nothing new came for 25 s; give up after 5 minutes
    const start = Date.now();
    while (Date.now() - start < 300_000) {
      await sleep(1000);
      if (gespeichert.length > 0 && Date.now() - letzter > 25_000) break;
      if (gespeichert.length === 0 && Date.now() - start > 120_000) break;
    }
    const dateien = await Promise.all(gespeichert);
    if (dateien.length === 0) throw new Error(`No picture arrived. Page errors: ${fehler.join(" | ") || "none"} — does the project have saved viewpoints?`);
    for (const f of dateien) console.log(f);
    console.log(`${dateien.length} pictures in ${ZIEL}`);
  } finally {
    await browser.close();
  }
}

lauf().then(() => { serverStoppen(); process.exit(0); }, (e) => { console.error(`FEHLER: ${e.message}`); serverStoppen(); process.exit(1); });
