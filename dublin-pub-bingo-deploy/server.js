const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const port = Number(process.env.PORT || 4173);
const root = __dirname;
const stateFile = process.env.GAME_STATE_FILE || path.join(root, "game-state.json");
const adminPassword = process.env.ADMIN_PASSWORD || "Westies1";
const clients = new Set();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8"
};

let state = loadState();

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, "utf8"));
  } catch {
    return { players: {} };
  }
}

function saveState() {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100_000) {
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function sanitizeName(name) {
  return String(name || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
}

function cleanMarked(marked) {
  if (!Array.isArray(marked)) {
    return [];
  }

  return [...new Set(marked)]
    .map(Number)
    .filter((index) => Number.isInteger(index) && index >= 0 && index < 20);
}

function completedCard(marked) {
  return marked.length === 20 ? 1 : 0;
}

function leaderboard() {
  return Object.values(state.players)
    .map((player) => ({
      id: player.id,
      name: player.name,
      marked: player.marked.length,
      bingos: completedCard(player.marked),
      updatedAt: player.updatedAt
    }))
    .sort((a, b) => b.bingos - a.bingos || b.marked - a.marked || a.updatedAt - b.updatedAt);
}

function adminPlayers() {
  return leaderboard().map((leader) => ({
    ...leader,
    markedItems: state.players[leader.id].marked
  }));
}

function isAdmin(body) {
  return body && body.password === adminPassword;
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function broadcast() {
  const payload = `event: leaderboard\ndata: ${JSON.stringify({ players: leaderboard() })}\n\n`;
  for (const client of clients) {
    client.write(payload);
  }
}

async function handleApi(request, response, url) {
  if (request.method === "GET" && url.pathname === "/api/leaderboard") {
    sendJson(response, 200, { players: leaderboard() });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/events") {
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    clients.add(response);
    response.write(`event: leaderboard\ndata: ${JSON.stringify({ players: leaderboard() })}\n\n`);
    request.on("close", () => clients.delete(response));
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/admin/login") {
    const body = await readBody(request);
    sendJson(response, isAdmin(body) ? 200 : 401, isAdmin(body) ? { ok: true } : { error: "Wrong password" });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/admin/players") {
    const body = await readBody(request);

    if (!isAdmin(body)) {
      sendJson(response, 401, { error: "Wrong password" });
      return;
    }

    sendJson(response, 200, { players: adminPlayers() });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/players") {
    const body = await readBody(request);
    const name = sanitizeName(body.name);

    if (!name) {
      sendJson(response, 400, { error: "Name is required" });
      return;
    }

    const id = crypto.randomUUID();
    const player = {
      id,
      name,
      marked: cleanMarked(body.marked),
      updatedAt: Date.now()
    };

    state.players[id] = player;
    saveState();
    broadcast();
    sendJson(response, 201, player);
    return;
  }

  const playerMatch = url.pathname.match(/^\/api\/players\/([^/]+)$/);
  if (request.method === "PUT" && playerMatch) {
    const id = playerMatch[1];
    const player = state.players[id];

    if (!player) {
      sendJson(response, 404, { error: "Player not found" });
      return;
    }

    const body = await readBody(request);
    player.marked = cleanMarked(body.marked);
    player.updatedAt = Date.now();
    saveState();
    broadcast();
    sendJson(response, 200, player);
    return;
  }

  const adminPlayerMatch = url.pathname.match(/^\/api\/admin\/players\/([^/]+)$/);
  if ((request.method === "PUT" || request.method === "DELETE") && adminPlayerMatch) {
    const id = adminPlayerMatch[1];
    const body = await readBody(request);

    if (!isAdmin(body)) {
      sendJson(response, 401, { error: "Wrong password" });
      return;
    }

    const player = state.players[id];
    if (!player) {
      sendJson(response, 404, { error: "Player not found" });
      return;
    }

    if (request.method === "DELETE") {
      delete state.players[id];
      saveState();
      broadcast();
      sendJson(response, 200, { ok: true });
      return;
    }

    const name = sanitizeName(body.name);
    if (!name) {
      sendJson(response, 400, { error: "Name is required" });
      return;
    }

    player.name = name;
    player.marked = cleanMarked(body.marked);
    player.updatedAt = Date.now();
    saveState();
    broadcast();
    sendJson(response, 200, player);
    return;
  }

  sendJson(response, 404, { error: "Not found" });
}

function serveStatic(request, response, url) {
  const requestedPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(root, requestedPath));

  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream"
    });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
      return;
    }

    serveStatic(request, response, url);
  } catch {
    sendJson(response, 500, { error: "Server error" });
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Dublin Pub Bingo running at http://localhost:${port}`);
});
