import fs from "node:fs";
import path from "node:path";
import { chromium, Browser } from "playwright-core";
import { buildPaper } from "./build.js";
import { startStaticServer } from "./preview.js";

function findSystemBrowser(): string | undefined {
  if (process.env.PAPERPRESS_CHROME && fs.existsSync(process.env.PAPERPRESS_CHROME)) {
    return process.env.PAPERPRESS_CHROME;
  }

  const candidates =
    process.platform === "win32"
      ? [
          `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env["ProgramFiles(x86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
          `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
        ]
      : process.platform === "darwin"
        ? [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
          ]
        : [
            "/usr/bin/google-chrome",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
            "/usr/bin/microsoft-edge",
          ];

  return candidates.find((p) => p && fs.existsSync(p));
}

async function launchBrowser(): Promise<Browser> {
  const executablePath = findSystemBrowser();
  if (executablePath) {
    return chromium.launch({ headless: true, executablePath });
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    throw new Error(
      `Could not launch headless Chrome/Edge/Chromium. Install Chrome/Edge, set PAPERPRESS_CHROME, or run "npx playwright install chromium". Original error: ${(err as Error).message}`
    );
  }
}

/**
 * Render each interactive figure component in headless Chromium at 2x DPI
 * and write static PNG fallbacks to <paperDir>/figures/<slug>.png.
 */
export async function captureFigureFallbacks(dir: string): Promise<string[]> {
  const built = await buildPaper(dir);
  const interactive = built.allFigures.filter((f) => f.component && !f.staticOverride);
  if (interactive.length === 0) {
    console.log("[paperpress] No interactive figures require PNG capture.");
    return [];
  }

  const server = await startStaticServer(built.outDir, 0);
  const browser = await launchBrowser();
  const captured: string[] = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 960 },
      deviceScaleFactor: 2,
    });

    const pagesToVisit: Array<{ pageKey: "main" | "supplement"; url: string }> = [
      { pageKey: "main", url: `${server.url}/` },
    ];
    if (built.suppDoc) {
      pagesToVisit.push({ pageKey: "supplement", url: `${server.url}/supplement/` });
    }

    for (const target of pagesToVisit) {
      const pageFigs = interactive.filter((f) => f.page === target.pageKey);
      if (pageFigs.length === 0) continue;

      const page = await context.newPage();
      await page.goto(target.url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);

      for (const fig of pageFigs) {
        if (!fig.mountId) continue;
        const mountLoc = page.locator(`#${fig.mountId}`);
        await mountLoc.waitFor({ state: "visible", timeout: 15000 });
        // Wait until component has rendered child content inside mount
        await page.waitForFunction(
          (id) => {
            const el = document.getElementById(id);
            return Boolean(el && el.childElementCount > 0 && el.getBoundingClientRect().height > 10);
          },
          fig.mountId,
          { timeout: 15000 }
        );
        // Let any animations/ResizeObserver ticks settle
        await page.waitForTimeout(150);

        const outPath = path.resolve(built.config.rootDir, fig.staticFallbackPath);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        await mountLoc.screenshot({ path: outPath });
        captured.push(outPath);
        console.log(`[paperpress] Captured ${fig.displayLabel} -> ${path.relative(built.config.rootDir, outPath)}`);
      }
      await page.close();
    }

    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }

  // Re-run build so the newly captured static PNGs are copied into dist/figures/
  await buildPaper(dir);
  return captured;
}

/**
 * Build the paper and headless-print to a publication PDF (US Letter, 0.65in margins).
 * Automatically triggers @media print so static fallback PNGs are printed crisply.
 */
export async function exportPdf(dir: string, outFile?: string): Promise<string> {
  const built = await buildPaper(dir);

  // Auto-capture missing static PNGs for interactive figures if not yet generated
  const missing = built.allFigures.filter(
    (f) => f.component && !fs.existsSync(path.resolve(built.config.rootDir, f.staticFallbackPath))
  );
  if (missing.length > 0) {
    console.log(`[paperpress] Capturing ${missing.length} missing static figure PNG fallback(s) before PDF export...`);
    await captureFigureFallbacks(dir);
  }

  const server = await startStaticServer(built.outDir, 0);
  const browser = await launchBrowser();

  const defaultName = `${path.basename(built.config.entry, path.extname(built.config.entry))}.pdf`;
  const pdfPath = outFile ? path.resolve(outFile) : path.join(built.outDir, defaultName);

  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await page.goto(`${server.url}/`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMedia({ media: "print" });
    // Ensure static fallback images finish loading after print media unhides them
    await page.evaluate(async () => {
      const imgs = Array.from(document.querySelectorAll("img.press-static-fallback, img.press-figure-img"));
      await Promise.all(
        imgs.map((img) => {
          const el = img as HTMLImageElement;
          el.loading = "eager";
          if (el.complete && el.naturalWidth > 0) return Promise.resolve();
          return new Promise<void>((res) => {
            el.addEventListener("load", () => res(), { once: true });
            el.addEventListener("error", () => res(), { once: true });
          });
        })
      );
    });

    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    await page.pdf({
      path: pdfPath,
      format: "Letter",
      margin: { top: "0.65in", right: "0.65in", bottom: "0.65in", left: "0.65in" },
      printBackground: true,
    });
    console.log(`[paperpress] Exported PDF -> ${pdfPath}`);
  } finally {
    await browser.close();
    await server.close();
  }

  return pdfPath;
}
