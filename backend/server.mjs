import { createServer } from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve, join, extname, sep } from "node:path";
import { readdir, readFile, stat, realpath } from "node:fs/promises";
import { WebSocketServer } from "ws";
import { validate } from "../contracts/check.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
export async function catalog(folder) {
  const library = new Map();
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (
      !entry.isFile() ||
      !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.json$/.test(entry.name)
    )
      continue;
    const path = join(folder, entry.name);
    if ((await stat(path)).size > 8 * 1024 * 1024)
      throw Error("Oversize file " + entry.name);
    const raw = await readFile(path, "utf8");
    const data = validate(JSON.parse(raw));
    if (data.id + ".json" !== entry.name || library.has(data.id))
      throw Error("Invalid identity " + entry.name);
    library.set(data.id, data);
  }
  return library;
}

export async function serve({
  port = 4173,
  folder = join(root, "samples"),
  dev = false,
} = {}) {
  const dist = resolve(root, "dist");
  const vite = dev
    ? await (
        await import("vite")
      ).createServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      })
    : null;
  let library = await catalog(folder);
  const peers = new WebSocketServer({ noServer: true, maxPayload: 512 });
  const allowed = (req) =>
    ["127.0.0.1", "localhost"].some(
      (host) => req.headers.host === host + ":" + server.address().port,
    ) &&
    (!req.headers.origin ||
      req.headers.origin === "http://" + req.headers.host);
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    const error = (code) => {
      res.writeHead(code);
      res.end();
    };
    if (!allowed(req) || req.method !== "GET") return error(403);
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path.startsWith("/api/")) {
        const result =
          path === "/api/shows"
            ? [...library.values()].map(
                ({ cast, steps, scenes, ...meta }) => meta,
              )
            : path.startsWith("/api/shows/")
              ? library.get(path.slice(11))
              : null;
        if (!result) return error(404);
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return res.end(JSON.stringify(result));
      }
      if (vite) return vite.middlewares(req, res);
      const file = await realpath(
        join(dist, path === "/" ? "index.html" : path),
      );
      const mime = types[extname(file)];
      if (!file.startsWith(dist + sep) || !mime) return error(404);
      const data = await readFile(file);
      res.setHeader("Content-Type", mime);
      res.end(data);
    } catch {
      error(404);
    }
  });
  server.on("upgrade", (req, socket, head) => {
    if (req.url !== "/updates" || !allowed(req)) return socket.destroy();
    peers.handleUpgrade(req, socket, head, (ws) => ws.send("catalog"));
  });
  let checking = false,
    stamp = "";
  async function fingerprint() {
    const entries = await readdir(folder, { withFileTypes: true });
    return JSON.stringify(
      await Promise.all(
        entries
          .filter((e) => e.isFile() && e.name.endsWith(".json"))
          .map(async (e) => {
            const s = await stat(join(folder, e.name));
            return [e.name, s.size, s.mtimeMs];
          }),
      ),
    );
  }
  stamp = await fingerprint();
  const timer = setInterval(async () => {
    if (checking) return;
    checking = true;
    try {
      const next = await fingerprint();
      if (next !== stamp) {
        const fresh = await catalog(folder);
        library = fresh;
        stamp = next;
        for (const peer of peers.clients) peer.send("catalog");
      }
    } catch {
      console.warn(
        "Invalid catalog update. Keeping the last verified catalog.",
      );
    } finally {
      checking = false;
    }
  }, 1500);
  timer.unref();
  server.once("close", () => {
    clearInterval(timer);
    peers.close();
    vite?.close();
  });
  await new Promise((ok, fail) =>
    server.once("error", fail).listen(port, "127.0.0.1", ok),
  );
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const server = await serve({
    port: Number(process.env.PORT || 4173),
    folder: process.env.THEATER_LIBRARY || undefined,
    dev: process.argv.includes("--dev"),
  });
  console.log("agokit Theater  http://127.0.0.1:" + server.address().port);
}
