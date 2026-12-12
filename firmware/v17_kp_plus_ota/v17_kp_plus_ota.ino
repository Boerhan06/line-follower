/*
  ESP32-WROOM-32 DevKit | 5 IR analog AO | TB6612FNG | 1 Flame DO | MOSFET fan
  ADAPTASI LANGSUNG V17 Kp+ robot ESP32-S2 sebelumnya.
  Dashboard V17 Kp+ web, joystick, pengaturan Kp, kalibrasi 6 detik, dan Analog Arc
  dipertahankan. Hanya wiring, 5 sensor, dan aktuator yang disesuaikan.

  Wi-Fi AP: LineFollower-ESP32 / 12345678 | URL http://192.168.4.1
  IR kiri -> kanan: AO ke GPIO 32, 33, 34, 35, 36 (semua ADC1)
  TB6612FNG: PWMA=18 AIN1=16 AIN2=17 BIN1=21 BIN2=22 PWMB=19
              STBY=3V3, VM = suplai motor, VCC=3V3, GND bersama
  Arah motor: KIRI normal, KANAN inverted (sesuai konfigurasi temanmu)
  Flame DO: GPIO27, active LOW
  Kipas via MOSFET: GPIO25, HIGH=ON, dengan resistor gate/pulldown
  GPIO34,35,36 input-only; gunakan ADC1 saat WiFi AP aktif.
  Jangan gunakan untuk pemadaman kebakaran nyata/tanpa pengawasan.
*/
#include <Arduino.h>
#if __has_include(<esp_arduino_version.h>)
#include <esp_arduino_version.h>
#endif
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>
#include <Update.h>
#include <ArduinoOTA.h>
#include <math.h>

const char* AP_NAME = "LineFollower-ESP32";
const char* AP_PASS = "12345678";
WebServer server(80);
Preferences linePrefs;

// Pin ESP32-WROOM-32 DevKit (mengikuti hasil migrasi dan tes motor).
// TB6612FNG STBY dihubungkan ke 3V3, motor A kiri, B kanan.
const uint8_t IN1=16, IN2=17, IN3=21, IN4=22;
const uint8_t ENA=18, ENB=19;
const bool BALIK_KIRI=false, BALIK_KANAN=true;
// Mode darurat jika jalur mundur motor kanan TB6612FNG rusak:
// Putar kanan otomatis jadi single-wheel pivot (kiri maju +boost, kanan diam).
// Ubah ke false jika suatu saat modul TB6612FNG sudah diganti baru.
const bool KANAN_TANPA_MUNDUR=true;
const uint8_t FLAME_PIN=27, FAN_MOSFET_PIN=25;
const int FLAME_ACTIVE_LEVEL=LOW;
// Kipas dikendalikan MOSFET, HIGH menyalakan kipas (bukan L9110).

// PWM hardware LEDC, untuk memastikan slider mengubah duty ENA/ENB.
const int PWM_FREQ = 1000;
const int PWM_BITS = 8;
const uint8_t PWM_CH_KIRI = 0, PWM_CH_KANAN = 1;
bool pwmReady = false;

// Lima IR analog (ADC1), urutan FISIK kiri ke kanan setelah koreksi wiring.
// Index 0=IR1 kiri GPIO32; index 4=IR5 kanan GPIO36.
const uint8_t IR_PINS[5] = {32,33,34,35,36};
const uint8_t URUTAN_FISIK[5] = {0,1,2,3,4};
const int POSISI[5] = {-200,-100,0,100,200};
int irRaw[5] = {0};
float irFiltered[5] = {0};
bool irBlack[5] = {false};
bool irInitialized = false;
float irStrength[5] = {0};
float irPeakAbove[5] = {0};
// Modul IR analog biasa: di atas garis HITAM ADC cenderung lebih RENDAH.
// Bila modulmu justru HITAM menghasilkan ADC tinggi, ubah di web.
bool blackIsLow = true;

int weightWindow = 40;    // minimal lebar bobot ADC; puncak dinamis mencegah saturasi (10..2000)
int minMotorPWM = 0;     // % PWM minimum bagi motor yang diperintah bergerak; default off
float smoothOutputLeft = 0, smoothOutputRight = 0;
bool smoothOutputReady = false;
float derivativeSmooth = 0;
// V15: koreksi posisi analog sederhana, bukan prediksi arah.
bool smoothArcEnabled = true;
int minInsideWheel = 0;  // legacy: sengaja tidak digunakan pada V14
int steerPreviewMs = 0; // legacy: prediksi arah dinonaktifkan pada V14
float prevAnalogError = 0.0f;
float errorRateSmoothed = 0.0f;
float steeringSmoothed = 0.0f;
unsigned long lastGoodLineAt = 0;
// V16: saat kurva garis hilang singkat, pertahankan perintah maju terakhir.
// Batas maksimal 220 ms supaya robot tidak berjalan buta terlalu lama.
// agar robot tidak berjalan buta terlalu lama bila garis benar-benar hilang.
const unsigned long SHORT_LINE_BRIDGE_MS = 220;
const unsigned long EDGE_LINE_BRIDGE_MS = 70;


// Kelompok ambang 'dalam' dipilih via CHECKBOX web, bit0=IR1, bit1=IR2 dst.
uint8_t innerMask = (1U << 2); // IR3 tengah
int ambangDalam = 225, ambangLuar = 245;
const int HYSTERESIS_ADC = 2;             // stabilisasi hitam/putih
const float SENSOR_FILTER_ALPHA = 0.65f;  // V11: respons analog lebih cepat (5 ms target)
const uint8_t ADC_SAMPLES_PER_SENSOR = 2; // 5 sensor x 2 = 10 konversi ADC per siklus
// V17: kalibrasi analog min/max tiap IR; satu tombol, tanpa slider tambahan.
// Saat kalibrasi, gerakkan sensor melewati PUTIH dan HITAM (semua IR).
bool lineCalibrated=false, lineCalibrating=false;
int lineMin[5]={0}, lineMax[5]={0};
unsigned long lineCalStart=0;
const unsigned long LINE_CAL_MS=6000;
const char* lineCalMessage="Belum dikalibrasi: gunakan tombol KALIBRASI 6 DETIK.";
uint32_t lineLossEvents=0;
bool priorLineSeen=false;

void stopMotor(); // dipakai saat kalibrasi
void loadLineCalibration(){
  linePrefs.begin("w32-5ir-v17",true);
  bool valid=linePrefs.getBool("valid",false);
  for(int i=0;i<5;i++){
    char k1[8],k2[8];snprintf(k1,sizeof(k1),"low%d",i);snprintf(k2,sizeof(k2),"high%d",i);
    lineMin[i]=linePrefs.getInt(k1,0);lineMax[i]=linePrefs.getInt(k2,0);
    if(lineMax[i]-lineMin[i]<12)valid=false;
  }
  linePrefs.end();
  lineCalibrated=valid;
  lineCalMessage=valid?"Kalibrasi 5 IR tersimpan":"Belum dikalibrasi: gunakan tombol KALIBRASI 6 DETIK.";
}
void finishLineCalibration(){
  lineCalibrating=false;
  bool valid=true;
  for(int i=0;i<5;i++)if(lineMax[i]-lineMin[i]<12)valid=false;
  if(!valid){
    lineCalibrated=false;lineCalMessage="GAGAL: satu atau lebih IR belum melewati putih dan hitam. Ulangi kalibrasi.";
    return;
  }
  linePrefs.begin("w32-5ir-v17",false);
  for(int i=0;i<5;i++){
    char k1[8],k2[8];snprintf(k1,sizeof(k1),"low%d",i);snprintf(k2,sizeof(k2),"high%d",i);
    linePrefs.putInt(k1,lineMin[i]);linePrefs.putInt(k2,lineMax[i]);
  }
  linePrefs.putBool("valid",true);linePrefs.end();
  lineCalibrated=true;lineCalMessage="SUKSES: putih-hitam kelima sensor tersimpan.";
  for(int i=0;i<5;i++)irBlack[i]=false;
  irInitialized=false;
}
void updateLineCalibration(){
  if(!lineCalibrating)return;
  stopMotor();
  for(int i=0;i<5;i++){lineMin[i]=min(lineMin[i],irRaw[i]);lineMax[i]=max(lineMax[i],irRaw[i]);}
  if(millis()-lineCalStart>=LINE_CAL_MS)finishLineCalibration();
}


// Pengaturan line follower; bisa diubah secara live lewat website.
int autoSpeed = 55;             // 15..100%, dipakai sebagai PWM dasar
float kp = 0.12f;               // turn % per 1 unit error posisi
float kd = 0.00f;               // efek perubahan error antar sampel
int maxTurn = 18;               // batas koreksi persen relatif PWM dasar
int cornerSpeedPct = 100;        // V15: kurva biasa tetap cukup bertenaga (30..100)
int pivotSpeed = 42;            // % PWM tiap motor saat pivot (20..70)
bool pivotEnabled = true;       // bisa dimatikan lewat web
bool curveFirst = true;         // V15: garis terbaca -> differential steering, bukan pivot
bool recoveryEnabled = true;     // otomatis muter cari garis saat garis hilang
bool recoverySpinForever = true; // terus muter ke kanan/kiri terakhir tanpa berhenti timeout
int recoverySpeed = 55;         // 20..85% PWM, terpisah dari pivot biasa
unsigned long recoveryTimeoutMs = 1200; // 300..2500 ms (jika spinForever dimatikan)
const unsigned long EDGE_MEMORY_MS = 550;
const unsigned long RECOVERY_BRAKE_MS = 45; // jeda aman sebelum balik arah
const uint8_t PIVOT_CONFIRM = 2;        // 2 pembacaan berturut-turut ~10 ms, setelah status tepi aktif
const unsigned long PIVOT_BRAKE_MS = 30; // stop sebelum roda berbalik, tanpa menahan 45 ms
const unsigned long PIVOT_MAX_MS = 1100; // timeout pivot jika garis tengah tidak kembali
const unsigned long PIVOT_MIN_MS = 65;   // waktu minimum pivot; pendek agar tidak melewati garis tengah
const uint8_t PIVOT_REACQUIRE_COUNT = 3; // perlu 3 siklus tengah valid berturut-turut
const unsigned long PIVOT_COOLDOWN_MS = 180;
const int FAST_EDGE_MARGIN = 6;         // IR4/IR1: RAW > threshold+6, perlu 2 siklus
int targetPos = 0;              // 0=antara IR2 & IR5, -50=IR2, +50=IR5
int trimKiri = 100;             // 70..110% dari duty perintah
int trimKanan = 100;
const uint32_t SENSOR_INTERVAL_US = 5000; // target 200 Hz = 5.000 us per siklus
const unsigned long MANUAL_FAILSAFE_MS = 500;
const unsigned long AUTO_BROWSER_FAILSAFE_MS = 1600;

enum RobotMode { MODE_MANUAL, MODE_AUTO, MODE_FIRE_TEST };
RobotMode robotMode = MODE_MANUAL;
bool uiIdleState = true;
unsigned long lastManualCommand = 0, lastBrowserPoll = 0;
uint32_t lastSensorReadUs = 0, lastControlDeltaUs = SENSOR_INTERVAL_US;
uint32_t lastSensorDurationUs = 0;
unsigned long hzWindowStartMs = 0;
uint32_t hzWindowSamples = 0;
float sensorRateHz = 0;
bool motorAktif = false, garisTerbaca = false;
int posisiGaris = 0, errorGaris = 0;
float errorHalus = 0, prevErrorHalus = 0;
int hasilKiri = 0, hasilKanan = 0;       // persen logis SESUDAH trim
int pwmKiri = 0, pwmKanan = 0;           // nilai PWM nyata 0..255
int koreksiAuto = 0;                     // dalam persen relatif
int8_t sensorBelok = 0;                    // -2 tajam kiri, -1 kiri, 0 tengah, +1 kanan, +2 tajam kanan
bool sensorDuaSisi = false;                // hitam di dua ujung: jangan paksa satu arah
int effectiveAutoSpeed = 0;               // PWM dasar yang sudah dilambatkan (persen)
const char* aksiAuto = "STOP";
int8_t pivotCandidateDir = 0;            // -1 kiri, +1 kanan
uint8_t pivotSamples = 0;
bool pivotBraking = false;
unsigned long pivotBrakeStart = 0;
int8_t pivotLatchedDir = 0;             // -1 kiri / +1 kanan, tidak dibatalkan oleh tepi hilang
int8_t pendingCornerDir = 0;             // petunjuk arah disimpan sejak RAW IR4/IR1
unsigned long pendingCornerAt = 0;
bool cornerTimeoutLock = false;          // timeout = STOP hingga manual reset
unsigned long pivotLatchedAt = 0, pivotCooldownUntil = 0;
uint8_t pivotReacquireSamples = 0;
uint8_t fastLeftCount=0,fastRightCount=0;
bool fastEdgeLeft=false,fastEdgeRight=false;
int8_t lastEdgeDir = 0;          // -1 kiri (IR1/IR2), +1 kanan (IR4/IR5)
unsigned long lastEdgeSeenAt = 0;
bool lastLossWasEdge = false;
bool recoveryActive = false;
uint8_t recoveryReacquireCount = 0; // stabilisasi IR tengah/samping untuk keluar recovery
bool recoveryExhausted = false;  // terkunci STOP sampai garis terlihat lagi/mode reset
unsigned long recoveryStartAt = 0;
int8_t prevDirA = 99, prevDirB = 99;

void resetAutoController(); // forward declaration for FIRE FSM
// AUTO FIRE mengambil alih mode AUTO. Pada MANUAL sensor tetap dimonitor,
// tetapi kipas hanya menyala jika tombol FAN ON ditekan.
enum FireState {
  FIRE_IDLE, FIRE_BRAKE, FIRE_AIM_L, FIRE_AIM_R, FIRE_AIM_CENTER,
  FIRE_FAN, FIRE_UTURN, FIRE_HOME_ENTER, FIRE_HOME_TURN, FIRE_DONE, FIRE_FAIL
};
// Prototype manual: Arduino sketch preprocessor tidak mendeklarasikan
// setFireState(FireState) sebelum enum FireState tersedia.
void setFireState(FireState next);
FireState fireState=FIRE_IDLE;
bool autoFireEnabled=true;
bool autoFireInManual=true;
bool fanOn=false;
bool manualFanOverride=false;
bool manualFlameFanActive=false;
bool manualFlameNeedsClear=false;
unsigned long manualFlameFanStart=0;
int fireAimPower=42;                   // PWM pelan saat membidik kerucut api
unsigned long fireAimTimeoutMs=2000;   // batas pencarian sudut api
unsigned long fireFanMaxMs=9000;       // kipas berhenti otomatis maks 9 dtk
const unsigned long FIRE_TRIGGER_MS=20;        // respons cepat (4x lebih peka) terhadap kilatan api
const unsigned long FIRE_BRAKE_MS=100;
const unsigned long FIRE_BRAKE_GRACE_MS=250;   // toleransi kedipan api saat rem agar tidak batal
const unsigned long FIRE_AIM_LEFT_MAX_MS=420;
const unsigned long FIRE_AIM_RIGHT_MAX_MS=900;
const unsigned long FIRE_WIGGLE_AFTER_MS=2500;
const unsigned long FIRE_WIGGLE_HALF_MS=160;
const int FIRE_WIGGLE_PWM=38;
const unsigned long FIRE_GONE_MS=1300;
const unsigned long FIRE_UTURN_MIN_MS=340;
const unsigned long FIRE_UTURN_MAX_MS=1800;
const int FIRE_UTURN_PWM=55;
const unsigned long HOME_BOX_CONFIRM_MS=60;    // deteksi cepat kotak hitam besar titik awal/akhir
const unsigned long HOME_ENTER_MS=180;         // maju masuk ke tengah kotak hitam (tanpa mundur)
const int HOME_ENTER_PWM=48;
const unsigned long HOME_TURN_MIN_MS=450;      // minimal putar kiri 180 derajat
const unsigned long HOME_TURN_MAX_MS=750;      // batas aman 180 derajat bila kotak hitam sangat besar
const int HOME_TURN_PWM=55;                    // putar kiri di tempat (kanan maju, tidak mundur)
unsigned long fireConeStartMs=0, fireConeDurMs=0, fireCenterDurMs=0;
bool fireConeSeen=false;
bool returningHome=false, homeBoxReached=false;
uint8_t uturnReacquireCount=0, homeTurnReacquireCount=0;
unsigned long homeBoxSince=0;
int flameRaw[3]={1,1,1};
bool flameHit[3]={false,false,false};
uint32_t flameEdges[3]={0,0,0};
unsigned long flameLastHitMs[3]={0,0,0};
const unsigned long FLAME_RECENT_MS=2500;
inline bool flameSeenWithin(unsigned long now,unsigned long ms){
 return flameLastHitMs[1]!=0&&(unsigned long)(now-flameLastHitMs[1])<=ms;
}
inline bool flameRecentlyHit(int i,unsigned long now){
 return i==1&&flameSeenWithin(now,FLAME_RECENT_MS);
}

unsigned long flameAnySince=0, flameCenterSince=0, flameGoneSince=0;
unsigned long fireStateAt=0, fireAimStart=0, fireFanStart=0;
int8_t fireAimDir=0; // -1 kiri, +1 kanan


const char WEB_PAGE[] PROGMEM = R"WEB(
<!DOCTYPE html><html lang="id"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>Mobil Elmo · ESP32 V17 Cockpit</title>

<style>
:root{--bg:#0b0c0e;--card:#16181c;--card2:#111317;--line:#262a31;--lime:#c8f135;--text:#f4f6f8;--muted:#8b929e;--red:#ef4444}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
.topbar{position:sticky;top:0;z-index:30;background:rgba(16,18,22,.95);backdrop-filter:blur(8px);border-bottom:1px solid #1e2127;padding:10px 14px}
.topbar-in{width:min(560px,100%);margin:auto;display:flex;align-items:center;justify-content:space-between;gap:10px}
.brand{display:flex;align-items:center;gap:10px;text-align:left}
.logo{width:36px;height:36px;border-radius:999px;background:#f4f6f8;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.brand h1{font-size:15px;margin:0;font-weight:700;letter-spacing:-.01em}
.brand small{display:block;font-size:11px;color:var(--muted);font-family:ui-monospace,monospace}
.pill-ota{padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--lime);font-size:11px;font-weight:700;text-decoration:none}
main{width:min(560px,100%);margin:auto;padding:12px 12px 88px;text-align:center}
h3{margin:0 0 8px;font-size:14px;font-weight:700;text-align:left;color:var(--text);display:flex;align-items:center;justify-content:space-between}
p,.note{font-size:11.5px;color:var(--muted);line-height:1.5;text-align:left;margin:6px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin-top:12px}
.modebuttons{display:flex;gap:6px}.modebuttons button{flex:1}
button{border:1px solid #2c313a;color:var(--text);font-weight:700;font-size:13px;min-height:42px;padding:9px 10px;border-radius:12px;background:#1e2127;cursor:pointer;transition:.15s}
button.selected{background:var(--lime);color:#0b0c0e;border-color:var(--lime)}
button.danger{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.55);color:#fecaca;width:100%;margin-top:10px}
button.danger:active{background:var(--red);color:#fff}
.badge{display:inline-block;padding:3px 9px;border-radius:8px;background:#1e2127;color:var(--lime);font-size:11px;font-weight:700}
#state{font-weight:700;color:var(--lime);font-size:15px;margin:4px 0}
#pad{width:min(220px,62vw);height:min(220px,62vw);border:2px solid #2e3440;border-radius:50%;background:radial-gradient(circle,#1c2026,#13161b 70%,#0d0f12);position:relative;margin:12px auto;touch-action:none;user-select:none}
#pad:before,#pad:after{content:"";position:absolute;background:#2a2f38;opacity:.85;pointer-events:none}
#pad:before{left:50%;top:10%;bottom:10%;width:1px}#pad:after{top:50%;left:10%;right:10%;height:1px}
#knob{position:absolute;left:50%;top:50%;width:64px;height:64px;border-radius:50%;background:var(--lime);border:2px solid #e9ff99;box-shadow:0 0 18px rgba(200,241,53,.38);transform:translate(-50%,-50%);pointer-events:none}
#manualCard.inactive #pad{opacity:.32;pointer-events:none}
.control{display:flex;align-items:center;gap:8px;margin:10px 0;text-align:left}
.control label{font-size:11.5px;color:#d4d8e0;flex:1.2}.control input[type=range]{flex:1.8;min-width:0;accent-color:var(--lime)}
.control output{width:46px;text-align:right;color:var(--lime);font-weight:700;font-size:11.5px;font-family:ui-monospace,monospace}
.control input.adc-number{flex:0 0 68px;width:68px;min-width:0;border:1px solid var(--line);border-radius:8px;background:var(--card2);color:var(--lime);font-weight:700;font-size:12px;padding:7px 4px;text-align:center;font-family:ui-monospace,monospace}
select{width:100%;padding:9px;border-radius:10px;background:var(--card2);color:#fff;border:1px solid var(--line);font-size:12px;margin:6px 0}
.sensors{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:10px 0}
.sensor{background:#1e2127;border:1px solid #2a2e37;padding:8px 2px;border-radius:11px;text-align:center}
.sensor.black{border-color:var(--lime);background:var(--lime);color:#0b0c0e}
.sensor span{display:block;color:var(--muted);font-size:10px;font-weight:700}.sensor.black span{color:#0b0c0e}
.sensor strong{display:block;font-size:13px;color:var(--text);margin:4px 0;font-family:ui-monospace,monospace}
.sensor.black strong{color:#0b0c0e}.sensor em{color:#6c7380;font-style:normal;font-size:9px;font-weight:700}
.sensor.black em{color:#0b0c0e}
.presets{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0 12px}
.presets button{min-height:36px;font-size:11.5px;padding:6px 4px}
.firegrid{display:grid;grid-template-columns:1fr;gap:7px}
.flame{background:var(--card2);border:1px solid var(--line);border-radius:12px;padding:10px}
.flame.hot{border-color:var(--red);background:rgba(239,68,68,.15)}
.flame strong{display:block;font-size:20px;margin:4px 0;color:var(--lime);font-family:ui-monospace,monospace}
.flame.hot strong{color:#fecaca}
.rowbtn{display:flex;gap:8px}.rowbtn button{flex:1}
.srow{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}
.ck{border:1px solid var(--line);background:var(--card2);border-radius:10px;padding:8px 8px;font-size:11.5px;cursor:pointer;text-align:left;color:#d4d8e0}
.ck input{accent-color:var(--lime);vertical-align:middle;margin-right:6px}
#telemetry,#autoStatus{font-size:11.5px;color:#d9f968;line-height:1.55;text-align:left;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-top:8px}
#error{font-size:11.5px;min-height:18px;color:#fecaca;margin-top:6px}
small{font-size:10.5px;color:var(--muted)}hr{border:0;border-top:1px solid var(--line);margin:14px 0}
.bottombar{position:fixed;inset-x:0;bottom:0;z-index:30;background:rgba(16,18,22,.96);backdrop-filter:blur(8px);border-top:1px solid #1e2127;padding:8px 10px}
.bottombar-in{width:min(560px,100%);margin:auto;display:flex;gap:6px}
.bottombar-in button{flex:1;min-height:42px;font-size:12px}
</style></head><body>
<header class="topbar"><div class="topbar-in">
  <div class="brand">
    <div class="logo"><svg width="24" height="24" viewBox="0 0 64 64" fill="none"><path d="M10 47L25 17H54L39 47H10Z" fill="#0b0c0e" stroke="#c8f135" stroke-width="5" stroke-linejoin="round"/></svg></div>
    <div><h1>Mobil Elmo</h1><small id="conn">192.168.4.1 · V17 Kp+ Offline</small></div>
  </div>
  <a class="pill-ota" href="/update">OTA</a>
</div></header>
<main>
<div class="card">
  <button id="stopBtn" class="danger" style="margin-top:0">EMERGENCY STOP / KEMBALI MANUAL</button>
  <div id="error"></div>
</div>
<div class="card" id="manualCard">
  <div id="state">BERHENTI</div>
  <div id="pad"><div id="knob"></div></div>
  <p>Joystick hanya aktif dalam mode MANUAL. Lepas jari untuk berhenti.</p>
  <div class="control"><label for="limit">Kecepatan MANUAL</label><input id="limit" type="range" min="10" max="100" value="60"><output id="limitVal">60%</output></div>
</div>
<div class="card">
  <h3>MONITOR 5 SENSOR IR</h3>
  <p>Urutan fisik kiri → kanan: IR1 · IR2 · IR3 · IR4 · IR5. <b>Kalibrasi analog wajib untuk hasil terbaik.</b> Geser robot perlahan kiri-kanan di atas garis saat kalibrasi agar semua sensor melihat putih dan hitam. Motor dikunci OFF selama 6 detik.</p>
  <button id="calibrateBtn" class="selected" style="width:100%;margin-bottom:8px">KALIBRASI ANALOG 6 DETIK</button>
  <label class="ck" style="display:block;text-align:left;margin:8px 0"><input type="checkbox" id="blackLow" checked> ADC HITAM lebih rendah daripada PUTIH (umum pada sensor reflektif AO)</label>
  <div id="calStatus" class="note">Kalibrasi belum diperiksa.</div>
  <div id="sensors" class="sensors"></div>
  <div id="sampleRate" class="note">Sampling sensor: mengukur frekuensi aktual...</div>
  <div id="autoStatus">Menunggu sensor...</div>
  <div id="telemetry">Belum ada data.</div>
</div>
<div class="card">
  <h3>DETEKSI API + KIPAS</h3>
  <p>AUTO FIRE aktif default. Saat sensor flame GPIO27 mendeteksi api stabil, kipas GPIO25 otomatis menyala (di AUTO: robot STOP lalu kipas ON; di MANUAL: kipas menyala selama api terdeteksi).</p>
  <p class="note"><b>TEST API:</b> uji berulang tanpa mengikuti garis. Roda diam; kipas aktif saat deteksi api.</p>
  <div class="firegrid" style="grid-template-columns:1fr">
    <div class="flame" id="fbox1"><span>FLAME · GPIO27</span><strong id="fraw1">--</strong><small id="fstatus1">Menunggu</small><small id="fdebug1" style="display:block;color:#a8b7ce;margin-top:6px">--</small></div>
  </div>

  <div id="firePhase" class="note" style="margin:11px 0">Status pemadaman: menunggu...</div>
  <div id="fanState" style="font-weight:bold;margin:10px 0">FAN OFF</div>
  <div class="rowbtn"><button id="fanOnBtn" class="selected">FAN ON (MANUAL)</button><button id="fanOffBtn" style="background:#b91c1c">FAN OFF / ABORT</button></div>
  <p>FAN ON manual hanya bekerja dalam MANUAL. AUTO FIRE: saat sensor flame GPIO27 mendeteksi api stabil, robot STOP dan kipas ON. Cek DO dan potensiometer jika RAW tidak berubah.</p>
  <p><a href="/flame-debug" target="_blank" style="color:#93c5fd">Buka JSON DEBUG Flame (baca langsung GPIO27)</a></p>
  <hr>
  <label class="ck" style="display:block;text-align:left;margin-bottom:8px"><input id="fireEnable" type="checkbox" checked> AUTO FIRE aktif ketika mode LINE FOLLOWER</label>
  <label class="ck" style="display:block;text-align:left"><input id="fireManualEnable" type="checkbox" checked> Kipas otomatis menyala di mode MANUAL saat Flame Sensor deteksi api</label>
  <div style="display:none"><div class="control"><label for="aimPower">PWM cari arah api</label><input id="aimPower" type="range" min="35" max="85" step="1" value="60"><output id="aimPowerVal">60%</output></div>
  <div class="control"><label for="aimTimeout">Batas pencarian arah</label><input id="aimTimeout" type="range" min="500" max="3000" step="100" value="2000"><output id="aimTimeoutVal">2000 ms</output></div>
  </div>
  <div class="control"><label for="fanDuration">Batas kipas menyala</label><input id="fanDuration" type="range" min="2" max="12" step="1" value="7"><output id="fanDurationVal">7 s</output></div>
  <button id="saveFire" style="width:100%">TERAPKAN PENGATURAN API</button>
  <p class="note">Setelah kipas berhenti, robot tetap STOP sampai mode dipilih ulang. Sensor flame saja tidak membuktikan api sudah padam.</p>
</div>
<div class="card">
  <h3>PENGATURAN AUTO & TRIM MOTOR</h3>
  <p>AUTO memakai pemetaan joystick y+x dan y-x; nilai analog terkalibrasi mengoreksi arah SEBELUM sensor berubah menjadi HITAM. Atur hanya Speed, Kp, dan batas koreksi dahulu.</p>
  <div class="control"><label for="base">Kecepatan AUTO</label><input id="base" type="range" min="15" max="100" value="55"><output id="baseVal">55%</output></div>
  <div class="control"><label for="trimL">Trim motor KIRI</label><input id="trimL" type="range" min="70" max="110" value="100"><output id="trimLVal">100%</output></div>
  <div class="control"><label for="trimR">Trim motor KANAN</label><input id="trimR" type="range" min="70" max="110" value="100"><output id="trimRVal">100%</output></div>
  <p>Trim: atur satu kali supaya robot bisa maju lurus saat joystick.</p>
<div style="display:none">  <div class="control"><label for="minPwm">PWM minimum motor<br><small>0 = nonaktif; gunakan hanya bila motor N20 tersendat pada PWM rendah</small></label><input id="minPwm" type="range" min="0" max="60" step="1" value="0"><output id="minPwmVal">0%</output></div></div>
  <hr>
  <details><summary style="font-weight:bold;margin:10px 0;cursor:pointer">KALIBRASI SENSOR (buka saat perlu)</summary>
  <p>Ambang ADC 12-bit bisa diatur dari <b>0 sampai 4095</b>. Geser slider atau ketik angka yang tepat. Ambang fallback hanya dipakai sebelum kalibrasi. Polaritaskan ADC hitam di checkbox atas.</p>
  <div class="control"><label for="center">Ambang DALAM</label><input id="center" type="range" min="0" max="4095" step="1" value="225"><input id="centerNum" class="adc-number" type="number" min="0" max="4095" step="1" value="225" aria-label="Nilai ambang dalam"></div>
  <div class="control"><label for="outer">Ambang LUAR</label><input id="outer" type="range" min="0" max="4095" step="1" value="245"><input id="outerNum" class="adc-number" type="number" min="0" max="4095" step="1" value="245" aria-label="Nilai ambang luar"></div>
  <p>Jika nilai ADC HITAM lebih rendah daripada PUTIH, biarkan kotak polaritas tercentang. Ambang manual hanya dipakai sebelum kalibrasi.</p>
  <p><b>Pilih sensor yang memakai AMBANG DALAM:</b> centang satu atau beberapa. Sensor lain otomatis menggunakan ambang luar.</p>
  <div class="srow" id="innerChoices"></div>
<div style="display:none">  <div class="control"><label for="weightWindow">Lebar bobot analog<br><small>Batas MINIMUM lebar bobot ADC; auto-adaptif menyesuaikan kontras setiap IR saat ada perubahan hitam/putih</small></label><input id="weightWindow" type="range" min="10" max="2000" step="5" value="40"><output id="weightWindowVal">40 ADC</output></div></div>
  <p><b>Sensor acuan posisi garis:</b> agar robot mengusahakan garis berada pada sensor tersebut. Default IR3 tengah.</p>
  <select id="target">
    <option value="0">IR3 tengah (default)</option>
    <option value="-100">IR2 (kiri tengah)</option>
    <option value="100">IR4 (kanan tengah)</option>
    <option value="-200">IR1 (paling kiri)</option>
    <option value="200">IR5 (paling kanan)</option>

  </select>
  <hr>
  </details>
  <h3>KOREKSI BELOK (PD)</h3>
  <div class="presets">
    <button type="button" onclick="applyPreset(0.08,0,45)">Aman</button>
    <button type="button" onclick="applyPreset(0.12,0,55)">Seimbang</button>
    <button type="button" onclick="applyPreset(0.18,0.02,50)">Tikungan</button>
    <button type="button" onclick="applyPreset(0.24,0.03,75)">Racing</button>
  </div>
  <div class="control"><label for="kp">Kp · respons belok</label><input id="kp" type="range" min="0" max="2.00" step="0.01" value="0.12"><output id="kpVal">0.12</output><input id="kpNum" class="adc-number" type="number" min="0" max="2.00" step="0.01" value="0.12" aria-label="Nilai Kp presisi"></div>
  <div class="control"><label for="kd">Kd · respons perubahan</label><input id="kd" type="range" min="0" max="0.25" step="0.01" value="0.00"><output id="kdVal">0.00</output></div>
  <div class="control"><label for="turn">Maks koreksi belok</label><input id="turn" type="range" min="10" max="95" step="1" value="18"><output id="turnVal">18%</output></div>
  <hr>
  <details><summary style="font-weight:bold;margin:10px 0;cursor:pointer">PIVOT & RECOVERY (lanjutan)</summary>
  <p>V17: kurva biasa memakai analog terkalibrasi dan kedua roda maju. Jika garis hilang, robot otomatis muter sesuai arah garis terakhir terlihat (kiri atau kanan).</p>
<div style="display:none">  <div class="control"><label for="corner">Speed saat tikungan<br><small>% dari Speed AUTO</small></label><input id="corner" type="range" min="30" max="100" step="5" value="100"><output id="cornerVal">100%</output></div></div>
  <div class="control"><label for="pivot">Kekuatan PIVOT<br><small>PWM kedua roda saat memutar</small></label><input id="pivot" type="range" min="20" max="70" step="1" value="42"><output id="pivotVal">42%</output></div>
<div style="display:none">  <label class="ck" style="display:block;text-align:left;margin:10px 0"><input id="smoothArc" type="checkbox" checked> <b>ANTI-ZIGZAG / CONTINUOUS ARC</b>: koreksi analog lebih awal, kedua roda tetap maju saat kurva, tanpa roda dalam mendadak macet.</label></div>
<div style="display:none">  <div class="control"><label for="insideMin">PWM minimum RODA DALAM<br><small>Default 36%. Sesuaikan dengan PWM minimum agar N20 tetap berputar ketika melengkung.</small></label><input id="insideMin" type="range" min="0" max="60" step="1" value="0"><output id="insideMinVal">0%</output></div></div>
<div style="display:none">  <div class="control"><label for="preview">Antisipasi arah garis<br><small>Default 12 ms. Terlalu tinggi bisa memicu zigzag; coba 0–20 ms.</small></label><input id="preview" type="range" min="0" max="30" step="1" value="0"><output id="previewVal">0 ms</output></div></div>
<div style="display:none">  <label class="ck" style="display:block;text-align:left;margin:10px 0"><input id="curveFirst" type="checkbox" checked> <b>PRIORITAS KURVA HALUS (Curve First)</b>: selama sensor masih melihat garis, MAJU terus sambil koreksi analog. Jika garis hilang, gunakan recovery. Matikan untuk perilaku Early Pivot V11.</label></div>
<div style="display:none">  <label class="ck" style="display:block;text-align:left;margin:10px 0"><input id="pivotOn" type="checkbox" checked> Aktifkan Early Pivot (dipakai jika Curve First dimatikan)</label></div>
  <hr>
  <h3>CARI GARIS HILANG (LINE RECOVERY)</h3>
  <p>Jika garis hilang setelah terlihat di sisi kiri atau kanan, robot otomatis memutar ke arah tersebut. Aktifkan "Terus muter" agar mobil tidak berhenti oleh batas waktu dan terus berputar sampai menemukan garis lagi.</p>
  <label class="ck" style="display:block;text-align:left;margin:10px 0"><input id="recoverOn" type="checkbox" checked> Aktifkan putar cari garis saat garis hilang</label>
  <label class="ck" style="display:block;text-align:left;margin:10px 0"><input id="spinForever" type="checkbox" checked> Terus muter sampai garis ketemu lagi (tanpa batas waktu)</label>
  <div class="control"><label for="recoverPower">Daya putar cari garis<br><small>PWM kedua roda saat muter</small></label><input id="recoverPower" type="range" min="20" max="85" step="1" value="55"><output id="recoverPowerVal">55%</output></div>
  <div class="control"><label for="recoverTime">Batas waktu pencarian<br><small>ms sebelum STOP (hanya jika Terus muter dimatikan)</small></label><input id="recoverTime" type="range" min="300" max="2500" step="100" value="1200"><output id="recoverTimeVal">1200 ms</output></div>
  </details>
  <button class="selected" id="saveBtn" style="width:100%">TERAPKAN PENGATURAN</button>
  <p class="note">Default: robot terus berputar ke arah garis terakhir (kanan atau kiri) sampai menemukan garis. Gunakan STOP darurat / pemutus daya saat menguji.</p>
  <p class="note">Slider speed mengubah duty PWM PWMA/PWMB TB6612FNG. STBY wajib dihubungkan ke 3V3. Pengaturan kembali default ketika restart.</p>
</div>
<p class="note"><a href="/update" style="color:#c8f135;font-weight:bold">Update Firmware Wi-Fi (OTA /update)</a></p>
</main>
<nav class="bottombar"><div class="bottombar-in modebuttons"><button id="manualBtn" class="selected">Manual</button><button id="autoBtn">Auto</button><button id="fireTestBtn">Test Api</button></div></nav>
<script>
const $=id=>document.getElementById(id);
let mode='manual',active=false,x=0,y=0,changing=false,lastSend=0,pollBusy=false;
let timerConfig=null,configBusy=false,configPending=false,loadingSettings=true;
let fireConfigTimer=null,fireBusy=false,firePending=false;
const order=[1,2,3,4,5];
$('sensors').innerHTML=order.map(n=>'<div class="sensor" id="ir'+n+'"><span>IR'+n+' (GPIO'+(31+n)+')</span><strong id="v'+n+'">—</strong><em id="c'+n+'">MENUNGGU</em></div>').join('');
$('innerChoices').innerHTML=order.map(n=>'<label class="ck"><input type="checkbox" id="m'+n+'" '+((n===3)?'checked':'')+'> IR'+n+'</label>').join('');
function showError(t){$('error').textContent=t||'';}
function applyPreset(kpV,kdV,spdV){
 $('kp').value=kpV.toFixed(2);$('kpNum').value=$('kp').value;$('kpVal').textContent=$('kp').value;
 $('kd').value=kdV.toFixed(2);$('kdVal').textContent=$('kd').value;
 $('base').value=spdV;$('baseVal').textContent=spdV+'%';
 scheduleConfig();showError('Preset diterapkan: Kp '+$('kp').value+', Speed '+spdV+'%');
}
function setUI(m){
 mode=m;$('manualBtn').classList.toggle('selected',m==='manual');$('autoBtn').classList.toggle('selected',m==='auto');
 $('fireTestBtn').classList.toggle('selected',m==='fire');
 $('manualCard').classList.toggle('inactive',m!=='manual');$('pad').style.pointerEvents=m==='manual'?'auto':'none';
 if(m==='auto')$('state').textContent='MODE AUTO';
 else if(m==='fire')$('state').textContent='MODE TEST API';
}
async function api(path){const r=await fetch(path,{cache:'no-store'});const t=await r.text();if(!r.ok)throw Error(t);return t;}
function send(force=false){
 if(mode!=='manual'||changing)return;
 const t=Date.now();if(!force&&t-lastSend<90)return;lastSend=t;
 fetch('/move?x='+x+'&y='+y+'&s='+$('limit').value+'&t='+t,{cache:'no-store'}).catch(()=>{$('conn').textContent='Joystick terputus, failsafe motor aktif';});
}
function move(e){
 if(!active||mode!=='manual')return;
 const r=$('pad').getBoundingClientRect(),radius=(r.width-90)/2;
 let dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
 const len=Math.hypot(dx,dy);if(len>radius){dx=dx/len*radius;dy=dy/len*radius;}
 $('knob').style.transform='translate(-50%,-50%) translate('+dx+'px,'+dy+'px)';
 x=Math.round(dx/radius*100);y=Math.round(-dy/radius*100);
 if(Math.abs(x)<8)x=0;if(Math.abs(y)<8)y=0;
 $('state').textContent=y>10?'MAJU':y< -10?'MUNDUR':x>10?'KANAN':x< -10?'KIRI':'BERHENTI';send();
}
function release(){
 active=false;x=0;y=0;$('knob').style.transform='translate(-50%,-50%)';
 $('state').textContent=mode==='manual'?'BERHENTI':'MODE AUTO';send(true);
}
$('pad').addEventListener('pointerdown',e=>{if(mode!=='manual')return;e.preventDefault();active=true;$('pad').setPointerCapture(e.pointerId);move(e);});
$('pad').addEventListener('pointermove',move);
$('pad').addEventListener('pointerup',release);$('pad').addEventListener('pointercancel',release);
window.addEventListener('blur',()=>{if(mode==='manual')release();});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){if(mode==='manual')release();else fetch('/stop',{cache:'no-store',keepalive:true}).catch(()=>{});}
});
setInterval(()=>{if(active&&mode==='manual')send(true);},140);
function innerMask(){let b=0;for(let n=1;n<=5;n++)if($('m'+n).checked)b|=(1<<(n-1));return b;}
function configPath(){return '/config?weightWindow='+$('weightWindow').value+'&minPwm='+$('minPwm').value+'&center='+$('center').value+'&outer='+$('outer').value+'&base='+$('base').value+'&kp='+$('kp').value+'&kd='+$('kd').value+'&turn='+$('turn').value+'&corner='+$('corner').value+'&pivot='+$('pivot').value+'&pivotOn='+($('pivotOn').checked?1:0)+'&curveFirst='+($('curveFirst').checked?1:0)+'&smoothArc='+($('smoothArc').checked?1:0)+'&insideMin='+$('insideMin').value+'&preview='+$('preview').value+'&recoverOn='+($('recoverOn').checked?1:0)+'&spinForever='+($('spinForever').checked?1:0)+'&recoverPower='+$('recoverPower').value+'&recoverTime='+$('recoverTime').value+'&trimL='+$('trimL').value+'&trimR='+$('trimR').value+'&mask='+innerMask()+'&target='+$('target').value+'&blackLow='+($('blackLow').checked?1:0);}
async function pushConfig(){
 if(configBusy){configPending=true;return;}configBusy=true;
 try{await api(configPath());$('conn').textContent='Pengaturan tersimpan sementara di ESP32';}
 catch(e){showError('Pengaturan gagal: '+e.message);}
 configBusy=false;if(configPending){configPending=false;pushConfig();}
}
function scheduleConfig(){if(loadingSettings)return;clearTimeout(timerConfig);timerConfig=setTimeout(pushConfig,280);}
for(const id of ['limit','center','outer','weightWindow','minPwm','base','kp','kd','turn','corner','pivot','recoverPower','recoverTime','trimL','trimR','insideMin','preview']){
 $(id).addEventListener('input',()=>{
  if(id==='center'||id==='outer')$(id+'Num').value=$(id).value;
  else {
   if(id==='kp')$('kpNum').value=$(id).value;
   $(id+'Val').textContent=$(id).value+(['limit','minPwm','base','turn','corner','pivot','recoverPower','trimL','trimR','insideMin'].includes(id)?'%':id==='preview'?' ms':id==='recoverTime'?' ms':id==='weightWindow'?' ADC':'');
  }
  if(id!=='limit')scheduleConfig();
 });
}
for(const id of ['center','outer']){
 $(id+'Num').addEventListener('change',()=>{
  const typed=Number($(id+'Num').value);
  const v=$(id+'Num').value.trim()!==''&&Number.isFinite(typed)?Math.max(0,Math.min(4095,Math.round(typed))):Number($(id).value);
  $(id).value=v;$(id+'Num').value=v;scheduleConfig();
 });
}
$('kpNum').addEventListener('change',()=>{
  const n=Number($('kpNum').value);
  const kpValue=$('kpNum').value.trim()!==''&&Number.isFinite(n)?Math.max(0,Math.min(2,Math.round(n*100)/100)):Number($('kp').value);
  $('kp').value=kpValue.toFixed(2);
  $('kpNum').value=$('kp').value;
  $('kpVal').textContent=$('kp').value;
  scheduleConfig();
});
for(let n=1;n<=5;n++)$('m'+n).addEventListener('change',scheduleConfig);
$('target').addEventListener('change',scheduleConfig);
$('blackLow').addEventListener('change',scheduleConfig);
$('pivotOn').addEventListener('change',scheduleConfig);
$('curveFirst').addEventListener('change',scheduleConfig);
$('smoothArc').addEventListener('change',scheduleConfig);
$('recoverOn').addEventListener('change',scheduleConfig);
$('spinForever').addEventListener('change',scheduleConfig);
$('saveBtn').addEventListener('click',async()=>{clearTimeout(timerConfig);await pushConfig();showError('Pengaturan diterapkan.');});
function fireConfigPath(){return '/fireconfig?enable='+($('fireEnable').checked?1:0)
 +'&manualEnable='+($('fireManualEnable').checked?1:0)
 +'&aim='+$('aimPower').value+'&timeout='+$('aimTimeout').value+'&duration='+$('fanDuration').value;}
async function sendFireConfig(){
 if(fireBusy){firePending=true;return;}fireBusy=true;
 try{await api(fireConfigPath());}catch(e){showError('Setting api gagal: '+e.message);}
 fireBusy=false;if(firePending){firePending=false;sendFireConfig();}
}
function scheduleFireConfig(){if(loadingSettings)return;clearTimeout(fireConfigTimer);fireConfigTimer=setTimeout(sendFireConfig,300);}
for(const id of ['aimPower','aimTimeout','fanDuration']){
 $(id).addEventListener('input',()=>{
  $(id+'Val').textContent=$(id).value+(id==='aimPower'?'%':id==='aimTimeout'?' ms':' s');
  scheduleFireConfig();
 });
}
$('fireEnable').addEventListener('change',scheduleFireConfig);
$('fireManualEnable').addEventListener('change',scheduleFireConfig);
$('saveFire').addEventListener('click',async()=>{clearTimeout(fireConfigTimer);await sendFireConfig();showError('Pengaturan deteksi api diterapkan.');});
$('fanOnBtn').addEventListener('click',async()=>{
 try{await api('/fan?set=on');showError('FAN ON manual');}catch(e){showError(e.message);}
});
$('fanOffBtn').addEventListener('click',async()=>{
 try{await api('/fan?set=off');showError('Fan OFF / proses api dibatalkan');}catch(e){showError(e.message);}
});
async function changeMode(target){
 if(changing)return;changing=true;showError('');release();
 try{
  clearTimeout(timerConfig);await pushConfig();await api('/mode?set='+target);setUI(target);
  showError(target==='auto'?'Mode AUTO aktif. Pantau robot dan siapkan pemutus daya.':target==='fire'?'TEST API aktif: sensor dapat menggerakkan motor dan kipas. Siapkan STOP fisik.':'Mode MANUAL aktif.');
 }catch(e){showError('Gagal ganti mode: '+e.message);}
 changing=false;
}
$('manualBtn').addEventListener('click',()=>changeMode('manual'));
$('autoBtn').addEventListener('click',()=>changeMode('auto'));
$('fireTestBtn').addEventListener('click',()=>changeMode('fire'));
$('calibrateBtn').addEventListener('click',async()=>{
  release();try{const r=await api('/calibrate');showError(r);}catch(e){showError('Kalibrasi gagal: '+e.message);}
});
$('stopBtn').addEventListener('click',async()=>{
 changing=true;release();try{await api('/stop');setUI('manual');showError('Motor STOP.');}
 catch(e){showError('Gagal STOP melalui web. Putus daya motor secara fisik!');}changing=false;
});
async function readSensors(){
 if(pollBusy)return;pollBusy=true;
 try{
  const d=JSON.parse(await api('/sensors?t='+Date.now()));
  for(let i=0;i<5;i++){const n=i+1;$('v'+n).textContent=d.values[i];$('c'+n).textContent=(d.black[i]?'HITAM':'PUTIH')+' · '+d.strength[i]+'%';$('ir'+n).classList.toggle('black',!!d.black[i]);}
  if(!changing&&d.mode!==mode){release();setUI(d.mode);}
  $('autoStatus').textContent=d.mode==='fire'?'TEST API: '+d.fireState:d.mode==='auto'?(d.line?'AUTO: '+d.act+' · garis '+d.detect:'AUTO: '+d.act+(d.search?(' · arah '+d.lastSide+(d.spinForever?' (terus muter)':' (sisa '+d.searchLeft+' ms)')):'')):'MANUAL: garis '+d.detect+' · monitoring sensor aktif';
  $('telemetry').textContent='Speed AUTO dasar: '+d.base+'% | Speed efektif: '+d.effective+'% | Posisi: '+d.pos+' | Error: '+d.error+' | Koreksi: '+d.turn+'% | Motor kiri: '+d.left+'% (PWM '+d.pwmL+'/255) | kanan: '+d.right+'% (PWM '+d.pwmR+'/255)'+(d.search?' | CARI '+d.lastSide:'');
  $('calStatus').textContent=(d.calibrating?'SEDANG KALIBRASI '+Math.ceil(d.calRemaining/1000)+' detik · ':d.calibrated?'TERKALIBRASI · ':'BELUM TERKALIBRASI · ')+d.calMsg+' | Garis hilang '+d.lossEvents+' kali';
  $('calibrateBtn').disabled=!!d.calibrating;
  $('sampleRate').textContent='Sampling sensor + kontrol: '+Number(d.hz).toFixed(1)+' Hz (target 200 Hz) · pembacaan ADC '+d.readUs+' µs/siklus · dashboard ±250 ms';
  for(let i=1;i<=1;i++){
   $('fraw'+i).textContent=d.flame[i];
   $('fstatus'+i).textContent=d.fireHit[i]?'API TERDETEKSI':'AMAN';
   $('fbox'+i).classList.toggle('hot',!!d.fireHit[i]);
   $('fdebug'+i).textContent='Perubahan: '+d.flameEdges[i]+' · 2,5 dtk terakhir: '+(d.flameRecent[i]?'DETEKSI':'—');
  }
  $('firePhase').textContent='AUTO FIRE: '+d.fireState+(d.fireSide?' · arah '+d.fireSide:'');
  $('fanState').textContent=d.fan?'FAN ON':'FAN OFF';
  $('conn').textContent='Data sensor terhubung · dashboard diperbarui ±250 ms';
 }catch(e){$('conn').textContent='Koneksi monitor terputus. Periksa Wi-Fi LineFollower-ESP32.';}
 pollBusy=false;
}
async function loadSettings(){
 try{
  const d=JSON.parse(await api('/settings'));
  for(const [k,v] of Object.entries({center:d.center,outer:d.outer,weightWindow:d.weightWindow,minPwm:d.minPwm,base:d.base,kp:d.kp,kd:d.kd,turn:d.turn,corner:d.corner,pivot:d.pivot,recoverPower:d.recoverPower,recoverTime:d.recoverTime,trimL:d.trimL,trimR:d.trimR,insideMin:d.insideMin,preview:d.preview})){
   $(k).value=v;
   if(k==='center'||k==='outer')$(k+'Num').value=v;
   else {
    if(k==='kp')$('kpNum').value=v;
    $(k+'Val').textContent=v+(['minPwm','base','turn','corner','pivot','recoverPower','trimL','trimR','insideMin'].includes(k)?'%':k==='preview'?' ms':k==='recoverTime'?' ms':k==='weightWindow'?' ADC':'');
   }
  }
  $('target').value=d.target;
  $('blackLow').checked=!!d.blackLow;
  $('pivotOn').checked=!!d.pivotOn;
  $('curveFirst').checked=!!d.curveFirst;
  $('smoothArc').checked=!!d.smoothArc;
  $('recoverOn').checked=!!d.recoverOn;
  $('spinForever').checked=(d.spinForever===undefined?true:!!d.spinForever);
  for(let n=1;n<=5;n++)$('m'+n).checked=!!(d.mask&(1<<(n-1)));
  const f=JSON.parse(await api('/firesettings'));
  $('fireEnable').checked=!!f.enabled;
  $('fireManualEnable').checked=(f.manualEnable===undefined?true:!!f.manualEnable);
  $('aimPower').value=f.aim;
  $('aimTimeout').value=f.timeout;
  $('fanDuration').value=Math.round(f.duration/1000);
  $('aimPowerVal').textContent=f.aim+'%';
  $('aimTimeoutVal').textContent=f.timeout+' ms';
  $('fanDurationVal').textContent=Math.round(f.duration/1000)+' s';
 }catch(e){showError('Tidak bisa membaca setting awal, cek koneksi.');}
 loadingSettings=false;
}
loadSettings();readSensors();setInterval(readSensors,250);setUI('manual');
</script></body></html>
)WEB";

// ---------- PWM LEDC kompatibel Arduino-ESP32 core 2.x dan 3.x ----------
void pwmWriteA(int duty) {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 4
  if (duty == 255) duty = 256; // Core 4.x: 8-bit LEDC 100% = 256
#endif
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(ENA, constrain(duty,0,255));
#else
  ledcWrite(PWM_CH_KIRI, constrain(duty,0,255));
#endif
}
void pwmWriteB(int duty) {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 4
  if (duty == 255) duty = 256;
#endif
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(ENB, constrain(duty,0,255));
#else
  ledcWrite(PWM_CH_KANAN, constrain(duty,0,255));
#endif
}
void pwmInit() {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  bool okA = ledcAttach(ENA, PWM_FREQ, PWM_BITS);
  bool okB = ledcAttach(ENB, PWM_FREQ, PWM_BITS);
  pwmReady = okA && okB;
#else
  ledcSetup(PWM_CH_KIRI,PWM_FREQ,PWM_BITS);
  ledcSetup(PWM_CH_KANAN,PWM_FREQ,PWM_BITS);
  ledcAttachPin(ENA,PWM_CH_KIRI);
  ledcAttachPin(ENB,PWM_CH_KANAN);
  pwmReady = true;
#endif
  pwmWriteA(0);pwmWriteB(0);
}

void setOneMotor(uint8_t pin1,uint8_t pin2,bool kiri,int value,int8_t& lastDirection) {
  int sign = value>0 ? 1 : (value<0 ? -1 : 0);
  int duty = (abs(value)*255+50)/100;
  // Opsi kompensasi motor N20 yang macet pada PWM rendah. OFF saat 0.
  // Tidak dipakai untuk motor yang diperintahkan STOP.
  if(duty>0 && minMotorPWM>0) duty=max(duty,(minMotorPWM*255+50)/100);
  if(sign != lastDirection) {
    if(kiri) pwmWriteA(0); else pwmWriteB(0);
    digitalWrite(pin1, sign>0?HIGH:LOW);
    digitalWrite(pin2, sign<0?HIGH:LOW);
    lastDirection = sign;
  }
  if(kiri)pwmWriteA(duty);else pwmWriteB(duty);
  if(kiri)pwmKiri=duty;else pwmKanan=duty;
}

void driveRobot(int leftCommand,int rightCommand) {
  if(KANAN_TANPA_MUNDUR && rightCommand<0){
    if(leftCommand>0){
      // Single-wheel pivot kanan: roda kanan diam, roda kiri diberi boost agar lancar berputar
      leftCommand=constrain(leftCommand+16,45,100);
    }
    rightCommand=0;
  }
  // Trim disisipkan sesudah perhitungan arah/PD/joystick; speed tetap linear.
  int left=constrain((int)lroundf(leftCommand*trimKiri/100.0f),-100,100);
  int right=constrain((int)lroundf(rightCommand*trimKanan/100.0f),-100,100);
  hasilKiri=left;hasilKanan=right;
  int actualLeft=BALIK_KIRI?-left:left;
  int actualRight=BALIK_KANAN?-right:right;
  setOneMotor(IN1,IN2,true,actualLeft,prevDirA);
  setOneMotor(IN3,IN4,false,actualRight,prevDirB);
  motorAktif=(left!=0 || right!=0);
}
void stopMotor(){driveRobot(0,0);}

void setFan(bool on){
  fanOn=on;
  digitalWrite(FAN_MOSFET_PIN,on?HIGH:LOW);
}

void resetFire(){
  setFan(false);
  fireState=FIRE_IDLE;
  fireStateAt=fireAimStart=fireFanStart=0;
  fireAimDir=0;
  flameGoneSince=0;
  fireConeStartMs=0;fireConeDurMs=0;fireCenterDurMs=0;fireConeSeen=false;
  returningHome=false;homeBoxReached=false;
  uturnReacquireCount=0;homeTurnReacquireCount=0;homeBoxSince=0;
  manualFanOverride=false;
  manualFlameFanActive=false;
  manualFlameNeedsClear=false;
  manualFlameFanStart=0;
  // Hindari trigger spontan dari api yang masih ada saat reset mode.
  flameAnySince=0;
}
const char* fireStatusText(){
 if(robotMode==MODE_MANUAL){
  if(manualFanOverride)return "FAN ON MANUAL";
  if(manualFlameFanActive)return "API TERDETEKSI - KIPAS ON";
 }
 switch(fireState){
  case FIRE_IDLE:return "MONITOR (BELUM ADA API)";
  case FIRE_BRAKE:return "API TERDETEKSI - REM";
  case FIRE_AIM_L:return "BIDIK API - SAPU KIRI";
  case FIRE_AIM_R:return "BIDIK API - UKUR SUDUT KANAN";
  case FIRE_AIM_CENTER:return "BIDIK API - ARAH TENGAH";
  case FIRE_FAN:return "KIPAS MENYALA - PADAMKAN API";
  case FIRE_UTURN:return "PUTAR BALIK 180 KE TITIK AWAL";
  case FIRE_HOME_ENTER:return "MASUK KOTAK HITAM TITIK AWAL";
  case FIRE_HOME_TURN:return "PARKIR: PUTAR BALIK 180 DI TITIK AWAL";
  case FIRE_DONE:return homeBoxReached?"PARKIR 180 SELESAI - DIAM DI TITIK AWAL":"API PADAM - SELESAI";
  case FIRE_FAIL:return "PEMADAMAN DIBATALKAN - STOP";
  default:return "MEMPROSES API";
 }
}
void readFlames(){
 const unsigned long now=millis();
 int raw=digitalRead(FLAME_PIN);
 if(raw!=flameRaw[1])flameEdges[1]++;
 flameRaw[0]=1;flameRaw[1]=raw;flameRaw[2]=1;
 flameHit[0]=false;flameHit[1]=raw==FLAME_ACTIVE_LEVEL;flameHit[2]=false;
 if(flameHit[1]){
   flameLastHitMs[1]=now;
   if(flameAnySince==0)flameAnySince=now;
   if(flameCenterSince==0)flameCenterSince=now;
   flameGoneSince=0;
 }else{
   flameAnySince=flameCenterSince=0;
   if(flameGoneSince==0)flameGoneSince=now;
   else if(now-flameGoneSince>=150UL)manualFlameNeedsClear=false;
 }
}
void setFireState(FireState next){fireState=next;fireStateAt=millis();}
bool fireAutomationStep(){
 const unsigned long now=millis();
 const bool allowTrigger=autoFireEnabled||(robotMode==MODE_FIRE_TEST);
 if(fireState==FIRE_IDLE){
  if(homeBoxReached){stopMotor();return true;}
  if(returningHome || !allowTrigger||flameAnySince==0||now-flameAnySince<FIRE_TRIGGER_MS)return false;
  stopMotor();setFan(false);resetAutoController();setFireState(FIRE_BRAKE);return true;
 }
 if(fireState==FIRE_DONE){
  stopMotor();setFan(false);
  if(robotMode==MODE_FIRE_TEST && flameGoneSince!=0 && now-flameGoneSince>=400UL){
    setFireState(FIRE_IDLE);
  }
  return true;
 }
 if(fireState==FIRE_FAIL){
  stopMotor();setFan(false);
  if(flameGoneSince!=0 && now-flameGoneSince>=300UL){
    setFireState(FIRE_IDLE);
  }
  return true;
 }
 if(fireState==FIRE_BRAKE){
  stopMotor();
  bool flameConfirmed=flameHit[1]||flameSeenWithin(now,FIRE_BRAKE_GRACE_MS);
  if(now-fireStateAt>=FIRE_BRAKE_MS&&flameConfirmed){
    if(robotMode==MODE_AUTO){
      fireConeStartMs=0;fireConeDurMs=0;fireCenterDurMs=0;fireConeSeen=false;
      returningHome=false;homeBoxReached=false;
      uturnReacquireCount=0;homeTurnReacquireCount=0;homeBoxSince=0;
      setFireState(FIRE_AIM_L);
    }else{
      setFan(true);fireFanStart=now;setFireState(FIRE_FAN);
    }
  } else if(now-fireStateAt>=FIRE_BRAKE_MS+500&&!flameConfirmed){
    setFireState(FIRE_FAIL);
  }
  return true;
 }
 if(fireState==FIRE_AIM_L){
  // Putar pelan ke KIRI sampai tepat keluar dari tepi kiri kerucut api
  driveRobot(-fireAimPower,fireAimPower);
  bool leftEdgeExited=(!flameHit[1] && flameGoneSince!=0 && (now-flameGoneSince)>=50UL);
  if(leftEdgeExited || (now-fireStateAt)>=FIRE_AIM_LEFT_MAX_MS){
    stopMotor();
    fireConeSeen=false;fireConeStartMs=0;fireConeDurMs=0;
    setFireState(FIRE_AIM_R);
  }
  return true;
 }
 if(fireState==FIRE_AIM_R){
  // Putar pelan ke KANAN melintasi seluruh kerucut api dan ukur durasinya
  driveRobot(fireAimPower,-fireAimPower);
  if(flameHit[1]){
    if(!fireConeSeen){fireConeSeen=true;fireConeStartMs=now;}
    fireConeDurMs=now-fireConeStartMs;
  }
  bool rightEdgeExited=(fireConeSeen && !flameHit[1] && flameGoneSince!=0 && (now-flameGoneSince)>=50UL);
  if(rightEdgeExited || (now-fireStateAt)>=FIRE_AIM_RIGHT_MAX_MS){
    stopMotor();
    if(fireConeSeen && fireConeDurMs>=30UL){
      unsigned long halfCone=KANAN_TANPA_MUNDUR ? ((fireConeDurMs*35UL)/100UL) : (fireConeDurMs/2UL);
      fireCenterDurMs=constrain(halfCone,35UL,340UL);
      setFireState(FIRE_AIM_CENTER);
    }else{
      // Jika sudah menghadap api di ujung sapuan, langsung tiup
      setFan(true);fireFanStart=now;setFireState(FIRE_FAN);
    }
  }
  return true;
 }
 if(fireState==FIRE_AIM_CENTER){
  // Putar balik ke KIRI setengah lebar kerucut agar kipas tepat di tengah lilin
  driveRobot(-fireAimPower,fireAimPower);
  if((now-fireStateAt)>=fireCenterDurMs){
    stopMotor();
    setFan(true);fireFanStart=now;setFireState(FIRE_FAN);
  }
  return true;
 }
 if(fireState==FIRE_FAN){
  unsigned long blowMs=now-fireFanStart;
  if(robotMode==MODE_AUTO && blowMs>=FIRE_WIGGLE_AFTER_MS && flameHit[1]){
    // Jika api belum padam setelah 2.5 detik, goyang tipis kiri-kanan sambil meniup
    unsigned long phase=((blowMs-FIRE_WIGGLE_AFTER_MS)/FIRE_WIGGLE_HALF_MS)%4UL;
    if(phase==0)driveRobot(-FIRE_WIGGLE_PWM,FIRE_WIGGLE_PWM);
    else if(phase==2)driveRobot(FIRE_WIGGLE_PWM,-FIRE_WIGGLE_PWM);
    else stopMotor();
  }else{
    stopMotor();
  }
  if(blowMs>=fireFanMaxMs ||
     (flameGoneSince!=0&&now-flameGoneSince>=FIRE_GONE_MS)){
    stopMotor();setFan(false);
    if(robotMode==MODE_AUTO){
      uturnReacquireCount=0;
      setFireState(FIRE_UTURN);
    }else{
      setFireState(FIRE_DONE);
    }
  }
  return true;
 }
 if(fireState==FIRE_UTURN){
  unsigned long uMs=now-fireStateAt;
  driveRobot(-FIRE_UTURN_PWM,FIRE_UTURN_PWM);
  if(uMs>=FIRE_UTURN_MIN_MS){
    bool onLine=(irBlack[1]||irBlack[2]||irBlack[3]);
    if(onLine){if(uturnReacquireCount<2)uturnReacquireCount++;}
    else uturnReacquireCount=0;
    if(uturnReacquireCount>=2){
      stopMotor();
      returningHome=true;homeBoxSince=0;
      resetAutoController();
      lastGoodLineAt=now;
      setFireState(FIRE_IDLE);
      return true;
    }
  }
  if(uMs>=FIRE_UTURN_MAX_MS){
    // Fallback jika garis belum tertangkap: tetap lanjut mode pulang agar recovery mencari garis
    stopMotor();
    returningHome=true;homeBoxSince=0;
    resetAutoController();
    setFireState(FIRE_IDLE);
  }
  return true;
 }
 if(fireState==FIRE_HOME_ENTER){
  // Maju pelan masuk ke dalam kotak hitam besar titik awal/akhir (tanpa mundur)
  driveRobot(HOME_ENTER_PWM,HOME_ENTER_PWM);
  if((now-fireStateAt)>=HOME_ENTER_MS){
    stopMotor();
    homeTurnReacquireCount=0;
    setFireState(FIRE_HOME_TURN);
  }
  return true;
 }
 if(fireState==FIRE_HOME_TURN){
  // Putar kiri 180 derajat di tempat (roda kiri mundur, roda kanan maju — aman untuk KANAN_TANPA_MUNDUR)
  unsigned long tMs=now-fireStateAt;
  driveRobot(-HOME_TURN_PWM,HOME_TURN_PWM);
  bool exitLineFound=false;
  if(tMs>=HOME_TURN_MIN_MS){
    // Hybrid: berhenti begitu sensor menghadap garis keluar (tengah hitam, tepi luar putih)
    bool cleanLine=(irBlack[1]||irBlack[2]||irBlack[3]) && !(irBlack[0]&&irBlack[4]);
    if(cleanLine){if(homeTurnReacquireCount<2)homeTurnReacquireCount++;}
    else homeTurnReacquireCount=0;
    if(homeTurnReacquireCount>=2)exitLineFound=true;
  }
  if(exitLineFound || tMs>=HOME_TURN_MAX_MS){
    stopMotor();setFan(false);
    homeBoxReached=true;
    returningHome=false;
    effectiveAutoSpeed=0;
    aksiAuto="PARKIR 180 SELESAI - DIAM DI TITIK AWAL";
    setFireState(FIRE_DONE);
  }
  return true;
 }
 stopMotor();setFan(false);setFireState(FIRE_FAIL);return true;
}
void manualFireStep(){
 if(lineCalibrating||manualFanOverride)return;
 const unsigned long now=millis();
 if(!autoFireInManual){
  if(manualFlameFanActive){setFan(false);manualFlameFanActive=false;manualFlameFanStart=0;}
  return;
 }
 if(!manualFlameFanActive){
  if(!manualFlameNeedsClear && flameAnySince!=0 && (now-flameAnySince)>=FIRE_TRIGGER_MS){
   setFan(true);
   manualFlameFanActive=true;
   manualFlameFanStart=now;
  }
  return;
 }
 if((now-manualFlameFanStart)>=fireFanMaxMs){
  setFan(false);
  manualFlameFanActive=false;
  manualFlameFanStart=0;
  if(flameHit[1])manualFlameNeedsClear=true;
  return;
 }
 if(flameGoneSince!=0 && (now-flameGoneSince)>=FIRE_GONE_MS){
  setFan(false);
  manualFlameFanActive=false;
  manualFlameFanStart=0;
 }
}


int thresholdOf(uint8_t idx){return (innerMask & (1U<<idx)) ? ambangDalam : ambangLuar;}

void readIR(){
  for(int i=0;i<5;i++){
    uint32_t sum=0;
    for(int n=0;n<ADC_SAMPLES_PER_SENSOR;n++)sum+=analogRead(IR_PINS[i]);
    irRaw[i]=(int)(sum/ADC_SAMPLES_PER_SENSOR);
    if(!irInitialized)irFiltered[i]=irRaw[i];
    else irFiltered[i]+=SENSOR_FILTER_ALPHA*(irRaw[i]-irFiltered[i]);
    if(lineCalibrated && !lineCalibrating){
      const float range=fmaxf(12.0f,(float)(lineMax[i]-lineMin[i]));
      const float norm=constrain((irFiltered[i]-(float)lineMin[i])/range,0.0f,1.0f);
      const float black=blackIsLow ? 1.0f-norm : norm;
      irStrength[i]=constrain((black-0.12f)/0.88f,0.0f,1.0f);
      if(irBlack[i])irBlack[i]=(black>0.18f);
      else irBlack[i]=(black>0.30f);
    } else {
      const float t=(float)thresholdOf(i);
      const float amount=blackIsLow ? (t-irFiltered[i]) : (irFiltered[i]-t);
      if(irBlack[i])irBlack[i]=(amount>-HYSTERESIS_ADC);
      else irBlack[i]=(amount>HYSTERESIS_ADC);
      const float above=fmaxf(0.0f,amount);
      irPeakAbove[i]=fmaxf(above,irPeakAbove[i]*0.9995f);
      const float adaptWindow=fmaxf((float)max(weightWindow,10),irPeakAbove[i]*1.10f);
      irStrength[i]=constrain(above/adaptWindow,0.0f,1.0f);
    }
  }
  irInitialized=true;
  bool rawLeft=lineCalibrated ? irStrength[0]>0.35f :
   (blackIsLow ? irRaw[0]<thresholdOf(0)-FAST_EDGE_MARGIN : irRaw[0]>thresholdOf(0)+FAST_EDGE_MARGIN);
  bool rawRight=lineCalibrated ? irStrength[4]>0.35f :
   (blackIsLow ? irRaw[4]<thresholdOf(4)-FAST_EDGE_MARGIN : irRaw[4]>thresholdOf(4)+FAST_EDGE_MARGIN);
  fastLeftCount=rawLeft?min((int)fastLeftCount+1,3):0;
  fastRightCount=rawRight?min((int)fastRightCount+1,3):0;
  fastEdgeLeft=fastLeftCount>=2;
  fastEdgeRight=fastRightCount>=2;
  const bool kiriPalingUjung=irBlack[0]||fastEdgeLeft;
  const bool kananPalingUjung=irBlack[4]||fastEdgeRight;
  const bool kiriSamping=irBlack[1],kananSamping=irBlack[3];
  sensorDuaSisi=kiriPalingUjung&&kananPalingUjung;
  float jumlah=0,bobot=0;int aktif=0,fallbackSum=0;
  for(int p=0;p<5;p++){
    int idx=URUTAN_FISIK[p];
    bool isBlack=irBlack[idx];
    if(idx==0&&fastEdgeLeft)isBlack=true;
    if(idx==4&&fastEdgeRight)isBlack=true;
    if(isBlack){aktif++;fallbackSum+=POSISI[p];}
    float kuat=irStrength[idx];
    if(kuat>0.015f){jumlah+=kuat;bobot+=kuat*(float)POSISI[p];}
  }
  garisTerbaca=aktif>0 || (lineCalibrated&&jumlah>0.22f);
  if(!garisTerbaca){posisiGaris=0;errorGaris=0;sensorBelok=0;return;}
  posisiGaris=jumlah>0.015f ? (int)lroundf(bobot/jumlah) : fallbackSum/max(1,aktif);
  posisiGaris=constrain(posisiGaris,-200,200);
  sensorBelok=0;
  if(!sensorDuaSisi){
    if(kiriPalingUjung)sensorBelok=-2;
    else if(kananPalingUjung)sensorBelok=2;
    else if(kiriSamping&&!kananSamping)sensorBelok=-1;
    else if(kananSamping&&!kiriSamping)sensorBelok=1;
  }
  errorGaris=posisiGaris-targetPos;
}


const char* teksArahGaris() {
  if(!garisTerbaca) return "HILANG";
  if(sensorDuaSisi) return "DUA SISI";
  if(sensorBelok==-2) return "KIRI TAJAM";
  if(sensorBelok==-1) return "KIRI";
  if(sensorBelok==2) return "KANAN TAJAM";
  if(sensorBelok==1) return "KANAN";
  if(errorGaris < -15) return "KE KIRI";
  if(errorGaris > 15) return "KE KANAN";
  return "TENGAH";
}

void resetPD(){
  errorHalus=0;prevErrorHalus=0;derivativeSmooth=0;koreksiAuto=0;
  prevAnalogError=0;errorRateSmoothed=0;steeringSmoothed=0;
  smoothOutputLeft=smoothOutputRight=0;
  smoothOutputReady=false;
}
void resetRecovery(){
  lastEdgeDir=0;lastEdgeSeenAt=0;lastLossWasEdge=false;
  recoveryActive=false;recoveryExhausted=false;recoveryStartAt=0;recoveryReacquireCount=0;
}
void resetPivot(){
  pivotCandidateDir=0;pivotSamples=0;pivotBraking=false;pivotBrakeStart=0;
  pivotLatchedDir=0;pivotLatchedAt=0;pivotReacquireSamples=0;
  // Jangan hapus pendingCornerDir di sini: kandidat belum pivot bisa batal
  // sementara tepi terakhir harus tetap diingat sampai 180 ms.
}
void resetAutoController(){
  resetPD();resetPivot();resetRecovery();
  pendingCornerDir=0;pendingCornerAt=0;
  fastLeftCount=fastRightCount=0;
  fastEdgeLeft=fastEdgeRight=false;
  recoveryReacquireCount=0;
  pivotCooldownUntil=0;cornerTimeoutLock=false;
  lastGoodLineAt=0;priorLineSeen=false;
  effectiveAutoSpeed=0;aksiAuto="STOP";
}

// V17 ANALOG ARC: koreksi kontinu dari sensor yang terkalibrasi.
// Motor roda dalam mempertahankan base, roda luar mempercepat (beda kecepatan).
// Kedua roda maju selama ada garis, dan saat gap singkat.
// V17: koreksi analog kontinu seperti joystick, tanpa langkah STOP saat
// garis masih terlihat; recovery pivot MATI secara default.
void autoFollow(){
  const unsigned long now=millis();
  if(homeBoxReached){stopMotor();effectiveAutoSpeed=0;aksiAuto="PARKIR 180 SELESAI - DIAM DI TITIK AWAL";return;}
  if(returningHome){
    int blackCnt=0;
    for(int i=0;i<5;i++)if(irBlack[i])blackCnt++;
    bool fullBlackBox=(blackCnt>=4 && irBlack[0] && irBlack[4]);
    if(fullBlackBox){
      if(homeBoxSince==0)homeBoxSince=now;
      if(now-homeBoxSince>=HOME_BOX_CONFIRM_MS){
        stopMotor();setFan(false);
        resetAutoController();
        homeTurnReacquireCount=0;
        aksiAuto="MASUK KOTAK HITAM - SIAP PARKIR 180";
        setFireState(FIRE_HOME_ENTER);
        return;
      }
    }else{
      homeBoxSince=0;
    }
  }
  if(cornerTimeoutLock){stopMotor();aksiAuto="RECOVERY TIMEOUT - STOP";return;}

  if(recoveryActive){
    const bool inRange=(irBlack[1]||irBlack[2]||irBlack[3]);
    if(inRange){if(recoveryReacquireCount<2)recoveryReacquireCount++;}
    else recoveryReacquireCount=0;
    if(recoveryReacquireCount>=2){
      recoveryActive=false;recoveryExhausted=false;recoveryReacquireCount=0;
      resetPD();
      lastGoodLineAt=now;
      errorHalus=(float)errorGaris;prevErrorHalus=(float)errorGaris;
      steeringSmoothed=constrain(kp*(float)errorGaris,-(float)maxTurn,(float)maxTurn);
    }else{
      if(!recoveryEnabled || (!recoverySpinForever && now-recoveryStartAt>=recoveryTimeoutMs)){
        stopMotor();recoveryActive=false;recoveryExhausted=true;
        aksiAuto="RECOVERY TIMEOUT - STOP";return;
      }
      if(now-recoveryStartAt<RECOVERY_BRAKE_MS){
        stopMotor();
        aksiAuto=(lastEdgeDir<0)?"JEDA SEBELUM MUTER KIRI":"JEDA SEBELUM MUTER KANAN";
        return;
      }
      const int spinDir=(lastEdgeDir<0)?-1:1;
      const int l=spinDir*recoverySpeed;
      driveRobot(l,-l);
      effectiveAutoSpeed=recoverySpeed;
      aksiAuto=(spinDir<0)?"GARIS HILANG - MUTER KIRI":"GARIS HILANG - MUTER KANAN";
      return;
    }
  }

  if(!garisTerbaca){
    if(priorLineSeen){lineLossEvents++;priorLineSeen=false;}
    const unsigned long bridgeMs=lastLossWasEdge?EDGE_LINE_BRIDGE_MS:SHORT_LINE_BRIDGE_MS;
    if(lastGoodLineAt!=0&&smoothOutputReady&&now-lastGoodLineAt<=bridgeMs){
      driveRobot((int)lroundf(smoothOutputLeft),(int)lroundf(smoothOutputRight));
      aksiAuto="GAP PENDEK - ARC MAJU";effectiveAutoSpeed=autoSpeed;return;
    }
    if(recoveryEnabled && !recoveryExhausted){
      if(lastEdgeDir==0){
        lastEdgeDir=(steeringSmoothed<-0.5f)?-1:(steeringSmoothed>0.5f?1:-1);
        lastEdgeSeenAt=now;
      }
      recoveryActive=true;recoveryStartAt=now;recoveryReacquireCount=0;
      stopMotor();
      aksiAuto=(lastEdgeDir<0)?"MULAI MUTER KIRI":"MULAI MUTER KANAN";
      return;
    }
    stopMotor();effectiveAutoSpeed=0;
    aksiAuto="GARIS BENAR-BENAR HILANG - STOP";return;
  }

  priorLineSeen=true;lastGoodLineAt=now;recoveryExhausted=false;
  if(!sensorDuaSisi){
    if(sensorBelok<=-1 || posisiGaris<=-12){
      lastEdgeDir=-1;lastEdgeSeenAt=now;
      lastLossWasEdge=(sensorBelok==-2);
    }else if(sensorBelok>=1 || posisiGaris>=12){
      lastEdgeDir=1;lastEdgeSeenAt=now;
      lastLossWasEdge=(sensorBelok==2);
    }else{
      if(lastEdgeDir==0 && abs(posisiGaris)>2){
        lastEdgeDir=(posisiGaris<0)?-1:1;
        lastEdgeSeenAt=now;
      }
      if(now-lastEdgeSeenAt>120UL)lastLossWasEdge=false;
    }
  }

  // Analog terus dikonversi jadi kemudi. Kd default 0 untuk isolasi masalah.
  const float e=(float)errorGaris;
  const float dt=constrain((float)lastControlDeltaUs*0.000001f,0.002f,0.050f);
  const float de=(e-prevErrorHalus)*(0.005f/dt);
  derivativeSmooth+=0.3f*(de-derivativeSmooth);prevErrorHalus=e;
  float steering=constrain(kp*e+kd*derivativeSmooth,-(float)maxTurn,(float)maxTurn);
  steeringSmoothed+=0.75f*(steering-steeringSmoothed);
  koreksiAuto=(int)lroundf(steeringSmoothed);errorHalus=e;

  // SAMA PERSIS dengan joystick: y+x, y-x. Dibatasi tetap maju.
  const float y=(float)autoSpeed,x=steeringSmoothed;
  const float left=constrain(y+x,0.0f,100.0f);
  const float right=constrain(y-x,0.0f,100.0f);
  smoothOutputLeft=left;smoothOutputRight=right;smoothOutputReady=true;
  effectiveAutoSpeed=autoSpeed;driveRobot((int)lroundf(left),(int)lroundf(right));
  aksiAuto=(koreksiAuto<=-2)?"ANALOG ARC KIRI - MAJU":
           (koreksiAuto>=2)?"ANALOG ARC KANAN - MAJU":"ANALOG LURUS - MAJU";
}

void handleSensors(){
 if(robotMode==MODE_AUTO||robotMode==MODE_FIRE_TEST)lastBrowserPoll=millis();
 char json[2100];
 snprintf(json,sizeof(json),
  "{\"values\":[%d,%d,%d,%d,%d],\"black\":[%d,%d,%d,%d,%d],\"strength\":[%d,%d,%d,%d,%d],\"mode\":\"%s\",\"line\":%s,\"detect\":\"%s\",\"act\":\"%s\",\"base\":%d,\"effective\":%d,\"pos\":%d,\"error\":%d,\"turn\":%d,\"left\":%d,\"right\":%d,\"pwmL\":%d,\"pwmR\":%d,\"search\":%s,\"spinForever\":%s,\"lastSide\":\"%s\",\"searchLeft\":%lu,\"hz\":%.1f,\"readUs\":%lu,\"flame\":[%d,%d,%d],\"fireHit\":[%d,%d,%d],\"flameEdges\":[%lu,%lu,%lu],\"flameRecent\":[%d,%d,%d],\"fireState\":\"%s\",\"fireSide\":\"%s\",\"fan\":%s,\"calibrated\":%s,\"calibrating\":%s,\"calRemaining\":%lu,\"lossEvents\":%lu,\"calMsg\":\"%s\"}",
  (int)lroundf(irFiltered[0]),(int)lroundf(irFiltered[1]),(int)lroundf(irFiltered[2]),(int)lroundf(irFiltered[3]),(int)lroundf(irFiltered[4]),
  (int)irBlack[0],(int)irBlack[1],(int)irBlack[2],(int)irBlack[3],(int)irBlack[4],
  (int)lroundf(irStrength[0]*100),(int)lroundf(irStrength[1]*100),(int)lroundf(irStrength[2]*100),(int)lroundf(irStrength[3]*100),(int)lroundf(irStrength[4]*100),
  robotMode==MODE_AUTO?"auto":robotMode==MODE_FIRE_TEST?"fire":"manual",garisTerbaca?"true":"false",teksArahGaris(),aksiAuto,
  autoSpeed,effectiveAutoSpeed,posisiGaris,errorGaris,koreksiAuto,hasilKiri,hasilKanan,pwmKiri,pwmKanan,
  recoveryActive?"true":"false",recoverySpinForever?"true":"false",lastEdgeDir<0?"KIRI":lastEdgeDir>0?"KANAN":"TIDAK ADA",
  (recoveryActive&&!recoverySpinForever&&millis()-recoveryStartAt<recoveryTimeoutMs)?(unsigned long)(recoveryTimeoutMs-(millis()-recoveryStartAt)):0UL,
  sensorRateHz,(unsigned long)lastSensorDurationUs,
  flameRaw[0],flameRaw[1],flameRaw[2],(int)flameHit[0],(int)flameHit[1],(int)flameHit[2],
  (unsigned long)flameEdges[0],(unsigned long)flameEdges[1],(unsigned long)flameEdges[2],
  (int)flameRecentlyHit(0,millis()),(int)flameRecentlyHit(1,millis()),(int)flameRecentlyHit(2,millis()),
  fireStatusText(),"SENSOR TUNGGAL",fanOn?"true":"false",
  lineCalibrated?"true":"false",lineCalibrating?"true":"false",
  lineCalibrating&&millis()-lineCalStart<LINE_CAL_MS?(unsigned long)(LINE_CAL_MS-(millis()-lineCalStart)):0UL,
  (unsigned long)lineLossEvents,lineCalMessage);
 server.sendHeader("Cache-Control","no-store");server.send(200,"application/json",json);
}

// Diagnostic langsung dari digitalRead(), tanpa filter atau debounce.
// Akses: http://192.168.4.1/flame-debug
void handleFlameDebug(){
 int raw=digitalRead(FLAME_PIN);char json[240];
 snprintf(json,sizeof(json),"{\"pin\":27,\"raw\":%d,\"detected\":%d,\"changeCount\":%lu,\"mode\":\"%s\",\"state\":\"%s\",\"fan\":%s}",
 raw,(int)(raw==FLAME_ACTIVE_LEVEL),(unsigned long)flameEdges[1],robotMode==MODE_AUTO?"auto":robotMode==MODE_FIRE_TEST?"fire":"manual",fireStatusText(),fanOn?"true":"false");
 server.sendHeader("Cache-Control","no-store");server.send(200,"application/json",json);
}

void handleSettings(){
  char json[700];
  snprintf(json,sizeof(json),
   "{\"blackLow\":%d,\"smoothArc\":%d,\"insideMin\":%d,\"preview\":%d,\"weightWindow\":%d,\"minPwm\":%d,\"center\":%d,\"outer\":%d,\"base\":%d,\"kp\":%.2f,\"kd\":%.2f,\"turn\":%d,\"corner\":%d,\"pivot\":%d,\"pivotOn\":%d,\"curveFirst\":%d,\"recoverOn\":%d,\"spinForever\":%d,\"recoverPower\":%d,\"recoverTime\":%lu,\"trimL\":%d,\"trimR\":%d,\"mask\":%u,\"target\":%d}",
   (int)blackIsLow,(int)smoothArcEnabled,minInsideWheel,steerPreviewMs,weightWindow,minMotorPWM,ambangDalam,ambangLuar,autoSpeed,kp,kd,maxTurn,cornerSpeedPct,pivotSpeed,(int)pivotEnabled,(int)curveFirst,
   (int)recoveryEnabled,(int)recoverySpinForever,recoverySpeed,recoveryTimeoutMs,trimKiri,trimKanan,(unsigned)innerMask,targetPos);
  server.sendHeader("Cache-Control","no-store");server.send(200,"application/json",json);
}
void handleFireSettings(){
  char json[200];
  snprintf(json,sizeof(json),"{\"enabled\":%d,\"manualEnable\":%d,\"aim\":%d,\"timeout\":%lu,\"duration\":%lu}",
   (int)autoFireEnabled,(int)autoFireInManual,fireAimPower,fireAimTimeoutMs,fireFanMaxMs);
  server.sendHeader("Cache-Control","no-store");server.send(200,"application/json",json);
}
void handleFireConfig(){
  if(!server.hasArg("enable")||!server.hasArg("aim")||!server.hasArg("timeout")||!server.hasArg("duration")){
    server.send(400,"text/plain","Parameter fireconfig tidak lengkap");return;
  }
  bool enabled=server.arg("enable").toInt()!=0;
  if(server.hasArg("manualEnable")){
    autoFireInManual=server.arg("manualEnable").toInt()!=0;
    if(!autoFireInManual && manualFlameFanActive){setFan(false);manualFlameFanActive=false;manualFlameFanStart=0;}
  }
  fireAimPower=constrain(server.arg("aim").toInt(),35,85);
  fireAimTimeoutMs=(unsigned long)constrain(server.arg("timeout").toInt(),500,3000);
  fireFanMaxMs=(unsigned long)constrain(server.arg("duration").toInt(),2,12)*1000UL;
  autoFireEnabled=enabled;
  if(!enabled && robotMode==MODE_AUTO && fireState!=FIRE_IDLE){
    stopMotor();resetFire();resetAutoController();
  }
  server.send(200,"text/plain","Setting Auto Fire diterapkan");
}
void handleFan(){
  if(!server.hasArg("set")){server.send(400,"text/plain","Kirim set=on/off");return;}
  String v=server.arg("set");
  if(v=="off"){
    manualFanOverride=false;
    manualFlameFanActive=false;
    manualFlameFanStart=0;
    if(flameHit[1])manualFlameNeedsClear=true;
    setFan(false);
    if(fireState!=FIRE_IDLE){stopMotor();resetFire();robotMode=MODE_MANUAL;resetAutoController();}
    server.send(200,"text/plain","FAN OFF");return;
  }
  if(v=="on"){
    if(robotMode!=MODE_MANUAL || fireState!=FIRE_IDLE){
      server.send(409,"text/plain","FAN ON manual hanya boleh di MANUAL. Pilih MANUAL dulu.");return;
    }
    manualFanOverride=true;
    manualFlameFanActive=false;
    stopMotor();setFan(true); // jangan gerakkan roda sekaligus saat tes fan
    server.send(200,"text/plain","FAN ON manual");return;
  }
  server.send(400,"text/plain","Perintah tidak valid");
}
void handleMove(){
  if(lineCalibrating){server.send(409,"text/plain","Kalibrasi berjalan. Motor dikunci OFF.");return;}
  if(robotMode!=MODE_MANUAL){server.send(409,"text/plain","Joystick nonaktif dalam mode AUTO");return;}
  if(!server.hasArg("x")||!server.hasArg("y")||!server.hasArg("s")){
    stopMotor();server.send(400,"text/plain","Joystick tidak lengkap");return;
  }
  int x=constrain(server.arg("x").toInt(),-100,100);
  int y=constrain(server.arg("y").toInt(),-100,100);
  int limit=constrain(server.arg("s").toInt(),0,100);
  int l=y+x,r=y-x;
  int scale=max(100,max(abs(l),abs(r)));
  l=l*limit/scale;r=r*limit/scale;
  driveRobot(l,r);
  lastManualCommand=millis();
  server.send(200,"text/plain","OK");
}
void handleConfig(){
  const char* fields[]={"weightWindow","minPwm","center","outer","base","kp","kd","turn","corner","pivot","pivotOn","curveFirst","smoothArc","insideMin","preview","recoverOn","recoverPower","recoverTime","trimL","trimR","mask","target"};
  for(const char* f:fields){if(!server.hasArg(f)){server.send(400,"text/plain",String("Kurang parameter: ")+f);return;}}
  int candidateMask=server.arg("mask").toInt();
  if(candidateMask<=0||candidateMask>31){server.send(400,"text/plain","Pilih minimal satu sensor AMBANG DALAM");return;}
  int newTarget=server.arg("target").toInt();
  bool validTarget=newTarget==0;
  for(int p:POSISI)if(newTarget==p)validTarget=true;
  if(!validTarget){server.send(400,"text/plain","Posisi acuan tidak valid");return;}
  int nextCenter=constrain(server.arg("center").toInt(),0,4095);
  int nextOuter=constrain(server.arg("outer").toInt(),0,4095);
  bool sensorConfigChanged=(nextCenter!=ambangDalam || nextOuter!=ambangLuar ||
                            candidateMask!=(int)innerMask || newTarget!=targetPos);
  // Gunakan hanya parameter yang memang bermakna untuk kemudi harian.
  // Parameter legacy tetap diterima agar JS lama tidak kehilangan endpoint.
  weightWindow=40;
  minMotorPWM=0;
  ambangDalam=nextCenter;
  ambangLuar=nextOuter;
  autoSpeed=constrain(server.arg("base").toInt(),15,100);
  kp=constrain(server.arg("kp").toFloat(),0.0f,2.0f);
  kd=constrain(server.arg("kd").toFloat(),0.0f,0.25f);
  maxTurn=constrain(server.arg("turn").toInt(),10,95);
  cornerSpeedPct=100;
  pivotSpeed=constrain(server.arg("pivot").toInt(),20,70);
  pivotEnabled=true;
  curveFirst=true;       // jangan pivot ketika kurva masih terbaca
  smoothArcEnabled=true; // jaga dua roda tetap maju saat gap kurva <=220 ms
  minInsideWheel=0;     // HAPUS penjepitan roda dalam yang bikin kaku
  steerPreviewMs=0;     // HAPUS prediksi yang bisa overshoot
  recoveryEnabled=server.arg("recoverOn").toInt()!=0;
  if(server.hasArg("spinForever")){
    recoverySpinForever=server.arg("spinForever").toInt()!=0;
    if(recoverySpinForever)recoveryExhausted=false;
  }
  recoverySpeed=constrain(server.arg("recoverPower").toInt(),20,85);
  recoveryTimeoutMs=(unsigned long)constrain(server.arg("recoverTime").toInt(),300,2500);
  trimKiri=constrain(server.arg("trimL").toInt(),70,110);
  trimKanan=constrain(server.arg("trimR").toInt(),70,110);
  innerMask=(uint8_t)candidateMask;
  targetPos=newTarget;
  if(server.hasArg("blackLow")){
    bool nextBlackLow=server.arg("blackLow").toInt()!=0;
    if(nextBlackLow!=blackIsLow){blackIsLow=nextBlackLow;for(int i=0;i<5;i++)irBlack[i]=false;irInitialized=false;readIR();}
  }
  if(sensorConfigChanged){
    for(int i=0;i<5;i++)irPeakAbove[i]=0;
    readIR();
    // Jangan reset motor/PD ketika menggeser Kp, kecepatan, atau trim.
  }
  server.send(200,"text/plain","Pengaturan AUTO dan trim diterapkan");
}
void handleLineCalibrate(){
  if(robotMode!=MODE_MANUAL){server.send(409,"text/plain","Pilih mode MANUAL dahulu.");return;}
  if(lineCalibrating){server.send(409,"text/plain","Kalibrasi masih berjalan.");return;}
  stopMotor();
  lineCalibrated=false;lineCalibrating=true;lineCalStart=millis();
  for(int i=0;i<5;i++){lineMin[i]=4095;lineMax[i]=0;}
  lineCalMessage="KALIBRASI: geser robot ke kiri-kanan supaya semua sensor melewati putih dan hitam.";
  server.send(200,"text/plain","Kalibrasi dimulai selama 6 detik. Geser robot melintasi garis secara manual, roda OFF.");
}
void handleMode(){
  if(lineCalibrating){server.send(409,"text/plain","Kalibrasi berjalan. STOP untuk batal.");return;}
  if(!server.hasArg("set")){server.send(400,"text/plain","Kirim set=manual/auto/fire");return;}
  String req=server.arg("set");
  stopMotor();resetAutoController();resetFire();
  if(req=="manual"){
    robotMode=MODE_MANUAL;lastManualCommand=millis();
    server.send(200,"text/plain","Mode MANUAL aktif");
  }else if(req=="auto"){
    readIR();
    if(!garisTerbaca){robotMode=MODE_MANUAL;server.send(409,"text/plain","Garis belum terdeteksi. Cek sensor, posisi dan ambang.");return;}
    robotMode=MODE_AUTO;lastBrowserPoll=millis();
    server.send(200,"text/plain","Mode AUTO aktif");
  }else if(req=="fire"){
    robotMode=MODE_FIRE_TEST;lastBrowserPoll=millis();
    server.send(200,"text/plain","TEST API aktif (tidak perlu garis). Motor berhenti, kipas ON saat deteksi api.");
  }else{robotMode=MODE_MANUAL;server.send(400,"text/plain","Mode tidak dikenal");}
}
void handleStop(){lineCalibrating=false;uiIdleState=true;robotMode=MODE_MANUAL;stopMotor();setFan(false);resetFire();resetAutoController();server.send(200,"text/plain","STOP");}

// ---------- JSON Helpers & REST API untuk Next.js Web Dashboard ----------
void sendCorsHeaders(){
  server.sendHeader("Access-Control-Allow-Origin","*");
  server.sendHeader("Access-Control-Allow-Methods","GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers","Content-Type");
  server.sendHeader("Access-Control-Allow-Private-Network","true");
  server.sendHeader("Connection","close");
}
void handleApiOptions(){sendCorsHeaders();server.send(204);}

String extractJsonStr(const String& body,const char* key){
  String p=String("\"")+key+"\"";
  int k=body.indexOf(p);if(k<0)return "";
  int c=body.indexOf(':',k+p.length());if(c<0)return "";
  int q1=body.indexOf('"',c+1);if(q1<0)return "";
  int q2=body.indexOf('"',q1+1);if(q2<0)return "";
  return body.substring(q1+1,q2);
}
bool extractJsonNum(const String& body,const char* key,float& outVal){
  String p=String("\"")+key+"\"";
  int k=body.indexOf(p);if(k<0)return false;
  int c=body.indexOf(':',k+p.length());if(c<0)return false;
  int s=c+1;
  while(s<(int)body.length()&&(body[s]==' '||body[s]=='\t'))s++;
  int e=s;
  while(e<(int)body.length()&&(isDigit(body[e])||body[e]=='-'||body[e]=='.'))e++;
  if(e<=s)return false;
  outVal=body.substring(s,e).toFloat();
  return true;
}
bool extractJsonFlag(const String& body,const char* key,bool& outVal){
  String p=String("\"")+key+"\"";
  int k=body.indexOf(p);if(k<0)return false;
  int c=body.indexOf(':',k+p.length());if(c<0)return false;
  String tail=body.substring(c+1);tail.trim();
  if(tail.startsWith("true")){outVal=true;return true;}
  if(tail.startsWith("false")){outVal=false;return true;}
  return false;
}

void sendApiStatusJson(){
  if(robotMode==MODE_AUTO||robotMode==MODE_FIRE_TEST)lastBrowserPoll=millis();
  const char* modeStr=(robotMode==MODE_AUTO)?"AUTO":(uiIdleState?"IDLE":"MANUAL");
  const char* stateStr=lineCalibrating?"KALIBRASI GARIS":
    (robotMode==MODE_AUTO)?aksiAuto:
    (robotMode==MODE_FIRE_TEST)?fireStatusText():
    (motorAktif?"KONTROL MANUAL":(uiIdleState?"SIAGA":"KONTROL MANUAL"));
  int leftPwm255=constrain((hasilKiri*255)/100,-255,255);
  int rightPwm255=constrain((hasilKanan*255)/100,-255,255);
  char json[1600];
  snprintf(json,sizeof(json),
    "{\"device\":\"ESP32-WROOM-32 (V17 Kp+)\",\"firmware\":\"v17\",\"isSimulator\":false,\"mode\":\"%s\",\"state\":\"%s\","
    "\"lineSensors\":[%d,%d,%d,%d,%d],\"lineRaw\":[%d,%d,%d,%d,%d],"
    "\"lineMin\":[%d,%d,%d,%d,%d],\"lineMax\":[%d,%d,%d,%d,%d],"
    "\"lineEnabled\":true,\"lineActiveLow\":%s,\"lineSensitivity\":50,\"lineThreshold\":%d,"
    "\"lineCalibrated\":%s,\"lineCalibrating\":%s,\"lineCalMsg\":\"%s\",\"lineMask\":[1,1,1,1,1],"
    "\"lineDetected\":%s,\"lineError\":%.2f,\"flameDetected\":%s,\"flameRaw\":%d,"
    "\"fanOn\":%s,\"fanPwm\":%d,\"leftPwm\":%d,\"rightPwm\":%d,\"baseSpeed\":%d,"
    "\"pid\":{\"kp\":%.2f,\"ki\":0.00,\"kd\":%.2f},\"uptimeMs\":%lu}",
    modeStr,stateStr,
    (int)irBlack[0],(int)irBlack[1],(int)irBlack[2],(int)irBlack[3],(int)irBlack[4],
    (int)lroundf(irFiltered[0]),(int)lroundf(irFiltered[1]),(int)lroundf(irFiltered[2]),(int)lroundf(irFiltered[3]),(int)lroundf(irFiltered[4]),
    lineMin[0],lineMin[1],lineMin[2],lineMin[3],lineMin[4],
    lineMax[0],lineMax[1],lineMax[2],lineMax[3],lineMax[4],
    blackIsLow?"true":"false",ambangDalam,
    lineCalibrated?"true":"false",lineCalibrating?"true":"false",lineCalMessage,
    garisTerbaca?"true":"false",(float)errorGaris/50.0f,
    flameHit[1]?"true":"false",flameRaw[1],
    fanOn?"true":"false",fanOn?100:0,leftPwm255,rightPwm255,autoSpeed,
    kp,kd,(unsigned long)millis());
  sendCorsHeaders();
  server.sendHeader("Cache-Control","no-store");
  server.send(200,"application/json",json);
}
void handleApiMode(){
  if(lineCalibrating){sendCorsHeaders();server.send(409,"application/json","{\"ok\":false,\"errorDetail\":\"Kalibrasi sedang berjalan.\"}");return;}
  String body=server.arg("plain");
  String m=extractJsonStr(body,"mode");m.toUpperCase();
  stopMotor();resetAutoController();resetFire();
  if(m=="AUTO"){
    bool forceStart=false;
    extractJsonFlag(body,"force",forceStart);
    readIR();
    if(!garisTerbaca && !forceStart){
      uiIdleState=true;robotMode=MODE_MANUAL;
      sendCorsHeaders();
      server.send(409,"application/json","{\"ok\":false,\"errorDetail\":\"Garis belum terdeteksi! Letakkan sensor di atas garis hitam atau cek polaritas/kalibrasi.\"}");
      return;
    }
    uiIdleState=false;robotMode=MODE_AUTO;lastBrowserPoll=millis();
  }else if(m=="MANUAL"){
    uiIdleState=false;robotMode=MODE_MANUAL;lastManualCommand=millis();
  }else{
    uiIdleState=true;robotMode=MODE_MANUAL;
  }
  sendApiStatusJson();
}
void handleApiControl(){
  if(lineCalibrating){sendCorsHeaders();server.send(409,"application/json","{\"ok\":false,\"errorDetail\":\"Kalibrasi berjalan. Motor dikunci.\"}");return;}
  String body=server.arg("plain");
  float xF=0,yF=0,limF=65;
  uiIdleState=false;robotMode=MODE_MANUAL;lastManualCommand=millis();
  if(extractJsonNum(body,"x",xF)&&extractJsonNum(body,"y",yF)){
    extractJsonNum(body,"limit",limF);
    int x=constrain((int)lroundf(xF),-100,100);
    int y=constrain((int)lroundf(yF),-100,100);
    int limit=constrain((int)lroundf(limF),10,100);
    int l=y+x,r=y-x;
    int scale=max(100,max(abs(l),abs(r)));
    driveRobot(l*limit/scale,r*limit/scale);
  }else{
    String cmd=extractJsonStr(body,"cmd");cmd.toUpperCase();
    float spdF=150;extractJsonNum(body,"speed",spdF);
    int limit=constrain((int)lroundf(spdF*100.0f/255.0f),15,100);
    if(cmd=="FORWARD")driveRobot(limit,limit);
    else if(cmd=="BACKWARD")driveRobot(-limit,-limit);
    else if(cmd=="LEFT"){int t=(limit*80)/100;driveRobot(-t,t);}
    else if(cmd=="RIGHT"){int t=(limit*80)/100;driveRobot(t,-t);}
    else stopMotor();
  }
  sendApiStatusJson();
}
void handleApiEstop(){
  lineCalibrating=false;uiIdleState=true;robotMode=MODE_MANUAL;
  stopMotor();setFan(false);resetFire();resetAutoController();
  sendApiStatusJson();
}
void handleApiFan(){
  String body=server.arg("plain");
  bool on=false;
  if(extractJsonFlag(body,"on",on)){
    if(on){
      manualFanOverride=true;manualFlameFanActive=false;setFan(true);
    }else{
      manualFanOverride=false;manualFlameFanActive=false;
      if(flameHit[1])manualFlameNeedsClear=true;
      setFan(false);
    }
  }
  sendApiStatusJson();
}
void handleApiPid(){
  String body=server.arg("plain");
  float v=0;
  if(extractJsonNum(body,"kp",v))kp=constrain(v,0.0f,2.0f);
  if(extractJsonNum(body,"kd",v))kd=constrain(v,0.0f,0.25f);
  if(extractJsonNum(body,"baseSpeed",v))autoSpeed=constrain((int)lroundf(v),15,100);
  sendApiStatusJson();
}
void handleApiLineConfig(){
  String body=server.arg("plain");
  bool b=blackIsLow;
  if(extractJsonFlag(body,"activeLow",b)&&b!=blackIsLow){
    blackIsLow=b;for(int i=0;i<5;i++)irBlack[i]=false;irInitialized=false;
  }
  float thrF=(float)ambangDalam;
  if(extractJsonNum(body,"threshold",thrF)){
    ambangDalam=constrain((int)lroundf(thrF),0,4095);
    ambangLuar=constrain(ambangDalam+20,0,4095);
  }
  readIR();
  sendApiStatusJson();
}
void handleApiLineCalibrate(){
  stopMotor();
  uiIdleState=true;robotMode=MODE_MANUAL;
  lineCalibrated=false;lineCalibrating=true;lineCalStart=millis();
  for(int i=0;i<5;i++){lineMin[i]=4095;lineMax[i]=0;}
  lineCalMessage="KALIBRASI 6 DETIK: geser sensor di atas putih & hitam.";
  sendApiStatusJson();
}

void setup(){
  Serial.begin(115200);
  pinMode(IN1,OUTPUT);pinMode(IN2,OUTPUT);pinMode(IN3,OUTPUT);pinMode(IN4,OUTPUT);
  pwmInit();stopMotor();
  pinMode(FLAME_PIN,INPUT_PULLUP);
  digitalWrite(FAN_MOSFET_PIN,LOW);
  pinMode(FAN_MOSFET_PIN,OUTPUT);setFan(false);
  readFlames();
  if(!pwmReady)Serial.println("ERROR: PWM LEDC gagal. Periksa GPIO18 dan GPIO19.");
  analogReadResolution(12);
  for(int i=0;i<5;i++){pinMode(IR_PINS[i],INPUT);analogSetPinAttenuation(IR_PINS[i],ADC_11db);}
  loadLineCalibration();
  readIR();
  WiFi.mode(WIFI_AP);
  if(!WiFi.softAP(AP_NAME,AP_PASS,6)){Serial.println("ERROR: Wi-Fi AP gagal");return;}
  server.on("/",HTTP_GET,[](){server.send_P(200,"text/html; charset=utf-8",WEB_PAGE);});
  server.on("/move",HTTP_GET,handleMove);
  server.on("/calibrate",HTTP_GET,handleLineCalibrate);
  server.on("/sensors",HTTP_GET,handleSensors);
  server.on("/flame-debug",HTTP_GET,handleFlameDebug);
  server.on("/firesettings",HTTP_GET,handleFireSettings);
  server.on("/fireconfig",HTTP_GET,handleFireConfig);
  server.on("/fan",HTTP_GET,handleFan);
  server.on("/settings",HTTP_GET,handleSettings);
  server.on("/config",HTTP_GET,handleConfig);
  server.on("/mode",HTTP_GET,handleMode);
  server.on("/stop",HTTP_GET,handleStop);

  // --- REST API JSON untuk Next.js Web Dashboard ---
  server.on("/api/status",HTTP_GET,sendApiStatusJson);
  server.on("/api/status",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/mode",HTTP_POST,handleApiMode);
  server.on("/api/mode",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/control",HTTP_POST,handleApiControl);
  server.on("/api/control",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/estop",HTTP_POST,handleApiEstop);
  server.on("/api/estop",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/fan",HTTP_POST,handleApiFan);
  server.on("/api/fan",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/pid",HTTP_POST,handleApiPid);
  server.on("/api/pid",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/line-config",HTTP_POST,handleApiLineConfig);
  server.on("/api/line-config",HTTP_OPTIONS,handleApiOptions);
  server.on("/api/line-calibrate",HTTP_POST,handleApiLineCalibrate);
  server.on("/api/line-calibrate",HTTP_OPTIONS,handleApiOptions);

  // --- Web OTA (/update & POST /api/ota) ---
  server.on("/update",HTTP_GET,[](){
    server.send(200,"text/html; charset=utf-8",
      "<!doctype html><html lang='id'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
      "<title>OTA LineFollower-ESP32 V17</title><style>body{font-family:Arial,sans-serif;background:#0c1427;color:#f1f5f9;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}"
      "form{background:#17233a;border:1px solid #293b56;border-radius:18px;padding:24px;width:min(360px,100%)}h1{font-size:18px;margin:0 0 6px}p{font-size:12px;color:#b2c1d7;margin:0 0 14px}"
      "input[type=file]{width:100%;margin:12px 0;color:#cbd5e1}button{width:100%;padding:12px;border:0;border-radius:12px;background:#0d9488;color:#fff;font-weight:700;cursor:pointer;font-size:14px}"
      "a{display:block;text-align:center;margin-top:12px;color:#73ebdc;font-size:12px}</style></head>"
      "<body><form method='POST' action='/api/ota' enctype='multipart/form-data'><h1>Update Firmware (OTA)</h1>"
      "<p>ESP32-WROOM-32 · V17 Kp+ Integrated</p><input type='file' name='firmware' accept='.bin' required>"
      "<button type='submit'>Upload Firmware (.bin)</button><a href='/'>Kembali ke Dashboard</a></form></body></html>");
  });
  server.on("/api/ota",HTTP_OPTIONS,[](){
    server.sendHeader("Access-Control-Allow-Origin","*");
    server.sendHeader("Access-Control-Allow-Methods","POST, OPTIONS");
    server.sendHeader("Access-Control-Allow-Headers","Content-Type");
    server.send(204);
  });
  server.on("/api/ota",HTTP_POST,
    [](){
      server.sendHeader("Access-Control-Allow-Origin","*");
      bool ok=!Update.hasError();
      server.send(ok?200:500,"application/json",
        ok?"{\"ok\":true,\"message\":\"Firmware V17 OTA berhasil di-upload. Restarting...\"}"
          :"{\"ok\":false,\"message\":\"Gagal menulis firmware OTA.\"}");
      if(ok){delay(500);ESP.restart();}
    },
    [](){
      HTTPUpload& upload=server.upload();
      if(upload.status==UPLOAD_FILE_START){
        lineCalibrating=false;robotMode=MODE_MANUAL;stopMotor();setFan(false);resetFire();resetAutoController();
        Serial.printf("Web OTA Start: %s\n",upload.filename.c_str());
        if(!Update.begin(UPDATE_SIZE_UNKNOWN))Update.printError(Serial);
      }else if(upload.status==UPLOAD_FILE_WRITE){
        if(Update.write(upload.buf,upload.currentSize)!=upload.currentSize)Update.printError(Serial);
      }else if(upload.status==UPLOAD_FILE_END){
        if(Update.end(true))Serial.printf("Web OTA Sukses: %u bytes\n",upload.totalSize);
        else Update.printError(Serial);
      }
    }
  );

  server.onNotFound([](){server.send(404,"text/plain","Alamat tidak ditemukan");});
  server.begin();

  // --- ArduinoOTA (aktif saat MANUAL & motor berhenti) ---
  ArduinoOTA.setHostname("LineFollower-ESP32");
  ArduinoOTA.setPassword("12345678");
  ArduinoOTA.onStart([](){
    lineCalibrating=false;robotMode=MODE_MANUAL;stopMotor();setFan(false);resetFire();resetAutoController();
    Serial.println("Memulai update firmware via ArduinoOTA...");
  });
  ArduinoOTA.onEnd([](){Serial.println("\nOTA selesai! Restart ESP32...");});
  ArduinoOTA.begin();

  lastSensorReadUs=micros();hzWindowStartMs=millis();
  Serial.println("=== ESP32-WROOM-32 TB6612 V17 ANALOG ARC 5IR 200Hz + FIRE + OTA ===");
  Serial.print("URL: http://");Serial.println(WiFi.softAPIP());
  Serial.println("OTA: http://192.168.4.1/update");
  Serial.println("IR kiri->kanan: GPIO32 GPIO33 GPIO34 GPIO35 GPIO36");
  Serial.println("TB6612 STBY HARUS ke 3V3; PWMA GPIO18 PWMB GPIO19");
  Serial.println("Debug flame: http://192.168.4.1/flame-debug");
}
void loop(){
  // Sensor/control punya prioritas daripada layanan HTTP agar latensi belok rendah.
  // Jika pembacaan ADC/HTTP >5 ms, siklus yang terlewat TIDAK diulang
  // beruntun (robot tetap punya kesempatan melayani Wi-Fi dan failsafe).
  uint32_t nowUs=micros();
  if((uint32_t)(nowUs-lastSensorReadUs)>=SENSOR_INTERVAL_US){
    lastControlDeltaUs=(uint32_t)(nowUs-lastSensorReadUs);
    lastSensorReadUs=nowUs;
    uint32_t readStartUs=micros();
    readIR();
    readFlames();
    if(lineCalibrating)updateLineCalibration();
    lastSensorDurationUs=(uint32_t)(micros()-readStartUs);
    unsigned long now=millis();
    if(robotMode==MODE_AUTO || robotMode==MODE_FIRE_TEST){
      if(now-lastBrowserPoll>AUTO_BROWSER_FAILSAFE_MS){
        stopMotor();setFan(false);robotMode=MODE_MANUAL;resetAutoController();resetFire();
        Serial.println("AUTO/TEST API STOP: heartbeat browser hilang");
      }else if(!fireAutomationStep()){
        if(robotMode==MODE_AUTO)autoFollow();
        else stopMotor(); // TEST API: diam hingga flame terdeteksi
      }
    }else{
      manualFireStep();
    }
    hzWindowSamples++;
    unsigned long windowMs=now-hzWindowStartMs;
    if(windowMs>=1000){
      sensorRateHz=(1000.0f*hzWindowSamples)/(float)windowMs;
      hzWindowSamples=0;hzWindowStartMs=now;
    }
  }
  server.handleClient();
  if(robotMode==MODE_MANUAL && !motorAktif)ArduinoOTA.handle();
  unsigned long now=millis();
  if(robotMode==MODE_MANUAL&&motorAktif&&now-lastManualCommand>MANUAL_FAILSAFE_MS)stopMotor();
  delay(1); // beri Wi-Fi dan tugas idle waktu berjalan, cek Hz aktual di web
}
