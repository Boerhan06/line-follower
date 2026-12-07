const { spawnSync, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const mode = process.argv[2] || "usb"; // usb | wifi | auto | bin | esp32:usb | esp32:wifi | esp32:bin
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

const isEsp32Wroom = mode.startsWith("esp32:");
const action = isEsp32Wroom ? mode.split(":")[1] : mode;

const FQBN = isEsp32Wroom ? "esp32:esp32:esp32:UploadSpeed=115200" : "esp32:esp32:esp32s3:CDCOnBoot=cdc";
const sketchDir = isEsp32Wroom
  ? path.join(__dirname, "firmware", "line_follower_esp32")
  : action === "auto"
    ? path.join(__dirname, "firmware", "line_follower_auto")
    : path.join(__dirname, "firmware", "line_follower_esp32s3");
const binOutDir = isEsp32Wroom
  ? path.join(__dirname, "firmware", "bin", "esp32")
  : path.join(__dirname, "firmware", "bin");
const binFileName = isEsp32Wroom ? "line_follower_esp32.ino.bin" : "line_follower_esp32s3.ino.bin";
const boardLabel = isEsp32Wroom ? "ESP32-WROOM-32" : "ESP32-S3";
const defaultSsid = isEsp32Wroom ? "LineFollower-ESP32" : "LineFollower-S3";

function detectComPort() {
  try {
    const out = execSync(
      'powershell -NoProfile -Command "(Get-CimInstance Win32_SerialPort | Select-Object -First 1 -ExpandProperty DeviceID)"',
      { encoding: "utf8" }
    ).trim();
    return out || null;
  } catch (_) {
    return null;
  }
}

function runCli(args) {
  const res = spawnSync(cliPath, args, { stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status || 1);
}

if (action === "bin") {
  fs.mkdirSync(binOutDir, { recursive: true });
  console.log(`Meng-compile firmware ${boardLabel} & export .bin ke ${path.relative(__dirname, binOutDir)}/ ...`);
  runCli(["compile", "--fqbn", FQBN, "--output-dir", binOutDir, sketchDir]);
  console.log("\nSelesai! File siap upload lewat web /ota atau /update:");
  console.log(" ->", path.join(binOutDir, binFileName));
  process.exit(0);
}

if (action === "wifi") {
  const ip = (extraArg || "192.168.4.1").replace(/^https?:\/\//, "").replace(/\/$/, "");
  fs.mkdirSync(binOutDir, { recursive: true });

  console.log(`1/2 Meng-compile firmware ${boardLabel}...`);
  runCli(["compile", "--fqbn", FQBN, "--output-dir", binOutDir, sketchDir]);

  const binPath = path.join(binOutDir, binFileName);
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
      });
      const text = await res.text();
      if (!res.ok) {
        console.error(`Gagal upload OTA (HTTP ${res.status}):`, text);
        process.exit(1);
      }
      console.log(`Respon ${boardLabel}:`, text);
      console.log(`\nUpload via Wi-Fi OTA berhasil! ${boardLabel} sedang restart...`);
    } catch (err) {
      console.error(
        `\nGagal menghubungi http://${ip}/api/ota (${err.message}).\n` +
          `Pastikan Wi-Fi laptop sudah tersambung ke ${defaultSsid} (password 12345678).`
      );
      process.exit(1);
    }
  })();
  return;
}

// Mode USB (usb, auto, atau esp32:usb)
const port = extraArg || detectComPort();
if (!port) {
  console.error(`Tidak ada port COM terdeteksi! Colok kabel USB ${boardLabel} lalu coba lagi.`);
  process.exit(1);
}

console.log(`Meng-compile & upload ${boardLabel} (${path.basename(sketchDir)}) ke ${port} ...`);
runCli(["compile", "--fqbn", FQBN, "-u", "-p", port, sketchDir]);
console.log(`\nUpload ke ${port} selesai!`);
