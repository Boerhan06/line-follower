const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const DASHBOARD_DIR = path.join(__dirname, "dashboard");
const START_TIME = Date.now();

const sim = {
  device: "ESP32-S3 (Simulator)",
  isSimulator: true,
  mode: "IDLE",
  state: "SIAGA",
  lineSensors: [0, 0, 1, 0, 0],
  lineDetected: true,
  lineError: 0,
  flameDetected: false,
  flameRaw: 3980,
  fanOn: false,
  fanPwm: 0,
  fanTargetPwm: 100,
  leftPwm: 0,
  rightPwm: 0,
  baseSpeed: 135,
  pid: { kp: 38.0, ki: 0.0, kd: 18.0 },
  manualCmd: "STOP",
  manualSpeed: 135,
  lastManualAt: 0,
  extinguishing: false,
  flameClearedAt: 0,
  trackPhase: 0,
  lastError: 0,
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// Loop simulasi 20 Hz (meniru perilaku kontrol ESP32-S3)
setInterval(() => {
  const now = Date.now();

  if (sim.mode === "AUTO") {
    if (sim.flameDetected) {
      sim.extinguishing = true;
      sim.flameClearedAt = 0;
      sim.leftPwm = 0;
      sim.rightPwm = 0;
      sim.fanOn = true;
      sim.fanPwm = sim.fanTargetPwm || 100;
      sim.state = "MEMADAMKAN API";
      return;
    }

    if (sim.extinguishing) {
      if (!sim.flameClearedAt) sim.flameClearedAt = now;
      sim.leftPwm = 0;
      sim.rightPwm = 0;
      if (now - sim.flameClearedAt < 1500) {
        sim.state = "PENDINGINAN KIPAS";
        return;
      }
      sim.extinguishing = false;
      sim.fanOn = false;
      sim.fanPwm = 0;
    }

    // Simulasi jalur garis berkelok
    sim.trackPhase += 0.14;
    const rawPos = Math.sin(sim.trackPhase) * 1.8;
    const centerIdx = clamp(Math.round(rawPos + 2), 0, 4);
    sim.lineSensors = [0, 0, 0, 0, 0];
    sim.lineSensors[centerIdx] = 1;
    if (Math.abs(rawPos - (centerIdx - 2)) > 0.35) {
      const neighbor = clamp(centerIdx + (rawPos > centerIdx - 2 ? 1 : -1), 0, 4);
      sim.lineSensors[neighbor] = 1;
    }

    const weights = [-2, -1, 0, 1, 2];
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < 5; i++) {
      if (sim.lineSensors[i]) {
        sum += weights[i];
        cnt++;
      }
    }
    sim.lineDetected = cnt > 0;
    sim.lineError = cnt > 0 ? Number((sum / cnt).toFixed(2)) : 0;

    const deriv = (sim.lineError - sim.lastError) / 0.05;
    sim.lastError = sim.lineError;
    const corr = sim.pid.kp * sim.lineError + sim.pid.kd * deriv * 0.1;

    sim.leftPwm = Math.round(clamp(sim.baseSpeed + corr, -255, 255));
    sim.rightPwm = Math.round(clamp(sim.baseSpeed - corr, -255, 255));
    sim.state = "MENGIKUTI GARIS";
  } else if (sim.mode === "MANUAL") {
    if (sim.manualCmd !== "STOP" && now - sim.lastManualAt > 600) {
      sim.manualCmd = "STOP";
    }
    const spd = sim.manualSpeed;
    const turn = Math.round(spd * 0.75);
    if (sim.manualCmd === "FORWARD") {
      sim.leftPwm = spd;
      sim.rightPwm = spd;
      sim.state = "MANUAL: MAJU";
    } else if (sim.manualCmd === "BACKWARD") {
      sim.leftPwm = -spd;
      sim.rightPwm = -spd;
      sim.state = "MANUAL: MUNDUR";
    } else if (sim.manualCmd === "LEFT") {
      sim.leftPwm = -turn;
      sim.rightPwm = turn;
      sim.state = "MANUAL: BELOK KIRI";
    } else if (sim.manualCmd === "RIGHT") {
      sim.leftPwm = turn;
      sim.rightPwm = -turn;
      sim.state = "MANUAL: BELOK KANAN";
    } else {
      sim.leftPwm = 0;
      sim.rightPwm = 0;
      sim.state = "KONTROL MANUAL";
    }
  } else {
    sim.leftPwm = 0;
    sim.rightPwm = 0;
  }
}, 50);

function getStatusPayload() {
  return {
    device: sim.device,
    isSimulator: true,
    mode: sim.mode,
    state: sim.state,
    lineSensors: sim.lineSensors,
    lineDetected: sim.lineDetected,
    lineError: sim.lineError,
    flameDetected: sim.flameDetected,
    flameRaw: sim.flameRaw,
    fanOn: sim.fanOn,
    fanPwm: sim.fanPwm,
    leftPwm: sim.leftPwm,
    rightPwm: sim.rightPwm,
    baseSpeed: sim.baseSpeed,
    pid: sim.pid,
    uptimeMs: Date.now() - START_TIME,
  };
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(obj));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        resolve({});
      }
    });
  });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  if (urlPath === "/api/status" && req.method === "GET") {
    return sendJson(res, 200, getStatusPayload());
  }

  if (urlPath === "/api/mode" && req.method === "POST") {
    const body = await readJsonBody(req);
    const m = String(body.mode || "IDLE").toUpperCase();
    sim.extinguishing = false;
    if (m === "AUTO") {
      sim.mode = "AUTO";
      sim.state = "MENGIKUTI GARIS";
    } else if (m === "MANUAL") {
      sim.mode = "MANUAL";
      sim.manualCmd = "STOP";
      sim.state = "KONTROL MANUAL";
    } else {
      sim.mode = "IDLE";
      sim.fanOn = false;
      sim.fanPwm = 0;
      sim.state = "SIAGA";
    }
    return sendJson(res, 200, getStatusPayload());
  }

  if (urlPath === "/api/control" && req.method === "POST") {
    const body = await readJsonBody(req);
    sim.mode = "MANUAL";
    sim.manualCmd = String(body.cmd || "STOP").toUpperCase();
    if (typeof body.speed === "number") {
      sim.manualSpeed = clamp(Math.round(body.speed), 40, 255);
    }
    sim.lastManualAt = Date.now();
    return sendJson(res, 200, getStatusPayload());
  }

  if (urlPath === "/api/fan" && req.method === "POST") {
    const body = await readJsonBody(req);
    if (typeof body.pwm === "number") {
      sim.fanTargetPwm = clamp(Math.round(body.pwm), 0, 100);
    }
    sim.fanOn = Boolean(body.on) && sim.fanTargetPwm > 0;
    sim.fanPwm = sim.fanOn ? sim.fanTargetPwm : 0;
    return sendJson(res, 200, getStatusPayload());
  }

  if (urlPath === "/api/pid" && req.method === "POST") {
    const body = await readJsonBody(req);
    if (typeof body.kp === "number") sim.pid.kp = clamp(body.kp, 0, 200);
    if (typeof body.ki === "number") sim.pid.ki = clamp(body.ki, 0, 50);
    if (typeof body.kd === "number") sim.pid.kd = clamp(body.kd, 0, 200);
    if (typeof body.baseSpeed === "number") sim.baseSpeed = clamp(Math.round(body.baseSpeed), 40, 255);
    return sendJson(res, 200, getStatusPayload());
  }

  if (urlPath === "/api/estop" && req.method === "POST") {
    sim.mode = "IDLE";
    sim.extinguishing = false;
    sim.manualCmd = "STOP";
    sim.leftPwm = 0;
    sim.rightPwm = 0;
    sim.fanOn = false;
    sim.fanPwm = 0;
    sim.state = "DARURAT BERHENTI";
    return sendJson(res, 200, getStatusPayload());
  }

  if (urlPath === "/api/sim/flame" && req.method === "POST") {
    const body = await readJsonBody(req);
    sim.flameDetected = Boolean(body.detected);
    sim.flameRaw = sim.flameDetected ? 420 : 3980;
    return sendJson(res, 200, getStatusPayload());
  }

  // Static dashboard files
  const safeFile = urlPath === "/" ? "index.html" : path.basename(urlPath);
  const fullPath = path.join(DASHBOARD_DIR, safeFile);
  const ext = path.extname(fullPath);

  if (MIME[ext] && fs.existsSync(fullPath)) {
    res.writeHead(200, { "Content-Type": MIME[ext] });
    return fs.createReadStream(fullPath).pipe(res);
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`LF-S3 Simulator aktif di http://127.0.0.1:${PORT}`);
});
