'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export type AuthTabMode = 'signup' | 'login';
export type AuthCharacterVariant = 'resource' | 'manager';

type AnimationFSMState =
  | 'signup_idle'
  | 'signup_to_login'
  | 'login_idle'
  | 'login_to_signup';

type SegmentName =
  | 'idle'
  | 'react'
  | 'walk_to_door'
  | 'open_door'
  | 'cross'
  | 'close_door'
  | 'walk_rest'
  | 'settle';

interface AuthCharacterStageProps {
  mode: AuthTabMode;
  variant?: AuthCharacterVariant;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

interface CharacterRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  laptopGroup: THREE.Group;
  laptopLidPivot: THREE.Group;
  suitGroup: THREE.Group;
  sunglassesGroup: THREE.Group;
  suitcaseGroup: THREE.Group;
  torsoMesh: THREE.Mesh;
  pelvisMesh: THREE.Mesh;
  upperArms: THREE.Mesh[];
  forearms: THREE.Mesh[];
  thighs: THREE.Mesh[];
  shins: THREE.Mesh[];
  whiteMat: THREE.MeshStandardMaterial;
  suitMat: THREE.MeshStandardMaterial;
}

function createCharacterRig(): CharacterRig {
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.34,
    metalness: 0.04,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.48,
    metalness: 0.08,
  });
  const lapelMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.12,
  });
  const tieMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.32,
    metalness: 0.1,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.36,
    metalness: 0.08,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.16,
    metalness: 0.12,
  });

  const root = new THREE.Group();

  const hips = new THREE.Group();
  hips.position.y = 0.145;
  root.add(hips);

  // Fuller rounded pelvis
  const pelvisGeo = new THREE.SphereGeometry(0.094, 22, 18);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, whiteMat);
  pelvisMesh.scale.set(1.12, 0.72, 0.94);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Spine + compact fuller torso
  const spine = new THREE.Group();
  spine.position.y = 0.018;
  hips.add(spine);

  const torsoGeo = new THREE.CapsuleGeometry(0.092, 0.056, 12, 24);
  const torsoMesh = new THREE.Mesh(torsoGeo, whiteMat);
  torsoMesh.position.y = 0.072;
  torsoMesh.scale.set(1.12, 1.0, 0.92);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spine.add(torsoMesh);

  // Executive Suit Chest Details (shirt V-front, tie, lapels, buttons)
  const suitGroup = new THREE.Group();
  spine.add(suitGroup);

  const shirtFront = new THREE.Mesh(
    new THREE.ConeGeometry(0.042, 0.11, 4),
    whiteMat
  );
  shirtFront.position.set(0, 0.098, 0.072);
  shirtFront.rotation.x = Math.PI;
  shirtFront.rotation.y = Math.PI / 4;
  shirtFront.scale.set(0.95, 1, 0.35);
  suitGroup.add(shirtFront);

  const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.014), tieMat);
  tieKnot.position.set(0, 0.128, 0.088);
  suitGroup.add(tieKnot);

  const tieBlade = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.078, 4), tieMat);
  tieBlade.position.set(0, 0.084, 0.09);
  tieBlade.rotation.x = Math.PI;
  tieBlade.rotation.y = Math.PI / 4;
  tieBlade.scale.set(1, 1, 0.32);
  suitGroup.add(tieBlade);

  const leftLapel = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.092, 0.014), lapelMat);
  leftLapel.position.set(-0.028, 0.096, 0.082);
  leftLapel.rotation.z = -0.26;
  suitGroup.add(leftLapel);

  const rightLapel = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.092, 0.014), lapelMat);
  rightLapel.position.set(0.028, 0.096, 0.082);
  rightLapel.rotation.z = 0.26;
  suitGroup.add(rightLapel);

  suitGroup.visible = false;

  // Short tucked neck + slightly larger cute rounded head
  const neckGeo = new THREE.CylinderGeometry(0.044, 0.052, 0.024, 16);
  const neck = new THREE.Mesh(neckGeo, whiteMat);
  neck.position.y = 0.155;
  spine.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.255;
  spine.add(head);

  const headGeo = new THREE.SphereGeometry(0.132, 28, 24);
  const headMesh = new THREE.Mesh(headGeo, whiteMat);
  headMesh.scale.set(1.04, 0.96, 1.0);
  headMesh.castShadow = true;
  head.add(headMesh);

  // Cute expressive dark eyes sized cleanly for mascot proportions
  const eyeGeo = new THREE.SphereGeometry(0.017, 14, 14);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.042, -0.006, 0.122);
  leftEye.scale.set(0.88, 1.25, 0.55);
  head.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.042, -0.006, 0.122);
  rightEye.scale.set(0.88, 1.25, 0.55);
  head.add(rightEye);

  // Black Cooling Glasses (sunglasses) on head
  const sunglassesGroup = new THREE.Group();
  const glassFrameMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    roughness: 0.22,
    metalness: 0.45,
  });
  const glassLensMat = new THREE.MeshStandardMaterial({
    color: 0x020617,
    roughness: 0.06,
    metalness: 0.7,
  });
  const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.036, 0.012), glassLensMat);
  leftLens.position.set(-0.044, -0.004, 0.132);
  sunglassesGroup.add(leftLens);

  const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.036, 0.012), glassLensMat);
  rightLens.position.set(0.044, -0.004, 0.132);
  sunglassesGroup.add(rightLens);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.009, 0.01), glassFrameMat);
  bridge.position.set(0, 0.006, 0.134);
  sunglassesGroup.add(bridge);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.146, 0.008, 0.012), glassFrameMat);
  topBar.position.set(0, 0.014, 0.131);
  sunglassesGroup.add(topBar);

  const leftTemple = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.095), glassFrameMat);
  leftTemple.position.set(-0.072, 0.006, 0.085);
  sunglassesGroup.add(leftTemple);

  const rightTemple = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.095), glassFrameMat);
  rightTemple.position.set(0.072, 0.006, 0.085);
  sunglassesGroup.add(rightTemple);

  sunglassesGroup.visible = false;
  head.add(sunglassesGroup);

  const upperArms: THREE.Mesh[] = [];
  const forearms: THREE.Mesh[] = [];

  // Shorter, fuller articulated arms + plump rounded hands
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.118, 0.125, 0);
    spine.add(shoulder);

    const upperArmGeo = new THREE.CapsuleGeometry(0.032, 0.036, 8, 16);
    const upperArm = new THREE.Mesh(upperArmGeo, whiteMat);
    upperArm.position.y = -0.034;
    upperArm.castShadow = true;
    shoulder.add(upperArm);
    upperArms.push(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.068;
    shoulder.add(elbow);

    const forearmGeo = new THREE.CapsuleGeometry(0.028, 0.034, 8, 16);
    const forearm = new THREE.Mesh(forearmGeo, whiteMat);
    forearm.position.y = -0.032;
    forearm.castShadow = true;
    elbow.add(forearm);
    forearms.push(forearm);

    const handGeo = new THREE.SphereGeometry(0.034, 14, 14);
    const hand = new THREE.Mesh(handGeo, whiteMat);
    hand.position.y = -0.066;
    hand.castShadow = true;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Executive Suitcase / Briefcase attached to right hand
  const suitcaseGroup = new THREE.Group();
  suitcaseGroup.position.set(0.014, -0.084, 0.004);
  const caseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.36,
    metalness: 0.28,
  });
  const claspMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.8,
  });
  const caseHandle = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0045, 8, 16, Math.PI), caseMat);
  caseHandle.position.set(0, 0.004, 0);
  suitcaseGroup.add(caseHandle);

  const caseBody = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.082, 0.116), caseMat);
  caseBody.position.set(0, -0.04, 0);
  caseBody.castShadow = true;
  suitcaseGroup.add(caseBody);

  const clasp1 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.01, 0.014), claspMat);
  clasp1.position.set(0, -0.012, -0.028);
  suitcaseGroup.add(clasp1);

  const clasp2 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.01, 0.014), claspMat);
  clasp2.position.set(0, -0.012, 0.028);
  suitcaseGroup.add(clasp2);

  suitcaseGroup.visible = false;
  rightArm.elbow.add(suitcaseGroup);

  const thighs: THREE.Mesh[] = [];
  const shins: THREE.Mesh[] = [];

  // Shorter, fuller articulated legs + cute rounded boots
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.056, -0.015, 0);
    hips.add(hip);

    const thighGeo = new THREE.CapsuleGeometry(0.038, 0.028, 8, 16);
    const thigh = new THREE.Mesh(thighGeo, whiteMat);
    thigh.position.y = -0.028;
    thigh.castShadow = true;
    hip.add(thigh);
    thighs.push(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.058;
    hip.add(knee);

    const shinGeo = new THREE.CapsuleGeometry(0.035, 0.028, 8, 16);
    const shin = new THREE.Mesh(shinGeo, whiteMat);
    shin.position.y = -0.028;
    shin.castShadow = true;
    knee.add(shin);
    shins.push(shin);

    // Cute chunky rounded boot
    const footGroup = new THREE.Group();
    footGroup.position.set(0, -0.062, 0.018);
    knee.add(footGroup);

    const bootGeo = new THREE.CapsuleGeometry(0.035, 0.034, 8, 16);
    const boot = new THREE.Mesh(bootGeo, whiteMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.y = 0.015;
    boot.scale.set(1.12, 1.0, 0.78);
    boot.castShadow = true;
    footGroup.add(boot);

    const soleGeo = new THREE.BoxGeometry(0.064, 0.009, 0.082);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(0, -0.004, 0.002);
    footGroup.add(sole);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Proportionally resized mini 3D laptop carried during Login state
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(0, 0.052, 0.138);
  laptopGroup.rotation.x = 0.22;
  spine.add(laptopGroup);

  const aluminumMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.28,
    metalness: 0.52,
  });
  const keyboardMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.2,
  });
  const screenGlowMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const lidLogoMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x2563eb,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.01, 0.095), aluminumMat);
  baseMesh.castShadow = true;
  laptopGroup.add(baseMesh);

  const kbMesh = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.003, 0.062), keyboardMat);
  kbMesh.position.set(0, 0.006, 0.005);
  laptopGroup.add(kbMesh);

  const laptopLidPivot = new THREE.Group();
  laptopLidPivot.position.set(0, 0.005, -0.044);
  laptopGroup.add(laptopLidPivot);

  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.09, 0.009), aluminumMat);
  lidMesh.position.set(0, 0.045, 0);
  lidMesh.castShadow = true;
  laptopLidPivot.add(lidMesh);

  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.118, 0.074), screenGlowMat);
  screenMesh.position.set(0, 0.045, 0.005);
  laptopLidPivot.add(screenMesh);

  // Tiny TeamPulse accent dot on back of laptop lid (visible when turned)
  const logoDot = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.003, 14), lidLogoMat);
  logoDot.rotation.x = Math.PI / 2;
  logoDot.position.set(0, 0.046, -0.005);
  laptopLidPivot.add(logoDot);

  laptopGroup.visible = false;

  return {
    root,
    hips,
    spine,
    head,
    leftEye,
    rightEye,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    laptopGroup,
    laptopLidPivot,
    suitGroup,
    sunglassesGroup,
    suitcaseGroup,
    torsoMesh,
    pelvisMesh,
    upperArms,
    forearms,
    thighs,
    shins,
    whiteMat,
    suitMat,
  };
}

function createSharedDoor() {
  const doorwayRoot = new THREE.Group();
  // Slight oblique studio angle so closed door face, frame, and handle read cleanly in 3D
  doorwayRoot.rotation.y = 0.34;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.42,
    metalness: 0.08,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.32,
    metalness: 0.04,
  });
  const panelInsetMat = new THREE.MeshStandardMaterial({
    color: 0xeef4ff,
    roughness: 0.45,
    metalness: 0.04,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.26,
    metalness: 0.55,
  });

  const DOOR_W = 0.3;
  const DOOR_H = 0.48;
  const POST_W = 0.032;

  // Back post (hinge side)
  const backPost = new THREE.Mesh(new THREE.BoxGeometry(POST_W, DOOR_H + 0.028, POST_W), frameMat);
  backPost.position.set(0, (DOOR_H + 0.028) / 2, -DOOR_W / 2 - POST_W / 2);
  backPost.castShadow = true;
  doorwayRoot.add(backPost);

  // Front post
  const frontPost = new THREE.Mesh(new THREE.BoxGeometry(POST_W, DOOR_H + 0.028, POST_W), frameMat);
  frontPost.position.set(0, (DOOR_H + 0.028) / 2, DOOR_W / 2 + POST_W / 2);
  frontPost.castShadow = true;
  doorwayRoot.add(frontPost);

  // Top lintel
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(POST_W + 0.008, POST_W, DOOR_W + POST_W * 2),
    frameMat
  );
  lintel.position.set(0, DOOR_H + POST_W / 2, 0);
  lintel.castShadow = true;
  doorwayRoot.add(lintel);

  // Subtle floor threshold plate
  const threshold = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.006, DOOR_W + POST_W * 2),
    panelInsetMat
  );
  threshold.position.set(0, 0.003, 0);
  doorwayRoot.add(threshold);

  // Door hinge pivot anchored on back post inside edge
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, 0, -DOOR_W / 2);
  doorwayRoot.add(doorPivot);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.024, DOOR_H - 0.008, DOOR_W), doorMat);
  doorPanel.position.set(0, (DOOR_H - 0.008) / 2, DOOR_W / 2);
  doorPanel.castShadow = true;
  doorPanel.receiveShadow = true;
  doorPivot.add(doorPanel);

  // Recessed decorative moldings on both sides
  const insetLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, DOOR_H * 0.62, DOOR_W * 0.6),
    panelInsetMat
  );
  insetLeft.position.set(0, DOOR_H * 0.52, DOOR_W / 2);
  doorPivot.add(insetLeft);

  // Small brushed TeamPulse-blue handles on both sides of the shared door
  const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.017, 0.034), handleMat);
  handleBar.position.set(0, DOOR_H * 0.46, DOOR_W - 0.05);
  doorPivot.add(handleBar);

  return { doorwayRoot, doorPivot };
}

export default function AuthCharacterStage({ mode, variant = 'resource' }: AuthCharacterStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<AuthTabMode>(mode);
  const variantRef = useRef<AuthCharacterVariant>(variant);
  const [bossMode, setBossMode] = useState(false);
  const bossModeRef = useRef(false);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    variantRef.current = variant;
  }, [variant]);

  useEffect(() => {
    bossModeRef.current = bossMode;
  }, [bossMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(26, 7.2, 0.1, 20);
    camera.position.set(0, 0.39, 1.88);
    camera.lookAt(0, 0.27, 0);

    // Studio lighting: crisp white + subtle TeamPulse blue fill & rim
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc7dcff, 1.25);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(2.2, 3.6, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 1.4;
    keyLight.shadow.camera.bottom = -1.2;
    keyLight.shadow.bias = -0.001;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    rimLight.position.set(-2.6, 1.6, -1.8);
    scene.add(rimLight);

    // Transparent shadow-catcher floor so contact shadows sit directly on the glass card
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 3),
      new THREE.ShadowMaterial({ opacity: 0.15 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const { doorwayRoot, doorPivot } = createSharedDoor();
    scene.add(doorwayRoot);

    const rig = createCharacterRig();
    scene.add(rig.root);

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;

    let restOffsetX = 0.52;
    const DOOR_WAIT_X = 0.25;

    function syncSize() {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const aspect = rect.width / rect.height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      // Balance character and door cleanly inside the visual stage
      const halfVisibleW = 1.88 * Math.tan((camera.fov * Math.PI) / 360) * aspect;
      restOffsetX = clamp(halfVisibleW * 0.42, 0.34, 0.54);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(rect.width, rect.height, false);
    }

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    // Deterministic animation timeline + continuous pose values for safe mid-flight interruption
    const initialMode = modeRef.current;
    let fsmState: AnimationFSMState = initialMode === 'login' ? 'login_idle' : 'signup_idle';
    let segment: SegmentName = 'idle';
    let segTime = 0;

    let charX = initialMode === 'login' ? restOffsetX : -restOffsetX;
    let charZ = 0;
    let charYaw = initialMode === 'login' ? -0.22 : 0.22;
    let doorAngle = 0;
    let laptopPresence = initialMode === 'login' ? 1 : 0;
    let laptopOpen = initialMode === 'login' ? 1 : 0;

    let segStartX = charX;
    let segStartZ = charZ;
    let segStartYaw = charYaw;
    let segStartDoor = doorAngle;

    let walkCycle = 0;
    let walkSpeedBlend = 0;
    let reachBlend = 0;
    let greetWaveTimer = 0;
    const GREET_WAVE_DURATION = 0.82;
    let idleTime = 0;
    let blinkTimer = 1.8;

    const SEGMENT_DURATIONS: Record<Exclude<SegmentName, 'idle'>, number> = {
      react: 0.13,
      walk_to_door: 0.16,
      open_door: 0.22,
      cross: 0.34,
      close_door: 0.2,
      walk_rest: 0.16,
      settle: 0.14,
    };

    function beginSegment(nextSeg: SegmentName) {
      segment = nextSeg;
      segTime = 0;
      segStartX = charX;
      segStartZ = charZ;
      segStartYaw = charYaw;
      segStartDoor = doorAngle;
    }

    function redirectToMode(targetMode: AuthTabMode) {
      const goingRight = targetMode === 'login';
      const nextFsm: AnimationFSMState = goingRight ? 'signup_to_login' : 'login_to_signup';

      if (fsmState === 'signup_idle' && goingRight) {
        fsmState = 'signup_to_login';
        beginSegment('react');
        return;
      }
      if (fsmState === 'login_idle' && !goingRight) {
        fsmState = 'login_to_signup';
        beginSegment('react');
        return;
      }

      if (fsmState === nextFsm) return;

      // Safe mid-flight reversal directly from current physical coordinates & door state
      fsmState = nextFsm;
      const inDestinationSideAlready = goingRight ? charX >= 0.05 : charX <= -0.05;

      if (inDestinationSideAlready) {
        // Already on target side of doorway: close door if still open, then walk to rest
        if (Math.abs(doorAngle) > 0.06) {
          beginSegment('close_door');
        } else {
          beginSegment('walk_rest');
        }
      } else {
        // Still on opposite side of doorway: walk to doorway if needed, or open/cross cleanly
        const threshold = goingRight ? -DOOR_WAIT_X : DOOR_WAIT_X;
        const nearDoor = goingRight ? charX >= threshold - 0.1 : charX <= threshold + 0.1;
        if (nearDoor && Math.abs(doorAngle) > 0.75) {
          beginSegment('cross');
        } else if (nearDoor) {
          beginSegment('open_door');
        } else {
          beginSegment('walk_to_door');
        }
      }
    }

    let rafId = 0;
    let lastTime = performance.now();

    function applyPose(dt: number, carryBlend: number, isIdle: boolean) {
      const restYaw = fsmState === 'login_idle' || fsmState === 'signup_to_login' ? -0.22 : 0.22;
      const isManager = variantRef.current === 'manager';
      const isBoss = isManager && bossModeRef.current;

      // Apply suit attire for Manager portal; classic white mascot for Resource portal
      const bodyMat = isManager ? rig.suitMat : rig.whiteMat;
      rig.torsoMesh.material = bodyMat;
      rig.pelvisMesh.material = bodyMat;
      for (const m of rig.upperArms) m.material = bodyMat;
      for (const m of rig.forearms) m.material = bodyMat;
      for (const m of rig.thighs) m.material = bodyMat;
      for (const m of rig.shins) m.material = bodyMat;
      rig.suitGroup.visible = isManager;
      rig.sunglassesGroup.visible = isBoss;
      rig.suitcaseGroup.visible = isBoss;

      rig.root.position.set(charX, 0, charZ);
      rig.root.rotation.y = charYaw;

      // Subtle breathing & natural blink
      const breathe = Math.sin(idleTime * 2.2) * 0.014;
      rig.spine.scale.set(1 + breathe, 1, 1 + breathe);

      blinkTimer -= dt;
      let eyeScaleY = 1.2;
      if (blinkTimer <= 0) {
        if (blinkTimer > -0.11) {
          eyeScaleY = 0.16;
        } else {
          blinkTimer = 2.8 + (Math.sin(idleTime * 7.1) + 1) * 1.1;
        }
      }
      rig.leftEye.scale.y = eyeScaleY;
      rig.rightEye.scale.y = eyeScaleY;

      // Head anticipation / curious look when idle, greeting, or reacting
      if (isIdle && !reducedMotion) {
        const waveEnv =
          greetWaveTimer > 0
            ? Math.sin(clamp(1 - greetWaveTimer / GREET_WAVE_DURATION, 0, 1) * Math.PI)
            : 0;
        rig.head.rotation.y = Math.sin(idleTime * 0.75) * 0.09;
        rig.head.rotation.x = Math.sin(idleTime * 1.4) * 0.025;
        rig.head.rotation.z = lerp(Math.sin(idleTime * 0.55) * 0.02, -0.09, waveEnv);
      } else if (segment === 'react') {
        const p = easeOutCubic(segTime / SEGMENT_DURATIONS.react);
        const dirSign = fsmState === 'signup_to_login' ? 1 : -1;
        rig.head.rotation.y = Math.sin(p * Math.PI) * 0.35 * dirSign;
        rig.head.rotation.x = -Math.sin(p * Math.PI) * 0.06;
        rig.head.rotation.z = 0;
      } else {
        rig.head.rotation.y = lerp(rig.head.rotation.y, 0, Math.min(1, dt * 10));
        rig.head.rotation.x = lerp(rig.head.rotation.x, 0, Math.min(1, dt * 10));
        rig.head.rotation.z = lerp(rig.head.rotation.z, 0, Math.min(1, dt * 10));
      }

      // Walk gait kinematics: articulated hip stride, knee bend on lift, vertical bob, torso lean
      const stride = Math.sin(walkCycle) * 0.58 * walkSpeedBlend;
      const leftLift = Math.max(0, Math.cos(walkCycle)) * walkSpeedBlend;
      const rightLift = Math.max(0, -Math.cos(walkCycle)) * walkSpeedBlend;
      const bob = Math.abs(Math.sin(walkCycle)) * 0.017 * walkSpeedBlend;
      const reactDip =
        segment === 'react' ? -Math.sin((segTime / SEGMENT_DURATIONS.react) * Math.PI) * 0.012 : 0;

      rig.hips.position.y =
        0.145 + bob + reactDip + (isIdle && !reducedMotion ? Math.sin(idleTime * 2.2) * 0.003 : 0);
      rig.hips.rotation.z = Math.sin(walkCycle) * 0.03 * walkSpeedBlend;
      rig.spine.rotation.x = 0.08 * walkSpeedBlend + (segment === 'react' ? 0.05 : 0);

      rig.leftHip.rotation.x = stride;
      rig.rightHip.rotation.x = -stride;
      rig.leftKnee.rotation.x = leftLift * 0.72;
      rig.rightKnee.rotation.x = rightLift * 0.72;

      // Arms: blend cleanly between relaxed idle, counter-swing walk, laptop hold, and door reach
      const idleArmOut = 0.14;
      const idleArmSway = isIdle && !reducedMotion ? Math.sin(idleTime * 2.2) * 0.025 : 0;

      // Base relaxed / walking arm pose
      let lShoulderX = -stride * 0.68;
      let lShoulderZ = -idleArmOut - idleArmSway;
      let lElbowX = -0.14 - Math.max(0, stride) * 0.35;
      let lElbowZ = 0;

      let rShoulderX = stride * 0.68;
      let rShoulderZ = idleArmOut + idleArmSway;
      let rElbowX = -0.14 - Math.max(0, -stride) * 0.35;

      // Blend into friendly employee laptop-carrying pose
      const hasSuitcase = variantRef.current === 'manager' && bossModeRef.current;
      if (carryBlend > 0.001) {
        lShoulderX = lerp(lShoulderX, -0.62, carryBlend);
        lShoulderZ = lerp(lShoulderZ, 0.18, carryBlend);
        lElbowX = lerp(lElbowX, -0.95, carryBlend);

        if (!hasSuitcase) {
          rShoulderX = lerp(rShoulderX, -0.62, carryBlend);
          rShoulderZ = lerp(rShoulderZ, -0.18, carryBlend);
          rElbowX = lerp(rElbowX, -0.95, carryBlend);
        }
      }

      // Hold executive suitcase naturally at right side when Manager boss mode is active
      if (hasSuitcase) {
        rShoulderX = lerp(rShoulderX, 0.06, 0.85);
        rShoulderZ = lerp(rShoulderZ, 0.22, 0.85);
        rElbowX = lerp(rElbowX, -0.16, 0.85);
      }

      // Friendly anatomical right-hand (-X side, viewer's left) "Hi!" wave upon entering the Sign Up tab
      if (isIdle && !reducedMotion && greetWaveTimer > 0) {
        const gp = clamp(1 - greetWaveTimer / GREET_WAVE_DURATION, 0, 1);
        const waveBlend = Math.min(1, gp * 4.5, (1 - gp) * 4.5);
        const waveOsc = Math.sin(gp * Math.PI * 4.2);

        lShoulderX = lerp(lShoulderX, 0.16, waveBlend);
        lShoulderZ = lerp(lShoulderZ, -2.05 + waveOsc * 0.12, waveBlend);
        lElbowX = lerp(lElbowX, 0.18, waveBlend);
        lElbowZ = lerp(0, -0.35 + waveOsc * 0.36, waveBlend);
      }

      // Reach arm out forward toward door handle while opening/closing
      if (reachBlend > 0.001) {
        const useRightArm = fsmState === 'signup_to_login';
        if (useRightArm) {
          rShoulderX = lerp(rShoulderX, -1.18, reachBlend);
          rShoulderZ = lerp(rShoulderZ, -0.1, reachBlend);
          rElbowX = lerp(rElbowX, -0.32, reachBlend);
        } else {
          lShoulderX = lerp(lShoulderX, -1.18, reachBlend);
          lShoulderZ = lerp(lShoulderZ, 0.1, reachBlend);
          lElbowX = lerp(lElbowX, -0.32, reachBlend);
        }
      }

      rig.leftShoulder.rotation.set(lShoulderX, 0, lShoulderZ);
      rig.leftElbow.rotation.set(lElbowX, 0, lElbowZ);
      rig.rightShoulder.rotation.set(rShoulderX, 0, rShoulderZ);
      rig.rightElbow.rotation.set(rElbowX, 0, 0);

      // Smooth laptop scale & lid open angle
      if (laptopPresence > 0.02) {
        rig.laptopGroup.visible = true;
        const s = easeOutCubic(laptopPresence);
        rig.laptopGroup.scale.setScalar(s);
        // Closed lid = +PI/2 horizontal; open lid = -0.32 slightly tilted back
        rig.laptopLidPivot.rotation.x = lerp(Math.PI / 2, -0.28, easeOutCubic(laptopOpen));
      } else {
        rig.laptopGroup.visible = false;
      }

      doorPivot.rotation.y = doorAngle;

      if (isIdle && segment === 'idle') {
        charYaw = lerpAngle(charYaw, restYaw, Math.min(1, dt * 8));
      }
    }

    function stepAnimation(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      idleTime += dt;

      const desiredMode = modeRef.current;

      // Sync target state cleanly
      if (desiredMode === 'login' && (fsmState === 'signup_idle' || fsmState === 'login_to_signup')) {
        if (reducedMotion) {
          fsmState = 'login_idle';
          segment = 'idle';
          charX = restOffsetX;
          charZ = 0;
          charYaw = -0.22;
          doorAngle = 0;
          laptopPresence = 1;
          laptopOpen = 1;
          walkSpeedBlend = 0;
          reachBlend = 0;
          greetWaveTimer = 0;
        } else {
          greetWaveTimer = 0;
          redirectToMode('login');
        }
      } else if (
        desiredMode === 'signup' &&
        (fsmState === 'login_idle' || fsmState === 'signup_to_login')
      ) {
        if (reducedMotion) {
          fsmState = 'signup_idle';
          segment = 'idle';
          charX = -restOffsetX;
          charZ = 0;
          charYaw = 0.22;
          doorAngle = 0;
          laptopPresence = 0;
          laptopOpen = 0;
          walkSpeedBlend = 0;
          reachBlend = 0;
          greetWaveTimer = 0;
        } else {
          greetWaveTimer = 0;
          redirectToMode('signup');
        }
      }

      const goingToLogin = fsmState === 'signup_to_login';
      const dir = goingToLogin ? 1 : -1;
      const walkYaw = goingToLogin ? Math.PI / 2 : -Math.PI / 2;
      const openTargetAngle = goingToLogin ? 1.42 : -1.42;
      const targetRestX = goingToLogin ? restOffsetX : -restOffsetX;
      const targetRestYaw = goingToLogin ? -0.22 : 0.22;

      if (segment === 'idle') {
        if (greetWaveTimer > 0) {
          greetWaveTimer = Math.max(0, greetWaveTimer - dt);
        }
        const targetX = fsmState === 'login_idle' ? restOffsetX : -restOffsetX;
        charX = lerp(charX, targetX, Math.min(1, dt * 8));
        charZ = lerp(charZ, 0, Math.min(1, dt * 8));
        doorAngle = lerp(doorAngle, 0, Math.min(1, dt * 10));
        walkSpeedBlend = lerp(walkSpeedBlend, 0, Math.min(1, dt * 10));
        reachBlend = lerp(reachBlend, 0, Math.min(1, dt * 10));
        laptopPresence = fsmState === 'login_idle' ? 1 : 0;
        laptopOpen = fsmState === 'login_idle' ? 1 : 0;
        applyPose(dt, laptopPresence, true);
      } else {
        segTime += dt;
        const dur = SEGMENT_DURATIONS[segment];
        const rawP = clamp(segTime / dur, 0, 1);

        if (segment === 'react') {
          const p = easeOutCubic(rawP);
          charYaw = lerpAngle(segStartYaw, walkYaw, p);
          walkSpeedBlend = lerp(walkSpeedBlend, 0.18, dt * 14);
          reachBlend = lerp(reachBlend, 0, dt * 16);
          if (rawP >= 1) beginSegment('walk_to_door');
        } else if (segment === 'walk_to_door') {
          const p = easeInOutCubic(rawP);
          const doorStopX = goingToLogin ? -DOOR_WAIT_X : DOOR_WAIT_X;
          charX = lerp(segStartX, doorStopX, p);
          charZ = lerp(segStartZ, 0, p);
          charYaw = lerpAngle(charYaw, walkYaw, Math.min(1, dt * 18));
          walkSpeedBlend = lerp(walkSpeedBlend, 1, Math.min(1, dt * 18));
          walkCycle += dt * 15.5;
          if (rawP >= 1) beginSegment('open_door');
        } else if (segment === 'open_door') {
          const p = easeOutCubic(rawP);
          charYaw = lerpAngle(charYaw, walkYaw, Math.min(1, dt * 18));
          walkSpeedBlend = lerp(walkSpeedBlend, 0, Math.min(1, dt * 20));
          reachBlend = Math.sin(p * Math.PI * 0.82);
          doorAngle = lerp(segStartDoor, openTargetAngle, p);
          if (rawP >= 1) beginSegment('cross');
        } else if (segment === 'cross') {
          const p = easeInOutCubic(rawP);
          const exitX = goingToLogin ? DOOR_WAIT_X + 0.04 : -(DOOR_WAIT_X + 0.04);
          charX = lerp(segStartX, exitX, p);
          // Pass cleanly through doorway on +Z side (between open door leaf and front post)
          charZ = Math.sin(p * Math.PI) * 0.045;
          charYaw = lerpAngle(charYaw, walkYaw, Math.min(1, dt * 18));
          walkSpeedBlend = lerp(walkSpeedBlend, 1, Math.min(1, dt * 18));
          reachBlend = lerp(reachBlend, 0, Math.min(1, dt * 16));
          walkCycle += dt * 15.5;

          // Employee laptop naturally appears/unfolds as he crosses into Login,
          // or folds/closes naturally after stepping into Sign Up
          if (goingToLogin && p > 0.42) {
            const lp = clamp((p - 0.42) / 0.58, 0, 1);
            laptopPresence = Math.max(laptopPresence, lp);
            laptopOpen = Math.max(laptopOpen, clamp((lp - 0.2) / 0.8, 0, 1));
          } else if (!goingToLogin && p > 0.45) {
            const lp = clamp(1 - (p - 0.45) / 0.55, 0, 1);
            laptopPresence = Math.min(laptopPresence, lp);
            laptopOpen = Math.min(laptopOpen, lp);
          }

          if (rawP >= 1) beginSegment('close_door');
        } else if (segment === 'close_door') {
          const p = easeInOutCubic(rawP);
          // Turn torso/head slightly back toward the doorway to close the shared door behind him
          const closeYaw = goingToLogin ? -Math.PI * 0.72 : Math.PI * 0.72;
          charYaw = lerpAngle(segStartYaw, closeYaw, Math.min(1, p * 2.4));
          walkSpeedBlend = lerp(walkSpeedBlend, 0, Math.min(1, dt * 18));
          reachBlend = Math.sin(p * Math.PI) * 0.85;
          doorAngle = lerp(segStartDoor, 0, p);

          if (goingToLogin) {
            laptopPresence = 1;
            laptopOpen = 1;
          } else {
            laptopPresence = 0;
            laptopOpen = 0;
          }

          if (rawP >= 1) {
            doorAngle = 0;
            beginSegment('walk_rest');
          }
        } else if (segment === 'walk_rest') {
          const p = easeInOutCubic(rawP);
          charX = lerp(segStartX, targetRestX, p);
          charZ = lerp(segStartZ, 0, p);
          charYaw = lerpAngle(charYaw, dir > 0 ? Math.PI / 2 : -Math.PI / 2, Math.min(1, dt * 18));
          walkSpeedBlend = lerp(walkSpeedBlend, rawP > 0.8 ? (1 - rawP) * 5 : 1, Math.min(1, dt * 18));
          reachBlend = lerp(reachBlend, 0, Math.min(1, dt * 18));
          walkCycle += dt * 15.5;
          if (rawP >= 1) beginSegment('settle');
        } else if (segment === 'settle') {
          const p = easeOutCubic(rawP);
          charX = lerp(segStartX, targetRestX, p);
          charYaw = lerpAngle(segStartYaw, targetRestYaw, p);
          walkSpeedBlend = lerp(walkSpeedBlend, 0, Math.min(1, dt * 20));
          reachBlend = 0;
          if (rawP >= 1) {
            charX = targetRestX;
            charYaw = targetRestYaw;
            doorAngle = 0;
            walkSpeedBlend = 0;
            segment = 'idle';
            fsmState = goingToLogin ? 'login_idle' : 'signup_idle';
            greetWaveTimer = !goingToLogin ? GREET_WAVE_DURATION : 0;
          }
        }

        applyPose(dt, laptopPresence, false);
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(stepAnimation);
    }

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    motionQuery.addEventListener('change', handleMotionChange);

    rafId = window.requestAnimationFrame(stepAnimation);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      motionQuery.removeEventListener('change', handleMotionChange);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const isManager = variant === 'manager';

  return (
    <div
      ref={containerRef}
      role={isManager ? 'button' : undefined}
      tabIndex={isManager ? 0 : undefined}
      aria-label={isManager ? 'Toggle executive sunglasses and suitcase on robot' : undefined}
      title={isManager ? (bossMode ? 'Executive mode active (click to reset)' : 'Click robot for sunglasses & suitcase') : undefined}
      onClick={() => {
        if (isManager) {
          setBossMode((prev) => !prev);
        }
      }}
      onKeyDown={(e) => {
        if (isManager && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          setBossMode((prev) => !prev);
        }
      }}
      className={`absolute inset-0 z-10 overflow-hidden ${
        isManager ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none'
      }`}
    />
  );
}
