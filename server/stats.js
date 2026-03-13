// ─────────────────────────────────────────────
//  SysCanvas — stats.js
//  Collects CPU, RAM, Network, Battery every 1s
// ─────────────────────────────────────────────
const si = require("systeminformation");
const os = require("os");

// Cache previous network stats to calculate speed
let prevNetStats = null;
let prevNetTime = Date.now();

// Format uptime into Xd Xh Xm Xs
function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

// Collect all stats and return a clean object
async function getStats() {
  try {
    // Run all queries in parallel for speed
    const [cpuLoad, mem, battery, netStats, cpuTemp, osInfo] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.battery(),
      si.networkStats(),
      si.cpuTemperature().catch(() => ({ main: null })),
      si.osInfo().catch(() => ({ hostname: os.hostname(), platform: os.platform() })),
    ]);

    // ── CPU ──────────────────────────────────────
    const cpuPercent = Math.round(cpuLoad.currentLoad);
    const cpuCores = cpuLoad.cpus
      ? cpuLoad.cpus.map((c) => Math.round(c.load))
      : [];

    // ── Memory ───────────────────────────────────
    const ramTotal = mem.total;
    const ramUsed = mem.active;
    const ramFree = mem.available;
    const ramPercent = Math.round((ramUsed / ramTotal) * 100);
    const toGB = (bytes) => (bytes / 1024 / 1024 / 1024).toFixed(1);

    // ── Network Speed ─────────────────────────────
    let downloadMBps = 0;
    let uploadMBps = 0;
    let netInterface = "—";

    if (netStats && netStats.length > 0) {
      // Pick the first active interface
      const net = netStats.find((n) => n.iface && n.rx_bytes > 0) || netStats[0];
      netInterface = net.iface || "—";

      const now = Date.now();
      const elapsed = (now - prevNetTime) / 1000; // seconds

      if (prevNetStats) {
        const prevNet = prevNetStats.find((n) => n.iface === netInterface) || prevNetStats[0];
        if (prevNet) {
          const rxDelta = Math.max(0, net.rx_bytes - prevNet.rx_bytes);
          const txDelta = Math.max(0, net.tx_bytes - prevNet.tx_bytes);
          downloadMBps = ((rxDelta / elapsed) / 1024 / 1024).toFixed(2);
          uploadMBps = ((txDelta / elapsed) / 1024 / 1024).toFixed(2);
        }
      }

      prevNetStats = netStats;
      prevNetTime = now;
    }

    // ── Battery ───────────────────────────────────
    const batteryData = {
      hasBattery: battery.hasBattery || false,
      percent: battery.percent || 0,
      isCharging: battery.isCharging || false,
      timeRemaining: battery.timeRemaining || null, // minutes
    };

    // Format time remaining
    if (batteryData.timeRemaining && batteryData.timeRemaining > 0) {
      const h = Math.floor(batteryData.timeRemaining / 60);
      const m = batteryData.timeRemaining % 60;
      batteryData.timeStr = h > 0 ? `${h}h ${m}m remaining` : `${m}m remaining`;
    } else {
      batteryData.timeStr = batteryData.isCharging ? "Charging…" : "Calculating…";
    }

    // ── CPU Temp ──────────────────────────────────
    const cpuTempC = cpuTemp.main ? Math.round(cpuTemp.main) : null;

    // ── Return full payload ───────────────────────
    return {
      timestamp: Date.now(),
      hostname: osInfo.hostname || os.hostname(),
      platform: osInfo.platform || os.platform(),
      uptime: formatUptime(os.uptime()),

      cpu: {
        percent: cpuPercent,
        cores: cpuCores,
        tempC: cpuTempC,
      },

      ram: {
        percent: ramPercent,
        usedGB: parseFloat(toGB(ramUsed)),
        totalGB: parseFloat(toGB(ramTotal)),
        freeGB: parseFloat(toGB(ramFree)),
      },

      network: {
        interface: netInterface,
        downloadMBps: parseFloat(downloadMBps),
        uploadMBps: parseFloat(uploadMBps),
      },

      battery: batteryData,
    };
  } catch (err) {
    console.error("[stats] Error collecting stats:", err.message);
    return null;
  }
}

module.exports = { getStats };
