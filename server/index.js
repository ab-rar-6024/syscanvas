// ─────────────────────────────────────────────
//  SysCanvas — server/index.js
//  Express server + WebSocket broadcaster
// ─────────────────────────────────────────────
const express = require("express");
const http = require("http");
const path = require("path");
const { WebSocketServer } = require("ws");
const { getStats } = require("./stats");

const PORT = process.env.PORT || 3000;
const POLL_INTERVAL = 1000; // 1 second

const app = express();
const server = http.createServer(app);

// ── Static file serving ───────────────────────
// Serves client/index.html and any theme files
app.use(express.static(path.join(__dirname, "../client")));
app.use("/themes", express.static(path.join(__dirname, "../themes")));

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

// One-shot REST snapshot (useful for debugging)
app.get("/api/stats", async (req, res) => {
  const stats = await getStats();
  res.json(stats);
});

// ── WebSocket server ───────────────────────────
const wss = new WebSocketServer({ server });

wss.on("connection", (ws, req) => {
  const ip = req.socket.remoteAddress;
  console.log(`[ws] Client connected: ${ip}  (total: ${wss.clients.size})`);

  // Send current stats immediately on connect
  getStats().then((stats) => {
    if (stats && ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(stats));
    }
  });

  ws.on("close", () => {
    console.log(`[ws] Client disconnected (total: ${wss.clients.size})`);
  });

  ws.on("error", (err) => {
    console.error("[ws] Error:", err.message);
  });
});

// Broadcast stats to all connected clients
function broadcast(data) {
  const payload = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) {
      client.send(payload);
    }
  });
}

// ── Polling loop ───────────────────────────────
let pollTimer = null;

async function startPolling() {
  // Warm-up: first call initializes network delta baseline
  await getStats();
  console.log("[stats] Baseline captured. Starting live broadcast…");

  pollTimer = setInterval(async () => {
    if (wss.clients.size === 0) return; // skip if nobody's listening
    const stats = await getStats();
    if (stats) broadcast(stats);
  }, POLL_INTERVAL);
}

// ── Start ──────────────────────────────────────
server.listen(PORT, () => {
  console.log(`\n  ╔══════════════════════════════════╗`);
  console.log(`  ║        SysCanvas is running       ║`);
  console.log(`  ╠══════════════════════════════════╣`);
  console.log(`  ║  Dashboard → http://localhost:${PORT}  ║`);
  console.log(`  ║  WebSocket → ws://localhost:${PORT}    ║`);
  console.log(`  ╚══════════════════════════════════╝\n`);
  startPolling();
});

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n[server] Shutting down…");
  clearInterval(pollTimer);
  wss.close(() => {
    server.close(() => process.exit(0));
  });
});
