export type AspectRatioPreset = 'shorts_9_16' | 'landscape_16_9' | 'square_1_1';
export type RenderBackendId = 'three-swiftshader-cpu' | 'canvas2d-cpu' | 'native-python-cpu';
export type VisualStyle = 'stylized_3d' | 'technical_cutaway' | 'cinematic_3d' | 'editorial_2_5d' | 'diagram_2d';
export type StoryBeat = 'hook' | 'setup' | 'escalation' | 'mechanism' | 'payoff' | 'loop';
export type CharacterExpression = 'deadpan' | 'curious' | 'shocked' | 'smug' | 'focused' | 'happy' | 'worried' | 'sweat_worry' | 'grit_teeth' | 'sleeping_zzz';
export type CharacterPoseName = 'neutral' | 'point_right' | 'point_up' | 'hands_hips' | 'hands_up_shock' | 'thinking_chin' | 'operating_lever' | 'leaning_forward' | 'celebrate';
export type LocomotionType = 'idle' | 'walk_to' | 'lean_in' | 'recoil' | 'point_at' | 'operate' | 'float_zero_g' | 'react_jump';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface WordTimestamp {
  word: string;
  startSec: number;
  endSec: number;
}

export interface OutputProfile {
  preset: AspectRatioPreset;
  width: number;
  height: number;
  fps: number;
  videoCodec: 'libx264';
  audioCodec: 'aac';
  draftScale: number;
}

export const OUTPUT_PROFILES: Record<AspectRatioPreset, OutputProfile> = {
  shorts_9_16: { preset: 'shorts_9_16', width: 1080, height: 1920, fps: 30, videoCodec: 'libx264', audioCodec: 'aac', draftScale: 0.5 },
  landscape_16_9: { preset: 'landscape_16_9', width: 1920, height: 1080, fps: 30, videoCodec: 'libx264', audioCodec: 'aac', draftScale: 0.5 },
  square_1_1: { preset: 'square_1_1', width: 1080, height: 1080, fps: 30, videoCodec: 'libx264', audioCodec: 'aac', draftScale: 0.5 },
};

export interface EnvironmentSpec {
  preset:
    | 'warm_studio'
    | 'space_station'
    | 'railroad_canyon'
    | 'science_lab'
    | 'ocean_storm'
    | 'cozy_street'
    | 'cutaway_blueprint'
    | 'historical_hall'
    | 'skyscraper_atrium'
    | 'skyline_storm'
    | 'observation_cafe'
    | 'damper_pit'
    | 'cutaway_2d';
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  floorColor: string;
  floorGrid: boolean;
  ambientLightColor: string;
  ambientIntensity: number;
  keyLightColor: string;
  keyLightIntensity: number;
  keyLightPos: Vec3;
  rimLightColor: string;
  rimLightIntensity: number;
  rimLightPos: Vec3;
  godRayColor?: string;
  godRayIntensity?: number;
  moonGlow?: boolean;
  timeOfDay?: 'day' | 'sunset' | 'night' | 'dawn' | 'interior';
  rainIntensity?: number;
  lightningAtSec?: number;
}

export interface CharacterKeyframe {
  timeSec: number;
  position?: Vec3;
  rotationY?: number;
  pose?: CharacterPoseName;
  expression?: CharacterExpression;
}

export type CharacterHeadStyle =
  | 'classic_white'
  | 'visor'
  | 'hat_explorer'
  | 'helmet_astro'
  | 'lab_coat'
  | 'emperor_crown'
  | 'scholar_bun'
  | 'guard_helmet'
  | 'hard_hat'
  | 'tourist_cap'
  | 'golfer_visor'
  | 'scientist_glasses'
  | 'victorian_tophat'
  | 'detective_fedora'
  | 'pilot_headset'
  | 'captain_hat'
  | 'chef_toque'
  | 'hoodie_casual'
  | 'business_suit'
  | 'athlete_headband';

export type CharacterHairStyle =
  | 'none'
  | 'short_neat'
  | 'wavy_bangs'
  | 'spiky'
  | 'curly_puff'
  | 'bob'
  | 'ponytail'
  | 'bald_sides';

export type CharacterEyewear =
  | 'none'
  | 'round_glasses'
  | 'square_glasses'
  | 'sunglasses'
  | 'safety_goggles'
  | 'monocle';

export type CharacterFacialHair =
  | 'none'
  | 'handlebar_mustache'
  | 'neat_mustache'
  | 'goatee'
  | 'full_beard';

export type CharacterHandProp =
  | 'none'
  | 'coffee_mug'
  | 'clipboard'
  | 'smartphone'
  | 'golf_club'
  | 'golf_ball'
  | 'magnifying_glass'
  | 'beaker'
  | 'wrench'
  | 'book'
  | 'microphone';

export interface CharacterSpec {
  id: string;
  name: string;
  role: string;
  assetId: string;
  position: Vec3;
  rotationY: number;
  scale: number;
  bodyColor: string;
  outfitColor: string;
  accentColor: string;
  headStyle: CharacterHeadStyle;
  hairStyle?: CharacterHairStyle;
  eyewear?: CharacterEyewear;
  facialHair?: CharacterFacialHair;
  handProp?: CharacterHandProp;
  expression: CharacterExpression;
  startPose: CharacterPoseName;
  endPose: CharacterPoseName;
  locomotion: {
    type: LocomotionType;
    targetPos?: Vec3;
    speed?: number;
  };
  keyframes?: CharacterKeyframe[];
}

export type PropKind =
  | 'rail_track'
  | 'train_wheel'
  | 'coaster_loop'
  | 'space_toilet'
  | 'vacuum_tube'
  | 'gear_assembly'
  | 'piston_engine'
  | 'jar_seismograph'
  | 'cannon_barrel'
  | 'pressure_chamber'
  | 'wave_surface'
  | 'crate'
  | 'pedestal'
  | 'callout_arrow'
  | 'force_vector'
  | 'cutaway_housing'
  | 'floating_orb'
  | 'blueprint_board'
  | 'diegetic_sign'
  | 'tuned_mass_damper'
  | 'skyscraper_tower'
  | 'coffee_cup_ripple'
  | 'hydraulic_damper_ring'
  | 'telemetry_monitor'
  | 'cutaway_2d_damper'
  | 'wave_cancellation_panel'
  | 'golf_ball_airflow';

export interface TelemetryDisplayOptions {
  header?: string;
  badge?: string;
  accentColor?: string;
  leftLabel?: string;
  leftValue?: string;
  rightLabel?: string;
  rightValue?: string;
}

export interface PropSpec {
  id: string;
  name: string;
  kind: PropKind;
  position: Vec3;
  rotation: Vec3;
  scale: number;
  color: string;
  accentColor: string;
  material: 'matte_clay' | 'brushed_metal' | 'glass_cutaway' | 'emissive_accent' | 'warm_wood';
  signText?: string;
  signSubtext?: string;
  mountStyle?: 'post' | 'wall_centered';
  telemetry?: TelemetryDisplayOptions;
  cutawayRange?: [number, number];
  mechanicalMotion?: {
    type: 'rotate_z' | 'rotate_y' | 'oscillate_x' | 'oscillate_y' | 'expand_explode' | 'flow_particles' | 'orbit' | 'recoil' | 'pulse';
    speed: number;
    amplitude: number;
    phase?: number;
  };
  solidRadius?: number;
}

export interface CameraSpec {
  fov: number;
  startPos: Vec3;
  midPos?: Vec3;
  endPos: Vec3;
  startLookAt: Vec3;
  midLookAt?: Vec3;
  endLookAt: Vec3;
  easing: 'cubic_in_out' | 'quad_out' | 'dolly_glide' | 'orbit_arc' | 'dramatic_push' | 'handheld_subtle';
  shakeIntensity?: number;
  rollDeg?: number;
}

export interface AudioCueSpec {
  timeSec: number;
  kind: 'whoosh' | 'pop' | 'click' | 'impact' | 'chime' | 'tension_rise' | 'mechanical_whir' | 'splash';
  volume: number;
  label: string;
}

export interface DiagramLabelSpec {
  text: string;
  worldPos: Vec3;
  appearAtSec: number;
  disappearAtSec: number;
  color?: string;
}

export interface SceneSpec {
  id: string;
  order: number;
  title: string;
  durationSec: number;
  narrativePurpose: string;
  storyBeat: StoryBeat;
  visualStyle: VisualStyle;
  productionProfile?: 'cinematic-v1';
  narration: {
    text: string;
    voice: string;
    rate: string;
    wordTimestamps?: WordTimestamp[];
    audioPath?: string;
    actualDurationSec?: number;
  };
  environment: EnvironmentSpec;
  characters: CharacterSpec[];
  props: PropSpec[];
  camera: CameraSpec;
  audioCues: AudioCueSpec[];
  overlays: {
    captionsEnabled: boolean;
    captionStyle: 'word_pop' | 'kinetic_highlight' | 'minimal_bar';
    diagramLabels: DiagramLabelSpec[];
    depthOfFieldBgBlur?: number;
  };
  continuity: {
    inheritsEnvironmentFromPrev: boolean;
    persistentCharacterIds: string[];
    transitionIn: 'cut' | 'crossfade' | 'whip_pan' | 'zoom_match';
    transitionDurationSec: number;
  };
  acceptanceCriteria: string[];
  specVersion: number;
}

export interface AudioMixConfig {
  narrationVoice: string;
  narrationRate: string;
  musicStyle: 'curious_pulse' | 'cinematic_warm' | 'minimal_tension' | 'none';
  musicVolumeDb: number;
  sfxVolumeDb: number;
  targetLoudnessLufs: number;
  importedNarrationPath?: string | null;
}

export interface ProjectRecord {
  id: string;
  title: string;
  topic: string;
  brief: string;
  status: 'draft' | 'scripted' | 'storyboarded' | 'rendering' | 'reviewed' | 'exported' | 'archived';
  aspectRatio: AspectRatioPreset;
  targetDurationSec: number;
  renderBackend: RenderBackendId;
  referenceIds: string[];
  audioMix: AudioMixConfig;
  currentVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvariantViolation {
  severity: 'critical' | 'warning' | 'info';
  code: string;
  sceneId: string;
  entityId?: string;
  message: string;
  suggestedFix: string;
}

export interface QualityReport {
  id: string;
  projectId: string;
  versionLabel: string;
  passed: boolean;
  blockingDefectsCount: number;
  dimensions: Record<string, { score: number; status: 'pass' | 'warn' | 'fail'; evidence: string }>;
  findings: InvariantViolation[];
  frameMetrics: Array<{
    sceneId: string;
    meanLuminance: number;
    contrastStd: number;
    motionDeltaMean: number;
    nonBlankRatio: number;
  }>;
  audioMetrics: {
    integratedLufs: number | null;
    truePeakDbfs: number | null;
    durationSec: number;
    syncDriftMs: number;
  };
  createdAt: string;
}
