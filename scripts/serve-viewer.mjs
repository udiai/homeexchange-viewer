#!/usr/bin/env node
/**
 * Local static server for the HomeExchange viewer.
 * Default URL: http://localhost:3011
 *
 * Exchange Atlas already uses http://localhost:3010, so this viewer stays on 3011
 * and can run beside that server.
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PUBLIC = join(ROOT, "public");
const DATA = join(ROOT, "data");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 3011);
const ALLOWED_DATA = new Set([
  "exchange-atlas-live-backup.json",
  "sample-exchange-atlas.json",
]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function safeJoin(base, requestPath) {
  const decoded = decodeURIComponent(requestPath.split("?")[0]);
  const cleaned = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  const resolved = resolve(base, `.${cleaned.startsWith("/") ? cleaned : `/${cleaned}`}`);
  if (resolved !== base && !resolved.startsWith(base + sep)) {
    return null;
  }
  return resolved;
}

async function sendFile(response, filePath) {
  const info = await stat(filePath);
  if (!info.isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  const body = await readFile(filePath);
  response.writeHead(200, {
    "content-type": MIME[extname(filePath)] || "application/octet-stream",
    "cache-control": "no-store",
  });
  response.end(body);
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${HOST}:${PORT}`);
    if (url.pathname.startsWith("/local-data/")) {
      const name = url.pathname.slice("/local-data/".length);
      if (!ALLOWED_DATA.has(name)) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }
      await sendFile(response, join(DATA, name));
      return;
    }

    const relative = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = safeJoin(PUBLIC, relative);
    if (!filePath) {
      response.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      response.end("Bad path");
      return;
    }
    await sendFile(response, filePath);
  } catch (error) {
    response.writeHead(error && error.code === "ENOENT" ? 404 : 500, {
      "content-type": "text/plain; charset=utf-8",
    });
    response.end(error && error.code === "ENOENT" ? "Not found" : "Server error");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`HomeExchange viewer: http://localhost:${PORT}`);
  console.log("Place the real backup at data/exchange-atlas-live-backup.json");
});
