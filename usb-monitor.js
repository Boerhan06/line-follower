const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const port = process.argv[2] || "COM8";
const baud = process.argv[3] || "115200";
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

console.log(`Membuka USB Serial Monitor pada ${port} (${baud} baud)...`);
console.log("Tekan Ctrl+C untuk keluar.\n");

const child = spawn(cliPath, ["monitor", "-p", port, "-c", `baudrate=${baud}`], {
  stdio: "inherit",
});

child.on("exit", (code) => process.exit(code ?? 0));
