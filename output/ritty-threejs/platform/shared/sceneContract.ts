import { z } from 'zod';
import type { InvariantViolation, SceneSpec, Vec3 } from './types.js';

export const Vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

export const EnvironmentSchema = z.object({
  preset: z.enum([
    'warm_studio', 'space_station', 'railroad_canyon', 'science_lab', 'ocean_storm',
    'cozy_street', 'cutaway_blueprint', 'historical_hall',
    'skyscraper_atrium', 'skyline_storm', 'observation_cafe', 'damper_pit', 'cutaway_2d',
  ]),
  skyTop: z.string(),
  skyBottom: z.string(),
  fogColor: z.string(),
  fogDensity: z.number().min(0).max(0.2),
  floorColor: z.string(),
  floorGrid: z.boolean(),
  ambientLightColor: z.string(),
  ambientIntensity: z.number().min(0).max(4),
  keyLightColor: z.string(),
  keyLightIntensity: z.number().min(0).max(6),
  keyLightPos: Vec3Schema,
  rimLightColor: z.string(),
  rimLightIntensity: z.number().min(0).max(6),
  rimLightPos: Vec3Schema,
  godRayColor: z.string().optional(),
  godRayIntensity: z.number().min(0).max(2).optional(),
  moonGlow: z.boolean().optional(),
  timeOfDay: z.enum(['day', 'sunset', 'night', 'dawn', 'interior']).optional(),
  rainIntensity: z.number().min(0).max(2).optional(),
  lightningAtSec: z.number().min(0).optional(),
});

export const CharacterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.string(),
  assetId: z.string(),
  position: Vec3Schema,
  rotationY: z.number().finite(),
  scale: z.number().min(0.4).max(2.5),
  bodyColor: z.string(),
  outfitColor: z.string(),
  accentColor: z.string(),
  headStyle: z.enum([
    'classic_white', 'visor', 'hat_explorer', 'helmet_astro', 'lab_coat',
    'emperor_crown', 'scholar_bun', 'guard_helmet', 'hard_hat', 'tourist_cap',
    'golfer_visor', 'scientist_glasses', 'victorian_tophat', 'detective_fedora',
    'pilot_headset', 'captain_hat', 'chef_toque', 'hoodie_casual',
    'business_suit', 'athlete_headband',
  ]),
  hairStyle: z.enum(['none', 'short_neat', 'wavy_bangs', 'spiky', 'curly_puff', 'bob', 'ponytail', 'bald_sides']).optional(),
  eyewear: z.enum(['none', 'round_glasses', 'square_glasses', 'sunglasses', 'safety_goggles', 'monocle']).optional(),
  facialHair: z.enum(['none', 'handlebar_mustache', 'neat_mustache', 'goatee', 'full_beard']).optional(),
  handProp: z.enum(['none', 'coffee_mug', 'clipboard', 'smartphone', 'golf_club', 'golf_ball', 'magnifying_glass', 'beaker', 'wrench', 'book', 'microphone']).optional(),
  expression: z.enum(['deadpan', 'curious', 'shocked', 'smug', 'focused', 'happy', 'worried', 'sweat_worry', 'grit_teeth', 'sleeping_zzz']),
  startPose: z.enum(['neutral', 'point_right', 'point_up', 'hands_hips', 'hands_up_shock', 'thinking_chin', 'operating_lever', 'leaning_forward', 'celebrate']),
  endPose: z.enum(['neutral', 'point_right', 'point_up', 'hands_hips', 'hands_up_shock', 'thinking_chin', 'operating_lever', 'leaning_forward', 'celebrate']),
  locomotion: z.object({
    type: z.enum(['idle', 'walk_to', 'lean_in', 'recoil', 'point_at', 'operate', 'float_zero_g', 'react_jump']),
    targetPos: Vec3Schema.optional(),
    speed: z.number().min(0.1).max(10).optional(),
  }),
  keyframes: z.array(z.object({
    timeSec: z.number().min(0),
    position: Vec3Schema.optional(),
    rotationY: z.number().optional(),
    pose: z.enum(['neutral', 'point_right', 'point_up', 'hands_hips', 'hands_up_shock', 'thinking_chin', 'operating_lever', 'leaning_forward', 'celebrate']).optional(),
    expression: z.enum(['deadpan', 'curious', 'shocked', 'smug', 'focused', 'happy', 'worried', 'sweat_worry', 'grit_teeth', 'sleeping_zzz']).optional(),
  })).optional(),
});

export const PropSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum([
    'rail_track', 'train_wheel', 'coaster_loop', 'space_toilet', 'vacuum_tube',
    'gear_assembly', 'piston_engine', 'jar_seismograph', 'cannon_barrel', 'pressure_chamber',
    'wave_surface', 'crate', 'pedestal', 'callout_arrow', 'force_vector',
    'cutaway_housing', 'floating_orb', 'blueprint_board', 'diegetic_sign',
    'tuned_mass_damper', 'skyscraper_tower', 'coffee_cup_ripple', 'hydraulic_damper_ring',
    'telemetry_monitor', 'cutaway_2d_damper', 'wave_cancellation_panel', 'golf_ball_airflow',
  ]),
  position: Vec3Schema,
  rotation: Vec3Schema,
  scale: z.number().min(0.1).max(6),
  color: z.string(),
  accentColor: z.string(),
  material: z.enum(['matte_clay', 'brushed_metal', 'glass_cutaway', 'emissive_accent', 'warm_wood']),
  signText: z.string().optional(),
  signSubtext: z.string().optional(),
  mountStyle: z.enum(['post', 'wall_centered']).optional(),
  telemetry: z.object({
    header: z.string().optional(),
    badge: z.string().optional(),
    accentColor: z.string().optional(),
    leftLabel: z.string().optional(),
    leftValue: z.string().optional(),
    rightLabel: z.string().optional(),
    rightValue: z.string().optional(),
  }).optional(),
  cutawayRange: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
  mechanicalMotion: z.object({
    type: z.enum(['rotate_z', 'rotate_y', 'oscillate_x', 'oscillate_y', 'expand_explode', 'flow_particles', 'orbit', 'recoil', 'pulse']),
    speed: z.number().min(0).max(20),
    amplitude: z.number().min(0).max(5),
    phase: z.number().optional(),
  }).optional(),
  solidRadius: z.number().min(0).max(5).optional(),
});

export const CameraSchema = z.object({
  fov: z.number().min(20).max(85),
  startPos: Vec3Schema,
  midPos: Vec3Schema.optional(),
  endPos: Vec3Schema,
  startLookAt: Vec3Schema,
  midLookAt: Vec3Schema.optional(),
  endLookAt: Vec3Schema,
  easing: z.enum(['cubic_in_out', 'quad_out', 'dolly_glide', 'orbit_arc', 'dramatic_push', 'handheld_subtle']),
  shakeIntensity: z.number().min(0).max(1).optional(),
  rollDeg: z.number().min(-30).max(30).optional(),
});

export const SceneSpecSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().min(0),
  title: z.string().min(1),
  durationSec: z.number().min(1.5).max(45),
  narrativePurpose: z.string().min(1),
  storyBeat: z.enum(['hook', 'setup', 'escalation', 'mechanism', 'payoff', 'loop']),
  visualStyle: z.enum(['stylized_3d', 'technical_cutaway', 'cinematic_3d', 'editorial_2_5d', 'diagram_2d']),
  productionProfile: z.literal('cinematic-v1').optional(),
  narration: z.object({
    text: z.string(),
    voice: z.string(),
    rate: z.string(),
    wordTimestamps: z.array(z.object({
      word: z.string(),
      startSec: z.number().min(0),
      endSec: z.number().min(0),
    })).optional(),
    audioPath: z.string().optional(),
    actualDurationSec: z.number().optional(),
  }),
  environment: EnvironmentSchema,
  characters: z.array(CharacterSchema),
  props: z.array(PropSchema),
  camera: CameraSchema,
  audioCues: z.array(z.object({
    timeSec: z.number().min(0),
    kind: z.enum(['whoosh', 'pop', 'click', 'impact', 'chime', 'tension_rise', 'mechanical_whir', 'splash']),
    volume: z.number().min(0).max(1),
    label: z.string(),
  })),
  overlays: z.object({
    captionsEnabled: z.boolean(),
    captionStyle: z.enum(['word_pop', 'kinetic_highlight', 'minimal_bar']),
    diagramLabels: z.array(z.object({
      text: z.string(),
      worldPos: Vec3Schema,
      appearAtSec: z.number().min(0),
      disappearAtSec: z.number().min(0),
      color: z.string().optional(),
    })),
    depthOfFieldBgBlur: z.number().min(0).max(20).optional(),
  }),
  continuity: z.object({
    inheritsEnvironmentFromPrev: z.boolean(),
    persistentCharacterIds: z.array(z.string()),
    transitionIn: z.enum(['cut', 'crossfade', 'whip_pan', 'zoom_match']),
    transitionDurationSec: z.number().min(0).max(1.5),
  }),
  acceptanceCriteria: z.array(z.string()),
  specVersion: z.number().int().min(1),
});

function distXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Spatial, anatomical, physical, and continuity invariant validator.
 * Blocks broken geometry, floating characters (outside zero-G), ground clipping,
 * camera penetration, overlapping character-prop colliders, and narration overflow.
 */
export function validateSceneInvariants(scenes: SceneSpec[]): InvariantViolation[] {
  const violations: InvariantViolation[] = [];
  const characterScales = new Map<string, number>();

  for (const scene of scenes) {
    const isZeroG = scene.environment.preset === 'space_station';

    // 1. Character ground contact, proportion consistency & pairwise overlap
    for (let i = 0; i < scene.characters.length; i++) {
      const ch = scene.characters[i];
      if (!isZeroG && ch.locomotion.type !== 'float_zero_g') {
        if (ch.position.y < -0.05) {
          violations.push({
            severity: 'critical',
            code: 'CHARACTER_GROUND_CLIP',
            sceneId: scene.id,
            entityId: ch.id,
            message: `Character "${ch.name}" sinks below floor plane (y=${ch.position.y.toFixed(2)}).`,
            suggestedFix: 'Clamp character base y to 0.0 on grounded scenes.',
          });
        } else if (ch.position.y > 0.35) {
          violations.push({
            severity: 'critical',
            code: 'CHARACTER_FLOATING',
            sceneId: scene.id,
            entityId: ch.id,
            message: `Character "${ch.name}" floats unintentionally at y=${ch.position.y.toFixed(2)} in grounded scene.`,
            suggestedFix: 'Set character y=0.0 or place a supporting pedestal beneath.',
          });
        }
      }

      if (characterScales.has(ch.id)) {
        const prevScale = characterScales.get(ch.id)!;
        if (Math.abs(prevScale - ch.scale) > 0.12) {
          violations.push({
            severity: 'critical',
            code: 'CHARACTER_SCALE_DRIFT',
            sceneId: scene.id,
            entityId: ch.id,
            message: `Character "${ch.name}" changed scale from ${prevScale} to ${ch.scale} across scenes.`,
            suggestedFix: `Restore character scale to ${prevScale} for cross-scene continuity.`,
          });
        }
      } else {
        characterScales.set(ch.id, ch.scale);
      }

      // Check overlap with other characters
      for (let j = i + 1; j < scene.characters.length; j++) {
        const other = scene.characters[j];
        const minSep = 0.65 * ((ch.scale + other.scale) / 2);
        if (distXZ(ch.position, other.position) < minSep) {
          violations.push({
            severity: 'critical',
            code: 'CHARACTER_INTERSECTION',
            sceneId: scene.id,
            entityId: ch.id,
            message: `Characters "${ch.name}" and "${other.name}" intersect (distance ${distXZ(ch.position, other.position).toFixed(2)}m < ${minSep.toFixed(2)}m).`,
            suggestedFix: 'Separate characters horizontally by at least 0.75m.',
          });
        }
      }

      // Check overlap with solid props
      for (const prop of scene.props) {
        const r = prop.solidRadius ?? 0;
        if (r > 0) {
          const minDist = r + 0.32 * ch.scale;
          if (distXZ(ch.position, prop.position) < minDist && Math.abs(ch.position.y - prop.position.y) < 1.2) {
            violations.push({
              severity: 'critical',
              code: 'CHARACTER_PROP_INTERSECTION',
              sceneId: scene.id,
              entityId: ch.id,
              message: `Character "${ch.name}" intersects solid prop "${prop.name}".`,
              suggestedFix: `Move "${ch.name}" at least ${(minDist + 0.15).toFixed(2)}m clear of "${prop.name}".`,
            });
          }
        }
      }

      // Check camera clipping into character
      const camStartDist = dist3(scene.camera.startPos, { x: ch.position.x, y: ch.position.y + 1.1 * ch.scale, z: ch.position.z });
      const camEndDist = dist3(scene.camera.endPos, { x: ch.position.x, y: ch.position.y + 1.1 * ch.scale, z: ch.position.z });
      if (Math.min(camStartDist, camEndDist) < 0.75) {
        violations.push({
          severity: 'critical',
          code: 'CAMERA_CHARACTER_CLIP',
          sceneId: scene.id,
          entityId: ch.id,
          message: `Camera approaches too close to "${ch.name}" (${Math.min(camStartDist, camEndDist).toFixed(2)}m < 0.75m near-plane clearance).`,
          suggestedFix: 'Pull camera back at least 1.4m from character head.',
        });
      }
    }

    // 2. Camera floor clipping
    if (scene.camera.startPos.y < 0.25 || scene.camera.endPos.y < 0.25) {
      violations.push({
        severity: 'critical',
        code: 'CAMERA_FLOOR_CLIP',
        sceneId: scene.id,
        message: `Camera dips below safe floor clearance (startY=${scene.camera.startPos.y}, endY=${scene.camera.endPos.y}).`,
        suggestedFix: 'Keep camera y >= 0.45m.',
      });
    }

    // 3. Narration pacing vs scene duration (target 145-195 WPM based on reference intelligence)
    const words = scene.narration.text.trim().split(/\s+/).filter(Boolean).length;
    if (words > 0) {
      const wpm = (words / scene.durationSec) * 60;
      if (wpm > 250) {
        violations.push({
          severity: 'warning',
          code: 'NARRATION_TOO_FAST',
          sceneId: scene.id,
          message: `Narration density is ${Math.round(wpm)} WPM (${words} words in ${scene.durationSec.toFixed(1)}s), risking rushed delivery or overflow.`,
          suggestedFix: 'Extend scene duration or tighten script to ~160–185 WPM.',
        });
      }
    }

    // 4. Genuine motion check (cannot be completely static slide)
    const camMoved = dist3(scene.camera.startPos, scene.camera.endPos) > 0.05;
    const anyPropMoves = scene.props.some((p) => Boolean(p.mechanicalMotion) || Boolean(p.cutawayRange));
    const anyCharMoves = scene.characters.some((c) => c.startPose !== c.endPose || c.locomotion.type !== 'idle' || (c.keyframes && c.keyframes.length > 0));
    if (!camMoved && !anyPropMoves && !anyCharMoves) {
      violations.push({
        severity: 'critical',
        code: 'STATIC_SLIDE_VIOLATION',
        sceneId: scene.id,
        message: 'Scene contains no camera movement, character animation, or mechanical prop animation.',
        suggestedFix: 'Add eased camera glide and character/mechanical motion.',
      });
    }
  }

  return violations;
}

/**
 * Automatically repairs critical spatial violations (ground clamping, collision pushout,
 * camera clearance) so generated scenes always satisfy physical invariants.
 */
export function enforceSceneInvariants(scenes: SceneSpec[]): SceneSpec[] {
  const canonicalScale = new Map<string, number>();
  return scenes.map((scene) => {
    const isZeroG = scene.environment.preset === 'space_station';
    const cloned: SceneSpec = structuredClone(scene);

    // Enforce consistent scale & ground contact
    for (const ch of cloned.characters) {
      if (canonicalScale.has(ch.id)) {
        ch.scale = canonicalScale.get(ch.id)!;
      } else {
        canonicalScale.set(ch.id, ch.scale);
      }
      if (!isZeroG && ch.locomotion.type !== 'float_zero_g') {
        ch.position.y = 0;
        if (ch.locomotion.targetPos) ch.locomotion.targetPos.y = 0;
      }
    }

    // Push overlapping characters apart
    for (let i = 0; i < cloned.characters.length; i++) {
      for (let j = i + 1; j < cloned.characters.length; j++) {
        const a = cloned.characters[i];
        const b = cloned.characters[j];
        const d = distXZ(a.position, b.position);
        const minSep = 0.8 * ((a.scale + b.scale) / 2);
        if (d < minSep) {
          const angle = d > 0.001 ? Math.atan2(b.position.z - a.position.z, b.position.x - a.position.x) : 0;
          const push = (minSep - d) / 2 + 0.08;
          a.position.x -= Math.cos(angle) * push;
          a.position.z -= Math.sin(angle) * push;
          b.position.x += Math.cos(angle) * push;
          b.position.z += Math.sin(angle) * push;
        }
      }
    }

    // Push characters clear of solid props
    for (const ch of cloned.characters) {
      for (const prop of cloned.props) {
        const r = prop.solidRadius ?? 0;
        if (r > 0) {
          const minDist = r + 0.42 * ch.scale;
          const d = distXZ(ch.position, prop.position);
          if (d < minDist) {
            const angle = d > 0.001 ? Math.atan2(ch.position.z - prop.position.z, ch.position.x - prop.position.x) : Math.PI;
            ch.position.x = prop.position.x + Math.cos(angle) * (minDist + 0.1);
            ch.position.z = prop.position.z + Math.sin(angle) * (minDist + 0.1);
          }
        }
      }
    }

    // Camera floor & clearance
    if (cloned.camera.startPos.y < 0.45) cloned.camera.startPos.y = 0.45;
    if (cloned.camera.endPos.y < 0.45) cloned.camera.endPos.y = 0.45;

    return cloned;
  });
}
