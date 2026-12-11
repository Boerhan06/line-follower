const { spawnSync, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const mode = process.argv[2] || "usb"; // usb | wifi | auto | bin | esp32:* | v17:*
const extraArg = process.argv[3] || "";

const cliPath = path.join(
  process.env.LOCALAPPDATA || "",
  "Programs",
  "Arduino IDE",
  "resources",
  "app",
  "lib",
  "backend",
  "resources",
  "arduino-cli.exe"
);

if (!fs.existsSync(cliPath)) {
  console.error("arduino-cli.exe tidak ditemukan di:", cliPath);
  process.exit(1);
}

const TARGETS = {
  s3: {
    fqbn: "esp32:esp32:esp32s3:CDCOnBoot=cdc",
    sketchDir: path.join(__dirname, "firmware", "line_follower_esp32s3"),
    binOutDir: path.join(__dirname, "firmware", "bin"),
    binFileName: "line_follower_esp32s3.ino.bin",
    boardLabel: "ESP32-S3",
    defaultSsid: "LineFollower-S3",
  },
  s3_auto: {
    fqbn: "esp32:esp32:esp32s3:CDCOnBoot=cdc",
    sketchDir: path.join(__dirname, "firmware", "line_follower_auto"),
    binOutDir: path.join(__dirname, "firmware", "bin"),
    binFileName: "line_follower_auto.ino.bin",
    boardLabel: "ESP32-S3 (Auto)",
    defaultSsid: "LineFollower-S3",
  },
  esp32: {
    fqbn: "esp32:esp32:esp32:UploadSpeed=115200",
    sketchDir: path.join(__dirname, "firmware", "line_follower_esp32"),
    binOutDir: path.join(__dirname, "firmware", "bin", "esp32"),
    binFileName: "line_follower_esp32.ino.bin",
    boardLabel: "ESP32-WROOM-32",
    defaultSsid: "LineFollower-ESP32",
  },
  v17: {
    fqbn: "esp32:esp32:esp32:UploadSpeed=115200",
    sketchDir: path.join(__dirname, "firmware", "v17_kp_plus_ota"),
    binOutDir: path.join(__dirname, "firmware", "bin", "v17"),
    binFileName: "v17_kp_plus_ota.ino.bin",
    boardLabel: "ESP32-WROOM-32 (V17 Kp+)",
    defaultSsid: "LineFollower-ESP32",
    syncSourceFile: path.join(
      __dirname,
      "ESP32_WROOM32_TB6612_5IR_Analog_V17KpPlus_Integrated (1).ino"
    ),
    sketchEntryFile: "v17_kp_plus_ota.ino",
  },
};

function resolveTargetAndAction(rawMode) {
  if (rawMode.includes(":")) {
    const [targetKey, action] = rawMode.split(":");
    const target = TARGETS[targetKey];
    if (!target || !["bin", "usb", "wifi"].includes(action)) {
      console.error("Mode tidak dikenal:", rawMode);
      process.exit(1);
    }
    return { target, action };
  }
  if (rawMode === "auto") return { target: TARGETS.s3_auto, action: "usb" };
  if (["usb", "wifi", "bin"].includes(rawMode)) return { target: TARGETS.s3, action: rawMode };
  console.error("Mode tidak dikenal:", rawMode);
  process.exit(1);
}

/** Sinkronkan file V17 akar ke folder sketch jika file akar diedit lebih baru. */
function syncSketchIfNeeded(target) {
  if (!target.syncSourceFile || !target.sketchEntryFile) return;
  const dstPath = path.join(target.sketchDir, target.sketchEntryFile);
  if (!fs.existsSync(target.syncSourceFile) || !fs.existsSync(dstPath)) return;
  const srcStat = fs.statSync(target.syncSourceFile);
  const dstStat = fs.statSync(dstPath);
  if (srcStat.mtimeMs <= dstStat.mtimeMs + 1000) return;
  const srcBuf = fs.readFileSync(target.syncSourceFile);
  const dstBuf = fs.readFileSync(dstPath);
  if (!srcBuf.equals(dstBuf)) {
    fs.writeFileSync(dstPath, srcBuf);
    console.log(
      `Sinkronisasi perubahan dari ${path.basename(target.syncSourceFile)} -> ${target.sketchEntryFile}`
    );
  }
}

function detectComPort() {
  try {
    const cmd =
      'powershell -NoProfile -Command "$ports = Get-CimInstance Win32_SerialPort | Sort-Object @{Expression={if ($_.Name -match \'CP210|CH340|CH910|USB|UART|Silicon Labs\') {0} else {1}}}, DeviceID; $ports | Select-Object -First 1 -ExpandProperty DeviceID"';
    const out = execSync(cmd, { encoding: "utf8" }).trim();
    return out || null;
  } catch (_) {
    return null;
  }
}

function runCli(args) {
  const res = spawnSync(cliPath, args, { stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status || 1);
}

const { target, action } = resolveTargetAndAction(mode);
syncSketchIfNeeded(target);
fs.mkdirSync(target.binOutDir, { recursive: true });

if (action === "bin") {
  console.log(
    `Meng-compile firmware ${target.boardLabel} & export .bin ke ${path.relative(__dirname, target.binOutDir)}/ ...`
  );
  runCli(["compile", "--fqbn", target.fqbn, "--output-dir", target.binOutDir, target.sketchDir]);
  console.log("\nSelesai! File siap upload lewat web /update atau /ota:");
  console.log(" ->", path.join(target.binOutDir, target.binFileName));
  process.exit(0);
}

if (action === "wifi") {
  const ip = (extraArg || "192.168.4.1").replace(/^https?:\/\//, "").replace(/\/$/, "");
  console.log(`1/2 Meng-compile firmware ${target.boardLabel}...`);
  runCli(["compile", "--fqbn", target.fqbn, "--output-dir", target.binOutDir, target.sketchDir]);

  const binPath = path.join(target.binOutDir, target.binFileName);
  if (!fs.existsSync(binPath)) {
    console.error("File .bin tidak ditemukan di:", binPath);
    process.exit(1);
  }

  (async () => {
    console.log(`2/2 Mengirim ${path.basename(binPath)} via Wi-Fi OTA ke http://${ip}/api/ota ...`);
    const buf = fs.readFileSync(binPath);
    const form = new FormData();
    form.append("firmware", new Blob([buf]), path.basename(binPath));

    try {
      const res = await fetch(`http://${ip}/api/ota`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(60000),
      });
      const text = await res.text();
      if (!res.ok) {
        console.error(`Gagal upload OTA (HTTP ${res.status}):`, text);
        process.exit(1);
      }
      console.log(`Respon ${target.boardLabel}:`, text);
      console.log(`\nUpload via Wi-Fi OTA berhasil! ${target.boardLabel} sedang restart...`);
    } catch (err) {
      console.error(
        `\nGagal menghubungi http://${ip}/api/ota (${err.message}).\n` +
          `Pastikan Wi-Fi laptop sudah tersambung ke ${target.defaultSsid} (password 12345678).`
      );
      process.exit(1);
    }
  })();
  return;
}

const port = extraArg || detectComPort();
if (!port) {
  console.error(
    `Tidak ada port COM terdeteksi! Colok kabel USB ${target.boardLabel} lalu coba lagi (atau tulis COM port: npm run ${mode} -- COM12).`
  );
  process.exit(1);
}

console.log(
  `Meng-compile & upload ${target.boardLabel} (${path.basename(target.sketchDir)}) ke ${port} ...`
);
runCli([
  "compile",
  "--fqbn",
  target.fqbn,
  "--output-dir",
  target.binOutDir,
  "-u",
  "-p",
  port,
  target.sketchDir,
]);
console.log(`\nUpload ke ${port} selesai!`);
