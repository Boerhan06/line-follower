"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { RobotTelemetry } from "@/types/robot";

interface Robot3DStageProps {
  telemetry: RobotTelemetry;
}

export function Robot3DStage({ telemetry }: Robot3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const telemetryRef = useRef<RobotTelemetry>(telemetry);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 420;
    const height = container.clientHeight || 260;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    camera.position.set(2.4, 1.95, 2.85);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.0;
    controls.maxDistance = 5.2;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.target.set(0, 0.25, 0);

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(3, 5, 3);
    scene.add(keyLight);

    const limeRim = new THREE.PointLight(0xc8f135, 3.2, 7);
    limeRim.position.set(0, 0.4, 0);
    scene.add(limeRim);

    const backRim = new THREE.DirectionalLight(0x88b0ff, 0.55);
    backRim.position.set(-3, 2, -3);
    scene.add(backRim);

    // Pedestal glowing lime ring (matching reference cockpit)
    const pedestalGeo = new THREE.CylinderGeometry(1.55, 1.62, 0.06, 64);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.65,
      metalness: 0.35,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.03;
    scene.add(pedestal);

    const ringGeo = new THREE.TorusGeometry(1.56, 0.032, 16, 96);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xc8f135 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    scene.add(ring);

    // Robot Root Group
    const robot = new THREE.Group();
    robot.position.y = 0.22;
    scene.add(robot);

    // Main Chassis Deck (matte obsidian carbon)
    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1e2127,
      roughness: 0.45,
      metalness: 0.5,
    });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.16, 1.52), chassisMat);
    chassis.position.y = 0.12;
    robot.add(chassis);

    // Upper PCB / ESP32-S3 SuperMini Deck
    const espMat = new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.35,
      metalness: 0.65,
    });
    const espBoard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.56), espMat);
    espBoard.position.set(0, 0.23, 0.12);
    robot.add(espBoard);

    // Lime Accent Side Trim Strips
    const trimMat = new THREE.MeshBasicMaterial({ color: 0xc8f135 });
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.38), trimMat);
    trimL.position.set(-0.535, 0.15, 0);
    robot.add(trimL);

    const trimR = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.38), trimMat);
    trimR.position.set(0.535, 0.15, 0);
    robot.add(trimR);

    // Rear Brake / Status Light Bar
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.045, 0.04), tailMat);
    tailBar.position.set(0, 0.14, 0.77);
    robot.add(tailBar);

    // Front 5-Channel IR Sensor Array Bar
    const sensorBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.22), chassisMat);
    sensorBar.position.set(0, 0.02, -0.84);
    robot.add(sensorBar);

    const irLedMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x2f343d });
      irLedMats.push(mat);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 16), mat);
      led.position.set(-0.44 + i * 0.22, 0.06, -0.84);
      robot.add(led);
    }

    // Front Flame Sensor Dome
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    const flameDome = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), flameMat);
    flameDome.position.set(0, 0.24, -0.58);
    robot.add(flameDome);

    // 2x N20 Wheels (Left & Right) with Spoke Markers so Spin is Clearly Visible
    const createWheel = (xPos: number) => {
      const grp = new THREE.Group();
      grp.position.set(xPos, 0.14, 0.22);

      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.16, 32),
        new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.85, metalness: 0.1 })
      );
      tire.rotation.z = Math.PI / 2;
      grp.add(tire);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.17, 24),
        new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.4, metalness: 0.7 })
      );
      hub.rotation.z = Math.PI / 2;
      grp.add(hub);

      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.055), trimMat);
      grp.add(spoke);

      robot.add(grp);
      return grp;
    };

    const leftWheel = createWheel(-0.62);
    const rightWheel = createWheel(0.62);

    // Top-Mounted Fire Extinguisher Fan (MOSFET Controlled)
    const fanStand = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.26, 20), chassisMat);
    fanStand.position.set(0, 0.34, -0.18);
    robot.add(fanStand);

    const fanShroud = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.035, 14, 36),
      new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.4, metalness: 0.6 })
    );
    fanShroud.position.set(0, 0.56, -0.22);
    robot.add(fanShroud);

    const fanRotor = new THREE.Group();
    fanRotor.position.set(0, 0.56, -0.22);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xc8f135,
      roughness: 0.35,
      metalness: 0.4,
    });
    const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 16), espMat);
    fanHub.rotation.x = Math.PI / 2;
    fanRotor.add(fanHub);

    for (let i = 0; i < 5; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.21, 0.015), bladeMat);
      const angle = (i * Math.PI * 2) / 5;
      blade.position.set(Math.cos(angle) * 0.12, Math.sin(angle) * 0.12, 0);
      blade.rotation.z = angle - Math.PI / 2;
      blade.rotation.y = 0.28;
      fanRotor.add(blade);
    }
    robot.add(fanRotor);

    // Animation Loop
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const t = telemetryRef.current;

      // Spin wheels proportional to PWM
      leftWheel.rotation.x -= (t.leftPwm / 255) * 14 * dt;
      rightWheel.rotation.x -= (t.rightPwm / 255) * 14 * dt;

      // Subtle body tilt when turning
      const turnLean = ((t.leftPwm - t.rightPwm) / 510) * 0.12;
      robot.rotation.z += (turnLean - robot.rotation.z) * 8 * dt;

      // Update 5 front IR sensor LEDs
      for (let i = 0; i < 5; i++) {
        const active = Boolean(t.lineSensors[i]);
        irLedMats[i].color.setHex(active ? 0xc8f135 : 0x2f343d);
      }

      // Spin fan blades when MOSFET active
      if (t.fanOn) {
        const fanRate = Math.max(0.25, t.fanPwm / 100);
        fanRotor.rotation.z -= fanRate * 28 * dt;
      }

      // Rear brake & pedestal ring color react to flame / stop
      const isAlert = t.flameDetected || t.state === "DARURAT BERHENTI";
      const isStopped = t.leftPwm === 0 && t.rightPwm === 0;
      tailMat.color.setHex(isAlert || isStopped ? 0xef4444 : 0x5c1919);
      ringMat.color.setHex(isAlert ? 0xef4444 : 0xc8f135);
      limeRim.color.setHex(isAlert ? 0xef4444 : 0xc8f135);
      flameMat.color.setHex(t.flameDetected ? 0xef4444 : 0x3b82f6);

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 420;
      const h = container.clientHeight || 260;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="relative min-h-[190px] w-full flex-1 select-none md:min-h-[270px]"
      aria-label="Visualisasi 3D Robot Line Follower ESP32-S3"
    />
  );
}
