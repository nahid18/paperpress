import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { buildPaper } from "./build.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".csv": "text/csv; charset=utf-8",
};

export interface StaticServerHandle {
  server: http.Server;
  url: string;
  port: number;
  close: () => Promise<void>;
}

/**
 * Lightweight zero-dependency HTTP server for static paper bundles.
 * Supports optional Server-Sent Events (/___paperpress_events) for live reload.
 */
export async function startStaticServer(
  rootDir: string,
  port = 0,
  sseClients?: Set<http.ServerResponse>
): Promise<StaticServerHandle> {
  const absRoot = path.resolve(rootDir);

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    if (sseClients && reqUrl.pathname === "/__paperpress_events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    let pathname = decodeURIComponent(reqUrl.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";

    let filePath = path.normalize(path.join(absRoot, pathname));
    if (!filePath.startsWith(absRoot)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Not Found: ${pathname}`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  return {
    server,
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`,
    close: () =>
      new Promise<void>((resolve) => {
        if (sseClients) {
          for (const c of sseClients) c.end();
          sseClients.clear();
        }
        server.close(() => resolve());
      }),
  };
}

export async function startPreviewServer(dir: string, port = 8000): Promise<StaticServerHandle> {
  const result = await buildPaper(dir, { liveReload: true });
  const sseClients = new Set<http.ServerResponse>();
  const handle = await startStaticServer(result.outDir, port, sseClients);

  const absRoot = result.config.rootDir;
  const absOut = result.outDir;

  let debounce: NodeJS.Timeout | null = null;
  const triggerRebuild = (changed: string) => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(async () => {
      try {
        const rebuilt = await buildPaper(dir, { liveReload: true });
        console.log(`[paperpress] Rebuilt in ${rebuilt.durationMs}ms (${changed})`);
        for (const client of sseClients) {
          client.write("data: reload\n\n");
        }
      } catch (err) {
        console.error(`[paperpress] Build error:`, (err as Error).message);
      }
    }, 120);
  };

  try {
    const watcher = fs.watch(absRoot, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      const full = path.resolve(absRoot, filename);
      if (full.startsWith(absOut) || filename.includes("node_modules") || filename.startsWith(".git")) return;
      triggerRebuild(filename);
    });
    handle.server.on("close", () => watcher.close());
  } catch {
    console.warn("[paperpress] Recursive fs.watch unavailable on this platform; manual reload required.");
  }

  console.log(`[paperpress] Built "${result.mainDoc.frontmatter.title}" in ${result.durationMs}ms`);
  console.log(`[paperpress] Live preview at ${handle.url}/ (watching ${absRoot})`);
  return handle;
}
