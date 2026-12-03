const { spawnSync, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const mode = process.argv[2] || "usb"; // usb | wifi | auto | bin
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

const FQBN = "esp32:esp32:esp32s3:CDCOnBoot=cdc";
const sketchDir =
  mode === "auto"
    ? path.join(__dirname, "firmware", "line_follower_auto")
    : path.join(__dirname, "firmware", "line_follower_esp32s3");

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

if (mode === "bin") {
  const outDir = path.join(__dirname, "firmware", "bin");
  fs.mkdirSync(outDir, { recursive: true });
  console.log("Meng-compile firmware & export .bin ke firmware/bin/ ...");
  runCli(["compile", "--fqbn", FQBN, "--output-dir", outDir, sketchDir]);
  console.log("\nSelesai! File siap upload lewat web /ota:");
  console.log(" ->", path.join(outDir, "line_follower_esp32s3.ino.bin"));
  process.exit(0);
}

if (mode === "wifi") {
  const ip = (extraArg || "192.168.4.1").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const outDir = path.join(__dirname, "firmware", "bin");
  fs.mkdirSync(outDir, { recursive: true });

  console.log("1/2 Meng-compile firmware...");
  runCli(["compile", "--fqbn", FQBN, "--output-dir", outDir, sketchDir]);

  const binPath = path.join(outDir, "line_follower_esp32s3.ino.bin");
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
      console.log("Respon ESP32-S3:", text);
      console.log("\nUpload via Wi-Fi OTA berhasil! ESP32-S3 sedang restart...");
    } catch (err) {
      console.error(
        `\nGagal menghubungi http://${ip}/api/ota (${err.message}).\n` +
          "Pastikan Wi-Fi laptop sudah tersambung ke LineFollower-S3 (password 12345678)."
      );
      process.exit(1);
    }
  })();
  return;
}

// Mode USB (usb atau auto)
const port = extraArg || detectComPort();
if (!port) {
  console.error("Tidak ada port COM terdeteksi! Colok kabel USB ESP32-S3 lalu coba lagi.");
  process.exit(1);
}

console.log(`Meng-compile & upload (${path.basename(sketchDir)}) ke ${port} ...`);
runCli(["compile", "--fqbn", FQBN, "-u", "-p", port, sketchDir]);
console.log(`\nUpload ke ${port} selesai!`);
