import crypto from 'node:crypto';
import type {
  CameraSpec,
  CharacterExpression,
  CharacterEyewear,
  CharacterFacialHair,
  CharacterHairStyle,
  CharacterHandProp,
  CharacterHeadStyle,
  CharacterPoseName,
  CharacterSpec,
  EnvironmentSpec,
  PropKind,
  PropSpec,
  RenderBackendId,
  SceneSpec,
  StoryBeat,
  TelemetryDisplayOptions,
  VisualStyle,
} from '../../shared/types.js';
import { enforceSceneInvariants } from '../../shared/sceneContract.js';
import { withCinematicProductionDefaults } from '../../shared/productionProfile.js';

export type StageLayout = 'duo' | 'solo_lead' | 'solo_expert' | 'cutaway_only';

export interface CastMemberProfile {
  id: string;
  name: string;
  role: string;
  headStyle: CharacterHeadStyle;
  bodyColor: string;
  outfitColor: string;
  accentColor: string;
  hairStyle: CharacterHairStyle;
  eyewear: CharacterEyewear;
  facialHair: CharacterFacialHair;
  handProp: CharacterHandProp;
}

export interface TopicCast {
  category: string;
  lead: CastMemberProfile;
  expert: CastMemberProfile;
  historical?: CastMemberProfile;
}

export const ENVIRONMENT_PRESETS: Record<EnvironmentSpec['preset'], EnvironmentSpec> = {
  warm_studio: {
    preset: 'warm_studio',
    skyTop: '#1e3a6e',
    skyBottom: '#3c4e75',
    fogColor: '#293b5e',
    fogDensity: 0.022,
    floorColor: '#31425e',
    floorGrid: true,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 1.08,
    keyLightColor: '#fff4de',
    keyLightIntensity: 2.35,
    keyLightPos: { x: 4, y: 7, z: 5 },
    rimLightColor: '#fbbf24',
    rimLightIntensity: 1.65,
    rimLightPos: { x: -4, y: 4, z: -4 },
  },
  space_station: {
    preset: 'space_station',
    skyTop: '#0b1326',
    skyBottom: '#1c2b4a',
    fogColor: '#121e36',
    fogDensity: 0.026,
    floorColor: '#233047',
    floorGrid: false,
    ambientLightColor: '#93c5fd',
    ambientIntensity: 0.96,
    keyLightColor: '#e2f1ff',
    keyLightIntensity: 2.15,
    keyLightPos: { x: 3, y: 5, z: 4 },
    rimLightColor: '#fb923c',
    rimLightIntensity: 1.85,
    rimLightPos: { x: -4, y: 3, z: -3 },
  },
  railroad_canyon: {
    preset: 'railroad_canyon',
    skyTop: '#1d4ed8',
    skyBottom: '#7c3f2c',
    fogColor: '#3b4e76',
    fogDensity: 0.022,
    floorColor: '#5c3c2e',
    floorGrid: false,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 0.98,
    keyLightColor: '#ffdcb0',
    keyLightIntensity: 2.3,
    keyLightPos: { x: 5, y: 8, z: 4 },
    rimLightColor: '#f97316',
    rimLightIntensity: 1.4,
    rimLightPos: { x: -5, y: 3, z: -4 },
  },
  science_lab: {
    preset: 'science_lab',
    skyTop: '#162642',
    skyBottom: '#2b507d',
    fogColor: '#1d3557',
    fogDensity: 0.024,
    floorColor: '#283952',
    floorGrid: true,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 1.18,
    keyLightColor: '#ffffff',
    keyLightIntensity: 2.35,
    keyLightPos: { x: 4, y: 7, z: 5 },
    rimLightColor: '#38bdf8',
    rimLightIntensity: 1.75,
    rimLightPos: { x: -4, y: 4, z: -4 },
  },
  ocean_storm: {
    preset: 'ocean_storm',
    skyTop: '#132a45',
    skyBottom: '#274f6e',
    fogColor: '#1e3e5c',
    fogDensity: 0.03,
    floorColor: '#173b5c',
    floorGrid: false,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 1.02,
    keyLightColor: '#e0f2fe',
    keyLightIntensity: 2.15,
    keyLightPos: { x: 4, y: 6, z: 4 },
    rimLightColor: '#38bdf8',
    rimLightIntensity: 1.55,
    rimLightPos: { x: -4, y: 3, z: -3 },
  },
  cozy_street: {
    preset: 'cozy_street',
    skyTop: '#243248',
    skyBottom: '#544157',
    fogColor: '#36324a',
    fogDensity: 0.023,
    floorColor: '#3b4a61',
    floorGrid: false,
    ambientLightColor: '#fde68a',
    ambientIntensity: 1.02,
    keyLightColor: '#ffedd5',
    keyLightIntensity: 2.2,
    keyLightPos: { x: 4, y: 7, z: 5 },
    rimLightColor: '#fbbf24',
    rimLightIntensity: 1.5,
    rimLightPos: { x: -4, y: 4, z: -4 },
  },
  cutaway_blueprint: {
    preset: 'cutaway_blueprint',
    skyTop: '#102852',
    skyBottom: '#1d4580',
    fogColor: '#153466',
    fogDensity: 0.022,
    floorColor: '#183666',
    floorGrid: true,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 1.2,
    keyLightColor: '#f0f9ff',
    keyLightIntensity: 2.35,
    keyLightPos: { x: 4, y: 7, z: 6 },
    rimLightColor: '#38bdf8',
    rimLightIntensity: 1.8,
    rimLightPos: { x: -4, y: 4, z: -4 },
  },
  historical_hall: {
    preset: 'historical_hall',
    skyTop: '#2d221b',
    skyBottom: '#5a3d29',
    fogColor: '#3e2b1f',
    fogDensity: 0.026,
    floorColor: '#4e392a',
    floorGrid: false,
    ambientLightColor: '#fed7aa',
    ambientIntensity: 1.04,
    keyLightColor: '#ffedd5',
    keyLightIntensity: 2.35,
    keyLightPos: { x: 4, y: 6, z: 5 },
    rimLightColor: '#f59e0b',
    rimLightIntensity: 1.7,
    rimLightPos: { x: -4, y: 4, z: -4 },
  },
  skyscraper_atrium: {
    preset: 'skyscraper_atrium',
    skyTop: '#112240',
    skyBottom: '#23456e',
    fogColor: '#182e52',
    fogDensity: 0.018,
    floorColor: '#253040',
    floorGrid: false,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 0.92,
    keyLightColor: '#ffdfa8',
    keyLightIntensity: 2.3,
    keyLightPos: { x: 3.5, y: 6.8, z: 4.2 },
    rimLightColor: '#60a5fa',
    rimLightIntensity: 1.55,
    rimLightPos: { x: -3.5, y: 4.5, z: -3.5 },
    godRayColor: '#fde68a',
    godRayIntensity: 0.68,
    timeOfDay: 'interior',
  },
  skyline_storm: {
    preset: 'skyline_storm',
    skyTop: '#0d172b',
    skyBottom: '#243c61',
    fogColor: '#172b47',
    fogDensity: 0.022,
    floorColor: '#17233b',
    floorGrid: false,
    ambientLightColor: '#93c5fd',
    ambientIntensity: 0.85,
    keyLightColor: '#cbd5e1',
    keyLightIntensity: 2.1,
    keyLightPos: { x: -4, y: 8, z: 5 },
    rimLightColor: '#38bdf8',
    rimLightIntensity: 1.65,
    rimLightPos: { x: 4, y: 5, z: -4 },
    timeOfDay: 'night',
    rainIntensity: 1.0,
  },
  observation_cafe: {
    preset: 'observation_cafe',
    skyTop: '#192e4d',
    skyBottom: '#38577c',
    fogColor: '#243c5e',
    fogDensity: 0.016,
    floorColor: '#453324',
    floorGrid: false,
    ambientLightColor: '#bae6fd',
    ambientIntensity: 0.94,
    keyLightColor: '#fde68a',
    keyLightIntensity: 2.2,
    keyLightPos: { x: 3, y: 5, z: 4 },
    rimLightColor: '#93c5fd',
    rimLightIntensity: 1.45,
    rimLightPos: { x: -3, y: 4, z: -3 },
    timeOfDay: 'interior',
  },
  damper_pit: {
    preset: 'damper_pit',
    skyTop: '#121d33',
    skyBottom: '#24344f',
    fogColor: '#18253d',
    fogDensity: 0.02,
    floorColor: '#2d3747',
    floorGrid: false,
    ambientLightColor: '#93c5fd',
    ambientIntensity: 0.92,
    keyLightColor: '#f59e0b',
    keyLightIntensity: 2.25,
    keyLightPos: { x: 2.8, y: 4.5, z: 3.5 },
    rimLightColor: '#38bdf8',
    rimLightIntensity: 1.65,
    rimLightPos: { x: -3.2, y: 3.0, z: -2.8 },
    timeOfDay: 'interior',
  },
  cutaway_2d: {
    preset: 'cutaway_2d',
    skyTop: '#10254a',
    skyBottom: '#1c3e75',
    fogColor: '#15315e',
    fogDensity: 0.01,
    floorColor: '#163363',
    floorGrid: true,
    ambientLightColor: '#7dd3fc',
    ambientIntensity: 1.16,
    keyLightColor: '#f8fafc',
    keyLightIntensity: 2.15,
    keyLightPos: { x: 4, y: 7, z: 6 },
    rimLightColor: '#fbbf24',
    rimLightIntensity: 1.65,
    rimLightPos: { x: -4, y: 4, z: -4 },
    timeOfDay: 'interior',
  },
};

export interface GeneratedProductionPlan {
  hook: string;
  outline: Array<{ beat: StoryBeat; title: string; summary: string; durationSec: number }>;
  fullNarration: string;
  factNotes: string[];
  scenes: SceneSpec[];
}

function hashTopicString(input: string): number {
  const normalized = input.trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const GENERAL_FALLBACK_CASTS: Array<{ lead: CastMemberProfile; expert: CastMemberProfile }> = [
  {
    lead: {
      id: 'char_lead',
      name: 'Jordan',
      role: 'Product Analyst',
      headStyle: 'business_suit',
      bodyColor: '#f8fafc',
      outfitColor: '#1e40af',
      accentColor: '#38bdf8',
      hairStyle: 'short_neat',
      eyewear: 'square_glasses',
      facialHair: 'none',
      handProp: 'smartphone',
    },
    expert: {
      id: 'char_expert',
      name: 'Dr. Reyes',
      role: 'Science Explainer',
      headStyle: 'scientist_glasses',
      bodyColor: '#f8fafc',
      outfitColor: '#e2e8f0',
      accentColor: '#f59e0b',
      hairStyle: 'wavy_bangs',
      eyewear: 'round_glasses',
      facialHair: 'none',
      handProp: 'clipboard',
    },
  },
  {
    lead: {
      id: 'char_lead',
      name: 'Kai',
      role: 'Curious Host',
      headStyle: 'hoodie_casual',
      bodyColor: '#f8fafc',
      outfitColor: '#7c3aed',
      accentColor: '#fbbf24',
      hairStyle: 'spiky',
      eyewear: 'none',
      facialHair: 'none',
      handProp: 'coffee_mug',
    },
    expert: {
      id: 'char_expert',
      name: 'Det. Cole',
      role: 'Investigator',
      headStyle: 'detective_fedora',
      bodyColor: '#f8fafc',
      outfitColor: '#334155',
      accentColor: '#f59e0b',
      hairStyle: 'short_neat',
      eyewear: 'none',
      facialHair: 'goatee',
      handProp: 'magnifying_glass',
    },
  },
  {
    lead: {
      id: 'char_lead',
      name: 'Dr. Lin',
      role: 'Applied Physicist',
      headStyle: 'scientist_glasses',
      bodyColor: '#f8fafc',
      outfitColor: '#0f766e',
      accentColor: '#38bdf8',
      hairStyle: 'bob',
      eyewear: 'round_glasses',
      facialHair: 'none',
      handProp: 'beaker',
    },
    expert: {
      id: 'char_expert',
      name: 'Taylor',
      role: 'Field Tester',
      headStyle: 'hoodie_casual',
      bodyColor: '#f8fafc',
      outfitColor: '#ea580c',
      accentColor: '#fde047',
      hairStyle: 'curly_puff',
      eyewear: 'none',
      facialHair: 'none',
      handProp: 'smartphone',
    },
  },
  {
    lead: {
      id: 'char_lead',
      name: 'Devon',
      role: 'Performance Coach',
      headStyle: 'athlete_headband',
      bodyColor: '#f8fafc',
      outfitColor: '#dc2626',
      accentColor: '#fde047',
      hairStyle: 'ponytail',
      eyewear: 'none',
      facialHair: 'none',
      handProp: 'microphone',
    },
    expert: {
      id: 'char_expert',
      name: 'Marcus',
      role: 'Tech Director',
      headStyle: 'business_suit',
      bodyColor: '#f8fafc',
      outfitColor: '#0f172a',
      accentColor: '#22d3ee',
      hairStyle: 'short_neat',
      eyewear: 'square_glasses',
      facialHair: 'neat_mustache',
      handProp: 'clipboard',
    },
  },
  {
    lead: {
      id: 'char_lead',
      name: 'Vance',
      role: 'Tech Sleuth',
      headStyle: 'detective_fedora',
      bodyColor: '#f8fafc',
      outfitColor: '#3f3f46',
      accentColor: '#f59e0b',
      hairStyle: 'short_neat',
      eyewear: 'none',
      facialHair: 'goatee',
      handProp: 'magnifying_glass',
    },
    expert: {
      id: 'char_expert',
      name: 'Dr. Mei',
      role: 'Research Scholar',
      headStyle: 'scholar_bun',
      bodyColor: '#f8fafc',
      outfitColor: '#9f1239',
      accentColor: '#fcd34d',
      hairStyle: 'bob',
      eyewear: 'round_glasses',
      facialHair: 'none',
      handProp: 'book',
    },
  },
];

/**
 * Deterministically maps any video topic/brief to a topic-authentic contrasting character duo
 * (plus an optional historical cast member) so consecutive videos never loop identical casts
 * and construction gear (hard_hat / tourist_cap) never leaks onto unrelated topics.
 */
export function castCharactersForTopic(topic: string, brief = ''): TopicCast {
  const text = `${topic} ${brief}`.toLowerCase();

  // 1. Golf / Sports / Ballistics
  if (/\b(golf|dimple|dimples|fairway|tee\s+shot|magnus\s+effect|ballistic|ballistics|curveball|baseball|tennis|soccer|football|sports|sprint|javelin|archery)\b/i.test(text)) {
    const isGolf = /\b(golf|dimple|dimples|fairway|tee|gutta)\b/i.test(text);
    return {
      category: 'golf_sports_ballistics',
      lead: {
        id: 'char_lead',
        name: isGolf ? 'Sam' : 'Devon',
        role: isGolf ? 'Golfer' : 'Ballistics Athlete',
        headStyle: 'golfer_visor',
        bodyColor: '#f8fafc',
        outfitColor: '#15803d',
        accentColor: '#facc15',
        hairStyle: 'short_neat',
        eyewear: 'none',
        facialHair: 'none',
        handProp: isGolf ? 'golf_club' : 'golf_ball',
      },
      expert: {
        id: 'char_expert',
        name: 'Dr. Lin',
        role: 'Aerodynamics Physicist',
        headStyle: 'scientist_glasses',
        bodyColor: '#f8fafc',
        outfitColor: '#1d4ed8',
        accentColor: '#38bdf8',
        hairStyle: 'wavy_bangs',
        eyewear: 'round_glasses',
        facialHair: 'none',
        handProp: 'clipboard',
      },
      historical: {
        id: 'char_historical',
        name: 'Prof. Paterson',
        role: '1848 Golf Pioneer',
        headStyle: 'victorian_tophat',
        bodyColor: '#f8fafc',
        outfitColor: '#78350f',
        accentColor: '#f59e0b',
        hairStyle: 'bald_sides',
        eyewear: 'monocle',
        facialHair: 'handlebar_mustache',
        handProp: 'golf_ball',
      },
    };
  }

  // 2. Skyscraper / Tuned Mass Damper (ONLY place tourist_cap is cast!) & Construction (hard_hat + hoodie_casual)
  if (/\b(skyscraper|skyscrapers|taipei\s*101|tuned\s+mass\s+damper|damper|supertall|building\s+sway|construction|crane|cranes|concrete|rebar|scaffolding|girder)\b/i.test(text)) {
    const isSkyscraper = /\b(skyscraper|skyscrapers|taipei\s*101|tuned\s+mass\s+damper|damper|supertall|building\s+sway)\b/i.test(text);
    return {
      category: isSkyscraper ? 'construction_skyscraper' : 'construction',
      lead: {
        id: 'char_lead',
        name: 'Elena',
        role: 'Structural Engineer',
        headStyle: 'hard_hat',
        bodyColor: '#f8fafc',
        outfitColor: '#ea580c',
        accentColor: '#facc15',
        hairStyle: 'bob',
        eyewear: 'safety_goggles',
        facialHair: 'none',
        handProp: 'wrench',
      },
      expert: {
        id: 'char_expert',
        name: 'Leo',
        role: isSkyscraper ? 'Observation Visitor' : 'Site Visitor',
        headStyle: isSkyscraper ? 'tourist_cap' : 'hoodie_casual',
        bodyColor: '#f8fafc',
        outfitColor: '#0284c7',
        accentColor: '#38bdf8',
        hairStyle: 'short_neat',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'coffee_mug',
      },
    };
  }

  // 2b. Railroads / Bridges / Tunnels (hat_explorer + hoodie_casual, NEVER hard_hat or tourist_cap)
  if (/\b(railroad|railway|train|trains|rail\s+track|sun\s+kink|locomotive|bridge|bridges|cantilever|tunnel)\b/i.test(text)) {
    return {
      category: 'railroad_bridge',
      lead: {
        id: 'char_lead',
        name: 'Eng. Grant',
        role: 'Civil Engineer',
        headStyle: 'hat_explorer',
        bodyColor: '#f8fafc',
        outfitColor: '#0284c7',
        accentColor: '#f59e0b',
        hairStyle: 'short_neat',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'wrench',
      },
      expert: {
        id: 'char_expert',
        name: 'Riley',
        role: 'Curious Visitor',
        headStyle: 'hoodie_casual',
        bodyColor: '#f8fafc',
        outfitColor: '#7c3aed',
        accentColor: '#fbbf24',
        hairStyle: 'wavy_bangs',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'coffee_mug',
      },
    };
  }

  // 3. Space / Rockets / Orbit (strict word boundaries — NEVER bare "space"!)
  if (/\b(astronaut|astronauts|zero-g|microgravity|orbit|orbital|spacewalk|space\s+station|spacecraft|spaceship|rocket|rockets|satellite|satellites|nasa|iss|mars\s+rover|lunar|starship)\b/i.test(text)) {
    return {
      category: 'space',
      lead: {
        id: 'char_lead',
        name: 'Cmdr. Nova',
        role: 'Astronaut',
        headStyle: 'helmet_astro',
        bodyColor: '#f8fafc',
        outfitColor: '#4f46e5',
        accentColor: '#fb923c',
        hairStyle: 'none',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'none',
      },
      expert: {
        id: 'char_expert',
        name: 'Director Vance',
        role: 'Flight Director',
        headStyle: 'pilot_headset',
        bodyColor: '#f8fafc',
        outfitColor: '#0f172a',
        accentColor: '#38bdf8',
        hairStyle: 'short_neat',
        eyewear: 'square_glasses',
        facialHair: 'none',
        handProp: 'clipboard',
      },
    };
  }

  // 3b. Aviation / Airplanes / Wind / Weather
  if (/\b(aviation|airplane|airplanes|aircraft|cockpit|pilot|jet\s+engine|airfoil|winglet|airline|runway|glider|helicopter|hurricane|tornado|wind\s+tunnel|turbulence|weather|barometer)\b/i.test(text)) {
    return {
      category: 'aviation_weather',
      lead: {
        id: 'char_lead',
        name: 'Capt. Vance',
        role: 'Test Pilot',
        headStyle: 'pilot_headset',
        bodyColor: '#f8fafc',
        outfitColor: '#0f172a',
        accentColor: '#eab308',
        hairStyle: 'short_neat',
        eyewear: 'sunglasses',
        facialHair: 'none',
        handProp: 'none',
      },
      expert: {
        id: 'char_expert',
        name: 'Dr. Sato',
        role: 'Aero Engineer',
        headStyle: 'scientist_glasses',
        bodyColor: '#f8fafc',
        outfitColor: '#e2e8f0',
        accentColor: '#0284c7',
        hairStyle: 'ponytail',
        eyewear: 'round_glasses',
        facialHair: 'none',
        handProp: 'clipboard',
      },
    };
  }

  // 4. Ocean / Ship / Submarine / Maritime
  if (/\b(ocean|sea|seas|ship|ships|boat|boats|submarine|submarines|maritime|sailor|sailors|buoyancy|buoyant|hull|wave|waves|tsunami|titanic|cargo\s+ship|vessel|harbor|marangoni)\b/i.test(text)) {
    return {
      category: 'ocean_maritime',
      lead: {
        id: 'char_lead',
        name: 'Capt. Marrow',
        role: 'Ship Captain',
        headStyle: 'captain_hat',
        bodyColor: '#f8fafc',
        outfitColor: '#1e3a5f',
        accentColor: '#fbbf24',
        hairStyle: 'short_neat',
        eyewear: 'none',
        facialHair: 'neat_mustache',
        handProp: 'none',
      },
      expert: {
        id: 'char_expert',
        name: 'Maya',
        role: 'Marine Explorer',
        headStyle: 'hat_explorer',
        bodyColor: '#f8fafc',
        outfitColor: '#0f766e',
        accentColor: '#38bdf8',
        hairStyle: 'ponytail',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'magnifying_glass',
      },
    };
  }

  // 5. Food / Kitchen / Soda / Cooking
  if (/\b(food|kitchen|soda|cola|carbonation|soda\s+can|aluminum\s+can|cooking|cook|bake|baking|oven|fridge|refrigerator|toaster|blender|chef|coffee|espresso|popcorn|bread|yeast|chocolate|ice\s+cream|salt|sugar|boil|boiling|pan|recipe|fries|pizza)\b/i.test(text)) {
    return {
      category: 'food_kitchen',
      lead: {
        id: 'char_lead',
        name: 'Chef Marco',
        role: 'Culinary Scientist',
        headStyle: 'chef_toque',
        bodyColor: '#f8fafc',
        outfitColor: '#dc2626',
        accentColor: '#fde047',
        hairStyle: 'curly_puff',
        eyewear: 'none',
        facialHair: 'neat_mustache',
        handProp: 'coffee_mug',
      },
      expert: {
        id: 'char_expert',
        name: 'Alex',
        role: 'Curious Taster',
        headStyle: 'hoodie_casual',
        bodyColor: '#f8fafc',
        outfitColor: '#2563eb',
        accentColor: '#34d399',
        hairStyle: 'spiky',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'smartphone',
      },
    };
  }

  // 6. History / Ancient / 1800s / Victorian
  if (/\b(history|historical|ancient|1800s|19th\s+century|18\d\d|17\d\d|victorian|medieval|roman|egyptian|dynasty|emperor|zhang\s+heng|seismograph|seismoscope|century\s+ago|invented|invention)\b/i.test(text)) {
    return {
      category: 'history_ancient',
      lead: {
        id: 'char_lead',
        name: 'Arthur',
        role: 'Victorian Inventor',
        headStyle: 'victorian_tophat',
        bodyColor: '#f8fafc',
        outfitColor: '#78350f',
        accentColor: '#fbbf24',
        hairStyle: 'bald_sides',
        eyewear: 'monocle',
        facialHair: 'handlebar_mustache',
        handProp: 'magnifying_glass',
      },
      expert: {
        id: 'char_expert',
        name: 'Dr. Mei',
        role: 'Historian',
        headStyle: 'scholar_bun',
        bodyColor: '#f8fafc',
        outfitColor: '#9f1239',
        accentColor: '#fcd34d',
        hairStyle: 'bob',
        eyewear: 'round_glasses',
        facialHair: 'none',
        handProp: 'book',
      },
    };
  }

  // 7. Mystery / Crime / Thriller / Urban / Elevator / Everyday
  if (/\b(mystery|crime|thriller|urban|elevator|elevators|lobby|escalator|subway|traffic|crosswalk|lock|vault|bank|heist|detective|clue|clues|mirror|hotel|airport|hallway|door\s+close|hollow|everyday)\b/i.test(text)) {
    return {
      category: 'mystery_urban',
      lead: {
        id: 'char_lead',
        name: 'Det. Cole',
        role: 'Investigator',
        headStyle: 'detective_fedora',
        bodyColor: '#f8fafc',
        outfitColor: '#334155',
        accentColor: '#f59e0b',
        hairStyle: 'short_neat',
        eyewear: 'none',
        facialHair: 'goatee',
        handProp: 'magnifying_glass',
      },
      expert: {
        id: 'char_expert',
        name: 'Jordan',
        role: 'Everyday Commuter',
        headStyle: 'business_suit',
        bodyColor: '#f8fafc',
        outfitColor: '#1e40af',
        accentColor: '#38bdf8',
        hairStyle: 'wavy_bangs',
        eyewear: 'square_glasses',
        facialHair: 'none',
        handProp: 'coffee_mug',
      },
    };
  }

  // 8. Science / Physics / Lab / Microwave / Sound / Acoustics
  if (/\b(science|physics|lab|laboratory|microwaves?|sound|acoustic|acoustics|frequency|frequencies|resonance|magnets?|magnetic|electric|electricity|battery|batteries|lasers?|quantum|atoms?|molecular|chemistry|chemical|pressure|vacuum|thermal|gravity|inertia|friction|fluid|aerodynamic|aerodynamics|coasters?|clothoid|g-force|railroad|railway|train|track|pulleys?|gears?|pistons?|engines?)\b/i.test(text)) {
    return {
      category: 'science_physics_lab',
      lead: {
        id: 'char_lead',
        name: 'Dr. Reyes',
        role: 'Physicist',
        headStyle: 'scientist_glasses',
        bodyColor: '#f8fafc',
        outfitColor: '#2563eb',
        accentColor: '#38bdf8',
        hairStyle: 'wavy_bangs',
        eyewear: 'round_glasses',
        facialHair: 'none',
        handProp: 'beaker',
      },
      expert: {
        id: 'char_expert',
        name: 'Kai',
        role: 'Curious Tester',
        headStyle: 'hoodie_casual',
        bodyColor: '#f8fafc',
        outfitColor: '#7c3aed',
        accentColor: '#fbbf24',
        hairStyle: 'spiky',
        eyewear: 'none',
        facialHair: 'none',
        handProp: 'smartphone',
      },
    };
  }

  // 9. General Fallback — deterministic hash across varied non-repeating pairs
  const pair = GENERAL_FALLBACK_CASTS[hashTopicString(topic || brief || 'default') % GENERAL_FALLBACK_CASTS.length];
  return {
    category: 'general_explainer',
    lead: structuredClone(pair.lead),
    expert: structuredClone(pair.expert),
  };
}

interface ThemeBeatTemplate {
  beat: StoryBeat;
  title: string;
  narration: string;
  purpose: string;
  style: VisualStyle;
  label: string;
  expression: CharacterExpression;
  startPose: CharacterPoseName;
  endPose: CharacterPoseName;
  stageLayout?: StageLayout;
  useHistorical?: boolean;
  envPreset?: EnvironmentSpec['preset'];
  propKind?: PropKind;
  propMode?: string;
  signText?: string;
  telemetry?: TelemetryDisplayOptions;
}

interface TopicTheme {
  envPreset: EnvironmentSpec['preset'];
  heroProp: PropKind;
  secondaryProp: PropKind;
  propColor: string;
  accentColor: string;
  isPhysicsEngineering: boolean;
  factNotes: string[];
  beats: ThemeBeatTemplate[];
}

function detectTopicTheme(topic: string): TopicTheme {
  const t = topic.toLowerCase();

  // Dedicated Golf / Dimples / Aerodynamics theme preset
  if (/\b(golf|dimple|dimples|gutta-percha|magnus\s+effect)\b/i.test(t)) {
    return {
      envPreset: 'warm_studio',
      heroProp: 'golf_ball_airflow',
      secondaryProp: 'telemetry_monitor',
      propColor: '#f8fafc',
      accentColor: '#22c55e',
      isPhysicsEngineering: true,
      factNotes: [
        'In 1848, golfers using gutta-percha balls noticed scuffed, dented balls flew significantly farther than brand-new smooth ones.',
        'Golf ball dimples energize a thin turbulent boundary layer that stays attached farther around the sphere, shrinking the low-pressure wake and cutting drag roughly in half.',
        'With backspin, dimples also amplify the Magnus effect, generating upward lift that nearly doubles carry distance.',
      ],
      beats: [
        {
          beat: 'hook',
          title: 'Why Rough Balls Fly Twice as Far',
          narration: 'A perfectly smooth golf ball flies barely half as far as one covered in hundreds of tiny dents.',
          purpose: 'Open with a paradoxical aerodynamics contrast between smooth and dimpled balls.',
          style: 'stylized_3d',
          label: 'SMOOTH VS DIMPLED: 2X RANGE',
          expression: 'shocked',
          startPose: 'point_up',
          endPose: 'hands_up_shock',
          stageLayout: 'duo',
          envPreset: 'warm_studio',
          propKind: 'golf_ball_airflow',
          propMode: 'smooth',
        },
        {
          beat: 'setup',
          title: 'The 1848 Scuffed-Ball Discovery',
          narration: 'In 1848, Scottish golfers noticed old scarred gutta-percha balls sailed way farther than brand-new smooth ones.',
          purpose: 'Show historical discovery with wall-centered plaque and Victorian golf pioneer.',
          style: 'stylized_3d',
          label: '1848 ST. ANDREWS DISCOVERY',
          expression: 'curious',
          startPose: 'thinking_chin',
          endPose: 'point_up',
          stageLayout: 'solo_lead',
          useHistorical: true,
          envPreset: 'historical_hall',
          propKind: 'diegetic_sign',
          signText: '1848 SCOTLAND',
          propMode: 'SCUFFED BALLS FLEW FARTHER',
        },
        {
          beat: 'escalation',
          title: 'The Smooth-Ball Drag Trap',
          narration: 'Air separates early off a smooth sphere, carving a huge low-pressure vacuum wake that yanks the ball backward.',
          purpose: 'Visualize laminar separation wake and high drag telemetry readout.',
          style: 'cinematic_3d',
          label: 'LAMINAR SEPARATION: HIGH DRAG',
          expression: 'worried',
          startPose: 'leaning_forward',
          endPose: 'point_right',
          stageLayout: 'solo_expert',
          envPreset: 'science_lab',
          propKind: 'golf_ball_airflow',
          propMode: 'smooth',
          telemetry: {
            header: 'WIND TUNNEL DRAG',
            badge: 'HIGH WAKE',
            accentColor: '#ef4444',
            leftLabel: 'SMOOTH BALL',
            leftValue: '130 YDS',
            rightLabel: 'DRAG COEFF',
            rightValue: '0.50 Cd',
          },
        },
        {
          beat: 'mechanism',
          title: 'Turbulent Boundary Layer Hug',
          narration: 'Three hundred dimples trip a thin turbulent cushion that hugs the back curve, collapsing the vacuum wake in half.',
          purpose: 'Center-stage aerodynamic cutaway showing dimpled boundary-layer attachment.',
          style: 'technical_cutaway',
          label: 'TURBULENT LAYER: WAKE -50%',
          expression: 'focused',
          startPose: 'operating_lever',
          endPose: 'point_right',
          stageLayout: 'cutaway_only',
          envPreset: 'cutaway_blueprint',
          propKind: 'golf_ball_airflow',
          propMode: 'dimpled',
        },
        {
          beat: 'mechanism',
          title: 'Side-by-Side Magnus Lift Boost',
          narration: 'Add backspin and dimples supercharge the Magnus effect, deflecting air down to push the ball skyward for extra carry.',
          purpose: 'Compare smooth versus dimpled airflow with live aerodynamic telemetry.',
          style: 'technical_cutaway',
          label: 'MAGNUS LIFT + LOW DRAG',
          expression: 'smug',
          startPose: 'point_up',
          endPose: 'point_right',
          stageLayout: 'solo_expert',
          envPreset: 'science_lab',
          propKind: 'golf_ball_airflow',
          propMode: 'compare',
          telemetry: {
            header: 'AERO COMPARISON',
            badge: 'DRAG -50%',
            accentColor: '#22c55e',
            leftLabel: 'SMOOTH',
            leftValue: '130 YDS',
            rightLabel: 'DIMPLED',
            rightValue: '290 YDS',
          },
        },
        {
          beat: 'payoff',
          title: 'Engineered Roughness Wins',
          narration: 'Controlled roughness actually beats smooth perfection—turning tiny dents into the secret behind every towering drive.',
          purpose: 'Deliver satisfying visual comparison and duo payoff.',
          style: 'cinematic_3d',
          label: 'DIMPLES = 2X FLIGHT',
          expression: 'happy',
          startPose: 'neutral',
          endPose: 'celebrate',
          stageLayout: 'duo',
          envPreset: 'warm_studio',
          propKind: 'golf_ball_airflow',
          propMode: 'compare',
        },
      ],
    };
  }

  // Construction / Skyscraper / Tuned Mass Damper
  if (/\b(skyscraper|skyscrapers|taipei\s*101|tuned\s+mass\s+damper|damper|supertall|building\s+sway)\b/i.test(t)) {
    return {
      envPreset: 'skyscraper_atrium',
      heroProp: 'tuned_mass_damper',
      secondaryProp: 'telemetry_monitor',
      propColor: '#f59e0b',
      accentColor: '#38bdf8',
      isPhysicsEngineering: true,
      factNotes: [
        'Taipei 101 suspends a 660-metric-ton steel pendulum between the 87th and 92nd floors to counteract typhoon wind sway.',
        'Hydraulic dampers beneath the sphere convert kinetic sway energy into heat, cutting peak acceleration by roughly 40 percent.',
      ],
      beats: [
        {
          beat: 'hook',
          title: 'A 660-Ton Ball Inside a Tower',
          narration: 'Why did engineers hang a giant six-hundred-ton golden sphere near the top of a supertall skyscraper?',
          purpose: 'Establish dramatic architectural curiosity hook.',
          style: 'stylized_3d',
          label: '660-TON PENDULUM DAMPER',
          expression: 'shocked',
          startPose: 'point_up',
          endPose: 'hands_up_shock',
          stageLayout: 'duo',
          envPreset: 'skyscraper_atrium',
          propKind: 'tuned_mass_damper',
        },
        {
          beat: 'setup',
          title: 'When Typhoon Winds Push Steel',
          narration: 'In hurricane gusts, tall towers act like giant upside-down pendulums that sway meters back and forth.',
          purpose: 'Show storm loading on the tower structure.',
          style: 'cinematic_3d',
          label: 'TYPHOON WIND SWAY',
          expression: 'worried',
          startPose: 'hands_hips',
          endPose: 'leaning_forward',
          stageLayout: 'solo_lead',
          envPreset: 'skyline_storm',
          propKind: 'skyscraper_tower',
        },
        {
          beat: 'mechanism',
          title: 'Out-of-Phase Counter Swing',
          narration: 'As the tower leans right, inertia pulls the suspended steel sphere left—fighting the wind out of phase.',
          purpose: 'Reveal cutaway tuned mass damper physics.',
          style: 'technical_cutaway',
          label: '180° PHASE CANCELLATION',
          expression: 'focused',
          startPose: 'operating_lever',
          endPose: 'point_right',
          stageLayout: 'cutaway_only',
          envPreset: 'cutaway_2d',
          propKind: 'cutaway_2d_damper',
        },
        {
          beat: 'mechanism',
          title: 'Hydraulic Energy Absorption',
          narration: 'Massive hydraulic pistons beneath the sphere soak up the swaying energy, cutting building movement by forty percent.',
          purpose: 'Show live stabilization telemetry and damper ring.',
          style: 'technical_cutaway',
          label: 'SWAY REDUCED 40%',
          expression: 'smug',
          startPose: 'point_right',
          endPose: 'point_up',
          stageLayout: 'solo_expert',
          envPreset: 'damper_pit',
          propKind: 'hydraulic_damper_ring',
          telemetry: {
            header: 'STRUCTURAL TELEMETRY',
            badge: 'STABILIZED',
            accentColor: '#22c55e',
            leftLabel: 'WIND GUST',
            leftValue: '175 KM/H',
            rightLabel: 'SWAY CUT',
            rightValue: '-40%',
          },
        },
        {
          beat: 'payoff',
          title: 'Calm Coffee at 1,500 Feet',
          narration: 'That hidden floating weight keeps drinks calm on the observation deck even while a typhoon howls outside.',
          purpose: 'Deliver memorable everyday payoff.',
          style: 'cinematic_3d',
          label: 'ENGINEERED STILLNESS',
          expression: 'happy',
          startPose: 'neutral',
          endPose: 'celebrate',
          stageLayout: 'duo',
          envPreset: 'observation_cafe',
          propKind: 'coffee_cup_ripple',
        },
      ],
    };
  }

  // Roller Coaster / Clothoid Loops
  if (/\b(coaster|roller\s+coaster|clothoid|g-force|teardrop\s+loop)\b/i.test(t)) {
    return {
      envPreset: 'warm_studio',
      heroProp: 'coaster_loop',
      secondaryProp: 'force_vector',
      propColor: '#38bdf8',
      accentColor: '#f59e0b',
      isPhysicsEngineering: true,
      factNotes: [
        'Early circular roller coaster loops produced up to 12 G at entry because constant radius required extreme entry velocity to clear the top.',
        'Modern coasters use a clothoid (Euler spiral) teardrop loop where curvature increases linearly with arc length, keeping forces near 3.5 to 4 G.',
      ],
      beats: [
        { beat: 'hook', title: 'The Deadly Perfect Circle', narration: 'Why does a perfectly circular roller coaster loop knock riders unconscious in seconds?', purpose: 'Establish curiosity gap with dramatic vertical loop reveal.', style: 'stylized_3d', label: 'CIRCULAR LOOP: 12G SPIKE', expression: 'shocked', startPose: 'point_up', endPose: 'hands_up_shock', stageLayout: 'duo' },
        { beat: 'setup', title: 'The Naive Blueprint', narration: 'In 1895, engineers built loops as exact circles because geometry looked clean and symmetrical.', purpose: 'Show engineer inspecting initial circular design.', style: 'stylized_3d', label: 'CONSTANT RADIUS R', expression: 'smug', startPose: 'hands_hips', endPose: 'point_right', stageLayout: 'solo_lead' },
        { beat: 'escalation', title: 'Crushing Entry G-Forces', narration: 'To reach the top without falling, the train had to enter so fast that riders hit twelve Gs at the bottom.', purpose: 'Demonstrate high-speed centripetal force overload.', style: 'cinematic_3d', label: 'CENTRIPETAL FORCE: v² / R', expression: 'worried', startPose: 'leaning_forward', endPose: 'hands_up_shock', stageLayout: 'solo_expert' },
        { beat: 'mechanism', title: 'The Clothoid Teardrop Fix', narration: 'The breakthrough was the clothoid spiral: wide gentle curves at the fast bottom, and a tight sharp turn at the slow top.', purpose: 'Reveal mathematically exact teardrop loop curvature.', style: 'technical_cutaway', label: 'CLOTHOID: TIGHT APEX', expression: 'curious', startPose: 'thinking_chin', endPose: 'point_up', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint' },
        { beat: 'mechanism', title: 'Balanced Gravity & Speed', narration: 'As gravity slows the cart near the apex, the smaller radius keeps centripetal acceleration steady around three point five Gs.', purpose: 'Animate cart climbing apex with balanced force vectors.', style: 'technical_cutaway', label: 'SAFE LOAD: ~3.5 G', expression: 'focused', startPose: 'operating_lever', endPose: 'point_right', stageLayout: 'solo_expert', envPreset: 'science_lab' },
        { beat: 'payoff', title: 'Engineering Beats Symmetry', narration: 'That single teardrop equation saved modern thrill rides, turning a neck-breaking circle into smooth physics.', purpose: 'Deliver memorable payoff and clean narrative closure.', style: 'cinematic_3d', label: 'EULER SPIRAL SOLVED', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
      ],
    };
  }

  // Space / Orbital / Zero-G (strict word boundaries — NEVER bare "space"!)
  if (/\b(astronaut|astronauts|zero-g|microgravity|orbit|orbital|spacewalk|space\s+station|spacecraft|rocket|rockets|satellite|satellites)\b/i.test(t)) {
    return {
      envPreset: 'space_station',
      heroProp: 'space_toilet',
      secondaryProp: 'vacuum_tube',
      propColor: '#94a3b8',
      accentColor: '#fb923c',
      isPhysicsEngineering: true,
      factNotes: [
        'Gravity does not pull water downward in microgravity; surface tension forms floating spheres instead of draining.',
        'Orbital spacecraft toilets replace water flushing with continuous laminar airflow suction fans and sealed separation chambers.',
      ],
      beats: [
        { beat: 'hook', title: 'Zero-G Plumbing Crisis', narration: 'If an astronaut hits a normal flush lever in orbit, water never goes down the drain.', purpose: 'Hook viewer with microgravity physics paradox.', style: 'stylized_3d', label: 'ZERO GRAVITY: 0 m/s²', expression: 'shocked', startPose: 'neutral', endPose: 'hands_up_shock', stageLayout: 'duo' },
        { beat: 'setup', title: 'Why Earth Toilets Cheat', narration: 'On Earth, gravity quietly does all the heavy lifting, pulling liquids straight down a curved siphon pipe.', purpose: 'Contrast everyday Earth gravity against orbital freefall.', style: 'stylized_3d', label: 'EARTH GRAVITY: 9.8 m/s²', expression: 'deadpan', startPose: 'hands_hips', endPose: 'point_right', stageLayout: 'solo_lead' },
        { beat: 'escalation', title: 'Floating Liquid Hazard', narration: 'Inside a space station, free-floating droplets cling to electronics and short out life-support panels.', purpose: 'Escalate stakes inside the spacecraft cabin.', style: 'cinematic_3d', label: 'SURFACE TENSION SPHERES', expression: 'worried', startPose: 'leaning_forward', endPose: 'hands_up_shock', stageLayout: 'solo_expert' },
        { beat: 'mechanism', title: 'Airflow Replaces Gravity', narration: 'So engineers swapped water for high-speed suction fans that pull air smoothly downward through a narrow funnel.', purpose: 'Show translucent glass cutaway with laminar airflow particles.', style: 'technical_cutaway', label: 'LAMINAR SUCTION FLOW', expression: 'curious', startPose: 'thinking_chin', endPose: 'operating_lever', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint', propKind: 'vacuum_tube' },
        { beat: 'mechanism', title: 'Closed-Loop Recovery', narration: 'Centrifugal separators spin moisture away from cabin air, recycling over ninety percent back into clean drinking water.', purpose: 'Explain internal separation mechanism clearly.', style: 'technical_cutaway', label: '93% WATER RECOVERY', expression: 'focused', startPose: 'point_right', endPose: 'point_up', stageLayout: 'solo_expert' },
        { beat: 'payoff', title: 'Wind-Powered Plumbing', narration: 'In orbit, you never flush with water—you engineer a controlled mini tornado inside a metal cylinder.', purpose: 'Memorable engineering summary & visual resolution.', style: 'cinematic_3d', label: 'AIRFLOW > GRAVITY', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
      ],
    };
  }

  // Railroad / Thermal Expansion Tracks
  if (/\b(rail|rails|railroad|railway|train|trains|track|tracks|sun\s+kink)\b/i.test(t)) {
    return {
      envPreset: 'railroad_canyon',
      heroProp: 'rail_track',
      secondaryProp: 'train_wheel',
      propColor: '#94a3b8',
      accentColor: '#f59e0b',
      isPhysicsEngineering: true,
      factNotes: [
        'Steel expands roughly 11.5 micrometers per meter per degree Celsius; a 1 km rail can grow over 45 cm on a hot day.',
        'Without expansion gaps or pre-stressed neutral temperature anchoring, compressive force triggers sudden lateral buckling called sun kinks.',
      ],
      beats: [
        { beat: 'hook', title: 'Why Straight Rails Snap', narration: 'Laying perfectly gapless steel railroad tracks on a cool morning can twist a whole railway into a snake by noon.', purpose: 'Open with dramatic buckling rail visual hook.', style: 'stylized_3d', label: 'THERMAL BUCKLE: SUN KINK', expression: 'shocked', startPose: 'point_right', endPose: 'hands_up_shock', stageLayout: 'duo' },
        { beat: 'setup', title: 'Invisible Steel Expansion', narration: 'Solid steel looks rigid, yet every degree of sunlight pushes trillions of iron atoms slightly farther apart.', purpose: 'Introduce thermal expansion physics clearly.', style: 'stylized_3d', label: 'ΔL = α · L · ΔT', expression: 'curious', startPose: 'thinking_chin', endPose: 'point_up', stageLayout: 'solo_lead' },
        { beat: 'escalation', title: 'Locked Compressive Stress', narration: 'When kilometer-long rails have nowhere to lengthen, hundreds of tons of sideways force build until the track snaps sideways.', purpose: 'Animate lateral wave buckling along rail segments.', style: 'cinematic_3d', label: 'COMPRESSIVE FAILURE', expression: 'worried', startPose: 'leaning_forward', endPose: 'hands_up_shock', stageLayout: 'solo_expert' },
        { beat: 'mechanism', title: 'Expansion Joints & Pre-Stress', narration: 'Engineers leave calibrated click-clack gaps or hydraulically stretch welded rails hot so summer heat simply relaxes the steel.', purpose: 'Demonstrate engineering solution with cutaway arrows.', style: 'technical_cutaway', label: 'NEUTRAL TEMP ANCHOR', expression: 'focused', startPose: 'operating_lever', endPose: 'point_right', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint' },
        { beat: 'payoff', title: 'Imperfection Keeps Trains Safe', narration: 'What sounds like a flaw in the track is actually the breathing room that keeps thousand-ton locomotives upright.', purpose: 'Close loop with satisfying engineering insight.', style: 'cinematic_3d', label: 'ENGINEERED TOLERANCE', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
      ],
    };
  }

  // Ocean / Ships / Buoyancy / Storm Waves
  if (/\b(ocean|marangoni|wave|waves|ship|ships|submarine|buoyancy|buoyant|maritime|sailor|sailors|storm\s+sea)\b/i.test(t)) {
    const isBuoyancy = /\b(buoyancy|buoyant|float|steel\s+ship|hull|displace)\b/i.test(t);
    return {
      envPreset: 'ocean_storm',
      heroProp: 'wave_surface',
      secondaryProp: 'pressure_chamber',
      propColor: '#1d4ed8',
      accentColor: '#38bdf8',
      isPhysicsEngineering: true,
      factNotes: isBuoyancy
        ? [
            'A solid steel block sinks, yet a hollow steel hull encloses vast air volume so the entire ship has lower average density than water.',
            'Archimedes principle: upward buoyant force equals the weight of displaced water.',
          ]
        : [
            'A thin monomolecular film of oil lowers surface tension gradients (Marangoni effect), dissipating tiny capillary ripples that wind grips to build breaking crests.',
          ],
      beats: isBuoyancy
        ? [
            { beat: 'hook', title: 'Why 100,000 Tons of Steel Float', narration: 'Drop a tiny steel bolt in water and it sinks instantly—yet a massive steel cargo ship floats effortlessly.', purpose: 'Hook with buoyancy density paradox.', style: 'stylized_3d', label: 'STEEL SINKS, SHIPS FLOAT', expression: 'shocked', startPose: 'point_right', endPose: 'hands_up_shock', stageLayout: 'duo' },
            { beat: 'setup', title: 'It Is Not About Steel Alone', narration: 'A ship is not solid metal; most of its giant hull is hollow air trapped below the waterline.', purpose: 'Explain average density of hull plus air.', style: 'stylized_3d', label: 'AVERAGE DENSITY < WATER', expression: 'curious', startPose: 'hands_hips', endPose: 'point_up', stageLayout: 'solo_lead' },
            { beat: 'mechanism', title: 'Pushing Water Out of the Way', narration: 'As the hull settles into the sea, the displaced water pushes back upward with a force equal to its own weight.', purpose: 'Show buoyancy displacement cutaway.', style: 'technical_cutaway', label: 'ARCHIMEDES BUOYANT FORCE', expression: 'focused', startPose: 'operating_lever', endPose: 'point_right', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint' },
            { beat: 'payoff', title: 'Shaped Air Holds Up Steel', narration: 'Shape steel wide enough to hold an ocean of air, and water itself carries the entire vessel like a cradle.', purpose: 'Resolve paradox with memorable physics takeaway.', style: 'cinematic_3d', label: 'DISPLACEMENT WINS', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
          ]
        : [
            { beat: 'hook', title: 'One Barrel vs a Hurricane', narration: 'Why did nineteenth-century sailors pour cooking oil into raging storm waves to save their ships?', purpose: 'Hook with paradoxical maritime survival trick.', style: 'stylized_3d', label: 'SURFACE FILM DAMPING', expression: 'curious', startPose: 'point_right', endPose: 'hands_up_shock', stageLayout: 'duo' },
            { beat: 'setup', title: 'How Wind Grips Water', narration: 'Storm winds do not push giant swells directly; first they whip up tiny capillary ripples that act like rough sandpaper.', purpose: 'Show animated ocean mesh and wind grip vectors.', style: 'cinematic_3d', label: 'CAPILLARY RIPPLE GRIP', expression: 'deadpan', startPose: 'hands_hips', endPose: 'point_right', stageLayout: 'solo_lead' },
            { beat: 'mechanism', title: 'The Molecular Blanket', narration: 'Oil spreads one molecule thick across acres of sea, snapping capillary ripples flat so howling wind slips harmlessly overhead.', purpose: 'Show damped calm zone expanding across wave surface.', style: 'technical_cutaway', label: 'MARANGONI EFFECT', expression: 'focused', startPose: 'operating_lever', endPose: 'point_up', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint' },
            { beat: 'payoff', title: 'Calm in the Eye of Physics', narration: 'The deep swells kept rolling, yet removing microscopic friction stopped deadly crests from breaking over the deck.', purpose: 'Resolve mystery with clear physics takeaway.', style: 'cinematic_3d', label: 'FRICTION ELIMINATED', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
          ],
    };
  }

  // Ancient Seismograph / Historical Bronze Jar
  if (/\b(seismograph|seismoscope|zhang\s+heng|bronze\s+jar|ancient\s+earthquake)\b/i.test(t)) {
    return {
      envPreset: 'historical_hall',
      heroProp: 'jar_seismograph',
      secondaryProp: 'gear_assembly',
      propColor: '#d97706',
      accentColor: '#fbbf24',
      isPhysicsEngineering: true,
      factNotes: [
        'In 132 CE, Zhang Heng built the Houfeng Didong Yi bronze seismoscope using an internal inverted pendulum to release a bronze ball pointing toward distant earthquakes.',
      ],
      beats: [
        { beat: 'hook', title: 'The Bronze Jar That Felt Quakes', narration: 'Nearly two thousand years ago, a silent bronze jar warned an emperor of an earthquake four hundred miles away.', purpose: 'Establish historical wonder and curiosity hook.', style: 'stylized_3d', label: '132 CE SEISMOSCOPE', expression: 'curious', startPose: 'point_right', endPose: 'point_up', stageLayout: 'duo' },
        { beat: 'escalation', title: 'A Ball Drops in Silence', narration: 'Nobody in the palace felt a single tremor, yet one bronze marble suddenly clanged into a waiting toad mouth.', purpose: 'Animate bronze marble dropping while character reacts.', style: 'cinematic_3d', label: 'DIRECTIONAL TRIGGER', expression: 'shocked', startPose: 'leaning_forward', endPose: 'hands_up_shock', stageLayout: 'solo_lead' },
        { beat: 'mechanism', title: 'Hidden Inverted Pendulum', narration: 'Inside the sealed urn stood a delicate weighted pendulum linked to eight radial levers tuned to low-frequency seismic waves.', purpose: 'Cutaway revealing oscillating pendulum and gear linkages.', style: 'technical_cutaway', label: 'INTERNAL PENDULUM', expression: 'focused', startPose: 'thinking_chin', endPose: 'operating_lever', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint' },
        { beat: 'payoff', title: 'Ancient Precision Engineering', narration: 'Days later, riders arrived confirming a distant quake in that exact compass direction—proven purely by inertia.', purpose: 'Conclude with historical verification.', style: 'cinematic_3d', label: 'INERTIA DETECTED', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
      ],
    };
  }

  // Intelligent general-purpose explainer generator for ANY topic
  const shortTitle = topic.trim().slice(0, 60);
  const isAcousticOrWave = /\b(sound|acoustic|acoustics|microwaves?|radio|signal|waves?|frequency|frequencies|resonance|noise|cancel)\b/i.test(t);
  const isUrbanOrMystery = /\b(mystery|urban|elevator|city|street|secret|detective|hotel|traffic|everyday)\b/i.test(t);
  const isFood = /\b(food|kitchen|soda|coffee|cooking|bake|popcorn|chocolate|ice\s+cream)\b/i.test(t);
  const isHistory = /\b(history|historical|ancient|1800s|victorian|century|invented)\b/i.test(t);

  const envPreset: EnvironmentSpec['preset'] = isHistory
    ? 'historical_hall'
    : isFood
    ? 'observation_cafe'
    : isUrbanOrMystery
    ? 'cozy_street'
    : 'science_lab';
  const heroProp: PropKind = isAcousticOrWave
    ? 'wave_cancellation_panel'
    : isFood
    ? 'coffee_cup_ripple'
    : isUrbanOrMystery
    ? 'diegetic_sign'
    : 'pressure_chamber';
  const secondaryProp: PropKind = isAcousticOrWave ? 'telemetry_monitor' : 'gear_assembly';
  const isPhysicsEngineering = isAcousticOrWave || (!isUrbanOrMystery && !isHistory);

  return {
    envPreset,
    heroProp,
    secondaryProp,
    propColor: '#38bdf8',
    accentColor: '#f59e0b',
    isPhysicsEngineering,
    factNotes: [
      `Structured explanation of "${shortTitle}" using cause-and-effect visual storytelling.`,
      'Designed around Reference Intelligence rules: immediate hook, intuitive failure case, cutaway mechanism, and memorable payoff.',
    ],
    beats: [
      { beat: 'hook', title: `The Secret Behind ${shortTitle}`, narration: `Most people take ${shortTitle} completely for granted, until you see the hidden mechanism running underneath.`, purpose: 'Hook viewer immediately with curiosity gap.', style: 'stylized_3d', label: shortTitle.toUpperCase().slice(0, 28), expression: 'curious', startPose: 'point_right', endPose: 'point_up', stageLayout: 'duo' },
      { beat: 'setup', title: 'What Looks Simple Outside', narration: 'From the outside it looks effortless and smooth, hiding intense pressure, timing, and precision tolerances.', purpose: 'Establish surface appearance vs underlying complexity.', style: 'stylized_3d', label: 'SURFACE ASSUMPTION', expression: 'deadpan', startPose: 'hands_hips', endPose: 'thinking_chin', stageLayout: 'solo_lead' },
      { beat: 'escalation', title: 'Where Naive Designs Fail', narration: 'Without carefully balanced forces, friction and timing drift tear ordinary systems apart in seconds.', purpose: 'Show dynamic tension and hidden constraints.', style: 'cinematic_3d', label: 'HIDDEN FAILURE MODE', expression: 'worried', startPose: 'leaning_forward', endPose: 'hands_up_shock', stageLayout: 'solo_expert' },
      { beat: 'mechanism', title: 'Inside the Cutaway', narration: 'Slice the housing open and you see synchronized motion converting raw energy into controlled, repeatable work.', purpose: 'Show animated transparent cutaway mechanism.', style: 'technical_cutaway', label: 'CORE MECHANISM', expression: 'focused', startPose: 'operating_lever', endPose: 'point_right', stageLayout: 'cutaway_only', envPreset: 'cutaway_blueprint' },
      { beat: 'mechanism', title: 'Compounding Precision', narration: 'Each interlocking stage reinforces the next, multiplying efficiency with zero wasted movement.', purpose: 'Highlight mechanical coupling and force transfer.', style: 'technical_cutaway', label: 'BALANCED EQUILIBRIUM', expression: 'smug', startPose: 'point_up', endPose: 'point_right', stageLayout: 'solo_expert' },
      { beat: 'payoff', title: 'Why It Works Every Time', narration: `That elegant balance is the real reason ${shortTitle} works so reliably every single day.`, purpose: 'Deliver satisfying conclusion and loop back to hook.', style: 'cinematic_3d', label: 'VERIFIED PRINCIPLE', expression: 'happy', startPose: 'neutral', endPose: 'celebrate', stageLayout: 'duo' },
    ],
  };
}

export function buildCharacterFromProfile(params: {
  profile: CastMemberProfile;
  position: { x: number; y: number; z: number };
  rotationY: number;
  expression: CharacterExpression;
  startPose: CharacterPoseName;
  endPose: CharacterPoseName;
  isZeroG: boolean;
  locomotionType?: CharacterSpec['locomotion']['type'];
}): CharacterSpec {
  const locType = params.isZeroG ? 'float_zero_g' : params.locomotionType ?? 'idle';
  return {
    id: params.profile.id,
    name: params.profile.name,
    role: params.profile.role,
    assetId: `asset_char_${params.profile.headStyle}_v1`,
    position: { ...params.position, y: params.isZeroG ? 0.65 : 0 },
    rotationY: params.rotationY,
    scale: 1.0,
    bodyColor: params.profile.bodyColor,
    outfitColor: params.profile.outfitColor,
    accentColor: params.profile.accentColor,
    headStyle: params.profile.headStyle,
    hairStyle: params.profile.hairStyle,
    eyewear: params.profile.eyewear,
    facialHair: params.profile.facialHair,
    handProp: params.profile.handProp,
    expression: params.expression,
    startPose: params.startPose,
    endPose: params.endPose,
    locomotion: {
      type: locType,
      targetPos: { x: params.position.x + (locType === 'walk_to' ? 0.16 : 0), y: params.isZeroG ? 0.65 : 0, z: params.position.z + (locType === 'lean_in' ? 0.1 : 0) },
      speed: 1.1,
    },
  };
}

export function getPropScaleAndMotion(kind: PropKind, isCenteredCutaway: boolean): {
  scale: number;
  solidRadius: number;
  motion: NonNullable<PropSpec['mechanicalMotion']>;
} {
  if (kind === 'coaster_loop') {
    return { scale: isCenteredCutaway ? 0.84 : 0.72, solidRadius: 0.48, motion: { type: 'pulse', speed: 0.42, amplitude: 0.35 } };
  }
  if (kind === 'golf_ball_airflow') {
    return { scale: isCenteredCutaway ? 1.12 : 0.94, solidRadius: 0.44, motion: { type: 'flow_particles', speed: 2.4, amplitude: 0.35 } };
  }
  if (kind === 'diegetic_sign') {
    return { scale: isCenteredCutaway ? 1.05 : 0.92, solidRadius: 0.38, motion: { type: 'pulse', speed: 1.2, amplitude: 0.15 } };
  }
  if (kind === 'telemetry_monitor') {
    return { scale: isCenteredCutaway ? 1.05 : 0.88, solidRadius: 0.42, motion: { type: 'pulse', speed: 1.6, amplitude: 0.2 } };
  }
  if (kind === 'gear_assembly') {
    return { scale: isCenteredCutaway ? 1.08 : 0.94, solidRadius: 0.46, motion: { type: 'rotate_z', speed: 2.0, amplitude: 0.35 } };
  }
  if (kind === 'piston_engine') {
    return { scale: isCenteredCutaway ? 1.06 : 0.92, solidRadius: 0.46, motion: { type: 'oscillate_y', speed: 2.4, amplitude: 0.35 } };
  }
  if (kind === 'tuned_mass_damper' || kind === 'cutaway_2d_damper') {
    return { scale: isCenteredCutaway ? 1.04 : 0.9, solidRadius: 0.48, motion: { type: 'oscillate_x', speed: 1.6, amplitude: 0.35 } };
  }
  return { scale: isCenteredCutaway ? 1.06 : 0.92, solidRadius: 0.46, motion: { type: 'pulse', speed: 2.0, amplitude: 0.32 } };
}

export function resolveDefaultStageLayout(params: {
  beat: StoryBeat;
  sceneIndex: number;
  heroProp: PropKind;
  visualStyle: VisualStyle;
}): StageLayout {
  if (params.beat === 'hook' || params.beat === 'payoff' || params.beat === 'loop') return 'duo';
  if (params.beat === 'mechanism') {
    if (params.heroProp === 'golf_ball_airflow' || params.visualStyle === 'technical_cutaway') {
      return params.sceneIndex % 2 === 1 ? 'cutaway_only' : 'solo_expert';
    }
    return params.sceneIndex % 2 === 0 ? 'cutaway_only' : 'solo_expert';
  }
  if (params.beat === 'escalation') return 'solo_expert';
  return 'solo_lead';
}

export function computeStageBlocking(params: {
  layout: StageLayout;
  beat: StoryBeat;
  sceneIndex: number;
  cast: TopicCast;
  useHistorical?: boolean;
  isZeroG: boolean;
  heroProp: PropKind;
  expression: CharacterExpression;
  startPose: CharacterPoseName;
  endPose: CharacterPoseName;
}): {
  characters: CharacterSpec[];
  propPos: { x: number; y: number; z: number };
  propRotationY: number;
  camera: CameraSpec;
  labelPos: { x: number; y: number; z: number };
} {
  const { layout, beat, sceneIndex, cast, useHistorical, isZeroG, heroProp, expression, startPose, endPose } = params;
  const basePropY = isZeroG ? 0.35 : 0;

  if (layout === 'duo') {
    // Contrasting duo cleanly framed inside 9:16 margins (x = -0.58 and x = +0.60, camera z ≈ 5.2)
    const expertExpression: CharacterExpression =
      beat === 'payoff' || beat === 'loop'
        ? 'happy'
        : beat === 'hook'
        ? 'curious'
        : 'focused';
    const expertStartPose: CharacterPoseName =
      beat === 'payoff' || beat === 'loop' ? 'hands_hips' : 'thinking_chin';
    const expertEndPose: CharacterPoseName =
      beat === 'payoff' || beat === 'loop' ? 'celebrate' : 'point_up';

    return {
      characters: [
        buildCharacterFromProfile({
          profile: cast.lead,
          position: { x: -0.58, y: 0, z: 0.35 },
          rotationY: 0.26,
          expression,
          startPose,
          endPose,
          isZeroG,
          locomotionType: beat === 'escalation' ? 'recoil' : 'lean_in',
        }),
        buildCharacterFromProfile({
          profile: cast.expert,
          position: { x: 0.6, y: 0, z: 0.35 },
          rotationY: -0.26,
          expression: expertExpression,
          startPose: expertStartPose,
          endPose: expertEndPose,
          isZeroG,
          locomotionType: 'point_at',
        }),
      ],
      propPos: { x: 0.0, y: basePropY, z: -0.78 },
      propRotationY: 0,
      camera: {
        fov: 50,
        startPos: { x: -0.18, y: 1.72, z: 5.38 },
        endPos: { x: 0.16, y: 1.66, z: 5.02 },
        startLookAt: { x: 0.0, y: 1.32, z: 0.0 },
        endLookAt: { x: 0.0, y: 1.3, z: 0.0 },
        easing: 'dolly_glide',
        shakeIntensity: 0,
      },
      labelPos: { x: 0.0, y: 2.08, z: -0.45 },
    };
  }

  if (layout === 'cutaway_only') {
    // Clean mechanism/cutaway focus with 0 characters so technical visuals own center stage
    return {
      characters: [],
      propPos: { x: 0.0, y: basePropY, z: 0.0 },
      propRotationY: -0.18,
      camera: {
        fov: 48,
        startPos: { x: -0.55, y: 1.76, z: 4.65 },
        endPos: { x: 0.55, y: 1.66, z: 4.05 },
        startLookAt: { x: 0.0, y: 1.24, z: 0.0 },
        endLookAt: { x: 0.0, y: 1.26, z: 0.0 },
        easing: 'orbit_arc',
        shakeIntensity: 0,
      },
      labelPos: { x: 0.0, y: 2.02, z: 0.15 },
    };
  }

  // Solo MCU focus (solo_lead or solo_expert)
  const activeProfile =
    useHistorical && cast.historical
      ? cast.historical
      : layout === 'solo_expert'
      ? cast.expert
      : cast.lead;

  const isCenteredReaction = heroProp === 'diegetic_sign' || (beat === 'setup' && useHistorical);
  if (isCenteredReaction) {
    return {
      characters: [
        buildCharacterFromProfile({
          profile: activeProfile,
          position: { x: 0.0, y: 0, z: 0.42 },
          rotationY: 0.0,
          expression,
          startPose,
          endPose,
          isZeroG,
          locomotionType: 'lean_in',
        }),
      ],
      propPos: { x: 0.0, y: basePropY, z: -0.72 },
      propRotationY: 0,
      camera: {
        fov: 48,
        startPos: { x: 0.0, y: 1.68, z: 4.78 },
        endPos: { x: 0.0, y: 1.6, z: 4.18 },
        startLookAt: { x: 0.0, y: 1.36, z: 0.0 },
        endLookAt: { x: 0.0, y: 1.38, z: 0.0 },
        easing: 'dramatic_push',
        shakeIntensity: beat === 'escalation' ? 0.28 : 0,
      },
      labelPos: { x: 0.0, y: 2.1, z: -0.35 },
    };
  }

  // Standard solo MCU: character at x = -0.45 with hero prop at x = +0.50 (or mirrored on alternating beats)
  const mirror = layout === 'solo_expert' && sceneIndex % 2 === 1;
  const charX = mirror ? 0.46 : -0.45;
  const propX = mirror ? -0.48 : 0.5;
  return {
    characters: [
      buildCharacterFromProfile({
        profile: activeProfile,
        position: { x: charX, y: 0, z: 0.3 },
        rotationY: mirror ? -0.3 : 0.28,
        expression,
        startPose,
        endPose,
        isZeroG,
        locomotionType: beat === 'escalation' ? 'recoil' : 'lean_in',
      }),
    ],
    propPos: { x: propX, y: basePropY, z: -0.18 },
    propRotationY: mirror ? 0.26 : -0.26,
    camera: {
      fov: 49,
      startPos: { x: mirror ? 0.24 : -0.22, y: 1.74, z: 5.05 },
      endPos: { x: mirror ? -0.14 : 0.14, y: 1.64, z: 4.42 },
      startLookAt: { x: 0.02, y: 1.32, z: 0.0 },
      endLookAt: { x: mirror ? -0.06 : 0.06, y: 1.32, z: 0.0 },
      easing: beat === 'escalation' ? 'dramatic_push' : 'cubic_in_out',
      shakeIntensity: beat === 'escalation' ? 0.3 : 0,
    },
    labelPos: { x: propX * 0.7, y: 1.98, z: 0.1 },
  };
}

export function generateProductionPlan(params: {
  topic: string;
  brief: string;
  targetDurationSec: number;
  voice?: string;
  rate?: string;
  sceneCountOverride?: number;
  renderBackend?: RenderBackendId;
}): GeneratedProductionPlan {
  const combinedTopic = `${params.topic} ${params.brief}`.trim();
  const theme = detectTopicTheme(combinedTopic);
  const cast = castCharactersForTopic(params.topic, params.brief);
  const baseEnv = ENVIRONMENT_PRESETS[theme.envPreset];
  const voice = params.voice || 'en-US-AndrewNeural';
  const rate = params.rate || '+4%';

  const desiredSceneCount = params.sceneCountOverride
    ? Math.max(1, Math.min(28, params.sceneCountOverride))
    : params.targetDurationSec <= 15
    ? 2
    : Math.max(4, Math.min(28, Math.round(params.targetDurationSec / 6.5)));
  const perSceneDur = Number((params.targetDurationSec / desiredSceneCount).toFixed(2));

  const scenes: SceneSpec[] = [];
  const outline: GeneratedProductionPlan['outline'] = [];

  for (let i = 0; i < desiredSceneCount; i++) {
    const template = theme.beats[i % theme.beats.length];
    const cycleSuffix = i >= theme.beats.length ? ` (Deep Dive ${Math.floor(i / theme.beats.length) + 1})` : '';
    const sceneId = `sc_${String(i + 1).padStart(2, '0')}_${crypto.randomUUID().slice(0, 6)}`;
    const isCutaway = template.style === 'technical_cutaway';
    const activeEnv = template.envPreset
      ? ENVIRONMENT_PRESETS[template.envPreset]
      : isCutaway && i % 2 === 1
      ? ENVIRONMENT_PRESETS.cutaway_blueprint
      : baseEnv;
    const isZeroG = activeEnv.preset === 'space_station';

    const heroKind: PropKind =
      template.propKind ?? (isCutaway && i % 2 === 1 && theme.secondaryProp !== 'force_vector' ? theme.secondaryProp : theme.heroProp);

    const layout: StageLayout =
      template.stageLayout ??
      resolveDefaultStageLayout({
        beat: template.beat,
        sceneIndex: i,
        heroProp: heroKind,
        visualStyle: template.style,
      });

    const blocking = computeStageBlocking({
      layout,
      beat: template.beat,
      sceneIndex: i,
      cast,
      useHistorical: template.useHistorical,
      isZeroG,
      heroProp: heroKind,
      expression: template.expression,
      startPose: template.startPose,
      endPose: template.endPose,
    });

    const propTuning = getPropScaleAndMotion(heroKind, layout === 'cutaway_only');

    const isGolfAirflowCompare = heroKind === 'golf_ball_airflow' && (!template.propMode || template.propMode === 'compare');
    const heroPosition =
      heroKind === 'diegetic_sign'
        ? { ...blocking.propPos, y: Math.max(2.45, blocking.propPos.y), z: Math.min(-0.85, blocking.propPos.z) }
        : heroKind === 'golf_ball_airflow' && layout === 'duo'
        ? { x: 0, y: 0.92, z: -0.55 }
        : isGolfAirflowCompare && layout !== 'cutaway_only'
        ? { x: 0.05, y: 0.56, z: -0.55 }
        : heroKind === 'golf_ball_airflow' && layout !== 'cutaway_only'
        ? { x: 0.28, y: 0.24, z: -0.45 }
        : blocking.propPos;

    const heroScale =
      heroKind === 'golf_ball_airflow' && isGolfAirflowCompare && layout !== 'cutaway_only'
        ? 0.74
        : heroKind === 'golf_ball_airflow' && layout === 'duo'
        ? 0.76
        : heroKind === 'golf_ball_airflow' && layout !== 'cutaway_only'
        ? 0.8
        : propTuning.scale;

    const heroPropSpec: PropSpec = {
      id: `prop_hero_${i + 1}`,
      name: `${heroKind.replace(/_/g, ' ')} assembly`,
      kind: heroKind,
      position: heroPosition,
      rotation: { x: 0, y: heroKind === 'golf_ball_airflow' ? 0 : blocking.propRotationY, z: 0 },
      scale: heroScale,
      color: heroKind === 'diegetic_sign' ? '#1e1b18' : theme.propColor,
      accentColor: heroKind === 'diegetic_sign' ? '#fbbf24' : theme.accentColor,
      material: isCutaway ? 'glass_cutaway' : 'brushed_metal',
      signText: template.signText ?? (heroKind === 'diegetic_sign' ? template.title : undefined),
      signSubtext: template.propMode,
      mountStyle: heroKind === 'diegetic_sign' ? 'wall_centered' : undefined,
      telemetry: heroKind === 'telemetry_monitor' ? template.telemetry : undefined,
      cutawayRange: isCutaway ? [0.15, 0.85] : undefined,
      mechanicalMotion: propTuning.motion,
      solidRadius: propTuning.solidRadius,
    };

    const sceneProps: PropSpec[] = [heroPropSpec];

    // Attach dynamic telemetry monitor as a secondary wall-mounted prop when beat specifies telemetry alongside another hero prop
    if (template.telemetry && heroKind !== 'telemetry_monitor') {
      const badgeLower = (template.telemetry.badge || '').toLowerCase();
      const isPositiveTelemetry = /stabil|optim|boost|low|saved|green|50%|2x|lift/.test(badgeLower);
      sceneProps.push({
        id: `prop_telemetry_${i + 1}`,
        name: template.telemetry.header || 'Telemetry Monitor',
        kind: 'telemetry_monitor',
        position: { x: 0, y: 1.66, z: -1.25 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 0.76,
        color: '#0f172a',
        accentColor: template.telemetry.accentColor || theme.accentColor,
        material: 'emissive_accent',
        mountStyle: 'wall_centered',
        signText: template.telemetry.header,
        signSubtext: isPositiveTelemetry ? 'stabilized' : 'storm_alert',
        telemetry: structuredClone(template.telemetry),
        mechanicalMotion: { type: 'pulse', speed: 1.5, amplitude: 0.12 },
      });
    }

    // Only include extra force_vector props on physics/engineering mechanism scenes (skip when golf_ball_airflow already builds its own vectors)
    if (theme.isPhysicsEngineering && template.beat === 'mechanism' && heroKind !== 'golf_ball_airflow') {
      sceneProps.push({
        id: `prop_vector_${i + 1}`,
        name: 'Force Callout Vector',
        kind: 'force_vector',
        position: { x: Math.max(-0.72, Math.min(0.72, blocking.propPos.x + 0.56)), y: 1.48, z: 0.15 },
        rotation: { x: 0, y: 0, z: isCutaway ? 0.42 : -0.32 },
        scale: 0.52,
        color: theme.accentColor,
        accentColor: theme.accentColor,
        material: 'emissive_accent',
        mechanicalMotion: { type: 'pulse', speed: 3.2, amplitude: 0.22 },
      });
    }

    const narrationText =
      i < theme.beats.length
        ? template.narration
        : `Look closer at stage ${i + 1}: ${template.narration}`;

    const scene: SceneSpec = {
      id: sceneId,
      order: i,
      title: `${template.title}${cycleSuffix}`,
      durationSec: perSceneDur,
      narrativePurpose: template.purpose,
      storyBeat: template.beat,
      visualStyle: template.style,
      narration: {
        text: narrationText,
        voice,
        rate,
      },
      environment: structuredClone(activeEnv),
      characters: blocking.characters,
      props: sceneProps,
      camera: structuredClone(blocking.camera),
      audioCues: [
        { timeSec: 0.15, kind: i === 0 ? 'whoosh' : 'pop', volume: 0.65, label: 'Scene entry transition' },
        {
          timeSec: Number((perSceneDur * 0.48).toFixed(2)),
          kind: template.beat === 'escalation' ? 'impact' : template.beat === 'payoff' ? 'chime' : 'mechanical_whir',
          volume: 0.7,
          label: 'Key mechanism accent',
        },
      ],
      overlays: {
        captionsEnabled: true,
        captionStyle: 'word_pop',
        diagramLabels: [
          {
            text: template.label,
            worldPos: blocking.labelPos,
            appearAtSec: 0.45,
            disappearAtSec: Math.max(1.4, perSceneDur - 0.3),
            color: theme.accentColor,
          },
        ],
      },
      continuity: {
        inheritsEnvironmentFromPrev: i > 0,
        persistentCharacterIds: blocking.characters.map((c) => c.id),
        transitionIn: i === 0 ? 'cut' : i % 2 === 0 ? 'crossfade' : 'zoom_match',
        transitionDurationSec: i === 0 ? 0 : 0.25,
      },
      acceptanceCriteria: [
        'Character grounded without clipping or unintended floating',
        'No character-prop solid collider intersection',
        'Camera maintains >= 0.75m clearance from characters and >= 0.45m from floor',
        'Non-static genuine animation with measurable frame motion delta > 0.35',
        'Audio normalized near -16 LUFS with true peak <= -1.0 dBFS',
      ],
      specVersion: 1,
    };

    scenes.push(withCinematicProductionDefaults(scene, params.renderBackend));
    outline.push({
      beat: template.beat,
      title: scene.title,
      summary: template.purpose,
      durationSec: perSceneDur,
    });
  }

  const validatedScenes = enforceSceneInvariants(scenes);
  return {
    hook: validatedScenes[0]?.narration.text || params.topic,
    outline,
    fullNarration: validatedScenes.map((s) => s.narration.text).join(' '),
    factNotes: theme.factNotes,
    scenes: validatedScenes,
  };
}
