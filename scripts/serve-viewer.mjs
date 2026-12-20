#!/usr/bin/env node
/**
 * Local static server for the HomeExchange viewer.
 * Default URL: http://localhost:3011
 *
 * Exchange Atlas already uses http://localhost:3010, so this viewer stays on 3011
 * and can run beside that server.
 */

import { createServer } from "node:http";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PUBLIC = join(ROOT, "public");
const DATA = join(ROOT, "data");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 3011);
const BACKUP_NAME = "exchange-atlas-live-backup.json";
const VIEWER_BACKUP = join(DATA, BACKUP_NAME);
const PREVIOUS_BACKUP = join(DATA, "exchange-atlas-live-backup.prev.json");
const DEFAULT_SOURCE = resolve(ROOT, "..", "exchange-atlas-mobile", ".local", BACKUP_NAME);
const SOURCE_BACKUP = process.env.EXCHANGE_ATLAS_SOURCE
  ? resolve(process.env.EXCHANGE_ATLAS_SOURCE)
  : DEFAULT_SOURCE;
const ALLOWED_DATA = new Set([
  BACKUP_NAME,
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

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(payload));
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

function requestCount(payload) {
  return Array.isArray(payload?.requests) ? payload.requests.length : 0;
}

async function refreshLocalBackup() {
  try {
    await stat(SOURCE_BACKUP);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return {
        status: 404,
        body: {
          ok: false,
          error: `Exchange Atlas backup not found at ${SOURCE_BACKUP}`,
        },
      };
    }
    throw error;
  }

  const sourceText = await readFile(SOURCE_BACKUP, "utf8");
  const sourcePayload = JSON.parse(sourceText);
  if (!Array.isArray(sourcePayload.requests)) {
    return {
      status: 400,
      body: { ok: false, error: "The Exchange Atlas file is not a valid backup." },
    };
  }

  await mkdir(DATA, { recursive: true });
  let previousText = "";
  let previousCount = 0;
  try {
    previousText = await readFile(VIEWER_BACKUP, "utf8");
    previousCount = requestCount(JSON.parse(previousText));
    await copyFile(VIEWER_BACKUP, PREVIOUS_BACKUP);
  } catch (error) {
    if (!error || error.code !== "ENOENT") throw error;
  }

  await writeFile(VIEWER_BACKUP, sourceText);
  const count = requestCount(sourcePayload);
  return {
    status: 200,
    body: {
      ok: true,
      count,
      previousCount,
      changed: previousText !== sourceText,
      savedAt: sourcePayload.savedAt || sourcePayload.meta?.savedAt || null,
      source: SOURCE_BACKUP,
    },
  };
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${HOST}:${PORT}`);

    if (url.pathname === "/api/refresh" && request.method === "POST") {
      const result = await refreshLocalBackup();
      sendJson(response, result.status, result.body);
      return;
    }

    if (url.pathname === "/api/data" && request.method === "GET") {
      await sendFile(response, VIEWER_BACKUP);
      return;
    }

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
  console.log(`Update data copies from ${SOURCE_BACKUP}`);
});
