#pragma once
#include <pgmspace.h>

static const char DASHBOARD_HTML[] PROGMEM = R"rawliteral(
<!DOCTYPE html>
<html lang="id" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LF-ESP32 Console | Kontrol Line Follower ESP32-WROOM-32</title>
  <style>
:root {
  --bg: #f6f5f1;
  --surface: #ffffff;
  --surface-2: #efece6;
  --border: #ddd9cf;
  --ink: #18181b;
  --ink-muted: #52525b;
  --accent: #c8430d;
  --accent-hover: #a83609;
  --accent-ink: #ffffff;
  --ok: #15803d;
  --ok-bg: #dcfce7;
  --danger: #b91c1c;
  --danger-hover: #991b1b;
  --danger-bg: #fee2e2;
  --line-active: #18181b;
  --line-active-ink: #ffffff;
  --radius-sm: 6px;
  --radius-md: 10px;
  --focus: #1d4ed8;
}

html[data-theme="dark"] {
  --bg: #111214;
  --surface: #191b1f;
  --surface-2: #23262c;
  --border: #30343d;
  --ink: #f4f4f5;
  --ink-muted: #a1a1aa;
  --accent: #c2410c;
  --accent-hover: #ea580c;
  --accent-ink: #ffffff;
  --ok: #22c55e;
  --ok-bg: #143321;
  --danger: #dc2626;
  --danger-hover: #b91c1c;
  --danger-bg: #3b1518;
  --line-active: #f4f4f5;
  --line-active-ink: #111214;
  --focus: #60a5fa;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  background: var(--bg);
  color: var(--ink);
  line-height: 1.5;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

button,
input,
select,
label[for] {
  font: inherit;
}

button,
a[href],
select,
label[for],
input[type="range"] {
  cursor: pointer;
}

button:disabled,
input:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.mono {
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.muted {
  color: var(--ink-muted);
  font-size: 0.875rem;
}

/* Header */
.topbar {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.topbar-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0.875rem 1.25rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.875rem;
}

.brand-group {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.brand-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.conn-status {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.875rem;
  color: var(--ink-muted);
}

.status-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--ink-muted);
}

.status-dot.online {
  background: var(--ok);
}

.status-dot.offline {
  background: var(--danger);
}

.topbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.625rem;
}

.mode-switch {
  display: inline-flex;
  background: var(--surface-2);
  padding: 3px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
}

.mode-btn {
  min-height: 38px;
  padding: 0.375rem 0.875rem;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-muted);
  font-weight: 600;
  font-size: 0.875rem;
}

.mode-btn:hover {
  color: var(--ink);
}

.mode-btn[aria-pressed="true"] {
  background: var(--surface);
  color: var(--ink);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.btn-primary,
.btn-secondary,
.btn-estop,
.btn-toggle {
  min-height: 44px;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: 0.875rem;
  border: 1px solid transparent;
  transition: background-color 120ms ease, border-color 120ms ease, transform 80ms ease;
}

.btn-primary {
  background: var(--accent);
  color: var(--accent-ink);
}

.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
}

.btn-secondary {
  background: var(--surface);
  color: var(--ink);
  border-color: var(--border);
}

.btn-secondary:hover:not(:disabled) {
  background: var(--surface-2);
}

.btn-sm {
  min-height: 36px;
  padding: 0.35rem 0.75rem;
  font-size: 0.8125rem;
}

.btn-estop {
  background: var(--danger);
  color: #ffffff;
}

.btn-estop:hover:not(:disabled) {
  background: var(--danger-hover);
}

.btn-toggle {
  background: var(--surface-2);
  color: var(--ink);
  border-color: var(--border);
}

.btn-toggle[aria-pressed="true"] {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: var(--accent);
}

.btn-primary:active:not(:disabled),
.btn-secondary:active:not(:disabled),
.btn-estop:active:not(:disabled),
.btn-toggle:active:not(:disabled) {
  transform: translateY(1px);
}

/* Main Container */
.container {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 1.25rem;
  flex: 1;
}

.state-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  margin-bottom: 1.25rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.state-banner.error {
  background: var(--danger-bg);
  border-color: var(--danger);
}

.state-banner.hidden {
  display: none;
}

.banner-text {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 500;
}

.workspace {
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  gap: 1.25rem;
  align-items: start;
}

.right-stack {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 1.25rem;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.panel h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.panel h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
}

.panel-sub {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  color: var(--ink-muted);
}

.state-tag {
  display: inline-block;
  padding: 0.25rem 0.625rem;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
}

.state-tag.alert {
  background: var(--danger-bg);
  border-color: var(--danger);
  color: var(--danger);
}

/* D-Pad */
.dpad-wrap {
  display: flex;
  justify-content: center;
  padding: 0.75rem 0 1.25rem;
}

.dpad {
  display: grid;
  grid-template-columns: repeat(3, minmax(84px, 102px));
  grid-template-rows: repeat(3, 68px);
  gap: 0.625rem;
}

.dpad-up    { grid-column: 2; grid-row: 1; }
.dpad-left  { grid-column: 1; grid-row: 2; }
.dpad-stop  { grid-column: 2; grid-row: 2; }
.dpad-right { grid-column: 3; grid-row: 2; }
.dpad-down  { grid-column: 2; grid-row: 3; }

.dpad-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--ink);
  font-size: 0.8125rem;
  font-weight: 600;
  user-select: none;
  touch-action: none;
  transition: background-color 100ms ease, border-color 100ms ease, transform 60ms ease;
}

.dpad-btn:hover:not(:disabled) {
  border-color: var(--ink-muted);
}

.dpad-btn.active,
.dpad-btn:active:not(:disabled) {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
  transform: scale(0.98);
}

.dpad-stop {
  background: var(--surface);
  font-weight: 700;
}

.control-row {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.range-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.875rem;
  font-weight: 600;
}

input[type="range"] {
  width: 100%;
  accent-color: var(--accent);
  min-height: 28px;
}

.divider {
  border: 0;
  border-top: 1px solid var(--border);
  margin: 1.25rem 0;
}

.fan-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

/* Telemetry */
.line-section {
  margin-bottom: 1rem;
}

.metric-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.45rem;
  font-size: 0.875rem;
}

.label-text {
  font-weight: 600;
  font-size: 0.875rem;
}

.sensor-strip {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 0.5rem;
}

.sensor-cell {
  height: 44px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--ink-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8125rem;
  font-weight: 700;
}

.sensor-cell.on {
  background: var(--line-active);
  border-color: var(--line-active);
  color: var(--line-active-ink);
}

.flame-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  margin-bottom: 1rem;
}

.flame-box.detected {
  background: var(--danger-bg);
  border-color: var(--danger);
}

.flame-info {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.flame-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.motor-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.875rem;
}

.bar-track {
  height: 10px;
  border-radius: 5px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  width: 0%;
  background: var(--accent);
  transition: width 120ms linear;
}

.bar-fill.reverse {
  background: var(--ink-muted);
}

/* PID Form */
.pid-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.field label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.field input {
  min-height: 42px;
  padding: 0.45rem 0.65rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
}

.save-feedback {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ok);
}

.footer {
  border-top: 1px solid var(--border);
  background: var(--surface);
  margin-top: auto;
}

.footer-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0.75rem 1.25rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.8125rem;
  color: var(--ink-muted);
}

@media (max-width: 820px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 480px) {
  .topbar-inner {
    padding: 0.75rem 1rem;
  }

  .container {
    padding: 1rem;
  }

  .dpad {
    grid-template-columns: repeat(3, minmax(76px, 92px));
    grid-template-rows: repeat(3, 60px);
  }

  .motor-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition: none !important;
  }
}

</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-group">
        <h1 class="brand-title">LF-ESP32 Console</h1>
        <span class="conn-status" id="connStatus" aria-live="polite">
          <span class="status-dot" id="connDot" aria-hidden="true"></span>
          <span id="connText">Menghubungkan...</span>
        </span>
      </div>

      <div class="topbar-actions">
        <div class="mode-switch" role="group" aria-label="Mode Operasi Robot">
          <button type="button" class="mode-btn" data-mode="IDLE" aria-pressed="false">Siaga</button>
          <button type="button" class="mode-btn" data-mode="AUTO" aria-pressed="false">Auto</button>
          <button type="button" class="mode-btn" data-mode="MANUAL" aria-pressed="false">Manual</button>
        </div>

        <button type="button" class="btn-secondary" id="usbConnectBtn">
          Hubungkan USB
        </button>

        <button type="button" class="btn-secondary" id="themeToggle" aria-label="Ganti tema tampilan">
          Gelap
        </button>

        <button type="button" class="btn-estop" id="estopBtn">
          Berhenti Darurat
        </button>
      </div>
    </div>
  </header>

  <main class="container">
    <section class="state-banner" id="stateBanner" role="status" aria-live="polite">
      <p class="banner-text" id="bannerText">Memuat telemetri dari perangkat ESP32-WROOM-32...</p>
      <button type="button" class="btn-secondary" id="retryBtn" hidden>Coba Sambungkan Ulang</button>
    </section>

    <div class="workspace">
      <!-- Kolom Kiri: Kendali Mobil & Kipas MOSFET -->
      <section class="panel" aria-labelledby="driveHeading">
        <div class="panel-head">
          <div>
            <h2 id="driveHeading">Kendali Mobil</h2>
            <p class="panel-sub">Tahan tombol arah atau gunakan keyboard (W A S D / Panah, Spasi untuk berhenti).</p>
          </div>
          <span class="state-tag" id="robotStateTag">--</span>
        </div>

        <div class="dpad-wrap">
          <div class="dpad" role="group" aria-label="Tombol Arah Mobil">
            <button type="button" class="dpad-btn dpad-up" data-cmd="FORWARD" aria-label="Maju">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
              <span>Maju</span>
            </button>

            <button type="button" class="dpad-btn dpad-left" data-cmd="LEFT" aria-label="Belok Kiri">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>
              <span>Kiri</span>
            </button>

            <button type="button" class="dpad-btn dpad-stop" data-cmd="STOP" aria-label="Berhenti">
              <span>Stop</span>
            </button>

            <button type="button" class="dpad-btn dpad-right" data-cmd="RIGHT" aria-label="Belok Kanan">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
              <span>Kanan</span>
            </button>

            <button type="button" class="dpad-btn dpad-down" data-cmd="BACKWARD" aria-label="Mundur">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>
              <span>Mundur</span>
            </button>
          </div>
        </div>

        <div class="control-row">
          <div class="range-head">
            <label for="speedSlider">Kecepatan Manual (PWM)</label>
            <output id="speedValue" class="mono">135</output>
          </div>
          <input type="range" id="speedSlider" min="40" max="255" step="5" value="135">
        </div>

        <hr class="divider">

        <div class="fan-block">
          <div class="fan-head">
            <div>
              <h3>Kipas Pemadam (MOSFET)</h3>
              <p class="panel-sub">Aktif otomatis saat sensor api mendeteksi nyala di mode Auto.</p>
            </div>
            <button type="button" class="btn-toggle" id="fanToggle" aria-pressed="false">
              Kipas: Mati
            </button>
          </div>

          <div class="control-row">
            <div class="range-head">
              <label for="fanPwmSlider">Daya Kipas MOSFET</label>
              <output id="fanPwmValue" class="mono">100%</output>
            </div>
            <input type="range" id="fanPwmSlider" min="20" max="100" step="5" value="100">
          </div>
        </div>
      </section>

      <!-- Kolom Kanan: Telemetri Sensor, Motor TB6612FNG, dan Tuning PID -->
      <div class="right-stack">
        <section class="panel" aria-labelledby="sensorHeading">
          <div class="panel-head">
            <h2 id="sensorHeading">Sensor Garis & Api</h2>
            <span class="mono muted" id="deviceLabel">--</span>
          </div>

          <div class="line-section">
            <div class="metric-row">
              <span class="label-text">Array Sensor IR (5 Channel)</span>
              <span class="mono" id="lineErrorVal">Error: --</span>
            </div>
            <div class="sensor-strip" id="sensorStrip" aria-label="Status 5 sensor garis IR">
              <div class="sensor-cell" data-idx="0"><span>S1</span></div>
              <div class="sensor-cell" data-idx="1"><span>S2</span></div>
              <div class="sensor-cell" data-idx="2"><span>S3</span></div>
              <div class="sensor-cell" data-idx="3"><span>S4</span></div>
              <div class="sensor-cell" data-idx="4"><span>S5</span></div>
            </div>
          </div>

          <div class="flame-box" id="flameBox">
            <div class="flame-info">
              <span class="label-text">Sensor Api</span>
              <strong id="flameStatusText">--</strong>
            </div>
            <div class="flame-meta">
              <span class="mono muted" id="flameRawText">Nilai: --</span>
              <button type="button" class="btn-secondary btn-sm" id="simFlameBtn" hidden>
                Simulasi Api
              </button>
            </div>
          </div>

          <div class="motor-grid">
            <div class="motor-item">
              <div class="metric-row">
                <span class="label-text">Motor Kiri (N20 A)</span>
                <span class="mono" id="leftPwmText">0</span>
              </div>
              <div class="bar-track" aria-hidden="true">
                <div class="bar-fill" id="leftPwmBar"></div>
              </div>
            </div>

            <div class="motor-item">
              <div class="metric-row">
                <span class="label-text">Motor Kanan (N20 B)</span>
                <span class="mono" id="rightPwmText">0</span>
              </div>
              <div class="bar-track" aria-hidden="true">
                <div class="bar-fill" id="rightPwmBar"></div>
              </div>
            </div>
          </div>
        </section>

        <section class="panel" aria-labelledby="pidHeading">
          <div class="panel-head">
            <h2 id="pidHeading">Tuning PID (Mode Auto)</h2>
            <span class="save-feedback" id="pidFeedback" aria-live="polite"></span>
          </div>

          <form class="pid-form" id="pidForm">
            <div class="pid-grid">
              <div class="field">
                <label for="kpInput">Kp</label>
                <input type="number" id="kpInput" step="0.5" min="0" max="200" required>
              </div>
              <div class="field">
                <label for="kiInput">Ki</label>
                <input type="number" id="kiInput" step="0.1" min="0" max="50" required>
              </div>
              <div class="field">
                <label for="kdInput">Kd</label>
                <input type="number" id="kdInput" step="0.5" min="0" max="200" required>
              </div>
              <div class="field">
                <label for="baseSpeedInput">Base PWM</label>
                <input type="number" id="baseSpeedInput" step="5" min="40" max="255" required>
              </div>
            </div>

            <button type="submit" class="btn-primary" id="savePidBtn">Simpan Parameter PID</button>
          </form>
        </section>
      </div>
    </div>
  </main>

  <footer class="footer">
    <div class="footer-inner">
      <span>ESP32-WROOM-32 + TB6612FNG + 2x N20 + MOSFET Kipas</span>
      <span class="mono" id="uptimeText">Uptime: --</span>
    </div>
  </footer>

  <script>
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

  // --- Web Serial (Kontrol ESP32-WROOM-32 langsung lewat kabel USB dari browser) ---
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
      ? "Terhubung (USB ESP32-WROOM-32)"
      : data.isSimulator
        ? "Terhubung (Simulator)"
        : "Terhubung (Wi-Fi)";
    els.stateBanner.classList.add("hidden");
    els.stateBanner.classList.remove("error");
    els.retryBtn.hidden = true;

    els.deviceLabel.textContent = data.device || "ESP32-WROOM-32";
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
    els.bannerText.textContent = `Gagal terhubung ke ESP32-WROOM-32 (${errMsg}). Pastikan Wi-Fi terhubung ke LineFollower-S3 atau server simulator berjalan.`;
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

</script>
</body>
</html>

)rawliteral";
