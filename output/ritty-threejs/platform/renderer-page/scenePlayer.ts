import * as THREE from 'three';
import type {
  CharacterExpression,
  CharacterPoseName,
  CharacterSpec,
  PropSpec,
  SceneSpec,
  TelemetryDisplayOptions,
  Vec3,
  WordTimestamp,
} from '../shared/types.js';
import { productionCameraProgress } from '../shared/productionProfile.js';
import {
  createGolfBallDimpleTextures,
  createOutfitTexture,
  createPaintedSkyDome,
  createRadialContactShadowTexture,
  createScreenSpaceOutlineMaterial,
  createSoftToonGradient,
  createStudioEnvMap,
  createTelemetryTexture,
  createVolumetricGodRay,
  getProceduralPBR,
} from './proceduralTextures.js';
import { renderCutaway2DScene } from './cutaway2d.js';
import { drawCartoonCharacter2D } from './cartoonCharacter2D.js';

export type PlayerMode = 'three-swiftshader-cpu' | 'canvas2d-cpu';

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

function quadBezierVec3(a: Vec3, mid: Vec3, b: Vec3, t: number): Vec3 {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * mid.x + t * t * b.x,
    y: mt * mt * a.y + 2 * mt * t * mid.y + t * t * b.y,
    z: mt * mt * a.z + 2 * mt * t * mid.z + t * t * b.z,
  };
}

function ease(t: number, kind: SceneSpec['camera']['easing']): number {
  const x = clamp01(t);
  switch (kind) {
    case 'quad_out':
      return 1 - (1 - x) * (1 - x);
    case 'dramatic_push':
      return x < 0.25 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'dolly_glide':
    case 'orbit_arc':
    case 'cubic_in_out':
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

interface PoseAngles {
  lShoulderZ: number;
  lShoulderX: number;
  lElbowX: number;
  rShoulderZ: number;
  rShoulderX: number;
  rElbowX: number;
  torsoLeanX: number;
  headTiltZ: number;
}

const POSES: Record<CharacterPoseName, PoseAngles> = {
  neutral: { lShoulderZ: 0.22, lShoulderX: 0.05, lElbowX: -0.15, rShoulderZ: -0.22, rShoulderX: 0.05, rElbowX: -0.15, torsoLeanX: 0, headTiltZ: 0 },
  point_right: { lShoulderZ: 0.25, lShoulderX: 0.1, lElbowX: -0.2, rShoulderZ: -1.35, rShoulderX: -0.2, rElbowX: -0.1, torsoLeanX: 0.06, headTiltZ: -0.06 },
  point_up: { lShoulderZ: 0.22, lShoulderX: 0.08, lElbowX: -0.25, rShoulderZ: -2.45, rShoulderX: -0.25, rElbowX: -0.15, torsoLeanX: -0.05, headTiltZ: 0.08 },
  hands_hips: { lShoulderZ: 0.82, lShoulderX: 0.1, lElbowX: -1.1, rShoulderZ: -0.82, rShoulderX: 0.1, rElbowX: -1.1, torsoLeanX: -0.04, headTiltZ: 0.04 },
  hands_up_shock: { lShoulderZ: 2.35, lShoulderX: -0.3, lElbowX: -0.45, rShoulderZ: -2.35, rShoulderX: -0.3, rElbowX: -0.45, torsoLeanX: -0.14, headTiltZ: 0.02 },
  thinking_chin: { lShoulderZ: 0.28, lShoulderX: 0.15, lElbowX: -0.3, rShoulderZ: -0.55, rShoulderX: -1.25, rElbowX: -1.35, torsoLeanX: 0.08, headTiltZ: 0.12 },
  operating_lever: { lShoulderZ: 0.45, lShoulderX: -0.95, lElbowX: -0.55, rShoulderZ: -0.45, rShoulderX: -1.15, rElbowX: -0.45, torsoLeanX: 0.14, headTiltZ: -0.04 },
  leaning_forward: { lShoulderZ: 0.45, lShoulderX: -0.4, lElbowX: -0.35, rShoulderZ: -0.45, rShoulderX: -0.4, rElbowX: -0.35, torsoLeanX: 0.24, headTiltZ: 0 },
  celebrate: { lShoulderZ: 2.6, lShoulderX: -0.15, lElbowX: -0.2, rShoulderZ: -2.6, rShoulderX: -0.15, rElbowX: -0.2, torsoLeanX: -0.08, headTiltZ: 0.06 },
};

function lerpPose(a: PoseAngles, b: PoseAngles, t: number): PoseAngles {
  return {
    lShoulderZ: lerp(a.lShoulderZ, b.lShoulderZ, t),
    lShoulderX: lerp(a.lShoulderX, b.lShoulderX, t),
    lElbowX: lerp(a.lElbowX, b.lElbowX, t),
    rShoulderZ: lerp(a.rShoulderZ, b.rShoulderZ, t),
    rShoulderX: lerp(a.rShoulderX, b.rShoulderX, t),
    rElbowX: lerp(a.rElbowX, b.rElbowX, t),
    torsoLeanX: lerp(a.torsoLeanX, b.torsoLeanX, t),
    headTiltZ: lerp(a.headTiltZ, b.headTiltZ, t),
  };
}

function createHazardStripeTexture(repX = 12, repY = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#18181b';
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x, 64);
    ctx.lineTo(x - 32, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPressureGaugeCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  draw: (pressure01: number) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const draw = (pressure01: number) => {
    ctx.clearRect(0, 0, 256, 256);
    // Dial face
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(128, 128, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Danger red arc
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 92, -0.35 * Math.PI, 0.22 * Math.PI);
    ctx.stroke();

    // Normal green/amber arc
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0.78 * Math.PI, 1.65 * Math.PI);
    ctx.stroke();

    // Tick marks
    ctx.strokeStyle = '#0f172a';
    for (let i = 0; i <= 12; i++) {
      const a = 0.78 * Math.PI + (i / 12) * 1.44 * Math.PI;
      const r0 = i % 3 === 0 ? 74 : 84;
      ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
      ctx.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 22px "Inter", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PSI ×100', 128, 188);

    // Moving red needle
    const p = clamp01(pressure01);
    const needleAngle = 0.78 * Math.PI + p * 1.44 * Math.PI;
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(needleAngle);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(84, 0);
    ctx.stroke();
    ctx.restore();

    // Center cap
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(128, 128, 14, 0, Math.PI * 2);
    ctx.fill();
    tex.needsUpdate = true;
  };

  draw(0.5);
  return { canvas, ctx, tex, draw };
}

function createFaceCanvasTexture(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
}

function drawFaceExpression(
  ctx: CanvasRenderingContext2D,
  expression: CharacterExpression,
  blinkAmount: number,
  talkOpen: number,
  gazeX: number,
  headStyle: CharacterSpec['headStyle'] = 'classic_white'
): void {
  // Warm paper-white comic face base (iconic Rick's Clips clean matte comic look!)
  ctx.fillStyle = '#fcfbf7';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle rosy comic cheek ovals
  const blushAlpha = expression === 'happy' ? 0.34 : expression === 'shocked' || expression === 'sweat_worry' ? 0.24 : 0.14;
  ctx.fillStyle = `rgba(248, 142, 128, ${blushAlpha})`;
  ctx.beginPath();
  ctx.ellipse(166, 294, 26, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(346, 294, 26, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Closer-set expressive comic oval eyes (fixes bug-eyed zombie look!)
  const eyePositions = [214, 298];
  const eyeY = 248;
  const rx = expression === 'shocked' || expression === 'sweat_worry' ? 25 : 22;
  const ry = expression === 'shocked' || expression === 'sweat_worry' ? 30 : 26;
  const eyeScaleY = Math.max(0.08, 1 - blinkAmount);

  if (expression === 'sleeping_zzz') {
    ctx.strokeStyle = '#12151e';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    for (const ex of eyePositions) {
      ctx.beginPath();
      ctx.arc(ex, eyeY - 2, 18, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  } else if (expression === 'happy') {
    // Iconic Rick's Clips joyful upward-curving comic happy eyes (^ ^)
    ctx.strokeStyle = '#12151e';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (const ex of eyePositions) {
      ctx.beginPath();
      ctx.arc(ex, eyeY + 8, 21, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    }
  } else {
    for (let ei = 0; ei < eyePositions.length; ei++) {
      const ex = eyePositions[ei];
      ctx.save();
      ctx.translate(ex, eyeY);
      ctx.scale(1, eyeScaleY);

      // Crisp white comic oval sclera + ink ring
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12151e';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Focused expressive pupil
      const pupilR = expression === 'shocked' || expression === 'sweat_worry' ? 6.5 : 8.5;
      const px = gazeX * 5.5;
      const py = expression === 'deadpan' || expression === 'smug' ? 4 : expression === 'shocked' ? -2 : 1;
      ctx.fillStyle = '#12151e';
      ctx.beginPath();
      ctx.arc(px, py, pupilR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny crisp catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px - 2.5, py - 3, 2.4, 0, Math.PI * 2);
      ctx.fill();

      // SIGNATURE RICK'S CLIPS HALF-LIDDED DEADPAN / SMUG UPPER EYELIDS!
      if (expression === 'deadpan' || expression === 'smug' || expression === 'focused') {
        const lidY = expression === 'deadpan' ? -4 : -6;
        const lidTilt = expression === 'focused' ? (ei === 0 ? 5 : -5) : expression === 'smug' ? (ei === 0 ? 3 : -3) : 0;
        ctx.fillStyle = '#fcfbf7';
        ctx.beginPath();
        ctx.rect(-rx - 5, -ry - 6, (rx + 5) * 2, ry + 6 + lidY + Math.abs(lidTilt));
        ctx.fill();

        // Re-clip & draw crisp bold eyelid stroke across the eye
        ctx.strokeStyle = '#12151e';
        ctx.lineWidth = 8.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-rx - 3, lidY - lidTilt);
        ctx.lineTo(rx + 3, lidY + lidTilt);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Glossy cyan anime/comic temple sweat drop for sweat_worry & worried (cleanly visible beside brow!)
  if (expression === 'sweat_worry' || expression === 'worried') {
    ctx.save();
    ctx.translate(336, 224);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#12151e';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.bezierCurveTo(16, 2, 18, 20, 0, 24);
    ctx.bezierCurveTo(-18, 20, -16, 2, 0, -26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(-4, 4, 3.5, 7, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Bold expressive comic eyebrows
  ctx.strokeStyle = '#12151e';
  ctx.lineWidth = 9.5;
  ctx.lineCap = 'round';
  const browY = 204;
  if (expression === 'deadpan' || expression === 'sleeping_zzz') {
    ctx.beginPath();
    ctx.moveTo(186, browY + 8); ctx.lineTo(238, browY + 8);
    ctx.moveTo(274, browY + 8); ctx.lineTo(326, browY + 8);
    ctx.stroke();
  } else if (expression === 'curious') {
    ctx.beginPath();
    ctx.moveTo(186, browY + 8); ctx.lineTo(236, browY + 4);
    ctx.moveTo(274, browY - 8); ctx.quadraticCurveTo(300, browY - 22, 326, browY - 4);
    ctx.stroke();
  } else if (expression === 'shocked') {
    ctx.beginPath();
    ctx.moveTo(186, browY - 10); ctx.quadraticCurveTo(214, browY - 28, 238, browY - 10);
    ctx.moveTo(274, browY - 10); ctx.quadraticCurveTo(298, browY - 28, 326, browY - 10);
    ctx.stroke();
  } else if (expression === 'worried' || expression === 'sweat_worry') {
    ctx.beginPath();
    ctx.moveTo(182, browY + 12); ctx.lineTo(238, browY - 8);
    ctx.moveTo(274, browY - 8); ctx.lineTo(330, browY + 12);
    ctx.stroke();
  } else if (expression === 'focused' || expression === 'grit_teeth') {
    ctx.beginPath();
    ctx.moveTo(186, browY - 6); ctx.lineTo(240, browY + 14);
    ctx.moveTo(272, browY + 14); ctx.lineTo(326, browY - 6);
    ctx.stroke();
  } else if (expression === 'smug') {
    ctx.beginPath();
    ctx.moveTo(186, browY + 6); ctx.lineTo(238, browY + 2);
    ctx.moveTo(274, browY - 6); ctx.quadraticCurveTo(300, browY - 18, 326, browY - 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(188, browY - 2); ctx.quadraticCurveTo(214, browY - 16, 238, browY - 2);
    ctx.moveTo(274, browY - 2); ctx.quadraticCurveTo(298, browY - 16, 324, browY - 2);
    ctx.stroke();
  }

  // Signature Engineer Mustache for hard_hat (like Rick's Clips Sheriff / Chief characters!)
  const hasMustache = headStyle === 'hard_hat';
  if (hasMustache) {
    const mLift = expression === 'happy' || expression === 'smug' ? -5 : 2;
    ctx.fillStyle = '#27272a';
    ctx.strokeStyle = '#12151e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(256, 294);
    ctx.bezierCurveTo(234, 282, 206, 292, 198, 308 + mLift);
    ctx.bezierCurveTo(216, 314 + mLift, 240, 310, 256, 304);
    ctx.bezierCurveTo(272, 310, 296, 314 + mLift, 314, 308 + mLift);
    ctx.bezierCurveTo(306, 292, 278, 282, 256, 294);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Hand-Inked Comic Mouths (preserves expression identity instead of generic black O-holes!)
  ctx.fillStyle = '#141923';
  ctx.strokeStyle = '#141923';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  const my = hasMustache ? 326 : 316;

  if (expression === 'grit_teeth') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(212, my - 15, 88, 32, 12);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(214, my + 1); ctx.lineTo(298, my + 1);
    for (const tx of [232, 250, 268, 286]) {
      ctx.moveTo(tx, my - 13); ctx.lineTo(tx, my + 15);
    }
    ctx.stroke();
  } else if (expression === 'shocked') {
    // Expressive open comic gasp with maroon interior, top teeth & cute tongue!
    ctx.fillStyle = '#5c1926';
    ctx.beginPath();
    ctx.ellipse(256, my + 6, 24, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cute pink tongue at bottom
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.ellipse(256, my + 24, 15, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    // Crisp white top teeth bar
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(238, my - 16, 36, 10);
    // Bold comic mouth outline
    ctx.strokeStyle = '#12151e';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.ellipse(256, my + 6, 24, 30, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (expression === 'happy') {
    // Joyful D-shaped comic grin!
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.moveTo(218, my - 6);
    ctx.lineTo(294, my - 6);
    ctx.quadraticCurveTo(294, my + 28, 256, my + 28);
    ctx.quadraticCurveTo(218, my + 28, 218, my - 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(222, my - 5, 68, 9);
    ctx.strokeStyle = '#12151e';
    ctx.lineWidth = 7;
    ctx.stroke();
  } else if (expression === 'smug') {
    // Cheeky lopsided upward smirk!
    ctx.beginPath();
    ctx.moveTo(224, my + 2);
    ctx.quadraticCurveTo(264, my + 18, 294, my - 12);
    ctx.stroke();
  } else if (expression === 'worried' || expression === 'sweat_worry') {
    // Trembling comic wavy frown
    ctx.beginPath();
    ctx.moveTo(222, my + 12);
    ctx.bezierCurveTo(238, my - 6, 274, my - 6, 290, my + 12);
    ctx.stroke();
  } else if (expression === 'sleeping_zzz') {
    ctx.beginPath();
    ctx.arc(256, my + 4, 10, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Iconic Rick's Clips deadpan short straight line (subtle mouth lift if talking)
    const openH = talkOpen > 0.55 ? 7 : 0;
    if (openH > 0) {
      ctx.fillStyle = '#141923';
      ctx.beginPath();
      ctx.ellipse(256, my + 2, 16, openH, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(228, my + 2);
      ctx.lineTo(284, my + 2);
      ctx.stroke();
    }
  }
}

interface CurvedArm {
  side: -1 | 1;
  geo: THREE.BufferGeometry;
  tubularSegments: number;
  radialSegments: number;
  handGroup: THREE.Group;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
}

interface CharacterRig {
  spec: CharacterSpec;
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: CurvedArm;
  rightArm: CurvedArm;
  lLeg: THREE.Group;
  rLeg: THREE.Group;
  face: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture };
}

function makeMaterial(color: string, style: PropSpec['material'] = 'matte_clay'): THREE.Material {
  switch (style) {
    case 'brushed_metal':
      return new THREE.MeshStandardMaterial({ color, metalness: 0.72, roughness: 0.28 });
    case 'glass_cutaway':
      return new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.34, roughness: 0.12, metalness: 0.1, depthWrite: false });
    case 'emissive_accent':
      return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.65, roughness: 0.3 });
    case 'warm_wood':
      return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05 });
    case 'matte_clay':
    default:
      return new THREE.MeshStandardMaterial({ color, roughness: 0.52, metalness: 0.08 });
  }
}

function addOutlineMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  outlineMat: THREE.ShaderMaterial | null,
  fallbackThickness = 1.045
): THREE.Mesh {
  if (outlineMat) {
    const m = new THREE.Mesh(geo, outlineMat);
    m.frustumCulled = false;
    parent.add(m);
    return m;
  }
  const mat = new THREE.MeshBasicMaterial({ color: 0x10141e, side: THREE.BackSide });
  const m = new THREE.Mesh(geo, mat);
  m.scale.setScalar(fallbackThickness);
  parent.add(m);
  return m;
}

// Scratch objects for zero-GC in-place curved Bezier arm updates
const _armUp = new THREE.Vector3(0, 1, 0);
const _armDown = new THREE.Vector3(0, -1, 0);
const _armAxisZ = new THREE.Vector3(0, 0, 1);
const _armAxisX = new THREE.Vector3(1, 0, 0);
const _armEulerUpper = new THREE.Euler();
const _armEulerFore = new THREE.Euler();
const _armVecUpper = new THREE.Vector3();
const _armVecFore = new THREE.Vector3();
const _armPt = new THREE.Vector3();
const _armTan = new THREE.Vector3();
const _armPrevTan = new THREE.Vector3();
const _armN = new THREE.Vector3();
const _armB = new THREE.Vector3();
const _armQ = new THREE.Quaternion();
const _armCurve = new THREE.QuadraticBezierCurve3();

function createCurvedArmGeometry(tubularSegments = 14, radialSegments = 10): THREE.BufferGeometry {
  const ringCount = tubularSegments + 1;
  const vertCount = ringCount * radialSegments;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let i = 0; i < tubularSegments; i++) {
    const rowA = i * radialSegments;
    const rowB = (i + 1) * radialSegments;
    for (let j = 0; j < radialSegments; j++) {
      const jNext = (j + 1) % radialSegments;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + jNext;
      const d = rowA + jNext;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.45, 0), 1.8);
  return geo;
}

function updateCurvedArm(
  arm: CurvedArm,
  shoulderX: number,
  shoulderZ: number,
  elbowX: number
): void {
  const side = arm.side;
  // Shoulder anchor tucked cleanly into the short Rick's-Clips bell-tunic torso!
  arm.p0.set(side * 0.20, 0.36, 0);

  // Negate Z so positive lShoulderZ / negative rShoulderZ flare arms OUTWARD naturally
  const sz = -shoulderZ;
  _armEulerUpper.set(shoulderX, 0, sz, 'XYZ');
  _armVecUpper.set(0, -0.25, 0).applyEuler(_armEulerUpper);
  arm.p1.copy(arm.p0).add(_armVecUpper);

  // Subtle inward tuck on hands-on-hips poses so hands land organically near hem
  let foreZ = sz;
  if (Math.abs(shoulderZ) > 0.65 && Math.abs(shoulderZ) < 1.05 && elbowX < -0.85) {
    foreZ = sz - side * 1.15;
  }
  _armEulerFore.set(shoulderX + elbowX, 0, foreZ, 'XYZ');
  _armVecFore.set(0, -0.24, 0).applyEuler(_armEulerFore);
  arm.p2.copy(arm.p1).add(_armVecFore);

  _armCurve.v0.copy(arm.p0);
  _armCurve.v1.copy(arm.p1);
  _armCurve.v2.copy(arm.p2);

  const posAttr = arm.geo.attributes.position as THREE.BufferAttribute;
  const normAttr = arm.geo.attributes.normal as THREE.BufferAttribute;
  const posArr = posAttr.array as Float32Array;
  const normArr = normAttr.array as Float32Array;

  const tSegs = arm.tubularSegments;
  const rSegs = arm.radialSegments;

  // Initialize parallel-transport frame at t = 0
  _armCurve.getTangent(0, _armPrevTan).normalize();
  if (Math.abs(_armPrevTan.z) < 0.92) {
    _armN.crossVectors(_armPrevTan, _armAxisZ).normalize();
  } else {
    _armN.crossVectors(_armPrevTan, _armAxisX).normalize();
  }
  _armB.crossVectors(_armPrevTan, _armN).normalize();

  for (let i = 0; i <= tSegs; i++) {
    const u = i / tSegs;
    _armCurve.getPoint(u, _armPt);
    _armCurve.getTangent(u, _armTan).normalize();

    if (i > 0) {
      _armQ.setFromUnitVectors(_armPrevTan, _armTan);
      _armN.applyQuaternion(_armQ);
      _armN.addScaledVector(_armTan, -_armN.dot(_armTan)).normalize();
      _armB.crossVectors(_armTan, _armN).normalize();
      _armPrevTan.copy(_armTan);
    }

    // Slender Rick's-Clips ink-wire noodle arms (half the thickness of old chunky sausages!)
    const radius = lerp(0.025, 0.020, u);
    const baseIdx = i * rSegs;
    for (let j = 0; j < rSegs; j++) {
      const theta = (j / rSegs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const nx = cosT * _armN.x + sinT * _armB.x;
      const ny = cosT * _armN.y + sinT * _armB.y;
      const nz = cosT * _armN.z + sinT * _armB.z;

      const idx3 = (baseIdx + j) * 3;
      normArr[idx3] = nx;
      normArr[idx3 + 1] = ny;
      normArr[idx3 + 2] = nz;

      posArr[idx3] = _armPt.x + nx * radius;
      posArr[idx3 + 1] = _armPt.y + ny * radius;
      posArr[idx3 + 2] = _armPt.z + nz * radius;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;

  arm.handGroup.position.copy(arm.p2);
  arm.handGroup.quaternion.setFromUnitVectors(_armDown, _armTan);
}

function buildCharacterRig(
  spec: CharacterSpec,
  toonGradient: THREE.DataTexture | null,
  contactShadowTex: THREE.CanvasTexture | null,
  outlineMat: THREE.ShaderMaterial | null
): CharacterRig {
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  // Soft radial ambient-occlusion contact shadow on ground
  const shadowGeo = new THREE.PlaneGeometry(0.86, 0.86);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex ?? undefined,
    color: contactShadowTex ? 0xffffff : 0x090d14,
    transparent: true,
    opacity: contactShadowTex ? 0.72 : 0.34,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  // Iconic Rick's-Clips taller nimble stick-figure stance (hips higher, torso shorter, head BIG!)
  const hips = new THREE.Group();
  hips.position.y = 0.58;
  root.add(hips);

  const toonMat = (color: string, emitIntensity = 0.06) =>
    new THREE.MeshToonMaterial({
      color,
      emissive: color,
      emissiveIntensity: emitIntensity,
      gradientMap: toonGradient,
    });

  const limbMat = toonMat('#141821', 0.02);
  const outfitTex = createOutfitTexture(spec.headStyle, spec.outfitColor, spec.accentColor);
  const outfitMat = new THREE.MeshToonMaterial({
    map: outfitTex,
    emissive: '#ffffff',
    emissiveMap: outfitTex,
    emissiveIntensity: 0.14,
    gradientMap: toonGradient,
  });
  const accentMat = toonMat(spec.accentColor, 0.05);

  // Ultra-slender Rick's-Clips ink-stick legs + sleek comic shoes!
  const legGeo = new THREE.CylinderGeometry(0.024, 0.022, 0.52, 10);
  const shoeGeo = new THREE.CapsuleGeometry(0.036, 0.075, 6, 10);
  const shoeMat = toonMat('#171c26', 0.02);
  const soleMat = toonMat('#e2e8f0', 0.05);

  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.115, 0, 0);
    const legMesh = new THREE.Mesh(legGeo, limbMat);
    legMesh.position.y = -0.27;
    legMesh.castShadow = true;
    const foot = new THREE.Mesh(shoeGeo, shoeMat);
    foot.rotation.x = Math.PI / 2;
    foot.rotation.z = -side * 0.14;
    foot.position.set(side * 0.01, -0.545, 0.042);
    addOutlineMesh(foot, shoeGeo, outlineMat);
    // Crisp sneaker sole rim for Tourist
    if (spec.headStyle === 'tourist_cap') {
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.014, 0.135), soleMat);
      sole.position.set(side * 0.01, -0.57, 0.042);
      leg.add(sole);
    }
    leg.add(legMesh, foot);
    hips.add(leg);
    return leg;
  };
  const lLeg = makeLeg(-1);
  const rLeg = makeLeg(1);

  // Iconic Rick's-Clips SHORT BELL-TAPERED SHIRT/JACKET TORSO with FLAT HORIZONTAL HEM!
  const torso = new THREE.Group();
  hips.add(torso);
  const bellPts = [
    new THREE.Vector2(0.001, 0.00),
    new THREE.Vector2(0.258, 0.00),
    new THREE.Vector2(0.268, 0.035),
    new THREE.Vector2(0.256, 0.14),
    new THREE.Vector2(0.236, 0.28),
    new THREE.Vector2(0.205, 0.39),
    new THREE.Vector2(0.155, 0.45),
    new THREE.Vector2(0.095, 0.48),
    new THREE.Vector2(0.001, 0.485),
  ];
  const bodyGeo = new THREE.LatheGeometry(bellPts, 28);
  const bodyMesh = new THREE.Mesh(bodyGeo, outfitMat);
  bodyMesh.position.y = 0.0;
  // LatheGeometry starts u=0 at +Z; rotate PI so u=0.5 (collar, zipper, tie, badge!) faces DEAD-CENTER +Z!
  bodyMesh.rotation.y = Math.PI;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  torso.add(bodyMesh);
  addOutlineMesh(bodyMesh, bodyGeo, outlineMat);

  // Clean flat comic hem border ring along bottom of shirt/jacket
  const hemGeo = new THREE.TorusGeometry(0.264, 0.014, 8, 28);
  const hem = new THREE.Mesh(hemGeo, limbMat);
  hem.rotation.x = Math.PI / 2;
  hem.position.y = 0.016;
  torso.add(hem);

  // Slender bendy stick-wire noodle arms + compact sleek comic hands!
  const handBallGeo = new THREE.SphereGeometry(0.036, 12, 12);

  const makeCurvedArm = (side: -1 | 1): CurvedArm => {
    const geo = createCurvedArmGeometry(14, 8);
    const armMesh = new THREE.Mesh(geo, limbMat);
    armMesh.castShadow = true;
    armMesh.frustumCulled = false;
    torso.add(armMesh);

    const handGroup = new THREE.Group();
    const handDot = new THREE.Mesh(handBallGeo, limbMat);
    handDot.position.y = -0.01;
    handGroup.add(handDot);
    torso.add(handGroup);

    const arm: CurvedArm = {
      side,
      geo,
      tubularSegments: 14,
      radialSegments: 8,
      handGroup,
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      p2: new THREE.Vector3(),
    };
    const startP = POSES[spec.startPose] || POSES.neutral;
    if (side === -1) {
      updateCurvedArm(arm, startP.lShoulderX, startP.lShoulderZ, startP.lElbowX);
    } else {
      updateCurvedArm(arm, startP.rShoulderX, startP.rShoulderZ, startP.rElbowX);
    }
    return arm;
  };

  const leftArm = makeCurvedArm(-1);
  const rightArm = makeCurvedArm(1);

  // CREATIVE HELD INTERACTIVE PROPS IN HANDS (Rick's Clips signature storytelling touch!)
  if (spec.headStyle === 'hard_hat') {
    if (spec.expression === 'deadpan') {
      // Engineer calmly holding a steaming ceramic coffee mug during a 210 km/h typhoon!
      const mug = new THREE.Group();
      const mugMat = toonMat('#f8fafc', 0.14);
      const mugBodyGeo = new THREE.CylinderGeometry(0.068, 0.058, 0.13, 16);
      const mugBody = new THREE.Mesh(mugBodyGeo, mugMat);
      addOutlineMesh(mugBody, mugBodyGeo, outlineMat);
      const coffeeTop = new THREE.Mesh(new THREE.CircleGeometry(0.06, 14), toonMat('#3b1f0e', 0.05));
      coffeeTop.rotation.x = -Math.PI / 2;
      coffeeTop.position.y = 0.066;
      const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 8, 14, Math.PI), mugMat);
      mugHandle.position.set(0.064, 0, 0);
      mugHandle.rotation.z = -Math.PI / 2;
      mug.add(mugBody, coffeeTop, mugHandle);
      mug.position.set(0.05, -0.02, 0.04);
      mug.rotation.set(0.15, 0, 0.55);
      rightArm.handGroup.add(mug);
    } else {
      // Sleek engineering blueprint clipboard in left hand!
      const boardGroup = new THREE.Group();
      const boardGeo = new THREE.BoxGeometry(0.22, 0.28, 0.018);
      const board = new THREE.Mesh(boardGeo, toonMat('#92400e', 0.06));
      addOutlineMesh(board, boardGeo, outlineMat);
      const paper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.23, 0.008), toonMat('#e0f2fe', 0.18));
      paper.position.set(0, -0.01, 0.012);
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.032, 0.022), toonMat('#cbd5e1', 0.1));
      clip.position.set(0, 0.12, 0.014);
      boardGroup.add(board, paper, clip);
      boardGroup.position.set(-0.04, -0.04, 0.06);
      boardGroup.rotation.set(0.5, 0.25, 0.15);
      leftArm.handGroup.add(boardGroup);
    }
  } else if (spec.headStyle === 'tourist_cap' && spec.endPose === 'celebrate') {
    // Tourist holding up glowing smartphone taking a photo of the 660-ton golden sphere!
    const phoneGroup = new THREE.Group();
    const phoneGeo = new THREE.BoxGeometry(0.11, 0.20, 0.016);
    const phone = new THREE.Mesh(phoneGeo, toonMat('#0f172a', 0.05));
    addOutlineMesh(phone, phoneGeo, outlineMat);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.095, 0.175),
      new THREE.MeshBasicMaterial({ color: '#fde68a' })
    );
    screen.position.z = 0.009;
    phoneGroup.add(phone, screen);
    phoneGroup.position.set(0.02, -0.06, 0.04);
    phoneGroup.rotation.set(-0.3, -0.2, 0.1);
    rightArm.handGroup.add(phoneGroup);
  }

  // BIG EXPRESSIVE RICK'S CLIPS CHUBBY-ROUND COMIC HEAD (44% of total body height!)
  const head = new THREE.Group();
  head.position.set(0, 0.78, 0);
  torso.add(head);

  const face = createFaceCanvasTexture();
  drawFaceExpression(face.ctx, spec.expression, 0, 0, 0, spec.headStyle);
  face.tex.needsUpdate = true;

  const headGeo = new THREE.SphereGeometry(0.365, 32, 24);
  const headMat = new THREE.MeshToonMaterial({
    map: face.tex,
    emissive: '#fffdf8',
    emissiveMap: face.tex,
    emissiveIntensity: 0.22,
    gradientMap: toonGradient,
  });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.scale.set(1.10, 0.96, 0.76);
  headMesh.castShadow = true;
  head.add(headMesh);
  addOutlineMesh(headMesh, headGeo, outlineMat);

  // Headwear + Stylized 3D Hair Tufts + Creative Accessories (all with crisp outlines!)
  if (spec.headStyle === 'hard_hat') {
    const hatYellow = toonMat('#facc15', 0.10);
    const darkStrap = toonMat('#18181b', 0.02);
    const hairMat = toonMat('#3f3f46', 0.04);

    // Sleek sculpted charcoal sideburns hugging temples cleanly under hard hat (no earmuff balls!)
    for (const sx of [-1, 1]) {
      const tuftGeo = new THREE.SphereGeometry(0.085, 12, 10);
      const tuft = new THREE.Mesh(tuftGeo, hairMat);
      tuft.scale.set(0.38, 1.05, 0.95);
      tuft.position.set(sx * 0.365, 0.11, -0.03);
      addOutlineMesh(tuft, tuftGeo, outlineMat);
      head.add(tuft);
    }

    const domeGeo = new THREE.SphereGeometry(0.39, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.44);
    const dome = new THREE.Mesh(domeGeo, hatYellow);
    dome.position.set(0, 0.14, -0.01);
    dome.scale.set(1.10, 0.96, 0.84);
    dome.castShadow = true;
    addOutlineMesh(dome, domeGeo, outlineMat);

    // Center raised structural safety ridge
    const ribGeo = new THREE.BoxGeometry(0.11, 0.085, 0.52);
    const rib = new THREE.Mesh(ribGeo, hatYellow);
    rib.position.set(0, 0.49, 0.0);
    addOutlineMesh(rib, ribGeo, outlineMat);

    // Sleek full-perimeter safety brim sitting cleanly above eyebrows
    const brimGeo = new THREE.CylinderGeometry(0.41, 0.44, 0.032, 24);
    const brim = new THREE.Mesh(brimGeo, hatYellow);
    brim.position.set(0, 0.21, 0.04);
    brim.scale.set(1.06, 1.0, 0.98);
    brim.rotation.x = 0.04;
    addOutlineMesh(brim, brimGeo, outlineMat);

    // Dark headlamp strap + GLOWING LED ENGINEER HEADLAMP on front brow!
    const bandGeo = new THREE.TorusGeometry(0.375, 0.02, 8, 24);
    const band = new THREE.Mesh(bandGeo, darkStrap);
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.08, 0.84, 1);
    band.position.set(0, 0.25, -0.01);

    const lampHousingGeo = new THREE.BoxGeometry(0.13, 0.08, 0.07);
    const lampHousing = new THREE.Mesh(lampHousingGeo, darkStrap);
    lampHousing.position.set(0, 0.30, 0.31);
    addOutlineMesh(lampHousing, lampHousingGeo, outlineMat);

    const lampLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 14),
      new THREE.MeshBasicMaterial({ color: '#fef9c3' })
    );
    lampLens.position.set(0, 0.30, 0.348);

    head.add(dome, rib, brim, band, lampHousing, lampLens);
  } else if (spec.headStyle === 'tourist_cap') {
    const capColor = spec.accentColor || '#f97316';
    const capMat = toonMat(capColor, 0.08);
    const hairMat = toonMat('#5c3824', 0.05);
    const darkCamMat = toonMat('#1f2937', 0.04);
    const lensMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.85, roughness: 0.15 });

    // Sleek messy chestnut-brown bangs hugging forehead & neat sideburns under cap (no round buns!)
    for (const [bx, by, bz, rz, sx, sy, sz] of [
      [-0.18, 0.17, 0.21, 0.28, 1.2, 0.52, 0.65],
      [-0.02, 0.19, 0.24, -0.18, 1.3, 0.48, 0.62],
      [0.16, 0.17, 0.21, -0.32, 1.1, 0.50, 0.65],
      [-0.36, 0.11, -0.03, 0.1, 0.38, 0.92, 0.85],
      [0.36, 0.11, -0.03, -0.1, 0.38, 0.92, 0.85],
    ]) {
      const tuftGeo = new THREE.SphereGeometry(0.088, 12, 10);
      const tuft = new THREE.Mesh(tuftGeo, hairMat);
      tuft.scale.set(sx, sy, sz);
      tuft.position.set(bx, by, bz);
      tuft.rotation.z = rz;
      addOutlineMesh(tuft, tuftGeo, outlineMat);
      head.add(tuft);
    }

    // Stylish tilted baseball cap crown
    const capGroup = new THREE.Group();
    capGroup.rotation.z = -0.07;
    const crownGeo = new THREE.SphereGeometry(0.38, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.44);
    const crown = new THREE.Mesh(crownGeo, capMat);
    crown.position.set(0, 0.14, -0.01);
    crown.scale.set(1.08, 0.94, 0.82);
    crown.castShadow = true;
    addOutlineMesh(crown, crownGeo, outlineMat);

    const btnGeo = new THREE.SphereGeometry(0.04, 10, 10);
    const btn = new THREE.Mesh(btnGeo, toonMat('#f8fafc', 0.1));
    btn.position.set(0, 0.48, -0.01);
    addOutlineMesh(btn, btnGeo, outlineMat);

    // Crisp forward visor bill
    const brimGeo = new THREE.BoxGeometry(0.44, 0.032, 0.30);
    const brim = new THREE.Mesh(brimGeo, capMat);
    brim.position.set(0, 0.21, 0.23);
    brim.rotation.x = 0.08;
    addOutlineMesh(brim, brimGeo, outlineMat);

    // Cool dark sunglasses resting pushed-up on cap brow (Rick's Clips 07 #17 vibe!)
    const shadesFrame = toonMat('#111827', 0.02);
    const shadesLens = new THREE.MeshBasicMaterial({ color: '#0ea5e9' });
    for (const sx of [-0.11, 0.11]) {
      const rimGeo = new THREE.BoxGeometry(0.15, 0.078, 0.026);
      const rim = new THREE.Mesh(rimGeo, shadesFrame);
      rim.position.set(sx, 0.29, 0.30);
      const gls = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.052), shadesLens);
      gls.position.set(sx, 0.29, 0.315);
      capGroup.add(rim, gls);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.024), shadesFrame);
    bridge.position.set(0, 0.30, 0.30);
    capGroup.add(crown, btn, brim, bridge);
    head.add(capGroup);

    // Cute mini DSLR camera resting on bell-tunic chest!
    const camGroup = new THREE.Group();
    const camBodyGeo = new THREE.BoxGeometry(0.16, 0.11, 0.08);
    const camBody = new THREE.Mesh(camBodyGeo, darkCamMat);
    camBody.position.set(0.02, 0.25, 0.245);
    camBody.rotation.z = -0.08;
    addOutlineMesh(camBody, camBodyGeo, outlineMat);

    const lensBarrelGeo = new THREE.CylinderGeometry(0.040, 0.044, 0.065, 16);
    const lensBarrel = new THREE.Mesh(lensBarrelGeo, darkCamMat);
    lensBarrel.rotation.x = Math.PI / 2;
    lensBarrel.position.set(0.02, 0.25, 0.295);
    addOutlineMesh(lensBarrel, lensBarrelGeo, outlineMat);

    const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.032, 14), lensMat);
    lensGlass.position.set(0.02, 0.25, 0.33);

    camGroup.add(camBody, lensBarrel, lensGlass);
    torso.add(camGroup);
  } else if (spec.headStyle === 'helmet_astro') {
    const helmetGeo = new THREE.SphereGeometry(0.41, 24, 20);
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: '#c4e3ff', transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.15 });
    const helmet = new THREE.Mesh(helmetGeo, helmetMat);
    const collarGeo = new THREE.TorusGeometry(0.28, 0.045, 10, 24);
    const collar = new THREE.Mesh(collarGeo, accentMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.26;
    addOutlineMesh(collar, collarGeo, outlineMat);
    head.add(helmet, collar);
  } else if (spec.headStyle === 'hat_explorer') {
    const brimGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.035, 24);
    const brim = new THREE.Mesh(brimGeo, accentMat);
    brim.position.y = 0.24;
    addOutlineMesh(brim, brimGeo, outlineMat);
    const crownGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.22, 20);
    const crown = new THREE.Mesh(crownGeo, accentMat);
    crown.position.y = 0.35;
    addOutlineMesh(crown, crownGeo, outlineMat);
    head.add(brim, crown);
  } else if (spec.headStyle === 'visor') {
    const bandGeo = new THREE.TorusGeometry(0.32, 0.03, 8, 24);
    const band = new THREE.Mesh(bandGeo, accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.14;
    addOutlineMesh(band, bandGeo, outlineMat);
    const peakGeo = new THREE.BoxGeometry(0.38, 0.03, 0.24);
    const peak = new THREE.Mesh(peakGeo, accentMat);
    peak.position.set(0, 0.14, 0.28);
    addOutlineMesh(peak, peakGeo, outlineMat);
    head.add(band, peak);
  } else if (spec.headStyle === 'lab_coat') {
    const glassesMat = toonMat('#1b2230');
    const gGeo = new THREE.TorusGeometry(0.095, 0.015, 8, 20);
    const gL = new THREE.Mesh(gGeo, glassesMat);
    gL.position.set(-0.11, 0.03, 0.28);
    const gR = new THREE.Mesh(gGeo, glassesMat);
    gR.position.set(0.11, 0.03, 0.28);
    head.add(gL, gR);
  } else if (spec.headStyle === 'emperor_crown') {
    const darkMat = toonMat('#18181b');
    const goldMat = toonMat('#f59e0b');
    const baseCapGeo = new THREE.CylinderGeometry(0.26, 0.31, 0.16, 20);
    const baseCap = new THREE.Mesh(baseCapGeo, darkMat);
    baseCap.position.y = 0.27;
    addOutlineMesh(baseCap, baseCapGeo, outlineMat);
    const boardGeo = new THREE.BoxGeometry(0.68, 0.045, 0.48);
    const board = new THREE.Mesh(boardGeo, darkMat);
    board.position.y = 0.37;
    addOutlineMesh(board, boardGeo, outlineMat);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.5), goldMat);
    trim.position.y = 0.39;
    head.add(baseCap, board, trim);
    for (const bx of [-0.22, -0.11, 0, 0.11, 0.22]) {
      const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), goldMat);
      bead.position.set(bx, 0.27, 0.22);
      head.add(bead);
    }
  } else if (spec.headStyle === 'scholar_bun') {
    const hairMat = toonMat('#1e1b24');
    const goldMat = toonMat('#fbbf24');
    const capGeo = new THREE.SphereGeometry(0.345, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.44);
    const cap = new THREE.Mesh(capGeo, hairMat);
    cap.position.y = 0.02;
    cap.scale.set(1.05, 0.96, 0.82);
    addOutlineMesh(cap, capGeo, outlineMat);
    const bunGeo = new THREE.SphereGeometry(0.11, 14, 14);
    const bun = new THREE.Mesh(bunGeo, hairMat);
    bun.position.set(0, 0.39, -0.02);
    addOutlineMesh(bun, bunGeo, outlineMat);
    const pinGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8);
    const pin = new THREE.Mesh(pinGeo, goldMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, 0.39, -0.02);
    addOutlineMesh(pin, pinGeo, outlineMat);
    head.add(cap, bun, pin);
  } else if (spec.headStyle === 'guard_helmet') {
    const bronzeMat = toonMat('#52525b');
    const redMat = toonMat('#dc2626');
    const domeGeo = new THREE.ConeGeometry(0.41, 0.28, 22);
    const dome = new THREE.Mesh(domeGeo, bronzeMat);
    dome.position.y = 0.32;
    addOutlineMesh(dome, domeGeo, outlineMat);
    const plumeGeo = new THREE.SphereGeometry(0.07, 12, 12);
    const plume = new THREE.Mesh(plumeGeo, redMat);
    plume.position.y = 0.48;
    addOutlineMesh(plume, plumeGeo, outlineMat);
    head.add(dome, plume);
  }

  root.position.set(spec.position.x, spec.position.y, spec.position.z);
  root.rotation.y = spec.rotationY;

  return {
    spec,
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    lLeg,
    rLeg,
    face,
  };
}

interface AnimatedProp {
  spec: PropSpec;
  group: THREE.Group;
  update: (tSec: number, progress: number) => void;
}

/**
 * Generates museum-grade procedural 3D hero props (Taipei 101 tuned mass damper,
 * wind-flexing bamboo-pagoda skyscraper, sloshing macro coffee mug, hydraulic damper pit,
 * live architectural telemetry monitor, clothoid loop, gears, cutaway engine, seismograph, etc.).
 */
function buildProceduralProp(
  spec: PropSpec,
  outlineMat: THREE.ShaderMaterial | null,
  studioEnvMap: THREE.Texture | null = null
): AnimatedProp {
  const group = new THREE.Group();
  group.position.set(spec.position.x, spec.position.y, spec.position.z);
  group.rotation.set(spec.rotation.x, spec.rotation.y, spec.rotation.z);
  group.scale.setScalar(spec.scale);

  const mainMat = makeMaterial(spec.color, spec.material);
  const accentMat = makeMaterial(spec.accentColor, 'emissive_accent');
  const metalMat = makeMaterial('#8b9bb4', 'brushed_metal');
  const darkMetalMat = makeMaterial('#273142', 'brushed_metal');

  let customUpdater: ((tSec: number, progress: number) => void) | null = null;

  if (spec.kind === 'tuned_mass_damper') {
    // Taipei 101's 660-Ton 41-Plate Golden Sphere + 8 Taut Suspension Cables + 8 Hydraulic Pistons
    const goldPBR = getProceduralPBR('laminated_gold_steel', '#d99b1e', '#fef08a', 2, 1);
    const goldSphereMat = new THREE.MeshStandardMaterial({
      map: goldPBR.map,
      bumpMap: goldPBR.bumpMap,
      roughnessMap: goldPBR.roughnessMap,
      envMap: studioEnvMap,
      envMapIntensity: 0.95,
      metalness: 0.78,
      roughness: 0.28,
      bumpScale: 0.045,
    });
    const steelPBR = getProceduralPBR('brushed_steel_truss', '#2a3444', '#64748b', 2, 2);
    const darkCradleMat = new THREE.MeshStandardMaterial({
      map: steelPBR.map,
      bumpMap: steelPBR.bumpMap,
      envMap: studioEnvMap,
      envMapIntensity: 0.75,
      metalness: 0.75,
      roughness: 0.34,
      bumpScale: 0.03,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', envMap: studioEnvMap, envMapIntensity: 1.0, metalness: 0.94, roughness: 0.12 });
    const cableMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', envMap: studioEnvMap, envMapIntensity: 0.85, metalness: 0.82, roughness: 0.32 });
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: '#b47b12', envMap: studioEnvMap, envMapIntensity: 0.9, metalness: 0.84, roughness: 0.26 });

    const cableLength = 4.2;
    const ceilingY = 4.2;

    // Ceiling suspension anchor ring
    const ceilRing = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.09, 12, 28), darkCradleMat);
    ceilRing.rotation.x = Math.PI / 2;
    ceilRing.position.y = ceilingY;
    group.add(ceilRing);

    // Swinging sphere assembly (centered at local y = 0)
    const sphereGroup = new THREE.Group();
    group.add(sphereGroup);

    const sphereGeo = new THREE.SphereGeometry(1.18, 40, 32);
    const sphereMesh = new THREE.Mesh(sphereGeo, goldSphereMat);
    sphereMesh.castShadow = true;
    sphereMesh.receiveShadow = true;
    sphereGroup.add(sphereMesh);
    addOutlineMesh(sphereMesh, sphereGeo, outlineMat);

    // Equatorial weld collar ring + 4 vertical bolted splice straps
    const eqCollar = new THREE.Mesh(new THREE.TorusGeometry(1.188, 0.032, 10, 44), goldTrimMat);
    eqCollar.rotation.x = Math.PI / 2;
    sphereGroup.add(eqCollar);

    for (let s = 0; s < 4; s++) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(1.186, 0.02, 8, 36), goldTrimMat);
      strap.rotation.y = (s / 4) * Math.PI;
      sphereGroup.add(strap);
    }

    // InstancedMesh rivets along equatorial weld collar & vertical splice straps
    const rivetGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.025, 8);
    const rivetCount = 32 + 16;
    const rivets = new THREE.InstancedMesh(rivetGeo, chromeMat, rivetCount);
    const dummy = new THREE.Object3D();
    let rIdx = 0;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 1.21, 0, Math.sin(a) * 1.21);
      dummy.rotation.set(0, -a, Math.PI / 2);
      dummy.updateMatrix();
      rivets.setMatrixAt(rIdx++, dummy.matrix);
    }
    for (let s = 0; s < 4; s++) {
      const sy = (s / 4) * Math.PI;
      for (const lat of [-0.62, -0.32, 0.32, 0.62]) {
        const rr = Math.cos(lat) * 1.205;
        const yy = Math.sin(lat) * 1.205;
        dummy.position.set(Math.cos(sy) * rr, yy, Math.sin(sy) * rr);
        dummy.rotation.set(0, -sy, Math.PI / 2 - lat);
        dummy.updateMatrix();
        rivets.setMatrixAt(rIdx++, dummy.matrix);
      }
    }
    rivets.instanceMatrix.needsUpdate = true;
    sphereGroup.add(rivets);

    // Heavy dark-steel upper suspension collar cradle + 8 bolted anchor lugs
    const upperCollarGeo = new THREE.TorusGeometry(0.86, 0.11, 12, 24);
    const upperCollar = new THREE.Mesh(upperCollarGeo, darkCradleMat);
    upperCollar.rotation.x = Math.PI / 2;
    upperCollar.position.y = 0.86;
    addOutlineMesh(upperCollar, upperCollarGeo, outlineMat);
    sphereGroup.add(upperCollar);

    const upperCap = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.88, 0.16, 16), darkCradleMat);
    upperCap.position.y = 1.08;
    sphereGroup.add(upperCap);

    // Lower hydraulic anchor ring on sphere underside
    const lowerCollar = new THREE.Mesh(new THREE.TorusGeometry(0.80, 0.068, 10, 24), darkCradleMat);
    lowerCollar.rotation.x = Math.PI / 2;
    lowerCollar.position.y = -0.88;
    sphereGroup.add(lowerCollar);

    // 8 suspension cables + anchor lugs
    const cableGeo = new THREE.CylinderGeometry(0.024, 0.024, cableLength, 8);
    const cables: Array<{ mesh: THREE.Mesh; top: THREE.Vector3; localLug: THREE.Vector3 }> = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), darkCradleMat);
      lug.position.set(Math.cos(a) * 0.88, 0.96, Math.sin(a) * 0.88);
      lug.rotation.y = -a;
      sphereGroup.add(lug);

      const cableMesh = new THREE.Mesh(cableGeo, cableMat);
      cableMesh.castShadow = true;
      group.add(cableMesh);
      cables.push({
        mesh: cableMesh,
        top: new THREE.Vector3(Math.cos(a) * 0.96, ceilingY, Math.sin(a) * 0.96),
        localLug: new THREE.Vector3(Math.cos(a) * 0.88, 0.98, Math.sin(a) * 0.88),
      });
    }

    // Heavy cast-iron circular safety bumper ring with yellow hazard stripes below sphere (y = -1.05)
    const hazardTex = createHazardStripeTexture(16, 1);
    const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55, metalness: 0.25 });
    const bumperRingGeo = new THREE.TorusGeometry(1.46, 0.125, 14, 40);
    const bumperRing = new THREE.Mesh(bumperRingGeo, hazardMat);
    bumperRing.rotation.x = Math.PI / 2;
    bumperRing.position.y = -1.05;
    bumperRing.receiveShadow = true;
    addOutlineMesh(bumperRing, bumperRingGeo, outlineMat);
    group.add(bumperRing);

    const bumperCore = new THREE.Mesh(new THREE.TorusGeometry(1.54, 0.06, 10, 36), darkCradleMat);
    bumperCore.rotation.x = Math.PI / 2;
    bumperCore.position.y = -1.05;
    group.add(bumperCore);

    // 8 vertical support legs under the bumper ring
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.15, 10), darkCradleMat);
      leg.position.set(Math.cos(a) * 1.48, -1.62, Math.sin(a) * 1.48);
      group.add(leg);
    }

    // 8 angled hydraulic shock-absorber pistons radiating symmetrically around the base bumper ring
    const outerSleeveGeo = new THREE.CylinderGeometry(0.082, 0.092, 0.72, 12);
    const innerRodGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 10);
    const pistons: Array<{
      sleeve: THREE.Mesh;
      rod: THREE.Mesh;
      outerMount: THREE.Vector3;
      localInner: THREE.Vector3;
    }> = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const outerMount = new THREE.Vector3(Math.cos(a) * 1.88, -1.32, Math.sin(a) * 1.88);
      const localInner = new THREE.Vector3(Math.cos(a) * 0.80, -0.88, Math.sin(a) * 0.80);

      const mountBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), darkCradleMat);
      mountBlock.position.copy(outerMount);
      mountBlock.rotation.y = -a;
      group.add(mountBlock);

      const sleeve = new THREE.Mesh(outerSleeveGeo, darkCradleMat);
      sleeve.castShadow = true;
      const rod = new THREE.Mesh(innerRodGeo, chromeMat);
      group.add(sleeve, rod);
      pistons.push({ sleeve, rod, outerMount, localInner });
    }

    const tmpWorld = new THREE.Vector3();
    const tmpDir = new THREE.Vector3();
    const tmpMid = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();

    customUpdater = (tSec) => {
      const spd = spec.mechanicalMotion?.speed ?? 1.85;
      const amp = spec.mechanicalMotion?.amplitude ?? 0.36;
      const phase = spec.mechanicalMotion?.phase ?? 0;

      const swingX = Math.sin(tSec * spd + phase) * amp;
      const swingZ = Math.cos(tSec * spd * 0.7 + phase) * amp * 0.25;
      const swingY = -(cableLength - Math.sqrt(Math.max(0.25, cableLength * cableLength - swingX * swingX - swingZ * swingZ)));

      sphereGroup.position.set(swingX, swingY, swingZ);
      sphereGroup.rotation.z = swingX / cableLength;
      sphereGroup.rotation.x = -swingZ / cableLength;

      // Update 8 taut suspension cables
      for (const c of cables) {
        tmpWorld.copy(c.localLug).applyEuler(sphereGroup.rotation).add(sphereGroup.position);
        tmpDir.subVectors(c.top, tmpWorld);
        const len = tmpDir.length();
        tmpMid.addVectors(c.top, tmpWorld).multiplyScalar(0.5);
        c.mesh.position.copy(tmpMid);
        c.mesh.scale.set(1, len / cableLength, 1);
        tmpDir.normalize();
        tmpQuat.setFromUnitVectors(_armUp, tmpDir);
        c.mesh.quaternion.copy(tmpQuat);
      }

      // Update 8 telescoping hydraulic shock-absorber pistons
      for (const p of pistons) {
        tmpWorld.copy(p.localInner).applyEuler(sphereGroup.rotation).add(sphereGroup.position);
        tmpDir.subVectors(tmpWorld, p.outerMount);
        const dist = Math.max(0.25, tmpDir.length());
        tmpDir.normalize();
        tmpQuat.setFromUnitVectors(_armUp, tmpDir);

        // Outer sleeve anchored at outerMount pointing toward sphere lug
        p.sleeve.position.copy(p.outerMount).addScaledVector(tmpDir, 0.36);
        p.sleeve.quaternion.copy(tmpQuat);

        // Gleaming chrome inner rod anchored at sphere lug telescoping inside sleeve
        const rodLen = Math.max(0.35, dist * 0.85);
        p.rod.position.copy(tmpWorld).addScaledVector(tmpDir, -rodLen * 0.5);
        p.rod.scale.set(1, rodLen, 1);
        p.rod.quaternion.copy(tmpQuat);
      }
    };
    customUpdater(0, 0);
  } else if (spec.kind === 'skyscraper_tower') {
    // 508m Bamboo-Pagoda Supertall Tower (Taipei 101) with real cantilever wind-flex & vortex ribbons
    const winPBR = getProceduralPBR('skyscraper_windows', '#1e3a5f', '#fde68a', 2, 1);
    const towerFacadeMat = new THREE.MeshStandardMaterial({
      map: winPBR.map,
      bumpMap: winPBR.bumpMap,
      emissive: '#fde68a',
      emissiveMap: winPBR.map,
      emissiveIntensity: 0.38,
      metalness: 0.52,
      roughness: 0.26,
      bumpScale: 0.025,
    });
    const steelPBR = getProceduralPBR('brushed_steel_truss', '#1e293b', '#64748b', 1, 2);
    const megaColMat = new THREE.MeshStandardMaterial({
      map: steelPBR.map,
      bumpMap: steelPBR.bumpMap,
      metalness: 0.72,
      roughness: 0.32,
    });
    const goldBandMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.65,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    // Tapered podium base
    const baseGeo = new THREE.CylinderGeometry(0.92, 1.24, 1.15, 4);
    const baseMesh = new THREE.Mesh(baseGeo, towerFacadeMat);
    baseMesh.rotation.y = Math.PI / 4;
    baseMesh.position.y = 0.575;
    baseMesh.castShadow = true;
    addOutlineMesh(baseMesh, baseGeo, outlineMat);
    group.add(baseMesh);

    const tiers: THREE.Group[] = [];
    const tierHeight = 0.64;
    const baseTopY = 1.15;

    for (let i = 0; i < 8; i++) {
      const tierGroup = new THREE.Group();
      const yCenter = baseTopY + i * tierHeight + tierHeight * 0.5;
      tierGroup.position.y = yCenter;

      // Flared pagoda section (wider at top than bottom)
      const scaleShrink = 1 - i * 0.032;
      const botR = 0.76 * scaleShrink;
      const topR = 0.90 * scaleShrink;
      const bodyGeo = new THREE.CylinderGeometry(topR, botR, tierHeight * 0.94, 4);
      const body = new THREE.Mesh(bodyGeo, towerFacadeMat);
      body.rotation.y = Math.PI / 4;
      body.castShadow = true;
      addOutlineMesh(body, bodyGeo, outlineMat);
      tierGroup.add(body);

      // Dark brushed-steel cornice lip at top of each bamboo segment
      const lipGeo = new THREE.CylinderGeometry(topR * 1.06, topR * 1.02, 0.065, 4);
      const lip = new THREE.Mesh(lipGeo, megaColMat);
      lip.rotation.y = Math.PI / 4;
      lip.position.y = tierHeight * 0.48;
      tierGroup.add(lip);

      // 4 corner structural steel mega-columns
      const colDist = (botR + topR) * 0.37;
      for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.09, tierHeight * 0.98, 0.09), megaColMat);
        col.position.set(cx * colDist, 0, cz * colDist);
        tierGroup.add(col);
      }

      // Glowing Floor-88 golden damper observation band on Tier 7 (index 6)
      if (i === 6) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(topR * 0.99, topR * 0.96, 0.14, 4), goldBandMat);
        band.rotation.y = Math.PI / 4;
        band.position.y = 0.08;
        tierGroup.add(band);
      }

      group.add(tierGroup);
      tiers.push(tierGroup);
    }

    // Multi-stage steel spire + pulsing red aviation beacon at tip
    const spireGroup = new THREE.Group();
    spireGroup.position.y = baseTopY + 8 * tierHeight;
    const turret1 = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.54, 0.42, 8), megaColMat);
    turret1.position.y = 0.21;
    const turret2 = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.34, 0.38, 8), megaColMat);
    turret2.position.y = 0.60;
    const needleGeo = new THREE.CylinderGeometry(0.025, 0.085, 0.95, 10);
    const needle = new THREE.Mesh(needleGeo, megaColMat);
    needle.position.y = 1.24;
    addOutlineMesh(needle, needleGeo, outlineMat);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), beaconMat);
    beacon.position.y = 1.74;
    spireGroup.add(turret1, turret2, needle, beacon);
    group.add(spireGroup);
    tiers.push(spireGroup);

    // Animated semi-transparent cyan-white typhoon wind-vortex ribbons
    const windMat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ribbons: Array<{ mesh: THREE.Mesh; baseY: number; phase: number; speed: number }> = [];
    for (let r = 0; r < 5; r++) {
      const yLevel = 2.0 + r * 1.15;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const u = k / 16;
        const x = (u - 0.5) * 4.4;
        const swirl = Math.sin(u * Math.PI * 2 + r) * 0.24;
        const z = 0.72 + Math.cos(u * Math.PI * 2 + r * 0.9) * 0.45;
        pts.push(new THREE.Vector3(x, swirl, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const ribbon = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.032, 6, false), windMat);
      ribbon.position.y = yLevel;
      group.add(ribbon);
      ribbons.push({ mesh: ribbon, baseY: yLevel, phase: r * 1.35, speed: 1.4 + r * 0.22 });
    }

    customUpdater = (tSec) => {
      const spd = spec.mechanicalMotion?.speed ?? 2.1;
      const amp = spec.mechanicalMotion?.amplitude ?? 0.32;
      const phase = spec.mechanicalMotion?.phase ?? 0;
      const flex = Math.sin(tSec * spd + phase) * amp;

      for (let i = 0; i < tiers.length; i++) {
        const ratio = (i + 1) / 8;
        tiers[i].position.x = ratio * ratio * flex;
        tiers[i].rotation.z = -ratio * flex * 0.14;
      }

      beaconMat.emissiveIntensity = 0.5 + 1.8 * (0.5 + 0.5 * Math.sin(tSec * 5.2));

      for (const rb of ribbons) {
        const cycle = ((tSec * rb.speed + rb.phase) % 2.4) - 1.2;
        rb.mesh.position.x = cycle * 1.4;
        rb.mesh.position.y = rb.baseY + Math.sin(tSec * 2.6 + rb.phase) * 0.14;
        rb.mesh.scale.setScalar(0.85 + 0.2 * Math.sin(tSec * 3.1 + rb.phase));
      }
    };
    customUpdater(0, 0);
  } else if (spec.kind === 'coffee_cup_ripple') {
    // Macro Ceramic Mug on Coaster + Animated Sloshing Coffee Ripple Rings / Mirror-Still Dawn Surface
    const woodPBR = getProceduralPBR('warm_cafe_wood', '#8c5a32', '#b88352', 1, 1);
    const coasterMat = new THREE.MeshStandardMaterial({
      map: woodPBR.map,
      bumpMap: woodPBR.bumpMap,
      roughness: 0.72,
      metalness: 0.05,
      bumpScale: 0.02,
    });
    const ceramicMat = new THREE.MeshStandardMaterial({
      color: spec.color || '#f5f0e6',
      roughness: 0.24,
      metalness: 0.04,
    });
    const innerCeramicMat = new THREE.MeshStandardMaterial({
      color: '#e7dfd3',
      roughness: 0.28,
      metalness: 0.04,
    });
    const mugStripeMat = new THREE.MeshStandardMaterial({
      color: spec.accentColor || '#b45309',
      roughness: 0.3,
      metalness: 0.08,
    });

    // Cork/wood coaster at local y = 0
    const coasterGeo = new THREE.CylinderGeometry(0.36, 0.37, 0.026, 32);
    const coaster = new THREE.Mesh(coasterGeo, coasterMat);
    coaster.position.y = 0.013;
    coaster.receiveShadow = true;
    coaster.castShadow = true;
    addOutlineMesh(coaster, coasterGeo, outlineMat);
    group.add(coaster);

    const mugGroup = new THREE.Group();
    mugGroup.position.y = 0.026;
    group.add(mugGroup);

    // Sculpted tapered ceramic mug via LatheGeometry (outer wall + thick rounded rim + recessed interior)
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.22, 0.0),
      new THREE.Vector2(0.245, 0.06),
      new THREE.Vector2(0.285, 0.48),
      new THREE.Vector2(0.292, 0.515),
      new THREE.Vector2(0.275, 0.535),
      new THREE.Vector2(0.256, 0.52),
      new THREE.Vector2(0.245, 0.40),
      new THREE.Vector2(0.20, 0.06),
      new THREE.Vector2(0.0, 0.06),
    ];
    const mugGeo = new THREE.LatheGeometry(lathePts, 36);
    const mugMesh = new THREE.Mesh(mugGeo, ceramicMat);
    mugMesh.castShadow = true;
    mugMesh.receiveShadow = true;
    addOutlineMesh(mugMesh, mugGeo, outlineMat);
    mugGroup.add(mugMesh);

    // Subtle accent band around exterior
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.276, 0.268, 0.055, 36, 1, true), mugStripeMat);
    stripe.position.y = 0.34;
    mugGroup.add(stripe);

    // Curved ceramic handle
    const handleGeo = new THREE.TorusGeometry(0.145, 0.031, 12, 24, Math.PI * 1.12);
    const handle = new THREE.Mesh(handleGeo, ceramicMat);
    handle.position.set(0.275, 0.275, 0);
    handle.rotation.z = -Math.PI * 0.56;
    handle.castShadow = true;
    addOutlineMesh(handle, handleGeo, outlineMat);
    mugGroup.add(handle);

    // Liquid coffee surface + concentric animated ripples + specular glint
    const coffeeGroup = new THREE.Group();
    coffeeGroup.position.y = 0.435;
    mugGroup.add(coffeeGroup);

    const coffeeMat = new THREE.MeshStandardMaterial({
      color: '#2b1407',
      roughness: 0.08,
      metalness: 0.28,
    });
    const coffeeDisc = new THREE.Mesh(new THREE.CircleGeometry(0.252, 36), coffeeMat);
    coffeeDisc.rotation.x = -Math.PI / 2;
    coffeeGroup.add(coffeeDisc);

    // Subtle warm meniscus rim inside cup
    const meniscus = new THREE.Mesh(new THREE.TorusGeometry(0.246, 0.008, 8, 36), innerCeramicMat);
    meniscus.rotation.x = Math.PI / 2;
    meniscus.position.y = 0.004;
    coffeeGroup.add(meniscus);

    const rippleRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; idx: number }> = [];
    for (let i = 0; i < 5; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: '#e5a95c',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.0065, 8, 36), rMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.006;
      coffeeGroup.add(ring);
      rippleRings.push({ mesh: ring, mat: rMat, idx: i });
    }

    // Calm golden sun glint reflection disc
    const glintMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glint = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), glintMat);
    glint.rotation.x = -Math.PI / 2;
    glint.position.set(-0.06, 0.008, -0.04);
    coffeeGroup.add(glint);

    // Micro trembling coffee droplets around rim during storm
    const dropMat = new THREE.MeshStandardMaterial({ color: '#3b1c0a', roughness: 0.1, metalness: 0.2 });
    const droplets: Array<{ mesh: THREE.Mesh; angle: number; phase: number }> = [];
    for (let d = 0; d < 6; d++) {
      const angle = (d / 6) * Math.PI * 2 + 0.4;
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), dropMat);
      mugGroup.add(drop);
      droplets.push({ mesh: drop, angle, phase: d * 1.17 });
    }

    customUpdater = (tSec) => {
      const amp = spec.mechanicalMotion?.amplitude ?? 0.25;
      const spd = spec.mechanicalMotion?.speed ?? 6.2;

      if (amp > 0.05) {
        // Storm sloshing mode
        coffeeGroup.rotation.z = Math.sin(tSec * spd) * Math.min(0.14, amp * 0.28);
        coffeeGroup.rotation.x = Math.cos(tSec * spd * 0.85) * Math.min(0.11, amp * 0.22);
        mugGroup.position.x = Math.sin(tSec * 23.0) * 0.004 * amp;

        for (const r of rippleRings) {
          const u = (tSec * 1.75 + r.idx / 5) % 1;
          const sc = 0.16 + u * 1.12;
          r.mesh.scale.set(sc, sc, 1);
          r.mesh.position.y = 0.006 + Math.sin(tSec * spd * 1.3 - r.idx) * 0.007;
          r.mat.opacity = Math.sin(u * Math.PI) * Math.min(0.75, 0.35 + amp * 0.8);
        }

        glintMat.opacity = 0.18;
        for (const d of droplets) {
          d.mesh.visible = true;
          const hop = Math.abs(Math.sin(tSec * spd * 1.2 + d.phase));
          const rad = 0.21 + 0.04 * Math.sin(tSec * 4 + d.phase);
          d.mesh.position.set(
            Math.cos(d.angle) * rad,
            0.445 + hop * Math.min(0.09, amp * 0.18),
            Math.sin(d.angle) * rad
          );
        }
      } else {
        // Mirror-still golden dawn calm mode
        coffeeGroup.rotation.set(0, 0, 0);
        mugGroup.position.x = 0;
        for (const r of rippleRings) {
          r.mat.opacity = 0;
        }
        for (const d of droplets) {
          d.mesh.visible = false;
        }
        glintMat.opacity = 0.44 + 0.14 * Math.sin(tSec * 1.8);
        glint.position.x = -0.06 + Math.sin(tSec * 0.9) * 0.008;
      }
    };
    customUpdater(0, 0);
  } else if (spec.kind === 'hydraulic_damper_ring') {
    // Floor-Level Macro Hydraulic Shock-Absorber Pit Assembly with Instanced Bolts, Thermal Fins & Live Pressure Gauge
    const steelPBR = getProceduralPBR('brushed_steel_truss', '#334155', '#64748b', 2, 2);
    const barrelMat = new THREE.MeshStandardMaterial({
      map: steelPBR.map,
      bumpMap: steelPBR.bumpMap,
      envMap: studioEnvMap,
      envMapIntensity: 0.85,
      metalness: 0.78,
      roughness: 0.32,
      bumpScale: 0.035,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', envMap: studioEnvMap, envMapIntensity: 1.0, metalness: 0.95, roughness: 0.10 });
    const hoseMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.75, metalness: 0.15 });
    const finMat = new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#f59e0b',
      emissiveIntensity: 0.65,
      metalness: 0.62,
      roughness: 0.28,
    });

    // Heavy floor anchor plate + mounting cradles
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 1.15), darkMetalMat);
    basePlate.position.set(0, 0.07, 0);
    basePlate.receiveShadow = true;
    group.add(basePlate);

    // Slightly angled macro hydraulic assembly
    const asm = new THREE.Group();
    asm.position.set(-0.25, 0.62, 0);
    asm.rotation.z = 0.12;
    group.add(asm);

    // Support pedestals
    for (const sx of [-0.65, 0.55]) {
      const sup = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.68), darkMetalMat);
      sup.position.set(sx, -0.32, 0);
      sup.castShadow = true;
      asm.add(sup);
    }

    // Massive horizontal hydraulic cylinder barrel
    const barrelGeo = new THREE.CylinderGeometry(0.32, 0.34, 1.55, 24);
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.castShadow = true;
    addOutlineMesh(barrel, barrelGeo, outlineMat);
    asm.add(barrel);

    // Two heavy bolted flange rings + InstancedMesh hex bolts (24 total)
    const flangeGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.12, 24);
    for (const fx of [-0.72, 0.72]) {
      const fl = new THREE.Mesh(flangeGeo, darkMetalMat);
      fl.rotation.z = Math.PI / 2;
      fl.position.x = fx;
      addOutlineMesh(fl, flangeGeo, outlineMat);
      asm.add(fl);
    }

    const boltGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.17, 6);
    const bolts = new THREE.InstancedMesh(boltGeo, chromeMat, 24);
    const bDummy = new THREE.Object3D();
    let bIdx = 0;
    for (const fx of [-0.72, 0.72]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        bDummy.position.set(fx, Math.cos(a) * 0.37, Math.sin(a) * 0.37);
        bDummy.rotation.set(0, 0, Math.PI / 2);
        bDummy.updateMatrix();
        bolts.setMatrixAt(bIdx++, bDummy.matrix);
      }
    }
    bolts.instanceMatrix.needsUpdate = true;
    asm.add(bolts);

    // 7 glowing amber thermal dissipation radiator fins
    for (let f = -3; f <= 3; f++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.034, 24), finMat);
      fin.rotation.z = Math.PI / 2;
      fin.position.x = f * 0.16;
      asm.add(fin);
    }

    // Sliding gleaming chrome piston shaft + heavy clevis eye tip
    const pistonGroup = new THREE.Group();
    const shaftGeo = new THREE.CylinderGeometry(0.135, 0.135, 1.38, 20);
    const shaft = new THREE.Mesh(shaftGeo, chromeMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.65;
    shaft.castShadow = true;
    addOutlineMesh(shaft, shaftGeo, outlineMat);

    const clevisGeo = new THREE.TorusGeometry(0.18, 0.055, 10, 20);
    const clevis = new THREE.Mesh(clevisGeo, darkMetalMat);
    clevis.position.x = 1.42;
    addOutlineMesh(clevis, clevisGeo, outlineMat);
    pistonGroup.add(shaft, clevis);
    asm.add(pistonGroup);

    // Coiled high-pressure hydraulic hoses looping into pit floor
    for (const hz of [-0.26, 0.26]) {
      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.48, 0.32, hz),
        new THREE.Vector3(-0.78, 0.56, hz * 1.45),
        new THREE.Vector3(-1.12, 0.12, hz * 1.75),
        new THREE.Vector3(-1.24, -0.52, hz * 1.4),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 28, 0.036, 8, false), hoseMat);
      asm.add(hose);
    }

    // Analog circular pressure gauge with live animated needle
    const gauge = createPressureGaugeCanvas();
    const gaugeGroup = new THREE.Group();
    gaugeGroup.position.set(-0.22, 0.66, 0.16);
    gaugeGroup.rotation.z = -0.12; // upright in world space
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.28, 12), chromeMat);
    stem.position.y = -0.22;
    const bezelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.08, 24);
    const bezel = new THREE.Mesh(bezelGeo, chromeMat);
    bezel.rotation.x = Math.PI / 2;
    addOutlineMesh(bezel, bezelGeo, outlineMat);
    const dialFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.195, 24),
      new THREE.MeshBasicMaterial({ map: gauge.tex })
    );
    dialFace.position.z = 0.044;
    gaugeGroup.add(stem, bezel, dialFace);
    asm.add(gaugeGroup);

    customUpdater = (tSec) => {
      const spd = spec.mechanicalMotion?.speed ?? 2.6;
      const amp = spec.mechanicalMotion?.amplitude ?? 0.38;
      const phase = spec.mechanicalMotion?.phase ?? 0;
      const stroke = Math.sin(tSec * spd + phase);
      pistonGroup.position.x = stroke * amp;

      // Kinetic energy converting to heat: thermal fins pulse on compression velocity
      const heat = 0.45 + 0.55 * Math.abs(Math.cos(tSec * spd + phase));
      finMat.emissiveIntensity = 0.45 + heat * 1.15;

      // Live pressure gauge needle responds to piston compression
      const pressure01 = 0.28 + (stroke * 0.5 + 0.5) * 0.64;
      gauge.draw(pressure01);
    };
    customUpdater(0, 0);
  } else if (spec.kind === 'telemetry_monitor') {
    // Wall-Mounted Architectural Glass Telemetry Screen
    const isLegacyTaipei =
      !spec.telemetry &&
      (!spec.signText ||
        (spec.signText === 'WIND TELEMETRY' && spec.signSubtext === 'storm_alert') ||
        (spec.signText === 'TOWER STATUS' && spec.signSubtext === 'stabilized'));

    const mode: 'storm_alert' | 'stabilized' = isLegacyTaipei
      ? spec.signSubtext === 'stabilized'
        ? 'stabilized'
        : 'storm_alert'
      : spec.signSubtext === 'stabilized'
        ? 'stabilized'
        : spec.signSubtext === 'storm_alert'
          ? 'storm_alert'
          : /stabil|optimal|optimiz|low|calm|active|dimpl|lift/i.test(
                `${spec.telemetry?.badge || ''} ${spec.signSubtext || ''}`
              )
            ? 'stabilized'
            : 'storm_alert';

    let telemetryOptions: TelemetryDisplayOptions | undefined;
    if (!isLegacyTaipei) {
      const customSub =
        spec.signSubtext && spec.signSubtext !== 'storm_alert' && spec.signSubtext !== 'stabilized'
          ? spec.signSubtext.replace(/_/g, ' ').toUpperCase()
          : undefined;
      telemetryOptions = {
        header: spec.telemetry?.header || spec.signText || 'SYSTEM TELEMETRY',
        badge: spec.telemetry?.badge || customSub || (mode === 'stabilized' ? 'OPTIMIZED' : 'HIGH DRAG'),
        accentColor:
          spec.telemetry?.accentColor || spec.accentColor || (mode === 'stabilized' ? '#22d3ee' : '#ef4444'),
        leftLabel: spec.telemetry?.leftLabel,
        leftValue: spec.telemetry?.leftValue,
        rightLabel: spec.telemetry?.rightLabel,
        rightValue: spec.telemetry?.rightValue || (!spec.telemetry ? customSub : undefined),
      };
    }

    const telemetry = telemetryOptions
      ? createTelemetryTexture(mode, 0, telemetryOptions)
      : createTelemetryTexture(mode, 0);

    const bezelMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.78, roughness: 0.26 });
    const bezelGeo = new THREE.BoxGeometry(1.96, 1.24, 0.09);
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.y = 1.45;
    bezel.castShadow = true;
    addOutlineMesh(bezel, bezelGeo, outlineMat);

    // Wall mount bracket & rear plate
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.26), darkMetalMat);
    arm.position.set(0, 1.45, -0.15);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.46, 0.04), darkMetalMat);
    plate.position.set(0, 1.45, -0.28);

    // Live emissive telemetry display screen
    const screenMat = new THREE.MeshBasicMaterial({ map: telemetry.tex });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 1.08), screenMat);
    screen.position.set(0, 1.45, 0.048);

    // Subtle glass specular overlay
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.82, 1.08),
      new THREE.MeshPhysicalMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.08,
        roughness: 0.08,
        metalness: 0.2,
        depthWrite: false,
      })
    );
    glass.position.set(0, 1.45, 0.052);

    // Status LED bar along bottom bezel
    const ledColor = telemetryOptions?.accentColor || (mode === 'stabilized' ? '#22c55e' : '#ef4444');
    const ledMat = new THREE.MeshStandardMaterial({
      color: ledColor,
      emissive: ledColor,
      emissiveIntensity: 1.2,
    });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.02), ledMat);
    led.position.set(0, 0.87, 0.05);

    group.add(bezel, arm, plate, screen, glass, led);

    customUpdater = (tSec) => {
      telemetry.draw(tSec, mode);
      telemetry.tex.needsUpdate = true;
      ledMat.emissiveIntensity = mode === 'stabilized'
        ? 0.9 + 0.25 * Math.sin(tSec * 2.0)
        : 0.5 + 1.4 * Math.abs(Math.sin(tSec * 5.0));
    };
    customUpdater(0, 0);
  } else if (spec.kind === 'coaster_loop') {
    // True mathematical teardrop/clothoid vertical loop + animated coaster car!
    const pts: THREE.Vector3[] = [];
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const theta = u * Math.PI * 2;
      const rFactor = 1.0 - 0.34 * Math.pow(Math.sin(theta / 2), 1.4);
      const x = Math.sin(theta) * 1.45 * rFactor + (u - 0.5) * 0.45;
      const y = (1 - Math.cos(theta)) * 1.72 * (0.82 + 0.18 * (1 - Math.cos(theta)) / 2) + 0.35;
      const z = (u - 0.5) * 0.72;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 140, 0.085, 12, false), mainMat);
    tube.castShadow = true;
    group.add(tube);

    for (const px of [-1.2, 0, 1.2]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.3, 10), darkMetalMat);
      pillar.position.set(px, 1.65, -0.35);
      group.add(pillar);
    }

    const cart = new THREE.Group();
    const cartBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.28), accentMat);
    cartBody.castShadow = true;
    cart.add(cartBody);
    group.add(cart);

    customUpdater = (tSec) => {
      const speed = spec.mechanicalMotion?.speed ?? 0.38;
      const u = (tSec * speed) % 1;
      const pos = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      cart.position.copy(pos);
      cart.lookAt(pos.clone().add(tan));
    };
  } else if (spec.kind === 'rail_track') {
    const sleepers = new THREE.Group();
    for (let i = -8; i <= 8; i++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.16), makeMaterial('#6b4d38', 'warm_wood'));
      sl.position.set(0, 0.04, i * 0.34);
      sl.receiveShadow = true;
      sleepers.add(sl);
    }
    group.add(sleepers);

    const railSegs: THREE.Mesh[] = [];
    for (const side of [-0.36, 0.36]) {
      for (let i = -14; i <= 14; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.22), metalMat);
        seg.position.set(side, 0.12, i * 0.2);
        seg.userData = { baseX: side, idx: i };
        seg.castShadow = true;
        group.add(seg);
        railSegs.push(seg);
      }
    }
    customUpdater = (tSec, progress) => {
      const amp = spec.mechanicalMotion?.amplitude ?? 0.35;
      const buckle = Math.sin(clamp01(progress) * Math.PI) * amp;
      for (const seg of railSegs) {
        const i = seg.userData.idx as number;
        const baseX = seg.userData.baseX as number;
        const wave = Math.sin((i / 4.5) + tSec * 1.4) * Math.exp(-(i * i) / 48) * buckle;
        seg.position.x = baseX + wave;
      }
    };
  } else if (spec.kind === 'gear_assembly') {
    const buildGear = (radius: number, teeth: number, mat: THREE.Material) => {
      const g = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.18, 28), mat);
      rim.rotation.x = Math.PI / 2;
      rim.castShadow = true;
      g.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, 0.26, 16), darkMetalMat);
      hub.rotation.x = Math.PI / 2;
      g.add(hub);
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.18), mat);
        tooth.position.set(Math.cos(a) * (radius + 0.05), Math.sin(a) * (radius + 0.05), 0);
        tooth.rotation.z = a;
        g.add(tooth);
      }
      return g;
    };
    const g1 = buildGear(0.62, 14, mainMat);
    g1.position.set(-0.46, 0.9, 0);
    const g2 = buildGear(0.42, 10, accentMat);
    g2.position.set(0.64, 0.9, 0);
    const g3 = buildGear(0.32, 8, metalMat);
    g3.position.set(0.12, 1.72, 0);
    group.add(g1, g2, g3);

    customUpdater = (tSec) => {
      const spd = spec.mechanicalMotion?.speed ?? 1.6;
      g1.rotation.z = tSec * spd;
      g2.rotation.z = -tSec * spd * (14 / 10) + 0.18;
      g3.rotation.z = -tSec * spd * (14 / 8);
    };
  } else if (spec.kind === 'piston_engine' || spec.kind === 'cutaway_housing') {
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.55, 28, 1, false, 0, Math.PI * 1.35), makeMaterial('#94c5ff', 'glass_cutaway'));
    casing.position.y = 1.05;
    group.add(casing);

    const frameTop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 24), darkMetalMat);
    frameTop.position.y = 1.85;
    const frameBot = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.68, 0.24, 24), darkMetalMat);
    frameBot.position.y = 0.16;
    group.add(frameTop, frameBot);

    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.34, 24), mainMat);
    piston.castShadow = true;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 12), metalMat);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), accentMat);
    spark.position.y = 1.62;
    group.add(piston, rod, spark);

    customUpdater = (tSec) => {
      const spd = spec.mechanicalMotion?.speed ?? 4.0;
      const stroke = Math.sin(tSec * spd) * 0.38;
      piston.position.y = 1.0 + stroke;
      rod.position.y = 0.56 + stroke * 0.5;
      const ignite = Math.max(0, Math.sin(tSec * spd));
      spark.scale.setScalar(0.35 + ignite * 1.15);
    };
  } else if (spec.kind === 'space_toilet' || spec.kind === 'vacuum_tube' || spec.kind === 'pressure_chamber') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 0.75, 24), mainMat);
    base.position.y = 0.42;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.4, 24, 1, true), makeMaterial('#7dd3fc', 'glass_cutaway'));
    tube.position.y = 1.38;
    const intakeRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 12, 24), accentMat);
    intakeRing.rotation.x = Math.PI / 2;
    intakeRing.position.y = 2.08;
    const fan = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.14), darkMetalMat);
    fan.position.y = 0.85;
    group.add(base, tube, intakeRing, fan);

    const particles: THREE.Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), accentMat);
      p.userData = { offset: i / 14, angle: i * 1.7 };
      group.add(p);
      particles.push(p);
    }

    customUpdater = (tSec) => {
      fan.rotation.y = tSec * 12;
      for (const p of particles) {
        const u = (1 - ((tSec * 0.75 + (p.userData.offset as number)) % 1));
        const a = (p.userData.angle as number) + tSec * 2.4;
        const r = 0.16 * (0.4 + u * 0.9);
        p.position.set(Math.cos(a) * r, 0.85 + u * 1.45, Math.sin(a) * r);
      }
    };
  } else if (spec.kind === 'force_vector' || spec.kind === 'callout_arrow') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 12), accentMat);
    shaft.position.y = 0.48;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 16), accentMat);
    cone.position.y = 1.08;
    group.add(shaft, cone);
    customUpdater = (tSec) => {
      const pulse = 1 + Math.sin(tSec * 5.0) * 0.14;
      group.scale.set(spec.scale * pulse, spec.scale * (1 + Math.sin(tSec * 5.0) * 0.22), spec.scale * pulse);
    };
  } else if (spec.kind === 'wave_surface') {
    const planeGeo = new THREE.PlaneGeometry(5.5, 5.5, 28, 28);
    planeGeo.rotateX(-Math.PI / 2);
    const waveMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.22, metalness: 0.35, flatShading: true });
    const mesh = new THREE.Mesh(planeGeo, waveMat);
    mesh.position.y = 0.22;
    group.add(mesh);
    const basePos = planeGeo.attributes.position.array.slice();
    customUpdater = (tSec) => {
      const pos = planeGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = basePos[i * 3];
        const bz = basePos[i * 3 + 2];
        const damp = Math.exp(-(bx * bx + bz * bz) / 4.5);
        const amp = (spec.mechanicalMotion?.amplitude ?? 0.28) * (1 - damp * 0.72);
        pos.setY(i, Math.sin(bx * 1.8 + tSec * 3.2) * Math.cos(bz * 1.4 + tSec * 2.1) * amp);
      }
      pos.needsUpdate = true;
      planeGeo.computeVertexNormals();
    };
  } else if (spec.kind === 'jar_seismograph') {
    const isCutaway = Boolean(spec.cutawayRange) || spec.material === 'glass_cutaway';
    const urnMat = isCutaway
      ? new THREE.MeshPhysicalMaterial({ color: spec.color, transparent: true, opacity: 0.32, roughness: 0.18, metalness: 0.45, depthWrite: false })
      : makeMaterial(spec.color, 'brushed_metal');
    const goldMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, metalness: 0.82, roughness: 0.22 });
    const stoneMat = makeMaterial('#57534e', 'matte_clay');

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.06, 0.24, 8), stoneMat);
    plinth.position.y = 0.12;
    plinth.receiveShadow = true;
    group.add(plinth);

    const urnArc = isCutaway ? Math.PI * 1.25 : Math.PI * 2;
    const urnGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.36, 0.24),
      new THREE.Vector2(0.66, 0.65),
      new THREE.Vector2(0.72, 1.18),
      new THREE.Vector2(0.46, 1.66),
      new THREE.Vector2(0.54, 1.82),
      new THREE.Vector2(0.38, 1.92),
    ], 28, isCutaway ? Math.PI * 0.45 : 0, urnArc);
    const urn = new THREE.Mesh(urnGeo, urnMat);
    urn.castShadow = true;
    if (!isCutaway) addOutlineMesh(urn, urnGeo, outlineMat);
    group.add(urn);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.032, 10, 28, urnArc), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.18;
    group.add(band);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (isCutaway && a > 0.25 && a < 2.2) continue;
      const dragon = new THREE.Group();
      dragon.position.set(Math.cos(a) * 0.68, 1.28, Math.sin(a) * 0.68);
      dragon.rotation.y = -a;
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.12), goldMat);
      neck.position.x = 0.1;
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), goldMat);
      snout.rotation.z = -Math.PI / 2;
      snout.position.set(0.26, -0.02, 0);
      dragon.add(neck, snout);
      group.add(dragon);

      const toad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), stoneMat);
      toad.scale.set(1.1, 0.72, 1.1);
      toad.position.set(Math.cos(a) * 0.88, 0.3, Math.sin(a) * 0.88);
      group.add(toad);
    }

    const pendulumPivot = new THREE.Group();
    pendulumPivot.position.set(0, 0.32, 0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, 1.28, 14), accentMat);
    rod.position.y = 0.64;
    const weight = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), accentMat);
    weight.position.y = 1.15;
    pendulumPivot.add(rod, weight);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), goldMat);
      lever.rotation.z = Math.PI / 2;
      lever.rotation.y = a;
      lever.position.set(Math.cos(a) * 0.28, 0.96, Math.sin(a) * 0.28);
      pendulumPivot.add(lever);
    }
    group.add(pendulumPivot);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), goldMat);
    ball.position.set(0.92, 1.24, 0.0);
    ball.castShadow = true;
    group.add(ball);

    customUpdater = (tSec, progress) => {
      const sway = isCutaway ? 0.32 : 0.16;
      pendulumPivot.rotation.z = Math.sin(tSec * 5.2) * sway;
      if (spec.mechanicalMotion?.type === 'recoil' || progress > 0.42) {
        const dropT = clamp01((progress - 0.42) * 2.6);
        ball.position.y = Math.max(0.36, 1.24 - dropT * dropT * 0.95);
      } else {
        ball.position.y = 1.24 + Math.sin(tSec * 14) * 0.012;
      }
    };
  } else if (spec.kind === 'diegetic_sign') {
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 256;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = spec.color || '#1e293b';
    sctx.fillRect(0, 0, 512, 256);
    sctx.strokeStyle = spec.accentColor || '#f59e0b';
    sctx.lineWidth = 14;
    sctx.strokeRect(12, 12, 488, 232);
    sctx.fillStyle = '#ffffff';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.font = '900 48px "Inter", "Segoe UI", Arial, sans-serif';
    sctx.fillText((spec.signText || spec.name).toUpperCase(), 256, spec.signSubtext ? 102 : 128, 456);
    if (spec.signSubtext) {
      sctx.fillStyle = spec.accentColor || '#fbbf24';
      sctx.font = '700 30px "Inter", "Segoe UI", Arial, sans-serif';
      sctx.fillText(spec.signSubtext, 256, 168, 456);
    }
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const isWallCentered = spec.mountStyle === 'wall_centered';
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.88, 0.09), [
      darkMetalMat, darkMetalMat, darkMetalMat, darkMetalMat,
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42 }),
      darkMetalMat,
    ]);
    board.position.y = isWallCentered ? 0 : 1.68;
    board.castShadow = true;
    if (isWallCentered) {
      group.add(board);
    } else {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 10), darkMetalMat);
      post.position.set(0, 0.68, -0.09);
      group.add(post, board);
    }
    customUpdater = (tSec) => {
      board.rotation.z = Math.sin(tSec * 1.8) * 0.02;
    };
  } else if (spec.kind === 'golf_ball_airflow') {
    // Dedicated 3D Aerodynamics Hero Prop: Smooth vs 336-Dimple Golf Ball Airflow & Magnus Lift
    const rawMode = (spec.signSubtext || 'compare').trim().toLowerCase();
    const flowMode: 'smooth' | 'dimpled' | 'compare' =
      rawMode === 'smooth' ? 'smooth' : rawMode === 'dimpled' ? 'dimpled' : 'compare';

    const assembly = new THREE.Group();
    assembly.position.y = 1.45;
    group.add(assembly);

    const smoothBallMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      envMap: studioEnvMap,
      envMapIntensity: 1.05,
      metalness: 0.06,
      roughness: 0.08,
    });

    const dimpleSet = createGolfBallDimpleTextures();
    const dimpledBallMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: dimpleSet.map,
      bumpMap: dimpleSet.bumpMap,
      bumpScale: 0.048,
      roughnessMap: dimpleSet.roughnessMap,
      envMap: studioEnvMap,
      envMapIntensity: 0.9,
      metalness: 0.04,
      roughness: 0.34,
    });

    const animData: {
      flowMode: 'smooth' | 'dimpled' | 'compare';
      spinBalls: THREE.Mesh[];
      spinArcGroups: Array<{ group: THREE.Group; mat: THREE.MeshStandardMaterial }>;
      wakeCones: Array<{ mat: THREE.MeshStandardMaterial }>;
      wakeRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; idx: number; ballR: number; xScale: number }>;
      flowBeads: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; offset: number; speed: number }>;
      liftArrows: Array<{ group: THREE.Group; mat: THREE.MeshStandardMaterial; baseY: number; ballR: number }>;
      dragArrows: Array<{ group: THREE.Group; mat: THREE.MeshStandardMaterial; baseX: number; ballR: number }>;
    } = {
      flowMode,
      spinBalls: [],
      spinArcGroups: [],
      wakeCones: [],
      wakeRings: [],
      flowBeads: [],
      liftArrows: [],
      dragArrows: [],
    };
    group.userData.golfAirflow = animData;

    const upAxis = new THREE.Vector3(0, 1, 0);

    const buildCurvedArrow = (
      radius: number,
      startRad: number,
      endRad: number,
      tubeR: number,
      zOff: number,
      mat: THREE.Material
    ): THREE.Group => {
      const arrowGrp = new THREE.Group();
      const pts: THREE.Vector3[] = [];
      const segs = 14;
      for (let i = 0; i <= segs; i++) {
        const a = lerp(startRad, endRad, i / segs);
        pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, zOff));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, tubeR, 6, false), mat);
      arrowGrp.add(tube);

      const tipPos = curve.getPoint(1);
      const tangent = curve.getTangent(1).normalize();
      const head = new THREE.Mesh(new THREE.ConeGeometry(tubeR * 2.5, tubeR * 5.2, 10), mat);
      head.position.copy(tipPos);
      head.quaternion.setFromUnitVectors(upAxis, tangent);
      arrowGrp.add(head);
      return arrowGrp;
    };

    const buildSmoothUnit = (ballR: number, xScale = 1.0): THREE.Group => {
      const unit = new THREE.Group();

      const ballGeo = new THREE.SphereGeometry(ballR, 30, 22);
      const ballMesh = new THREE.Mesh(ballGeo, smoothBallMat);
      ballMesh.castShadow = true;
      ballMesh.receiveShadow = true;
      addOutlineMesh(ballMesh, ballGeo, outlineMat);
      unit.add(ballMesh);

      // 5 red/orange laminar streamlines peeling off early (~80 deg) into wide turbulent wake
      const streamMats = [
        new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: '#ef4444',
          emissiveIntensity: 0.72,
          roughness: 0.3,
        }),
        new THREE.MeshStandardMaterial({
          color: '#f97316',
          emissive: '#f97316',
          emissiveIntensity: 0.78,
          roughness: 0.3,
        }),
      ];

      const lanes = [-0.84, -0.44, 0.0, 0.44, 0.84];
      const beadGeo = new THREE.SphereGeometry(ballR * 0.075, 8, 6);
      const beadMat = new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#ef4444',
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });

      lanes.forEach((lane, idx) => {
        const zLayer = (idx - 2) * 0.06 * ballR;
        const pts: THREE.Vector3[] = [];
        if (Math.abs(lane) < 0.01) {
          pts.push(
            new THREE.Vector3(-2.35 * xScale * ballR, 0.0, 0.24 * ballR),
            new THREE.Vector3(-1.38 * xScale * ballR, 0.16 * ballR, 0.26 * ballR),
            new THREE.Vector3(-0.78 * ballR, 0.92 * ballR, 0.24 * ballR),
            new THREE.Vector3(-0.16 * ballR, 1.24 * ballR, 0.18 * ballR),
            new THREE.Vector3(0.68 * xScale * ballR, 1.56 * ballR, 0.12 * ballR),
            new THREE.Vector3(1.58 * xScale * ballR, 1.38 * ballR, 0.06 * ballR),
            new THREE.Vector3(2.45 * xScale * ballR, 1.66 * ballR, 0.0)
          );
        } else {
          const s = lane >= 0 ? 1 : -1;
          const mag = Math.abs(lane);
          const inner = mag < 0.6;
          pts.push(
            new THREE.Vector3(-2.35 * xScale * ballR, lane * ballR, zLayer),
            new THREE.Vector3(-1.35 * xScale * ballR, s * (mag + 0.12) * ballR, zLayer),
            new THREE.Vector3(-0.68 * ballR, s * (inner ? 1.04 : 1.32) * ballR, zLayer),
            new THREE.Vector3(-0.14 * ballR, s * (inner ? 1.26 : 1.54) * ballR, zLayer),
            new THREE.Vector3(0.68 * xScale * ballR, s * (inner ? 1.58 : 1.84) * ballR, zLayer),
            new THREE.Vector3(1.58 * xScale * ballR, s * (inner ? 1.44 : 1.72) * ballR, zLayer),
            new THREE.Vector3(2.45 * xScale * ballR, s * (inner ? 1.74 : 1.96) * ballR, zLayer)
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 30, ballR * 0.044, 6, false),
          streamMats[idx % 2]
        );
        unit.add(tube);

        for (let bIdx = 0; bIdx < 2; bIdx++) {
          const bead = new THREE.Mesh(beadGeo, beadMat);
          unit.add(bead);
          animData.flowBeads.push({
            mesh: bead,
            curve,
            offset: (idx * 0.21 + bIdx * 0.5) % 1,
            speed: 0.52,
          });
        }
      });

      // Wide chaotic low-pressure red wake volume behind ball (+x side)
      const wakeMat = new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#dc2626',
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const wakeLen = ballR * 1.95 * xScale;
      const wakeCone = new THREE.Mesh(
        new THREE.CylinderGeometry(ballR * 0.88, ballR * 1.46, wakeLen, 18, 1, true),
        wakeMat
      );
      wakeCone.rotation.z = Math.PI / 2;
      wakeCone.position.set(ballR * 0.48 + wakeLen * 0.5, 0, 0);
      unit.add(wakeCone);
      animData.wakeCones.push({ mat: wakeMat });

      // 3 pulsing chaotic red vortex torus rings drifting aft inside the wide wake
      const vortexGeo = new THREE.TorusGeometry(ballR * 0.56, ballR * 0.056, 8, 20);
      for (let i = 0; i < 3; i++) {
        const vMat = new THREE.MeshStandardMaterial({
          color: '#ff4d5a',
          emissive: '#ef4444',
          emissiveIntensity: 1.05,
          transparent: true,
          opacity: 0.65,
          roughness: 0.28,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(vortexGeo, vMat);
        ring.rotation.y = Math.PI / 2;
        unit.add(ring);
        animData.wakeRings.push({ mesh: ring, mat: vMat, idx: i, ballR, xScale });
      }

      // Red backward drag arrow (+x direction pulling ball aft)
      const dragMat = new THREE.MeshStandardMaterial({
        color: '#ff3b30',
        emissive: '#ef4444',
        emissiveIntensity: 1.15,
        roughness: 0.24,
      });
      const dragArrow = new THREE.Group();
      const dragShaftLen = ballR * 0.72 * xScale;
      const dragHeadLen = ballR * 0.36;
      const dragShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(ballR * 0.068, ballR * 0.068, dragShaftLen, 10),
        dragMat
      );
      dragShaft.rotation.z = -Math.PI / 2;
      dragShaft.position.x = dragShaftLen * 0.5;
      const dragHead = new THREE.Mesh(
        new THREE.ConeGeometry(ballR * 0.175, dragHeadLen, 12),
        dragMat
      );
      dragHead.rotation.z = -Math.PI / 2;
      dragHead.position.x = dragShaftLen + dragHeadLen * 0.45;
      dragArrow.add(dragShaft, dragHead);
      const dragBaseX = ballR * 1.12;
      dragArrow.position.set(dragBaseX, 0, ballR * 0.48);
      unit.add(dragArrow);
      animData.dragArrows.push({ group: dragArrow, mat: dragMat, baseX: dragBaseX, ballR });

      return unit;
    };

    const buildDimpledUnit = (ballR: number, xScale = 1.0, compactLift = false): THREE.Group => {
      const unit = new THREE.Group();

      // 336-dimple golf ball with visible backspin
      const ballPivot = new THREE.Group();
      ballPivot.rotation.y = 0.24;
      unit.add(ballPivot);

      const ballGeo = new THREE.SphereGeometry(ballR, 34, 26);
      const ballMesh = new THREE.Mesh(ballGeo, dimpledBallMat);
      ballMesh.castShadow = true;
      ballMesh.receiveShadow = true;
      addOutlineMesh(ballMesh, ballGeo, outlineMat);
      ballPivot.add(ballMesh);
      animData.spinBalls.push(ballMesh);

      // 7 glowing cyan turbulent boundary-layer streamlines hugging tightly to ~128 deg
      const cyanMats = [
        new THREE.MeshStandardMaterial({
          color: '#22d3ee',
          emissive: '#06b6d4',
          emissiveIntensity: 0.88,
          roughness: 0.22,
        }),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0284c7',
          emissiveIntensity: 0.82,
          roughness: 0.24,
        }),
      ];

      const lanes = [-0.94, -0.62, -0.3, 0.0, 0.3, 0.62, 0.94];
      const beadGeo = new THREE.SphereGeometry(ballR * 0.07, 8, 6);
      const beadMat = new THREE.MeshStandardMaterial({
        color: '#ecfeff',
        emissive: '#67e8f9',
        emissiveIntensity: 1.5,
        roughness: 0.15,
      });

      lanes.forEach((lane, idx) => {
        const zLayer = (idx - 3) * 0.05 * ballR;
        const pts: THREE.Vector3[] = [];
        if (Math.abs(lane) < 0.01) {
          pts.push(
            new THREE.Vector3(-2.35 * xScale * ballR, 0.0, 0.24 * ballR),
            new THREE.Vector3(-1.32 * xScale * ballR, 0.14 * ballR, 0.26 * ballR),
            new THREE.Vector3(-0.76 * ballR, 0.88 * ballR, 0.24 * ballR),
            new THREE.Vector3(0.02 * ballR, 1.14 * ballR, 0.2 * ballR),
            new THREE.Vector3(0.66 * ballR, 0.88 * ballR, 0.14 * ballR),
            new THREE.Vector3(1.24 * xScale * ballR, 0.26 * ballR, 0.08 * ballR),
            new THREE.Vector3(1.92 * xScale * ballR, 0.04 * ballR, 0.04 * ballR),
            new THREE.Vector3(2.45 * xScale * ballR, -0.08 * ballR, 0.0)
          );
        } else {
          const s = lane >= 0 ? 1 : -1;
          const mag = Math.abs(lane);
          const crestY = mag < 0.45 ? 1.13 : mag < 0.75 ? 1.31 : 1.49;
          const attach128Y = mag < 0.45 ? 0.86 : mag < 0.75 ? 1.06 : 1.24;
          const wakeY = mag < 0.45 ? 0.24 : mag < 0.75 ? 0.44 : 0.62;
          const downwash = -0.12;
          pts.push(
            new THREE.Vector3(-2.35 * xScale * ballR, lane * ballR, zLayer),
            new THREE.Vector3(-1.32 * xScale * ballR, s * (mag + 0.1) * ballR, zLayer),
            new THREE.Vector3(-0.68 * ballR, s * (crestY - 0.16) * ballR, zLayer),
            new THREE.Vector3(0.04 * ballR, s * crestY * ballR, zLayer),
            new THREE.Vector3(0.66 * ballR, s * attach128Y * ballR, zLayer),
            new THREE.Vector3(1.26 * xScale * ballR, (s * (wakeY + 0.14) + downwash * 0.6) * ballR, zLayer),
            new THREE.Vector3(1.92 * xScale * ballR, (s * wakeY + downwash) * ballR, zLayer),
            new THREE.Vector3(2.45 * xScale * ballR, (s * (wakeY + 0.03) + downwash * 1.1) * ballR, zLayer)
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 34, ballR * 0.034, 6, false),
          cyanMats[idx % 2]
        );
        unit.add(tube);

        for (let bIdx = 0; bIdx < 2; bIdx++) {
          const bead = new THREE.Mesh(beadGeo, beadMat);
          unit.add(bead);
          animData.flowBeads.push({
            mesh: bead,
            curve,
            offset: (idx * 0.13 + bIdx * 0.5) % 1,
            speed: 0.66,
          });
        }
      });

      // Narrow compact wake core behind dimpled ball
      const compactWakeMat = new THREE.MeshStandardMaterial({
        color: '#22d3ee',
        emissive: '#0891b2',
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const compactWakeLen = ballR * 1.32 * xScale;
      const compactWake = new THREE.Mesh(
        new THREE.CylinderGeometry(ballR * 0.28, ballR * 0.42, compactWakeLen, 14, 1, true),
        compactWakeMat
      );
      compactWake.rotation.z = Math.PI / 2;
      compactWake.position.set(ballR * 0.78 + compactWakeLen * 0.5, -ballR * 0.08, 0);
      unit.add(compactWake);

      // 2 golden curved backspin arc arrows (clockwise viewed from +Z -> top moves +X with flow)
      const spinArrowMat = new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#f59e0b',
        emissiveIntensity: 0.95,
        roughness: 0.25,
      });
      const spinArcGroup = new THREE.Group();
      const topSpinArc = buildCurvedArrow(
        ballR * 1.24,
        Math.PI * 0.76,
        Math.PI * 0.24,
        ballR * 0.038,
        ballR * 0.34,
        spinArrowMat
      );
      const bottomSpinArc = buildCurvedArrow(
        ballR * 1.24,
        -Math.PI * 0.24,
        -Math.PI * 0.76,
        ballR * 0.038,
        ballR * 0.34,
        spinArrowMat
      );
      spinArcGroup.add(topSpinArc, bottomSpinArc);
      unit.add(spinArcGroup);
      animData.spinArcGroups.push({ group: spinArcGroup, mat: spinArrowMat });

      // 1 upward pulsing bright emerald Magnus lift arrow
      const liftMat = new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#34d399',
        emissiveIntensity: 1.15,
        roughness: 0.22,
      });
      const liftArrow = new THREE.Group();
      const shaftLen = ballR * (compactLift ? 0.54 : 0.66);
      const headLen = ballR * (compactLift ? 0.3 : 0.36);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(ballR * 0.068, ballR * 0.082, shaftLen, 10),
        liftMat
      );
      shaft.position.y = shaftLen * 0.5;
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(ballR * 0.18, headLen, 12),
        liftMat
      );
      head.position.y = shaftLen + headLen * 0.5;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(ballR * 0.16, ballR * 0.022, 6, 16),
        liftMat
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = shaftLen * 0.22;
      liftArrow.add(shaft, head, halo);
      const liftBaseY = ballR * (compactLift ? 1.28 : 1.38);
      liftArrow.position.set(0, liftBaseY, ballR * 0.18);
      unit.add(liftArrow);
      animData.liftArrows.push({ group: liftArrow, mat: liftMat, baseY: liftBaseY, ballR });

      return unit;
    };

    if (flowMode === 'smooth') {
      const sUnit = buildSmoothUnit(0.56, 1.0);
      assembly.add(sUnit);
    } else if (flowMode === 'dimpled') {
      const dUnit = buildDimpledUnit(0.56, 1.0, false);
      assembly.add(dUnit);
    } else {
      // Side-by-side comparison: Smooth Ball on left (x = -0.68) vs 336-Dimpled Ball on right (x = +0.68)
      const sUnit = buildSmoothUnit(0.3, 0.82);
      sUnit.position.set(-0.68, 0, 0);
      assembly.add(sUnit);

      const dividerMat = new THREE.MeshStandardMaterial({
        color: '#64748b',
        emissive: '#38bdf8',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.55,
        roughness: 0.3,
      });
      const divider = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.48, 0.018), dividerMat);
      divider.position.set(0.02, 0, 0);
      assembly.add(divider);

      const dUnit = buildDimpledUnit(0.3, 0.82, true);
      dUnit.position.set(0.68, 0, 0);
      assembly.add(dUnit);
    }

    customUpdater = (tSec) => {
      const data = group.userData.golfAirflow as typeof animData;
      const spinSpeed = spec.mechanicalMotion?.speed ?? 4.4;

      for (const ball of data.spinBalls) {
        ball.rotation.z = -tSec * spinSpeed;
      }
      for (const wc of data.wakeCones) {
        wc.mat.opacity = 0.17 + 0.07 * Math.sin(tSec * 4.8);
      }
      for (const b of data.flowBeads) {
        const u = (tSec * b.speed + b.offset) % 1;
        b.curve.getPointAt(u, b.mesh.position);
        const edgeFade = Math.sin(u * Math.PI);
        b.mesh.scale.setScalar(0.45 + 0.65 * edgeFade);
      }
      for (const v of data.wakeRings) {
        const u = (tSec * 0.55 + v.idx / 3) % 1;
        v.mesh.position.set(
          v.ballR * (0.7 + u * 1.62 * v.xScale),
          Math.sin(u * Math.PI * 2 + v.idx * 2.1) * v.ballR * 0.18,
          Math.cos(u * Math.PI * 2 + v.idx * 1.7) * v.ballR * 0.1
        );
        const sc = 0.72 + u * 0.66;
        v.mesh.scale.setScalar(sc);
        v.mesh.rotation.x = Math.sin(tSec * 2.6 + v.idx * 2.0) * 0.28;
        v.mesh.rotation.z = tSec * (v.idx % 2 === 0 ? 1.8 : -1.8);
        v.mat.opacity = Math.sin(u * Math.PI) * 0.74;
      }
      for (const sa of data.spinArcGroups) {
        sa.group.rotation.z = Math.sin(tSec * 3.8) * 0.08;
        sa.mat.emissiveIntensity = 0.85 + 0.35 * Math.sin(tSec * 5.2);
      }
      for (const la of data.liftArrows) {
        const liftPulse = Math.sin(tSec * 4.2);
        la.group.position.y = la.baseY + liftPulse * la.ballR * 0.09;
        la.group.scale.setScalar(1 + liftPulse * 0.06);
        la.mat.emissiveIntensity = 1.0 + 0.45 * Math.abs(liftPulse);
      }
      for (const da of data.dragArrows) {
        const dragPulse = Math.sin(tSec * 4.8);
        da.group.position.x = da.baseX + dragPulse * da.ballR * 0.08;
        da.mat.emissiveIntensity = 0.95 + 0.45 * Math.abs(dragPulse);
      }
    };
    customUpdater(0, 0);
  } else if (spec.kind === 'blueprint_board') {
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.08), makeMaterial('#14284b', 'matte_clay'));
    board.position.y = 1.45;
    const border = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.45, 0.05), accentMat);
    border.position.set(0, 1.45, -0.03);
    const standL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), darkMetalMat);
    standL.position.set(-0.78, 0.7, 0);
    const standR = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), darkMetalMat);
    standR.position.set(0.78, 0.7, 0);
    group.add(board, border, standL, standR);
  } else if (spec.kind === 'pedestal' || spec.kind === 'crate') {
    const geo = spec.kind === 'pedestal'
      ? new THREE.CylinderGeometry(0.58, 0.66, 0.65, 24)
      : new THREE.BoxGeometry(0.85, 0.85, 0.85);
    const m = new THREE.Mesh(geo, mainMat);
    m.position.y = spec.kind === 'pedestal' ? 0.325 : 0.425;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  } else {
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 2), mainMat);
    orb.position.y = 0.85;
    orb.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 12, 28), accentMat);
    ring.position.y = 0.85;
    group.add(orb, ring);
    customUpdater = (tSec) => {
      orb.rotation.y = tSec * 1.4;
      ring.rotation.x = tSec * 1.9;
      ring.rotation.y = tSec * 0.9;
    };
  }

  return {
    spec,
    group,
    update: (tSec, progress) => {
      if (customUpdater) {
        customUpdater(tSec, progress);
      } else if (spec.mechanicalMotion) {
        const m = spec.mechanicalMotion;
        const ph = m.phase ?? 0;
        if (m.type === 'rotate_y') group.rotation.y = spec.rotation.y + tSec * m.speed + ph;
        else if (m.type === 'rotate_z') group.rotation.z = spec.rotation.z + tSec * m.speed + ph;
        else if (m.type === 'oscillate_y') group.position.y = spec.position.y + Math.sin(tSec * m.speed + ph) * m.amplitude;
        else if (m.type === 'oscillate_x') group.position.x = spec.position.x + Math.sin(tSec * m.speed + ph) * m.amplitude;
        else if (m.type === 'pulse') group.scale.setScalar(spec.scale * (1 + Math.sin(tSec * m.speed + ph) * m.amplitude * 0.25));
      }
    },
  };
}

function pickSkyDomeStyle(
  env: SceneSpec['environment']
): 'storm_city' | 'dawn_city' | 'night_stars' | 'sunset_canyon' | 'interior_warm' {
  if (env.timeOfDay === 'dawn') return 'dawn_city';
  if (env.preset === 'skyscraper_atrium' || env.preset === 'skyline_storm' || env.preset === 'observation_cafe') {
    return 'storm_city';
  }
  if (env.preset === 'historical_hall') return 'interior_warm';
  if (env.preset === 'space_station') return 'night_stars';
  if (env.preset === 'railroad_canyon') return 'sunset_canyon';
  if (env.timeOfDay === 'night') return 'night_stars';
  if (env.timeOfDay === 'sunset') return 'sunset_canyon';
  if (env.timeOfDay === 'interior') return 'interior_warm';
  return 'storm_city';
}

function addIBeamColumn(
  sc: THREE.Scene,
  x: number,
  z: number,
  height: number,
  mat: THREE.Material
): void {
  const colGroup = new THREE.Group();
  colGroup.position.set(x, height * 0.5, z);
  const web = new THREE.Mesh(new THREE.BoxGeometry(0.11, height, 0.28), mat);
  const flFront = new THREE.Mesh(new THREE.BoxGeometry(0.32, height, 0.065), mat);
  flFront.position.z = 0.14;
  const flBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, height, 0.065), mat);
  flBack.position.z = -0.14;
  web.castShadow = true;
  flFront.castShadow = true;
  colGroup.add(web, flFront, flBack);
  sc.add(colGroup);
}

function addSteelStrut(
  sc: THREE.Scene,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material
): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(_armUp, dir.normalize());
  sc.add(mesh);
}

function addDistantSkylineSilhouette(sc: THREE.Scene, isDawn: boolean): void {
  const winPBR = getProceduralPBR(
    'skyscraper_windows',
    isDawn ? '#3b4c6b' : '#0f1b2e',
    isDawn ? '#fed7aa' : '#93c5fd',
    2,
    4
  );
  const bldgMat = new THREE.MeshStandardMaterial({
    map: winPBR.map,
    emissive: isDawn ? '#fbbf24' : '#38bdf8',
    emissiveMap: winPBR.map,
    emissiveIntensity: isDawn ? 0.22 : 0.48,
    roughness: 0.65,
    metalness: 0.3,
  });
  const towers: Array<[number, number, number, number, number]> = [
    [-4.8, -9.5, 1.4, 7.2, 1.4],
    [-3.1, -10.8, 1.2, 9.4, 1.2],
    [-1.4, -12.0, 1.5, 6.8, 1.5],
    [0.5, -11.5, 1.3, 8.6, 1.3],
    [2.3, -10.2, 1.4, 7.8, 1.4],
    [4.2, -9.2, 1.6, 8.9, 1.6],
  ];
  for (const [tx, tz, tw, th, td] of towers) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), bldgMat);
    b.position.set(tx, th * 0.5 - 1.2, tz);
    sc.add(b);
  }
}

function buildArchitecturalEnvironment(sc: THREE.Scene, env: SceneSpec['environment']): void {
  const isStorm = (env.rainIntensity ?? 0) > 0;
  const isDawn = env.timeOfDay === 'dawn';

  if (env.preset === 'skyscraper_atrium') {
    // Floors 87-92 Observation Chamber (enclosed tightly inside x ∈ [-2.2, +2.2] for 9:16 portrait!)
    const granitePBR = getProceduralPBR('granite_floor_tiles', env.floorColor || '#263142', '#475569', 8, 8);
    const floorMat = new THREE.MeshStandardMaterial({
      map: granitePBR.map,
      bumpMap: granitePBR.bumpMap,
      roughnessMap: granitePBR.roughnessMap,
      roughness: 0.42,
      metalness: 0.24,
      bumpScale: 0.025,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    sc.add(floor);

    // Circular observation deck border + yellow/black perimeter hazard ring
    const deckRingMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.65, roughness: 0.35 });
    const deckBorder = new THREE.Mesh(new THREE.RingGeometry(1.62, 2.38, 48), deckRingMat);
    deckBorder.rotation.x = -Math.PI / 2;
    deckBorder.position.y = 0.008;
    sc.add(deckBorder);

    const hazMat = new THREE.MeshStandardMaterial({
      map: createHazardStripeTexture(20, 1),
      roughness: 0.55,
      metalness: 0.2,
    });
    const hazRing = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.66, 48), hazMat);
    hazRing.rotation.x = -Math.PI / 2;
    hazRing.position.y = 0.012;
    sc.add(hazRing);

    // Warm architectural recessed uplight pods around damper pit rim
    const podMat = new THREE.MeshStandardMaterial({
      color: '#fde68a',
      emissive: '#f59e0b',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.04, 14), podMat);
      pod.position.set(Math.cos(a) * 1.76, 0.02, Math.sin(a) * 1.76);
      sc.add(pod);
    }

    // Structural brushed-steel I-beam columns at x = ±1.95 + diagonal X-bracing trusses
    const trussPBR = getProceduralPBR('brushed_steel_truss', '#334155', '#64748b', 1, 4);
    const steelMat = new THREE.MeshStandardMaterial({
      map: trussPBR.map,
      bumpMap: trussPBR.bumpMap,
      metalness: 0.74,
      roughness: 0.34,
      bumpScale: 0.03,
    });
    for (const sx of [-1.95, 1.95]) {
      addIBeamColumn(sc, sx, -2.2, 5.8, steelMat);
      addIBeamColumn(sc, sx, 0.35, 5.8, steelMat);
      // Diagonal side X-bracing between front & rear columns
      addSteelStrut(sc, new THREE.Vector3(sx, 0.3, -2.2), new THREE.Vector3(sx, 4.8, 0.35), 0.055, steelMat);
      addSteelStrut(sc, new THREE.Vector3(sx, 4.8, -2.2), new THREE.Vector3(sx, 0.3, 0.35), 0.055, steelMat);
    }
    // Rear upper X-bracing frame
    addSteelStrut(sc, new THREE.Vector3(-1.95, 3.0, -2.25), new THREE.Vector3(1.95, 5.35, -2.25), 0.05, steelMat);
    addSteelStrut(sc, new THREE.Vector3(1.95, 3.0, -2.25), new THREE.Vector3(-1.95, 5.35, -2.25), 0.05, steelMat);

    // Upper ceiling suspension truss frame at y = 5.4
    const ceilBeamA = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 0.34), steelMat);
    ceilBeamA.position.set(0, 5.4, -2.2);
    const ceilBeamB = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 0.34), steelMat);
    ceilBeamB.position.set(0, 5.4, 0.35);
    const ceilBeamL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 4.4), steelMat);
    ceilBeamL.position.set(-1.95, 5.4, -1.0);
    const ceilBeamR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 4.4), steelMat);
    ceilBeamR.position.set(1.95, 5.4, -1.0);
    const ceilRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.14, 10, 28), steelMat);
    ceilRing.rotation.x = Math.PI / 2;
    ceilRing.position.set(0, 5.32, -0.6);
    sc.add(ceilBeamA, ceilBeamB, ceilBeamL, ceilBeamR, ceilRing);

    // Curved floor-to-ceiling glass curtain-wall windows behind at z = -3.6
    const mullionMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.72, roughness: 0.32 });
    const glassMat = isStorm
      ? (() => {
          const rg = getProceduralPBR('rain_glass', '#1e3a5f', '#93c5fd', 4, 3);
          return new THREE.MeshPhysicalMaterial({
            map: rg.map,
            bumpMap: rg.bumpMap,
            bumpScale: 0.02,
            transparent: true,
            opacity: 0.36,
            roughness: 0.14,
            metalness: 0.18,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
        })()
      : new THREE.MeshPhysicalMaterial({
          color: isDawn ? '#fde68a' : '#bae6fd',
          transparent: true,
          opacity: 0.16,
          roughness: 0.08,
          metalness: 0.15,
          side: THREE.DoubleSide,
          depthWrite: false,
        });

    const cwRadius = 4.2;
    const cwCenterZ = 0.6; // arc rear apex sits right at z = 0.6 - 4.2 = -3.6!
    const curtainGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(cwRadius, cwRadius, 6.2, 28, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      glassMat
    );
    curtainGlass.position.set(0, 3.1, cwCenterZ);
    sc.add(curtainGlass);

    // Dark aluminum vertical mullions + horizontal transom beams along curtain wall
    for (let m = 0; m <= 8; m++) {
      const a = Math.PI * 0.68 + (m / 8) * Math.PI * 0.64;
      const mx = Math.sin(a) * (cwRadius - 0.04);
      const mz = cwCenterZ + Math.cos(a) * (cwRadius - 0.04);
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.085, 6.2, 0.12), mullionMat);
      mullion.position.set(mx, 3.1, mz);
      mullion.rotation.y = a;
      sc.add(mullion);
    }
    for (const ty of [0.18, 2.35, 4.45]) {
      const transom = new THREE.Mesh(
        new THREE.TorusGeometry(cwRadius - 0.04, 0.055, 8, 32, Math.PI * 0.64),
        mullionMat
      );
      transom.rotation.x = Math.PI / 2;
      transom.rotation.z = Math.PI * 0.18;
      transom.position.set(0, ty, cwCenterZ);
      sc.add(transom);
    }

    // Circular brushed-steel & glass observation catwalk handrail at y = 0.95
    const railRadius = 2.02;
    const railChromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 });
    const railGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.22,
      roughness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    // Rear & side arc (leaving camera front open)
    const railArc = new THREE.Mesh(
      new THREE.TorusGeometry(railRadius, 0.032, 10, 36, Math.PI * 1.18),
      railChromeMat
    );
    railArc.rotation.x = Math.PI / 2;
    railArc.rotation.z = Math.PI * 0.91;
    railArc.position.set(0, 0.95, -0.2);
    sc.add(railArc);

    const railGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(railRadius, railRadius, 0.78, 28, 1, true, Math.PI * 0.41, Math.PI * 1.18),
      railGlassMat
    );
    railGlass.position.set(0, 0.52, -0.2);
    sc.add(railGlass);

    for (let s = 0; s <= 10; s++) {
      const a = Math.PI * 0.41 + (s / 10) * Math.PI * 1.18;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.96, 8), railChromeMat);
      post.position.set(Math.sin(a) * railRadius, 0.48, -0.2 + Math.cos(a) * railRadius);
      sc.add(post);
    }

    // Distant glowing city skyline visible outside the curtain wall
    addDistantSkylineSilhouette(sc, isDawn);
  } else if (env.preset === 'skyline_storm') {
    // Dense 3-tier glowing neon metropolis surrounding the hero supertall tower
    const asphaltPBR = getProceduralPBR('concrete_asphalt', '#111827', '#1e293b', 12, 12);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({
        map: asphaltPBR.map,
        bumpMap: asphaltPBR.bumpMap,
        roughness: 0.42,
        metalness: 0.22,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    sc.add(ground);

    const warmWinPBR = getProceduralPBR('skyscraper_windows', '#16243a', '#fbbf24', 2, 4);
    const coolWinPBR = getProceduralPBR('skyscraper_windows', '#132036', '#38bdf8', 2, 4);
    const warmTowerMat = new THREE.MeshStandardMaterial({
      map: warmWinPBR.map,
      bumpMap: warmWinPBR.bumpMap,
      emissive: '#fbbf24',
      emissiveMap: warmWinPBR.map,
      emissiveIntensity: 0.55,
      metalness: 0.48,
      roughness: 0.32,
    });
    const coolTowerMat = new THREE.MeshStandardMaterial({
      map: coolWinPBR.map,
      bumpMap: coolWinPBR.bumpMap,
      emissive: '#38bdf8',
      emissiveMap: coolWinPBR.map,
      emissiveIntensity: 0.52,
      metalness: 0.52,
      roughness: 0.30,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

    const addTower = (x: number, z: number, w: number, h: number, d: number, cool: boolean, spire = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cool ? coolTowerMat : warmTowerMat);
      m.position.set(x, h * 0.5, z);
      sc.add(m);
      if (spire) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.9, 6), coolTowerMat);
        sp.position.set(x, h + 0.45, z);
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), beaconMat);
        b.position.set(x, h + 0.92, z);
        sc.add(sp, b);
      }
    };

    // Tier 1: Left flank (x = -2.8..-1.8)
    addTower(-2.15, -2.8, 1.05, 4.4, 1.1, false, true);
    addTower(-2.65, -4.4, 1.25, 6.2, 1.2, true, true);
    addTower(-1.95, -5.4, 1.1, 5.2, 1.1, false);
    addTower(-2.75, -1.6, 0.95, 3.6, 0.95, true);

    // Tier 1: Right flank (x = 1.8..2.8)
    addTower(2.1, -2.6, 1.05, 4.1, 1.05, true, true);
    addTower(2.65, -4.2, 1.25, 6.0, 1.2, false, true);
    addTower(1.95, -5.3, 1.1, 5.0, 1.1, true);
    addTower(2.75, -1.5, 0.95, 3.4, 0.95, false);

    // Tier 2 & 3: Deep metropolis wall (z = -8..-15)
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      const bx = lerp(-7.5, 7.5, u);
      const bz = -8.2 - ((i * 7) % 7) * 1.05;
      const bw = 1.1 + ((i * 3) % 4) * 0.25;
      const bh = 4.2 + ((i * 5) % 6) * 0.95;
      addTower(bx, bz, bw, bh, bw, i % 2 === 0, i % 3 === 0);
    }
  } else if (env.preset === 'observation_cafe') {
    // 89th-Floor Macro Cafe Table (top surface at exact y = 0.72!)
    const woodPBR = getProceduralPBR('warm_cafe_wood', '#6b4226', '#925d36', 2, 2);
    const tableMat = new THREE.MeshStandardMaterial({
      map: woodPBR.map,
      bumpMap: woodPBR.bumpMap,
      roughnessMap: woodPBR.roughnessMap,
      roughness: 0.45,
      metalness: 0.06,
      bumpScale: 0.02,
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a13e', metalness: 0.82, roughness: 0.24 });

    const tabletop = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 2.2), tableMat);
    tabletop.position.set(0, 0.66, 0.15); // top face sits cleanly at y = 0.72!
    tabletop.receiveShadow = true;
    sc.add(tabletop);

    const tableTrim = new THREE.Mesh(new THREE.BoxGeometry(4.44, 0.035, 2.24), brassMat);
    tableTrim.position.set(0, 0.61, 0.15);
    sc.add(tableTrim);

    // Granite floor below table
    const gPBR = getProceduralPBR('granite_floor_tiles', '#1e293b', '#334155', 6, 6);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ map: gPBR.map, bumpMap: gPBR.bumpMap, roughness: 0.5 })
    );
    floor.rotation.x = -Math.PI / 2;
    sc.add(floor);

    // Window sill + dark aluminum mullions at z = -1.6
    const mullionMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.7, roughness: 0.35 });
    const sill = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.16, 0.36), mullionMat);
    sill.position.set(0, 0.64, -1.6);
    sc.add(sill);
    for (const mx of [-1.45, -0.48, 0.48, 1.45]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.075, 4.8, 0.11), mullionMat);
      m.position.set(mx, 2.8, -1.6);
      sc.add(m);
    }
    for (const my of [1.95, 3.25]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.07, 0.11), mullionMat);
      t.position.set(0, my, -1.6);
      sc.add(t);
    }

    // Window glass pane (rain_glass during storm, warm sunlit crystal during dawn)
    const winGlassMat = isStorm
      ? (() => {
          const rg = getProceduralPBR('rain_glass', '#1e3a5f', '#93c5fd', 3, 2);
          return new THREE.MeshPhysicalMaterial({
            map: rg.map,
            bumpMap: rg.bumpMap,
            bumpScale: 0.025,
            transparent: true,
            opacity: 0.42,
            roughness: 0.14,
            metalness: 0.15,
            depthWrite: false,
          });
        })()
      : new THREE.MeshPhysicalMaterial({
          color: '#fef3c7',
          transparent: true,
          opacity: 0.14,
          roughness: 0.06,
          metalness: 0.1,
          depthWrite: false,
        });
    const winPane = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 4.8), winGlassMat);
    winPane.position.set(0, 2.9, -1.65);
    sc.add(winPane);

    // Warm glowing brass cafe table lamp on edge
    const lampGroup = new THREE.Group();
    lampGroup.position.set(0.95, 0.72, -0.35);
    const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.04, 20), brassMat);
    lBase.position.y = 0.02;
    const lStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 12), brassMat);
    lStem.position.y = 0.24;
    const lShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.19, 0.20, 20, 1, true),
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: isDawn ? 0.65 : 1.35,
        roughness: 0.4,
        side: THREE.DoubleSide,
      })
    );
    lShade.position.y = 0.46;
    const lampLight = new THREE.PointLight('#fbbf24', isDawn ? 0.6 : 1.5, 3.8);
    lampLight.position.set(0, 0.36, 0);
    lampGroup.add(lBase, lStem, lShade, lampLight);
    sc.add(lampGroup);

    addDistantSkylineSilhouette(sc, isDawn);
  } else if (env.preset === 'damper_pit') {
    // Floor-Level Hydraulic Piston Pit directly under the sphere
    const pitPBR = getProceduralPBR('hazard_concrete_pit', env.floorColor || '#272c35', '#f59e0b', 5, 5);
    const pitMat = new THREE.MeshStandardMaterial({
      map: pitPBR.map,
      bumpMap: pitPBR.bumpMap,
      roughnessMap: pitPBR.roughnessMap,
      roughness: 0.72,
      metalness: 0.22,
      bumpScale: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), pitMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    sc.add(floor);

    // Yellow-black safety chevron border strips
    const hazMat = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(10, 1), roughness: 0.6 });
    for (const hz of [-1.85, 1.55]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.24), hazMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.01, hz);
      sc.add(strip);
    }

    // Dark recessed steel drainage grates
    const grateMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.8, roughness: 0.4 });
    for (const gx of [-1.25, 1.25]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.03, 1.25), grateMat);
      frame.position.set(gx, 0.015, 0.55);
      sc.add(frame);
      for (let b = -4; b <= 4; b++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.04), grateMat);
        bar.position.set(gx, 0.02, 0.55 + b * 0.12);
        sc.add(bar);
      }
    }

    // Coiled industrial steel cable spools near corners
    const steelPBR = getProceduralPBR('brushed_steel_truss', '#334155', '#64748b', 2, 2);
    const spoolMat = new THREE.MeshStandardMaterial({ map: steelPBR.map, metalness: 0.75, roughness: 0.35 });
    for (const [sx, sz] of [[-1.48, -2.0], [1.52, -1.75]]) {
      const spool = new THREE.Group();
      spool.position.set(sx, 0, sz);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.44, 18), spoolMat);
      drum.position.y = 0.26;
      const flB = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 20), grateMat);
      flB.position.y = 0.03;
      const flT = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 20), grateMat);
      flT.position.y = 0.49;
      spool.add(drum, flB, flT);
      sc.add(spool);
    }

    // Concrete curb retaining walls enclosing left/right/back (x = ±2.0, z = -3.2)
    const wallPBR = getProceduralPBR('stone_brick', '#333b48', '#475569', 3, 2);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallPBR.map,
      bumpMap: wallPBR.bumpMap,
      roughness: 0.82,
      metalness: 0.1,
      bumpScale: 0.035,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.4, 0.35), wallMat);
    backWall.position.set(0, 2.2, -3.2);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 7.6), wallMat);
    leftWall.position.set(-2.0, 2.2, 0.4);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 7.6), wallMat);
    rightWall.position.set(2.0, 2.2, 0.4);
    sc.add(backWall, leftWall, rightWall);

    // Moody industrial amber under-lighting strips along pit walls
    const workLightMat = new THREE.MeshStandardMaterial({
      color: '#fde68a',
      emissive: '#f59e0b',
      emissiveIntensity: 1.5,
    });
    for (const wx of [-1.80, 1.80]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 3.6), workLightMat);
      strip.position.set(wx, 0.95, -0.8);
      sc.add(strip);
    }
    const pitLight = new THREE.PointLight('#f59e0b', 1.4, 6.5);
    pitLight.position.set(0, 0.85, -1.4);
    sc.add(pitLight);
  } else if (env.preset === 'historical_hall') {
    const stonePBR = getProceduralPBR('stone_brick', '#78716c', '#a8a29e', 2, 4);
    const carpetPBR = getProceduralPBR('woven_carpet', '#991b1b', '#f59e0b', 1, 6);
    const floorPBR = getProceduralPBR('granite_floor_tiles', env.floorColor || '#4a3728', '#57534e', 10, 10);

    const colMat = new THREE.MeshStandardMaterial({ map: stonePBR.map, bumpMap: stonePBR.bumpMap, roughness: 0.82, bumpScale: 0.035 });
    const carpetMat = new THREE.MeshStandardMaterial({ map: carpetPBR.map, bumpMap: carpetPBR.bumpMap, roughness: 0.88, bumpScale: 0.02 });
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.65, roughness: 0.3 });
    const flameMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.MeshStandardMaterial({ map: floorPBR.map, bumpMap: floorPBR.bumpMap, roughness: 0.72, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    sc.add(floor);

    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 16), carpetMat);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.012, -1);
    sc.add(carpet);

    for (const ex of [-1.05, 1.05]) {
      const trim = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 16), goldTrimMat);
      trim.rotation.x = -Math.PI / 2;
      trim.position.set(ex, 0.015, -1);
      sc.add(trim);
    }
    for (const px of [-2.25, 2.25]) {
      for (const pz of [-4.2, -1.2]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 6.2, 16), colMat);
        col.position.set(px, 3.1, pz);
        col.castShadow = true;
        sc.add(col);
        const brazier = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), flameMat);
        brazier.position.set(px * 0.82, 2.55, pz + 0.35);
        sc.add(brazier);
      }
    }
  } else if (env.preset === 'space_station') {
    const hullPBR = getProceduralPBR('brushed_steel_truss', '#242b38', '#475569', 4, 1);
    const hullMat = new THREE.MeshStandardMaterial({
      map: hullPBR.map,
      bumpMap: hullPBR.bumpMap,
      metalness: 0.7,
      roughness: 0.34,
      bumpScale: 0.03,
    });
    const stripMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.95 });
    for (let z = -6; z <= 2; z += 2.2) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.16, 10, 32), hullMat);
      arch.position.set(0, 1.5, z);
      sc.add(arch);
    }
    for (const sx of [-1.8, 1.8]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 9), stripMat);
      strip.position.set(sx, 3.1, -2);
      sc.add(strip);
    }
  } else {
    // Default textured architectural/studio floor using procedural PBR (zero flat untextured planes!)
    const floorKind = (env.preset === 'science_lab' || env.preset === 'warm_studio')
      ? 'granite_floor_tiles'
      : 'concrete_asphalt';
    const floorPBR = getProceduralPBR(floorKind, env.floorColor, undefined, 10, 10);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorPBR.map,
      bumpMap: floorPBR.bumpMap,
      roughnessMap: floorPBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.12,
      bumpScale: 0.025,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    sc.add(floor);

    if (env.floorGrid) {
      const grid = new THREE.GridHelper(32, 32, 0x3b82f6, 0x1e293b);
      grid.position.y = 0.004;
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.28;
      sc.add(grid);
    }
  }
}

function activeCaptionText(scene: SceneSpec, tSec: number): { words: string[]; activeIdx: number } | null {
  if (!scene.overlays.captionsEnabled) return null;
  const text = scene.narration.text.trim();
  if (!text) return null;

  let ts: WordTimestamp[] | undefined = scene.narration.wordTimestamps;
  if (!ts || ts.length === 0) {
    const rawWords = text.split(/\s+/).filter(Boolean);
    const dur = Math.max(1, scene.durationSec - 0.25);
    const step = dur / Math.max(1, rawWords.length);
    ts = rawWords.map((w, i) => ({ word: w, startSec: i * step, endSec: (i + 1) * step }));
  }

  let idx = ts.findIndex((w) => tSec >= w.startSec && tSec <= w.endSec + 0.08);
  if (idx === -1) {
    idx = ts.reduce((acc, w, i) => (tSec >= w.startSec ? i : acc), 0);
  }
  const chunkSize = scene.overlays.captionStyle === 'word_pop' ? 2 : 4;
  const chunkStart = Math.floor(idx / chunkSize) * chunkSize;
  const chunk = ts.slice(chunkStart, chunkStart + chunkSize);
  return { words: chunk.map((c) => c.word), activeIdx: idx - chunkStart };
}

interface CartoonCharacterRig {
  spec: CharacterSpec;
  root: THREE.Group;
  cardMesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
}

function buildCartoonCharacterRig(
  spec: CharacterSpec,
  contactShadowTex: THREE.CanvasTexture | null
): CartoonCharacterRig {
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);
  root.position.set(spec.position.x, spec.position.y, spec.position.z);

  // Soft radial ambient-occlusion contact shadow grounded cleanly on the 3D floor
  const shadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex ?? undefined,
    color: contactShadowTex ? 0xffffff : 0x090d14,
    transparent: true,
    opacity: contactShadowTex ? 0.68 : 0.34,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  // Height 2.16m x Width 1.62m (3:4 exact aspect): feet at canvas y=988/1024 touch world y=0.00m!
  const cardGeo = new THREE.PlaneGeometry(1.62, 2.16);
  const cardMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.04,
    side: THREE.DoubleSide,
  });
  const cardMesh = new THREE.Mesh(cardGeo, cardMat);
  cardMesh.position.y = 1.005;
  cardMesh.renderOrder = 2;
  root.add(cardMesh);

  return { spec, root, cardMesh, canvas, ctx, tex };
}

export class LeorScenePlayer {
  private container: HTMLElement;
  private mode: PlayerMode;
  private width: number;
  private height: number;
  private outputCanvas: HTMLCanvasElement;
  private outCtx: CanvasRenderingContext2D;

  // Quarter-res post-process buffers (fast CPU screen-blend bloom & optional shallow DoF edge softness)
  private bloomCanvas: HTMLCanvasElement;
  private bloomCtx: CanvasRenderingContext2D;
  private dofCanvas: HTMLCanvasElement;
  private dofCtx: CanvasRenderingContext2D;

  // Cached Three.js cinema resources
  private renderer: THREE.WebGLRenderer | null = null;
  private glCanvas: HTMLCanvasElement | null = null;
  private studioEnvMap: THREE.Texture | null = null;
  private toonGradient: THREE.DataTexture | null = null;
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private outlineMat: THREE.ShaderMaterial | null = null;

  // Active scene state
  private threeScene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private charRigs: CharacterRig[] = [];
  private cartoonRigs: CartoonCharacterRig[] = [];
  private animProps: AnimatedProp[] = [];
  private ambientParticles: THREE.Points | null = null;
  private godRayUniforms: { uTime: { value: number } } | null = null;
  private rainLines: THREE.LineSegments | null = null;
  private rainSeeds: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private keyLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private baseKeyColor = new THREE.Color('#ffffff');
  private baseKeyIntensity = 1.5;
  private baseHemiIntensity = 0.6;
  private lightningFlash = 0;
  private currentScene: SceneSpec | null = null;

  constructor(container: HTMLElement, width: number, height: number, mode: PlayerMode = 'three-swiftshader-cpu') {
    this.container = container;
    this.width = width;
    this.height = height;
    this.mode = mode;

    this.outputCanvas = document.createElement('canvas');
    this.outputCanvas.width = width;
    this.outputCanvas.height = height;
    this.outputCanvas.style.width = '100%';
    this.outputCanvas.style.height = '100%';
    this.outputCanvas.style.display = 'block';
    this.outputCanvas.style.objectFit = 'contain';
    this.container.innerHTML = '';
    this.container.appendChild(this.outputCanvas);
    this.outCtx = this.outputCanvas.getContext('2d')!;

    const bw = Math.max(128, Math.round(width / 4));
    const bh = Math.max(128, Math.round(height / 4));
    this.bloomCanvas = document.createElement('canvas');
    this.bloomCanvas.width = bw;
    this.bloomCanvas.height = bh;
    this.bloomCtx = this.bloomCanvas.getContext('2d')!;

    this.dofCanvas = document.createElement('canvas');
    this.dofCanvas.width = bw;
    this.dofCanvas.height = bh;
    this.dofCtx = this.dofCanvas.getContext('2d')!;

    if (mode === 'three-swiftshader-cpu') {
      try {
        // Render WebGL at 0.65x internal resolution without 4x CPU MSAA (3.5x faster on SwiftShader CPU;
        // FFmpeg cas=0.22 + tmix + native 1080x1920 captions & 2D cutaways keep every edge razor-crisp!)
        const glW = Math.max(360, Math.round(width * 0.65));
        const glH = Math.max(360, Math.round(height * 0.65));
        this.glCanvas = document.createElement('canvas');
        this.glCanvas.width = glW;
        this.glCanvas.height = glH;
        this.renderer = new THREE.WebGLRenderer({
          canvas: this.glCanvas,
          antialias: false,
          alpha: true,
          preserveDrawingBuffer: true,
          powerPreference: 'default',
        });
        this.renderer.setSize(glW, glH, false);
        this.renderer.setPixelRatio(1);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.BasicShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.12;

        // Cached studio IBL, cel-shading ramp, radial AO shadow, and uniform screen-space ink outlines
        this.studioEnvMap = createStudioEnvMap(this.renderer);
        this.toonGradient = createSoftToonGradient();
        this.contactShadowTex = createRadialContactShadowTexture();
        this.outlineMat = createScreenSpaceOutlineMaterial(glW, glH, 2.0, 0x10141e);
      } catch {
        this.mode = 'canvas2d-cpu';
        this.renderer = null;
      }
    }
  }

  public getCanvas(): HTMLCanvasElement {
    return this.outputCanvas;
  }

  public getActiveBackend(): PlayerMode {
    return this.mode;
  }

  public resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.outputCanvas.width = width;
    this.outputCanvas.height = height;

    const bw = Math.max(128, Math.round(width / 4));
    const bh = Math.max(128, Math.round(height / 4));
    this.bloomCanvas.width = bw;
    this.bloomCanvas.height = bh;
    this.dofCanvas.width = bw;
    this.dofCanvas.height = bh;

    if (this.renderer && this.glCanvas) {
      const glW = Math.max(360, Math.round(width * 0.65));
      const glH = Math.max(360, Math.round(height * 0.65));
      this.glCanvas.width = glW;
      this.glCanvas.height = glH;
      this.renderer.setSize(glW, glH, false);
      if (this.outlineMat?.uniforms?.uResolution?.value) {
        this.outlineMat.uniforms.uResolution.value.set(glW, glH);
      }
    }
    if (this.camera) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
  }

  public loadScene(scene: SceneSpec): void {
    this.currentScene = scene;
    this.charRigs = [];
    this.cartoonRigs = [];
    this.animProps = [];
    this.godRayUniforms = null;
    this.rainLines = null;
    this.rainSeeds = [];
    this.keyLight = null;
    this.hemiLight = null;
    this.lightningFlash = 0;

    if (scene.environment.preset === 'cutaway_2d' || scene.visualStyle === 'diagram_2d') {
      this.threeScene = null;
      return;
    }

    if (this.mode !== 'three-swiftshader-cpu' || !this.renderer) return;

    const sc = new THREE.Scene();
    sc.fog = new THREE.FogExp2(scene.environment.fogColor, scene.environment.fogDensity);
    // NOTE: studioEnvMap is applied directly to metallic hero materials (gold sphere, chrome pistons)
    // instead of global sc.environment so SwiftShader CPU skips costly PMREM cube-UV lookups on matte sets.

    const skyStyle = pickSkyDomeStyle(scene.environment);
    const skyDome = createPaintedSkyDome(scene.environment.skyTop, scene.environment.skyBottom, skyStyle);
    sc.add(skyDome);

    const cam = new THREE.PerspectiveCamera(scene.camera.fov, this.width / this.height, 0.1, 120);
    cam.position.set(scene.camera.startPos.x, scene.camera.startPos.y, scene.camera.startPos.z);
    cam.lookAt(scene.camera.startLookAt.x, scene.camera.startLookAt.y, scene.camera.startLookAt.z);

    // Motivated 3-Light Cinema Rig (rich key-to-shadow contrast, zero flat ambient wash)
    this.baseHemiIntensity = scene.environment.ambientIntensity * 0.68;
    const hemi = new THREE.HemisphereLight(scene.environment.skyTop, scene.environment.floorColor, this.baseHemiIntensity);
    sc.add(hemi);
    this.hemiLight = hemi;

    this.baseKeyIntensity = scene.environment.keyLightIntensity * 1.15;
    this.baseKeyColor.set(scene.environment.keyLightColor);
    const key = new THREE.DirectionalLight(scene.environment.keyLightColor, this.baseKeyIntensity);
    key.position.set(scene.environment.keyLightPos.x, scene.environment.keyLightPos.y, scene.environment.keyLightPos.z);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 35;
    key.shadow.camera.left = -4.4;
    key.shadow.camera.right = 4.4;
    key.shadow.camera.top = 4.4;
    key.shadow.camera.bottom = -4.4;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    sc.add(key);
    this.keyLight = key;

    const rim = new THREE.DirectionalLight(scene.environment.rimLightColor, scene.environment.rimLightIntensity * 1.1);
    rim.position.set(scene.environment.rimLightPos.x, scene.environment.rimLightPos.y, scene.environment.rimLightPos.z);
    sc.add(rim);

    // Volumetric Fresnel God-Ray Light Shaft positioned at window/skylight upper corner
    if (scene.environment.godRayColor && (scene.environment.godRayIntensity ?? 0) > 0) {
      const ray = createVolumetricGodRay(scene.environment.godRayColor, scene.environment.godRayIntensity ?? 0.6);
      ray.mesh.position.set(1.2, 3.6, -1.2);
      ray.mesh.rotation.z = 0.36;
      sc.add(ray.mesh);
      this.godRayUniforms = ray.uniforms;
    }

    // Glowing Full Moon for dramatic night scenes
    if (scene.environment.moonGlow) {
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(0.92, 24, 24),
        new THREE.MeshBasicMaterial({ color: '#fef9c3' })
      );
      moon.position.set(2.4, 4.4, -10.5);
      const halo = new THREE.Mesh(
        new THREE.CircleGeometry(1.7, 28),
        new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      halo.position.set(2.4, 4.4, -10.6);
      sc.add(moon, halo);
    }

    // Enclosed 9:16 Architectural Environments (no floating void!)
    buildArchitecturalEnvironment(sc, scene.environment);

    // Animated 3D Rain Streaks (140 slanted fast-falling LineSegments)
    const rainIntensity = scene.environment.rainIntensity ?? 0;
    if (rainIntensity > 0) {
      const dropCount = 140;
      const posArr = new Float32Array(dropCount * 2 * 3);
      for (let i = 0; i < dropCount; i++) {
        const s1 = Math.sin(i * 19.317 + 1.1) * 43758.5453;
        const s2 = Math.sin(i * 91.743 + 2.7) * 19283.123;
        const s3 = Math.sin(i * 47.129 + 4.3) * 91827.543;
        const s4 = Math.sin(i * 63.881 + 0.5) * 31415.926;
        const rx = ((s1 - Math.floor(s1)) - 0.5) * 9.0;
        const ry = (s2 - Math.floor(s2)) * 7.5;
        const rz = ((s3 - Math.floor(s3)) - 0.5) * 9.0 - 1.2;
        const spd = 9.5 + (s4 - Math.floor(s4)) * 5.5;
        this.rainSeeds.push({ x: rx, y: ry, z: rz, speed: spd });

        const idx = i * 6;
        posArr[idx] = rx;
        posArr[idx + 1] = ry;
        posArr[idx + 2] = rz;
        posArr[idx + 3] = rx - 0.14;
        posArr[idx + 4] = ry - 0.46;
        posArr[idx + 5] = rz;
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const rainMat = new THREE.LineBasicMaterial({
        color: 0xcbe8ff,
        transparent: true,
        opacity: Math.min(0.68, 0.26 + rainIntensity * 0.42),
        depthWrite: false,
      });
      this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
      this.rainLines.frustumCulled = false;
      sc.add(this.rainLines);
    }

    // Floating ambient atmospheric particles (deterministic seeded positions)
    const pCount = 90;
    const positions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 19283.123;
      const s3 = Math.sin(i * 39.425) * 91827.543;
      positions[i * 3] = ((s1 - Math.floor(s1)) - 0.5) * 12;
      positions[i * 3 + 1] = (s2 - Math.floor(s2)) * 5.2 + 0.3;
      positions[i * 3 + 2] = ((s3 - Math.floor(s3)) - 0.5) * 10 - 1.5;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xffe4b5, size: 0.045, transparent: true, opacity: 0.48 });
    this.ambientParticles = new THREE.Points(pGeo, pMat);
    sc.add(this.ambientParticles);

    // Hand-Drawn 2D Cartoon Character Rigs (Rick's Clips / modern animated explainer style)
    for (const ch of scene.characters) {
      const cRig = buildCartoonCharacterRig(ch, this.contactShadowTex);
      sc.add(cRig.root);
      this.cartoonRigs.push(cRig);
    }

    // Sculpted Mechanical & Architectural Props
    for (const prop of scene.props) {
      const ap = buildProceduralProp(prop, this.outlineMat, this.studioEnvMap);
      sc.add(ap.group);
      this.animProps.push(ap);
    }

    this.threeScene = sc;
    this.camera = cam;
  }

  public renderAtTime(tSec: number): void {
    const scene = this.currentScene;
    if (!scene) return;
    const progress = clamp01(tSec / Math.max(0.001, scene.durationSec));
    const ctx = this.outCtx;

    // Full-res 2D Architectural Cutaway / Diagram Mode
    if (scene.environment.preset === 'cutaway_2d' || scene.visualStyle === 'diagram_2d') {
      renderCutaway2DScene(ctx, this.width, this.height, scene, tSec, progress);
      this.drawCaptions(ctx, scene, tSec);
      return;
    }

    // 1. Atmospheric Gradient Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, scene.environment.skyTop);
    bgGrad.addColorStop(1, scene.environment.skyBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    if (this.mode === 'three-swiftshader-cpu' && this.renderer && this.threeScene && this.camera && this.glCanvas) {
      this.updateThreeScene(scene, tSec, progress);
      this.renderer.render(this.threeScene, this.camera);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.glCanvas, 0, 0, this.width, this.height);

      // Brief atmospheric lightning sky flash overlay
      if (this.lightningFlash > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(210, 235, 255, ${(this.lightningFlash * 0.28).toFixed(3)})`;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }

      this.draw3DProjectedLabels(ctx, scene, tSec);
    } else {
      this.renderCanvas2DScene(ctx, scene, tSec, progress);
    }

    // Restrained optical vignette (0.16 alpha so FFmpeg final lens polish doesn't double-darken!)
    const vig = ctx.createRadialGradient(
      this.width / 2, this.height * 0.48, this.width * 0.25,
      this.width / 2, this.height * 0.48, Math.max(this.width, this.height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(5,8,16,0.16)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    // Synchronized kinetic captions
    this.drawCaptions(ctx, scene, tSec);
  }

  private updateThreeScene(scene: SceneSpec, tSec: number, progress: number): void {
    const cam = this.camera!;
    const cameraProgress = productionCameraProgress(scene, progress);
    const camEased = ease(cameraProgress, scene.camera.easing);
    const cPos = scene.camera.midPos
      ? quadBezierVec3(scene.camera.startPos, scene.camera.midPos, scene.camera.endPos, camEased)
      : lerpVec3(scene.camera.startPos, scene.camera.endPos, camEased);
    const cLook = scene.camera.midLookAt
      ? quadBezierVec3(scene.camera.startLookAt, scene.camera.midLookAt, scene.camera.endLookAt, camEased)
      : lerpVec3(scene.camera.startLookAt, scene.camera.endLookAt, camEased);

    if (scene.camera.easing === 'orbit_arc') {
      const arcAngle = (cameraProgress - 0.5) * 0.42;
      const dx = cPos.x - cLook.x;
      const dz = cPos.z - cLook.z;
      cPos.x = cLook.x + dx * Math.cos(arcAngle) - dz * Math.sin(arcAngle);
      cPos.z = cLook.z + dx * Math.sin(arcAngle) + dz * Math.cos(arcAngle);
    }
    if (scene.camera.shakeIntensity && scene.camera.shakeIntensity > 0) {
      const sh = scene.camera.shakeIntensity * 0.04;
      cPos.x += Math.sin(tSec * 29.3) * sh;
      cPos.y += Math.cos(tSec * 33.7) * sh;
    }

    cam.position.set(cPos.x, cPos.y, cPos.z);
    cam.lookAt(cLook.x, cLook.y, cLook.z);

    // Camera Dutch roll (from camera.rollDeg + subtle sway roll during camera shake)
    let rollRad = ((scene.camera.rollDeg ?? 0) * Math.PI) / 180;
    if (scene.camera.shakeIntensity && scene.camera.shakeIntensity > 0) {
      rollRad += Math.sin(tSec * 7.4) * scene.camera.shakeIntensity * 0.022;
    }
    if (Math.abs(rollRad) > 1e-5) {
      cam.rotateZ(rollRad);
    }

    // Animate Volumetric Fresnel God-Ray
    if (this.godRayUniforms) {
      this.godRayUniforms.uTime.value = tSec;
    }

    // Animate 3D Slanted Rain Streaks
    if (this.rainLines && this.rainSeeds.length > 0) {
      const posAttr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < this.rainSeeds.length; i++) {
        const s = this.rainSeeds[i];
        const yRaw = s.y - tSec * s.speed;
        const y = ((yRaw % 7.5) + 7.5) % 7.5;
        const xDrift = ((s.x - tSec * s.speed * 0.28 + 4.5) % 9.0 + 9.0) % 9.0 - 4.5;
        const idx = i * 6;
        arr[idx] = xDrift;
        arr[idx + 1] = y;
        arr[idx + 2] = s.z;
        arr[idx + 3] = xDrift - 0.14;
        arr[idx + 4] = y - 0.46;
        arr[idx + 5] = s.z;
      }
      posAttr.needsUpdate = true;
    }

    // Realistic double-strike lightning flash around lightningAtSec
    if (scene.environment.lightningAtSec !== undefined && this.keyLight && this.hemiLight) {
      const t0 = scene.environment.lightningAtSec;
      const d1 = Math.abs(tSec - t0);
      const d2 = Math.abs(tSec - (t0 + 0.16));
      const flash = clamp01(Math.exp(-(d1 * d1) / 0.0022) + 0.65 * Math.exp(-(d2 * d2) / 0.0014));
      this.lightningFlash = flash;
      if (flash > 0.01) {
        this.keyLight.intensity = this.baseKeyIntensity + flash * 4.5;
        this.hemiLight.intensity = this.baseHemiIntensity + flash * 2.2;
        this.keyLight.color.copy(this.baseKeyColor).lerp(new THREE.Color('#e0f2fe'), flash * 0.85);
      } else {
        this.keyLight.intensity = this.baseKeyIntensity;
        this.hemiLight.intensity = this.baseHemiIntensity;
        this.keyLight.color.copy(this.baseKeyColor);
      }
    } else {
      this.lightningFlash = 0;
    }

    if (this.ambientParticles) {
      this.ambientParticles.rotation.y = tSec * 0.05;
      this.ambientParticles.position.y = Math.sin(tSec * 0.7) * 0.12;
    }

    // Determine speech activity for lip sync
    const cap = activeCaptionText(scene, tSec);
    const isSpeaking = Boolean(cap && tSec < scene.durationSec - 0.18);

    // Update Hand-Drawn 2D Cartoon Character Rigs
    for (const cRig of this.cartoonRigs) {
      const ch = cRig.spec;
      let px = ch.position.x;
      let py = ch.position.y;
      let pz = ch.position.z;

      if (ch.locomotion.type === 'walk_to' && ch.locomotion.targetPos) {
        const wt = ease(progress, 'cubic_in_out');
        px = lerp(ch.position.x, ch.locomotion.targetPos.x, wt);
        pz = lerp(ch.position.z, ch.locomotion.targetPos.z, wt);
      } else if (ch.locomotion.type === 'float_zero_g') {
        py = ch.position.y + Math.sin(tSec * 1.5) * 0.18;
      } else if (ch.locomotion.type === 'recoil') {
        const rt = ease(clamp01((progress - 0.35) * 2.0), 'quad_out');
        pz = ch.position.z - rt * 0.24;
      }

      cRig.root.position.set(px, py, pz);
      // Smoothly face camera around vertical Y axis so hand-drawn comic linework never distorts!
      cRig.cardMesh.rotation.y = Math.atan2(cam.position.x - px, cam.position.z - pz);

      const blinkCycle = (tSec + Math.abs(ch.position.x)) % 3.4;
      const blink = blinkCycle > 3.22 ? Math.sin(((blinkCycle - 3.22) / 0.18) * Math.PI) : 0;
      const gazeX = Math.sin(tSec * 1.3) * 0.65;

      drawCartoonCharacter2D(cRig.ctx, {
        spec: ch,
        tSec,
        progress,
        blink,
        gazeX,
        isSpeaking,
        timeOfDay: scene.environment.timeOfDay || 'interior',
        sceneId: scene.id,
      });
      cRig.tex.needsUpdate = true;
    }

    // Update cel-shaded characters & curved Bezier arms deterministically (legacy fallback)
    for (const rig of this.charRigs) {
      const ch = rig.spec;
      const startP = POSES[ch.startPose] || POSES.neutral;
      const endP = POSES[ch.endPose] || POSES.neutral;
      const poseT = ease(clamp01(progress * 1.15), 'cubic_in_out');
      const p = lerpPose(startP, endP, poseT);

      const breath = Math.sin(tSec * 2.6 + ch.position.x) * 0.025;
      rig.torso.rotation.x = p.torsoLeanX + breath;
      rig.head.rotation.z = p.headTiltZ + Math.sin(tSec * 1.8) * 0.035;
      rig.head.rotation.y = Math.sin(tSec * 1.1) * 0.08;

      // Update curved 3-point QuadraticBezier arms in-place from PoseAngles
      const armSway = Math.sin(tSec * 3.1) * 0.04;
      updateCurvedArm(rig.leftArm, p.lShoulderX, p.lShoulderZ + armSway, p.lElbowX);
      updateCurvedArm(rig.rightArm, p.rShoulderX, p.rShoulderZ - armSway, p.rElbowX);

      // Locomotion
      let px = ch.position.x;
      let py = ch.position.y;
      let pz = ch.position.z;
      let legSwing = 0;

      if (ch.locomotion.type === 'walk_to' && ch.locomotion.targetPos) {
        const wt = ease(progress, 'cubic_in_out');
        px = lerp(ch.position.x, ch.locomotion.targetPos.x, wt);
        pz = lerp(ch.position.z, ch.locomotion.targetPos.z, wt);
        legSwing = Math.sin(tSec * 8.5) * 0.45 * Math.sin(progress * Math.PI);
        rig.hips.position.y = 0.58 + Math.abs(Math.cos(tSec * 8.5)) * 0.035;
      } else if (ch.locomotion.type === 'float_zero_g') {
        py = ch.position.y + Math.sin(tSec * 1.5) * 0.18;
        rig.root.rotation.z = Math.sin(tSec * 0.9) * 0.11;
        rig.hips.position.y = 0.58;
      } else if (ch.locomotion.type === 'react_jump') {
        const jumpArc = Math.sin(clamp01((progress - 0.2) * 2.5) * Math.PI);
        py = ch.position.y + Math.max(0, jumpArc) * 0.28;
        rig.hips.position.y = 0.58;
      } else if (ch.locomotion.type === 'recoil') {
        const rt = ease(clamp01((progress - 0.35) * 2.0), 'quad_out');
        pz = ch.position.z - rt * 0.32;
        rig.hips.position.y = 0.58;
      } else {
        rig.hips.position.y = 0.58 + breath * 0.4;
      }

      rig.root.position.set(px, py, pz);
      rig.lLeg.rotation.x = legSwing;
      rig.rLeg.rotation.x = -legSwing;

      // Natural blinking every ~3.4s + expressive non-overridden comic reactions
      const blinkCycle = (tSec + Math.abs(ch.position.x)) % 3.4;
      const blink = blinkCycle > 3.22 ? Math.sin(((blinkCycle - 3.22) / 0.18) * Math.PI) : 0;
      const talk = isSpeaking ? Math.abs(Math.sin(tSec * 14.5)) * 0.5 : 0;
      const gaze = Math.sin(tSec * 1.3) * 0.65;
      drawFaceExpression(rig.face.ctx, ch.expression, blink, talk, gaze, ch.headStyle);
      rig.face.tex.needsUpdate = true;
    }

    // Update procedural mechanical props
    for (const ap of this.animProps) {
      ap.update(tSec, progress);
    }
  }

  private draw3DProjectedLabels(ctx: CanvasRenderingContext2D, scene: SceneSpec, tSec: number): void {
    const cam = this.camera!;
    const labels = scene.overlays.diagramLabels || [];
    for (const lbl of labels) {
      if (tSec < lbl.appearAtSec || tSec > lbl.disappearAtSec) continue;
      const v = new THREE.Vector3(lbl.worldPos.x, lbl.worldPos.y, lbl.worldPos.z).project(cam);
      if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * this.width;
      const sy = (-v.y * 0.5 + 0.5) * this.height;
      const fadeIn = clamp01((tSec - lbl.appearAtSec) / 0.25);
      const scale = this.width / 1080;

      ctx.save();
      ctx.globalAlpha = fadeIn;
      const accent = lbl.color || '#f59e0b';
      ctx.font = `700 ${Math.round(24 * scale)}px "Inter", "Segoe UI", system-ui, sans-serif`;
      const tw = ctx.measureText(lbl.text).width;
      const padX = 18 * scale;
      const pillW = tw + padX * 2;
      const pillH = 44 * scale;
      const boxX = Math.max(24 * scale, Math.min(this.width - pillW - 24 * scale, sx + 28 * scale));
      const boxY = Math.max(90 * scale, Math.min(this.height - 280 * scale, sy - 42 * scale));

      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(boxX + (boxX < sx ? pillW : 0), boxY + pillH / 2);
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(sx, sy, 6 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(10, 15, 26, 0.86)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1.5, 2.2 * scale);
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, pillW, pillH, 10 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl.text, boxX + padX, boxY + pillH / 2 + 1);
      ctx.restore();
    }
  }

  private renderCanvas2DScene(ctx: CanvasRenderingContext2D, scene: SceneSpec, tSec: number, progress: number): void {
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const floorY = h * 0.72;
    const camEased = ease(productionCameraProgress(scene, progress), scene.camera.easing);
    const camZoom = lerp(0.95, 1.08, camEased);
    const camPanX = lerp(-scene.camera.startPos.x, -scene.camera.endPos.x, camEased) * (w * 0.045);

    ctx.save();
    ctx.translate(cx + camPanX, floorY);
    ctx.scale(camZoom, camZoom);
    ctx.translate(-cx, -floorY);

    ctx.fillStyle = scene.environment.floorColor;
    ctx.fillRect(-w * 0.3, floorY, w * 1.6, h * 0.5);
    if (scene.environment.floorGrid) {
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.22)';
      ctx.lineWidth = 2;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * (w * 0.08), floorY);
        ctx.lineTo(cx + i * (w * 0.22), h * 1.1);
        ctx.stroke();
      }
    }

    for (const p of scene.props) {
      const px = cx + p.position.x * (w * 0.21);
      const py = floorY - p.position.y * (h * 0.14);
      const s = p.scale * (w * 0.21);
      ctx.save();
      ctx.translate(px, py);
      if (p.kind === 'coaster_loop') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(10, s * 0.14);
        ctx.beginPath();
        ctx.ellipse(0, -s * 1.15, s * 0.88, s * 1.28, 0, 0, Math.PI * 2);
        ctx.stroke();
        const a = tSec * 2.4;
        ctx.fillStyle = p.accentColor;
        ctx.beginPath();
        ctx.arc(Math.sin(a) * s * 0.88, -s * 1.15 - Math.cos(a) * s * 1.28, s * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'force_vector' || p.kind === 'callout_arrow') {
        const pulse = 1 + Math.sin(tSec * 4.5) * 0.12;
        ctx.scale(pulse, pulse);
        ctx.strokeStyle = p.accentColor;
        ctx.fillStyle = p.accentColor;
        ctx.lineWidth = Math.max(8, s * 0.12);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -s * 0.95);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.22);
        ctx.lineTo(-s * 0.22, -s * 0.85);
        ctx.lineTo(s * 0.22, -s * 0.85);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'gear_assembly') {
        const a = tSec * (p.mechanicalMotion?.speed ?? 1.8);
        ctx.rotate(a);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, -s * 0.7, s * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'tuned_mass_damper') {
        const sway = Math.sin(tSec * (p.mechanicalMotion?.speed ?? 1.8)) * s * 0.28;
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-s * 0.45, -s * 3.0); ctx.lineTo(sway - s * 0.35, -s * 0.5);
        ctx.moveTo(s * 0.45, -s * 3.0); ctx.lineTo(sway + s * 0.35, -s * 0.5);
        ctx.stroke();
        ctx.fillStyle = '#d99b1e';
        ctx.strokeStyle = '#10141e';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(sway, 0, s * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'golf_ball_airflow') {
        const rawMode = (p.signSubtext || 'compare').trim().toLowerCase();
        const flowMode = rawMode === 'smooth' ? 'smooth' : rawMode === 'dimpled' ? 'dimpled' : 'compare';

        const drawBall2D = (ux: number, cy: number, r: number, dimpled: boolean) => {
          ctx.save();
          ctx.translate(ux, cy);
          // Wake & streamlines
          if (!dimpled) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
            ctx.beginPath();
            ctx.ellipse(r * 1.45, 0, r * 1.15, r * 1.25, 0, 0, Math.PI * 2);
            ctx.fill();
            for (const f of [-0.75, -0.35, 0.35, 0.75]) {
              const sgn = f >= 0 ? 1 : -1;
              ctx.strokeStyle = Math.abs(f) > 0.5 ? '#ef4444' : '#f97316';
              ctx.lineWidth = Math.max(4, r * 0.11);
              ctx.beginPath();
              ctx.moveTo(-r * 2.1, f * r);
              ctx.bezierCurveTo(-r * 0.4, sgn * r * 1.25, r * 0.7, sgn * r * 1.68, r * 2.2, sgn * r * 1.62);
              ctx.stroke();
            }
          } else {
            ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
            ctx.beginPath();
            ctx.ellipse(r * 1.4, r * 0.08, r * 0.9, r * 0.42, 0, 0, Math.PI * 2);
            ctx.fill();
            for (const f of [-0.85, -0.45, 0.45, 0.85]) {
              const sgn = f >= 0 ? 1 : -1;
              ctx.strokeStyle = '#22d3ee';
              ctx.lineWidth = Math.max(3.5, r * 0.09);
              ctx.beginPath();
              ctx.moveTo(-r * 2.1, f * r);
              ctx.bezierCurveTo(-r * 0.2, sgn * r * 1.15, r * 0.7, sgn * r * 0.95, r * 2.2, sgn * r * 0.42 + r * 0.12);
              ctx.stroke();
            }
            // Upward emerald Magnus lift arrow
            const bob = Math.sin(tSec * 4.2) * r * 0.08;
            ctx.strokeStyle = '#10b981';
            ctx.fillStyle = '#10b981';
            ctx.lineWidth = Math.max(5, r * 0.16);
            ctx.beginPath();
            ctx.moveTo(0, -r * 1.25 + bob);
            ctx.lineTo(0, -r * 1.95 + bob);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, -r * 2.25 + bob);
            ctx.lineTo(-r * 0.24, -r * 1.85 + bob);
            ctx.lineTo(r * 0.24, -r * 1.85 + bob);
            ctx.closePath();
            ctx.fill();
          }
          // Golf ball circle
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#10141e';
          ctx.lineWidth = Math.max(4, r * 0.09);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (dimpled) {
            ctx.save();
            ctx.rotate(tSec * 4.2);
            ctx.fillStyle = '#94a3b8';
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * Math.PI * 2;
              const dr = i % 2 === 0 ? r * 0.62 : r * 0.34;
              ctx.beginPath();
              ctx.arc(Math.cos(a) * dr, Math.sin(a) * dr, r * 0.1, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          ctx.restore();
        };

        if (flowMode === 'smooth') {
          drawBall2D(0, -s * 1.45, s * 0.56, false);
        } else if (flowMode === 'dimpled') {
          drawBall2D(0, -s * 1.45, s * 0.56, true);
        } else {
          drawBall2D(-s * 0.68, -s * 1.45, s * 0.3, false);
          drawBall2D(s * 0.68, -s * 1.45, s * 0.3, true);
        }
      } else {
        const bob = Math.sin(tSec * 2.8) * s * 0.08;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-s * 0.55, -s * 1.1 + bob, s * 1.1, s * 1.1, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = p.accentColor;
        ctx.beginPath();
        ctx.arc(0, -s * 0.55 + bob, s * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const ch of scene.characters) {
      const charX = cx + ch.position.x * (w * 0.22);
      const charY = floorY - ch.position.y * (h * 0.14);
      const sc = ch.scale * (w * 0.21);
      const bob = Math.sin(tSec * 3.0) * sc * 0.04;

      ctx.save();
      ctx.translate(charX, charY + bob);

      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 6, sc * 0.45, sc * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#111827';
      ctx.lineWidth = sc * 0.11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-sc * 0.16, -sc * 0.45); ctx.lineTo(-sc * 0.18, 0);
      ctx.moveTo(sc * 0.16, -sc * 0.45); ctx.lineTo(sc * 0.18, 0);
      ctx.stroke();

      ctx.fillStyle = ch.outfitColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(4, sc * 0.055);
      ctx.beginPath();
      ctx.roundRect(-sc * 0.34, -sc * 1.25, sc * 0.68, sc * 0.86, sc * 0.34);
      ctx.fill();
      ctx.stroke();

      const armWave = Math.sin(tSec * 3.8) * 0.18;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = sc * 0.095;
      ctx.beginPath();
      ctx.moveTo(-sc * 0.34, -sc * 1.02); ctx.lineTo(-sc * 0.64, -sc * 0.65 + armWave * sc);
      ctx.moveTo(sc * 0.34, -sc * 1.02); ctx.lineTo(sc * 0.72, -sc * 1.18 - armWave * sc);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(5, sc * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, -sc * 1.56, sc * 0.44, sc * 0.39, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      for (const ex of [-sc * 0.15, sc * 0.15]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, -sc * 1.58, sc * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ex, -sc * 1.58, sc * 0.042, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(0, -sc * 1.36, sc * 0.09, sc * (0.04 + Math.abs(Math.sin(tSec * 13)) * 0.05), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();

    const scale = this.width / 1080;
    for (const lbl of scene.overlays.diagramLabels || []) {
      if (tSec < lbl.appearAtSec || tSec > lbl.disappearAtSec) continue;
      const lx = cx + lbl.worldPos.x * (w * 0.14);
      const ly = floorY - lbl.worldPos.y * (h * 0.14);
      ctx.save();
      ctx.font = `700 ${Math.round(26 * scale)}px "Inter", "Segoe UI", sans-serif`;
      const tw = ctx.measureText(lbl.text).width;
      ctx.fillStyle = 'rgba(10,15,26,0.88)';
      ctx.strokeStyle = lbl.color || '#f59e0b';
      ctx.lineWidth = 2.5 * scale;
      ctx.beginPath();
      ctx.roundRect(lx - tw / 2 - 16 * scale, ly - 22 * scale, tw + 32 * scale, 44 * scale, 10 * scale);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl.text, lx, ly);
      ctx.restore();
    }
  }

  private drawCaptions(ctx: CanvasRenderingContext2D, scene: SceneSpec, tSec: number): void {
    const cap = activeCaptionText(scene, tSec);
    if (!cap || cap.words.length === 0) return;

    const scale = this.width / 1080;
    let fontSize = Math.round((scene.overlays.captionStyle === 'word_pop' ? 78 : 58) * scale);
    ctx.save();
    ctx.font = `900 ${fontSize}px "Inter", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const gap = 42 * scale;
    const minGap = 36 * scale;
    let effectiveGap = gap;
    let wordsW = cap.words.reduce((acc, w) => acc + ctx.measureText(w).width, 0);
    let totalW = wordsW + Math.max(0, cap.words.length - 1) * effectiveGap;
    const maxSafeW = this.width * 0.86;
    if (totalW > maxSafeW && totalW > 0) {
      const shrink = maxSafeW / totalW;
      fontSize = Math.max(24, Math.round(fontSize * shrink));
      ctx.font = `900 ${fontSize}px "Inter", "Segoe UI", Arial, sans-serif`;
      effectiveGap = Math.max(minGap, gap * shrink);
      wordsW = cap.words.reduce((acc, w) => acc + ctx.measureText(w).width, 0);
    }

    const isCutaway2D = scene.environment.preset === 'cutaway_2d' || scene.visualStyle === 'diagram_2d';
    const captionY = this.height * (this.height > this.width ? (isCutaway2D ? 0.87 : 0.74) : 0.84);
    const finalTotalW = wordsW + Math.max(0, cap.words.length - 1) * effectiveGap;
    let cursorX = this.width / 2 - finalTotalW / 2;

    for (let i = 0; i < cap.words.length; i++) {
      const word = cap.words[i];
      const ww = ctx.measureText(word).width;
      const isActive = i === cap.activeIdx;
      const wordCenterX = cursorX + ww / 2;

      ctx.save();
      ctx.translate(wordCenterX, captionY);
      if (isActive && scene.overlays.captionStyle === 'word_pop') {
        ctx.scale(1.08, 1.08);
      }
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(8, 16 * scale);
      ctx.strokeStyle = '#090c12';
      ctx.strokeText(word, 0, 0);

      ctx.fillStyle = isActive ? '#fbbf24' : '#ffffff';
      ctx.fillText(word, 0, 0);
      ctx.restore();

      cursorX += ww + effectiveGap;
    }
    ctx.restore();
  }

  public dispose(): void {
    // Shared textures/materials from proceduralTextures.ts are module-cached; release references cleanly.
    this.studioEnvMap = null;
    this.toonGradient = null;
    this.contactShadowTex = null;
    this.outlineMat = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
