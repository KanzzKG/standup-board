/* Standup Board — backend.
   REST API on the node:http module, no dependencies. It also serves the
   frontend, so a single deployed service covers the whole project.

   Endpoints:
     GET    /api/health
     GET    /api/items              (optional ?owner=Aidai or ?state=blocked)
     GET    /api/summary            counts per state
     POST   /api/items              { owner, text, state, blocker }
     PATCH  /api/items/:id          { state }
     DELETE /api/items/:id
*/

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "data.json");
const PUBLIC_DIR = path.join(__dirname, "..", "frontend");
const STATES = ["today", "blocked", "done"];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

async function readItems() {
  try {
    return JSON.parse(await fsp.readFile(DATA_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

async function writeItems(items) {
  await fsp.writeFile(DATA_FILE, JSON.stringify(items, null, 2) + "\n");
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body);
}

function body(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > limit) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error("body is not valid json"));
      }
    });
    req.on("error", reject);
  });
}

function validate(input) {
  const errors = [];
  const owner = typeof input.owner === "string" ? input.owner.trim() : "";
  const text = typeof input.text === "string" ? input.text.trim() : "";
  const blocker = typeof input.blocker === "string" ? input.blocker.trim() : "";
  const state = STATES.includes(input.state) ? input.state : "today";

  if (!owner) errors.push("owner is required");
  if (!text) errors.push("text is required");
  if (text.length > 200) errors.push("text must be 200 characters or fewer");
  if (state === "blocked" && !blocker) errors.push("a blocked update needs a blocker");

  return { errors, item: { owner, text, state, blocker: state === "done" ? "" : blocker } };
}

function serveStatic(res, urlPath) {
  const relative = urlPath === "/" ? "index.html" : decodeURIComponent(urlPath.slice(1));
  const target = path.join(PUBLIC_DIR, relative);

  if (!target.startsWith(PUBLIC_DIR + path.sep) && target !== PUBLIC_DIR) {
    return send(res, 403, { error: "forbidden" });
  }

  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("not found");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(target)] || "application/octet-stream",
      "Content-Length": stat.size,
    });
    fs.createReadStream(target).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const { pathname } = url;

  if (req.method === "OPTIONS") return send(res, 204, {});

  try {
    if (pathname === "/api/health") {
      return send(res, 200, { status: "ok", uptime: Math.round(process.uptime()) });
    }

    if (pathname === "/api/summary" && req.method === "GET") {
      const items = await readItems();
      const summary = { today: 0, blocked: 0, done: 0, total: items.length };
      items.forEach((i) => { if (summary[i.state] !== undefined) summary[i.state] += 1; });
      return send(res, 200, summary);
    }

    if (pathname === "/api/items" && req.method === "GET") {
      let items = await readItems();
      const owner = url.searchParams.get("owner");
      const state = url.searchParams.get("state");
      if (owner) items = items.filter((i) => i.owner.toLowerCase() === owner.toLowerCase());
      if (state) items = items.filter((i) => i.state === state);
      return send(res, 200, items);
    }

    if (pathname === "/api/items" && req.method === "POST") {
      const { errors, item } = validate(await body(req));
      if (errors.length) return send(res, 400, { errors });

      const saved = { id: crypto.randomUUID(), postedAt: new Date().toISOString(), ...item };
      const items = await readItems();
      items.unshift(saved);
      await writeItems(items);
      return send(res, 201, saved);
    }

    if (pathname.startsWith("/api/items/") && req.method === "PATCH") {
      const id = decodeURIComponent(pathname.slice("/api/items/".length));
      const patch = await body(req);
      if (!STATES.includes(patch.state)) {
        return send(res, 400, { errors: ["state must be one of " + STATES.join(", ")] });
      }
      const items = await readItems();
      const item = items.find((i) => i.id === id);
      if (!item) return send(res, 404, { error: "no such update" });
      item.state = patch.state;
      if (item.state === "done") item.blocker = "";
      await writeItems(items);
      return send(res, 200, item);
    }

    if (pathname.startsWith("/api/items/") && req.method === "DELETE") {
      const id = decodeURIComponent(pathname.slice("/api/items/".length));
      const items = await readItems();
      const left = items.filter((i) => i.id !== id);
      if (left.length === items.length) return send(res, 404, { error: "no such update" });
      await writeItems(left);
      return send(res, 200, { deleted: id });
    }

    if (pathname.startsWith("/api/")) return send(res, 404, { error: "unknown endpoint" });

    return serveStatic(res, pathname);
  } catch (err) {
    return send(res, 400, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Standup Board API listening on http://localhost:${PORT}`);
});
