(() => {
  const POLL_MS = 200;
  const HOLD_REPEAT_MS = 250;

  const els = {
    connDot: document.getElementById("connDot"),
    connText: document.getElementById("connText"),
    stateBanner: document.getElementById("stateBanner"),
    bannerText: document.getElementById("bannerText"),
    retryBtn: document.getElementById("retryBtn"),
    modeBtns: Array.from(document.querySelectorAll(".mode-btn")),
    usbConnectBtn: document.getElementById("usbConnectBtn"),
    themeToggle: document.getElementById("themeToggle"),
    estopBtn: document.getElementById("estopBtn"),
    robotStateTag: document.getElementById("robotStateTag"),
    dpadBtns: Array.from(document.querySelectorAll(".dpad-btn")),
    speedSlider: document.getElementById("speedSlider"),
    speedValue: document.getElementById("speedValue"),
    fanToggle: document.getElementById("fanToggle"),
    fanPwmSlider: document.getElementById("fanPwmSlider"),
    fanPwmValue: document.getElementById("fanPwmValue"),
    deviceLabel: document.getElementById("deviceLabel"),
    lineErrorVal: document.getElementById("lineErrorVal"),
    sensorCells: Array.from(document.querySelectorAll(".sensor-cell")),
    flameBox: document.getElementById("flameBox"),
    flameStatusText: document.getElementById("flameStatusText"),
    flameRawText: document.getElementById("flameRawText"),
    simFlameBtn: document.getElementById("simFlameBtn"),
    leftPwmText: document.getElementById("leftPwmText"),
    rightPwmText: document.getElementById("rightPwmText"),
    leftPwmBar: document.getElementById("leftPwmBar"),
    rightPwmBar: document.getElementById("rightPwmBar"),
    pidForm: document.getElementById("pidForm"),
    kpInput: document.getElementById("kpInput"),
    kiInput: document.getElementById("kiInput"),
    kdInput: document.getElementById("kdInput"),
    baseSpeedInput: document.getElementById("baseSpeedInput"),
    pidFeedback: document.getElementById("pidFeedback"),
    uptimeText: document.getElementById("uptimeText"),
  };

  let state = {
    connected: false,
    fanOn: false,
    isSimulator: false,
    flameDetected: false,
    pidLoaded: false,
    activeCmd: null,
    holdTimer: null,
    usbConnected: false,
    usbPort: null,
    usbWriter: null,
    usbReader: null,
  };

  // --- Web Serial (Kontrol ESP32-S3 langsung lewat kabel USB dari browser) ---
  if (!("serial" in navigator)) {
    els.usbConnectBtn.hidden = true;
  }

  async function usbWriteLine(line) {
    if (!state.usbWriter) return;
    const data = new TextEncoder().encode(line + "\n");
    await state.usbWriter.write(data);
  }

  async function readUsbLoop() {
    let buffer = "";
    const decoder = new TextDecoder();
    try {
      while (state.usbConnected && state.usbReader) {
        const { value, done } = await state.usbReader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
            try {
              const parsed = JSON.parse(trimmed);
              renderTelemetry(parsed);
            } catch (_) {}
          }
        }
      }
    } catch (_) {
      if (state.usbConnected) {
        await disconnectUsb();
      }
    }
  }

  async function connectUsb() {
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      state.usbPort = port;
      state.usbWriter = port.writable.getWriter();
      state.usbReader = port.readable.getReader();
      state.usbConnected = true;
      state.pidLoaded = false;
      els.usbConnectBtn.textContent = "Putus USB";
      els.connDot.className = "status-dot online";
      els.connText.textContent = "Terhubung (USB)";
      els.stateBanner.classList.add("hidden");
      readUsbLoop();
    } catch (err) {
      if (err && err.name !== "NotFoundError") {
        renderOffline(`USB gagal: ${err.message}`);
      }
    }
  }

  async function disconnectUsb() {
    state.usbConnected = false;
    els.usbConnectBtn.textContent = "Hubungkan USB";
    try {
      if (state.usbReader) {
        await state.usbReader.cancel();
        state.usbReader.releaseLock();
      }
    } catch (_) {}
    try {
      if (state.usbWriter) {
        state.usbWriter.releaseLock();
      }
    } catch (_) {}
    try {
      if (state.usbPort) {
        await state.usbPort.close();
      }
    } catch (_) {}
    state.usbReader = null;
    state.usbWriter = null;
    state.usbPort = null;
    state.pidLoaded = false;
    pollStatus();
  }

  els.usbConnectBtn.addEventListener("click", () => {
    if (state.usbConnected) {
      disconnectUsb();
    } else {
      connectUsb();
    }
  });

  // --- Tema Terang / Gelap ---
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    els.themeToggle.textContent = theme === "dark" ? "Terang" : "Gelap";
    try {
      localStorage.setItem("lfs3-theme", theme);
    } catch (_) {}
  }

  const savedTheme = (() => {
    try {
      return localStorage.getItem("lfs3-theme");
    } catch (_) {
      return null;
    }
  })();
  applyTheme(savedTheme === "dark" ? "dark" : "light");

  els.themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  // --- API Helpers ---
  async function apiRequest(path, method = "GET", payload = null) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);
    try {
      const opts = { method, signal: controller.signal };
      if (payload !== null) {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(payload);
      }
      const res = await fetch(path, opts);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timeoutId);
    }
  }

  function formatUptime(ms) {
    if (typeof ms !== "number" || ms < 0) return "--";
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderTelemetry(data) {
    state.connected = true;
    state.fanOn = Boolean(data.fanOn);
    state.isSimulator = Boolean(data.isSimulator);
    state.flameDetected = Boolean(data.flameDetected);

    els.connDot.className = "status-dot online";
    els.connText.textContent = state.usbConnected
      ? "Terhubung (USB ESP32-S3)"
      : data.isSimulator
        ? "Terhubung (Simulator)"
        : "Terhubung (Wi-Fi)";
    els.stateBanner.classList.add("hidden");
    els.stateBanner.classList.remove("error");
    els.retryBtn.hidden = true;

    els.deviceLabel.textContent = data.device || "ESP32-S3";
    els.robotStateTag.textContent = data.state || "--";
    els.robotStateTag.classList.toggle("alert", Boolean(data.flameDetected) || data.state === "DARURAT BERHENTI");

    // Mode buttons
    els.modeBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.mode === data.mode));
    });

    // 5-channel line sensors
    const arr = Array.isArray(data.lineSensors) ? data.lineSensors : [];
    els.sensorCells.forEach((cell, idx) => {
      cell.classList.toggle("on", Boolean(arr[idx]));
    });
    els.lineErrorVal.textContent =
      typeof data.lineError === "number" ? `Error: ${data.lineError.toFixed(2)}` : "Error: --";

    // Flame sensor
    els.flameBox.classList.toggle("detected", Boolean(data.flameDetected));
    els.flameStatusText.textContent = data.flameDetected ? "API TERDETEKSI" : "Aman (Tidak Ada Api)";
    els.flameRawText.textContent = `Nilai: ${data.flameRaw ?? "--"}`;

    // Simulator-only flame trigger
    els.simFlameBtn.hidden = !state.isSimulator;
    if (state.isSimulator) {
      els.simFlameBtn.textContent = data.flameDetected ? "Padamkan Simulasi Api" : "Simulasi Api";
    }

    // Fan MOSFET state
    els.fanToggle.setAttribute("aria-pressed", String(state.fanOn));
    els.fanToggle.textContent = state.fanOn ? `Kipas: Aktif (${data.fanPwm}%)` : "Kipas: Mati";

    // Motors TB6612FNG
    const lp = Number(data.leftPwm || 0);
    const rp = Number(data.rightPwm || 0);
    els.leftPwmText.textContent = `${lp}`;
    els.rightPwmText.textContent = `${rp}`;

    els.leftPwmBar.style.width = `${Math.min(100, Math.round((Math.abs(lp) / 255) * 100))}%`;
    els.leftPwmBar.classList.toggle("reverse", lp < 0);

    els.rightPwmBar.style.width = `${Math.min(100, Math.round((Math.abs(rp) / 255) * 100))}%`;
    els.rightPwmBar.classList.toggle("reverse", rp < 0);

    // Sync PID form once on first connect (agar tidak menimpa saat user mengetik)
    if (!state.pidLoaded && data.pid) {
      els.kpInput.value = data.pid.kp;
      els.kiInput.value = data.pid.ki;
      els.kdInput.value = data.pid.kd;
      els.baseSpeedInput.value = data.baseSpeed ?? 135;
      state.pidLoaded = true;
    }

    els.uptimeText.textContent = `Uptime: ${formatUptime(data.uptimeMs)}`;
  }

  function renderOffline(errMsg) {
    state.connected = false;
    els.connDot.className = "status-dot offline";
    els.connText.textContent = "Terputus";
    els.stateBanner.classList.remove("hidden");
    els.stateBanner.classList.add("error");
    els.bannerText.textContent = `Gagal terhubung ke ESP32-S3 (${errMsg}). Pastikan Wi-Fi terhubung ke LineFollower-S3 atau server simulator berjalan.`;
    els.retryBtn.hidden = false;
  }

  async function pollStatus() {
    if (state.usbConnected) return;
    try {
      const data = await apiRequest("/api/status");
      renderTelemetry(data);
    } catch (err) {
      renderOffline(err.name === "AbortError" ? "Timeout" : err.message);
    }
  }

  // --- Mode Controls ---
  els.modeBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (state.usbConnected) {
        await usbWriteLine(`CMD:MODE:${btn.dataset.mode}`);
        return;
      }
      try {
        const data = await apiRequest("/api/mode", "POST", { mode: btn.dataset.mode });
        renderTelemetry(data);
      } catch (err) {
        renderOffline(err.message);
      }
    });
  });

  // --- Emergency Stop ---
  els.estopBtn.addEventListener("click", async () => {
    stopHold();
    if (state.usbConnected) {
      await usbWriteLine("CMD:ESTOP");
      return;
    }
    try {
      const data = await apiRequest("/api/estop", "POST", {});
      renderTelemetry(data);
    } catch (err) {
      renderOffline(err.message);
    }
  });

  // --- Manual Driving (D-Pad + Keyboard) ---
  async function sendDrive(cmd) {
    const speed = Number(els.speedSlider.value);
    if (state.usbConnected) {
      await usbWriteLine(`CMD:DRIVE:${cmd}:${speed}`);
      return;
    }
    try {
      const data = await apiRequest("/api/control", "POST", { cmd, speed });
      renderTelemetry(data);
    } catch (err) {
      renderOffline(err.message);
    }
  }

  function setDpadActive(cmd) {
    els.dpadBtns.forEach((b) => b.classList.toggle("active", b.dataset.cmd === cmd));
  }

  function startHold(cmd) {
    if (cmd === "STOP") {
      stopHold();
      sendDrive("STOP");
      return;
    }
    if (state.activeCmd === cmd) return;
    stopHold();
    state.activeCmd = cmd;
    setDpadActive(cmd);
    sendDrive(cmd);
    state.holdTimer = setInterval(() => sendDrive(cmd), HOLD_REPEAT_MS);
  }

  function stopHold() {
    if (state.holdTimer) {
      clearInterval(state.holdTimer);
      state.holdTimer = null;
    }
    if (state.activeCmd) {
      state.activeCmd = null;
      setDpadActive(null);
      sendDrive("STOP");
    }
  }

  els.dpadBtns.forEach((btn) => {
    const cmd = btn.dataset.cmd;
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      startHold(cmd);
    });
    btn.addEventListener("pointerup", () => {
      if (cmd !== "STOP") stopHold();
    });
    btn.addEventListener("pointerleave", () => {
      if (cmd !== "STOP" && state.activeCmd === cmd) stopHold();
    });
    btn.addEventListener("pointercancel", () => {
      if (cmd !== "STOP") stopHold();
    });
    btn.addEventListener("click", (e) => {
      // Untuk aktivasi keyboard (Enter/Space pada tombol)
      if (e.detail === 0) {
        sendDrive(cmd);
      }
    });
  });

  const keyMap = {
    ArrowUp: "FORWARD",
    KeyW: "FORWARD",
    ArrowDown: "BACKWARD",
    KeyS: "BACKWARD",
    ArrowLeft: "LEFT",
    KeyA: "LEFT",
    ArrowRight: "RIGHT",
    KeyD: "RIGHT",
  };

  window.addEventListener("keydown", (e) => {
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    if (e.code === "Space") {
      e.preventDefault();
      startHold("STOP");
      return;
    }
    const cmd = keyMap[e.code];
    if (cmd) {
      e.preventDefault();
      startHold(cmd);
    }
  });

  window.addEventListener("keyup", (e) => {
    const cmd = keyMap[e.code];
    if (cmd && state.activeCmd === cmd) {
      stopHold();
    }
  });

  // --- Speed & Fan MOSFET ---
  els.speedSlider.addEventListener("input", () => {
    els.speedValue.textContent = els.speedSlider.value;
  });

  els.fanPwmSlider.addEventListener("input", () => {
    els.fanPwmValue.textContent = `${els.fanPwmSlider.value}%`;
  });

  els.fanPwmSlider.addEventListener("change", async () => {
    if (!state.fanOn) return;
    const pwm = Number(els.fanPwmSlider.value);
    if (state.usbConnected) {
      await usbWriteLine(`CMD:FAN:1:${pwm}`);
      return;
    }
    try {
      const data = await apiRequest("/api/fan", "POST", { on: true, pwm });
      renderTelemetry(data);
    } catch (err) {
      renderOffline(err.message);
    }
  });

  els.fanToggle.addEventListener("click", async () => {
    const nextOn = !state.fanOn;
    const pwm = Number(els.fanPwmSlider.value);
    if (state.usbConnected) {
      await usbWriteLine(`CMD:FAN:${nextOn ? 1 : 0}:${nextOn ? pwm : 0}`);
      return;
    }
    try {
      const data = await apiRequest("/api/fan", "POST", { on: nextOn, pwm });
      renderTelemetry(data);
    } catch (err) {
      renderOffline(err.message);
    }
  });

  // --- Simulator Flame Toggle ---
  els.simFlameBtn.addEventListener("click", async () => {
    try {
      const data = await apiRequest("/api/sim/flame", "POST", {
        detected: !state.flameDetected,
      });
      renderTelemetry(data);
    } catch (err) {
      renderOffline(err.message);
    }
  });

  // --- PID Form ---
  els.pidForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      kp: Number(els.kpInput.value),
      ki: Number(els.kiInput.value),
      kd: Number(els.kdInput.value),
      baseSpeed: Number(els.baseSpeedInput.value),
    };
    if (state.usbConnected) {
      await usbWriteLine(`CMD:PID:${payload.kp}:${payload.ki}:${payload.kd}:${payload.baseSpeed}`);
      els.pidFeedback.textContent = "Tersimpan (USB)";
      setTimeout(() => {
        els.pidFeedback.textContent = "";
      }, 2000);
      return;
    }
    try {
      const data = await apiRequest("/api/pid", "POST", payload);
      renderTelemetry(data);
      els.pidFeedback.textContent = "Tersimpan";
      setTimeout(() => {
        els.pidFeedback.textContent = "";
      }, 2000);
    } catch (err) {
      els.pidFeedback.textContent = "Gagal menyimpan";
      renderOffline(err.message);
    }
  });

  els.retryBtn.addEventListener("click", pollStatus);

  // Mulai polling telemetri
  pollStatus();
  setInterval(pollStatus, POLL_MS);
})();
