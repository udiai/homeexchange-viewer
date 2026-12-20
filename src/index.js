/**
 * Cloudflare Worker for the HomeExchange viewer.
 * Personal request data stays in KV and is served only after the owner signs in.
 */

const DATA_KEY = "exchange-atlas-live-backup";
const COOKIE_NAME = "hx_owner";

function securityHeaders(headers = new Headers()) {
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Cache-Control", "no-store");
  return headers;
}

function loginPage(message = "") {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>HomeExchange Viewer sign in</title>
    <style>
      body { font-family: sans-serif; max-width: 28rem; margin: 4rem auto; padding: 0 1rem; }
      input, button { width: 100%; padding: 0.6rem; margin-top: 0.6rem; }
      .error { color: #842029; }
    </style>
  </head>
  <body>
    <h1>HomeExchange Request Viewer</h1>
    <p>This hosted viewer is private. Enter the owner password.</p>
    ${message ? `<p class="error">${message}</p>` : ""}
    <form method="post" action="/login">
      <input type="password" name="password" autocomplete="current-password" required />
      <button type="submit">Sign in</button>
    </form>
  </body>
</html>`;
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const parts = raw.split(";").map((part) => part.trim());
  for (const part of parts) {
    if (part.startsWith(`${name}=`)) return decodeURIComponent(part.slice(name.length + 1));
  }
  return "";
}

async function isOwner(request, env) {
  if (!env.OWNER_PASSWORD) return false;
  const expected = await sha256Hex(`homeexchange:${env.OWNER_PASSWORD}`);
  return readCookie(request, COOKIE_NAME) === expected;
}

async function readBackup(env) {
  if (!env.VIEWER_DATA) return null;
  return env.VIEWER_DATA.get(DATA_KEY);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/login" && request.method === "GET") {
      return new Response(loginPage(), {
        headers: securityHeaders(new Headers({ "content-type": "text/html; charset=utf-8" })),
      });
    }

    if (url.pathname === "/login" && request.method === "POST") {
      const form = await request.formData();
      const password = String(form.get("password") || "");
      if (!env.OWNER_PASSWORD || password !== env.OWNER_PASSWORD) {
        return new Response(loginPage("That password did not match."), {
          status: 401,
          headers: securityHeaders(new Headers({ "content-type": "text/html; charset=utf-8" })),
        });
      }
      const token = await sha256Hex(`homeexchange:${env.OWNER_PASSWORD}`);
      return new Response(null, {
        status: 302,
        headers: securityHeaders(
          new Headers({
            Location: "/",
            "Set-Cookie": `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/`,
          }),
        ),
      });
    }

    if (!(await isOwner(request, env))) {
      if (url.pathname.startsWith("/api/")) {
        return new Response(JSON.stringify({ ok: false, error: "Sign in required." }), {
          status: 401,
          headers: securityHeaders(new Headers({ "content-type": "application/json; charset=utf-8" })),
        });
      }
      return new Response(null, {
        status: 302,
        headers: securityHeaders(new Headers({ Location: "/login" })),
      });
    }

    if (url.pathname === "/api/data" || url.pathname === "/api/refresh") {
      const backup = await readBackup(env);
      if (!backup) {
        return new Response(JSON.stringify({ ok: false, error: "No hosted backup is stored yet." }), {
          status: 404,
          headers: securityHeaders(new Headers({ "content-type": "application/json; charset=utf-8" })),
        });
      }
      if (url.pathname === "/api/refresh") {
        const payload = JSON.parse(backup);
        return new Response(
          JSON.stringify({
            ok: true,
            count: Array.isArray(payload.requests) ? payload.requests.length : 0,
            changed: false,
            savedAt: payload.savedAt || payload.meta?.savedAt || null,
          }),
          { headers: securityHeaders(new Headers({ "content-type": "application/json; charset=utf-8" })) },
        );
      }
      return new Response(backup, {
        headers: securityHeaders(new Headers({ "content-type": "application/json; charset=utf-8" })),
      });
    }

    if (url.pathname.startsWith("/local-data/") || url.pathname.startsWith("/data/")) {
      return new Response("Personal request data is not served as a static file.", {
        status: 404,
        headers: securityHeaders(new Headers({ "content-type": "text/plain; charset=utf-8" })),
      });
    }

    const response = await env.ASSETS.fetch(request);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: securityHeaders(new Headers(response.headers)),
    });
  },
};
