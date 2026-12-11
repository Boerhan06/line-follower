export type RobotMode = "IDLE" | "AUTO" | "MANUAL";
export type DriveCommand = "FORWARD" | "BACKWARD" | "LEFT" | "RIGHT" | "STOP";
export type ConnectionSource = "SIMULATOR" | "ESP32";
export type TrackPreset = "NONE" | "OVAL" | "FIGURE8";

export interface PidConfig {
  kp: number;
  ki: number;
  kd: number;
}

export interface LineConfig {
  enabled: boolean;
  activeLow: boolean;
  mask: [number, number, number, number, number];
  sensitivity?: number;
  threshold?: number;
}

export interface RobotTelemetry {
  device: string;
  firmware?: string;
  staIp?: string;
  isSimulator: boolean;
  mode: RobotMode;
  state: string;
  lineSensors: [number, number, number, number, number];
  lineRaw?: [number, number, number, number, number];
  lineMin?: [number, number, number, number, number];
  lineMax?: [number, number, number, number, number];
  lineEnabled?: boolean;
  lineActiveLow?: boolean;
  lineSensitivity?: number;
  lineThreshold?: number;
  lineCalibrated?: boolean;
  lineCalibrating?: boolean;
  lineCalMsg?: string;
  lineMask?: [number, number, number, number, number];
  lineDetected: boolean;
  lineError: number;
  flameDetected: boolean;
  flameRaw: number;
  fanOn: boolean;
  fanPwm: number;
  leftPwm: number;
  rightPwm: number;
  baseSpeed: number;
  pid: PidConfig;
  uptimeMs: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  heading: number;
  severity: "normal" | "turn" | "alert";
}

export type LogLevel = "INFO" | "OK" | "WARN" | "ERROR";

export interface LogEntry {
  id: number;
  time: string;
  level: LogLevel;
  source: string;
  message: string;
  detail?: string;
}
