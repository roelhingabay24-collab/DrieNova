import type { RenderBackendId, SceneSpec, StoryBeat } from './types.js';

export function withCinematicProductionDefaults(
  scene: SceneSpec,
  backend: RenderBackendId = 'three-swiftshader-cpu',
): SceneSpec {
  if (backend === 'native-python-cpu' || scene.visualStyle === 'diagram_2d' || scene.environment.preset === 'cutaway_2d') {
    if (scene.productionProfile === undefined) return scene;
    const legacyScene = { ...scene };
    delete legacyScene.productionProfile;
    return legacyScene;
  }
  return { ...scene, productionProfile: 'cinematic-v1' };
}

// Keep authored camera anchors. Mechanism and payoff shots finish their move
// early so the viewer can read the mechanism or result while the action continues.
const MOVE_WINDOW: Record<StoryBeat, readonly [number, number]> = {
  hook: [0, 0.96],
  setup: [0.05, 1],
  escalation: [0, 0.98],
  mechanism: [0.10, 0.84],
  payoff: [0.04, 0.89],
  loop: [0.03, 0.97],
};

export function productionCameraProgress(
  scene: Pick<SceneSpec, 'productionProfile' | 'storyBeat'>,
  progress: number,
): number {
  if (scene.productionProfile !== 'cinematic-v1') return progress;
  const [moveStarts, moveEnds] = MOVE_WINDOW[scene.storyBeat];
  return Math.max(0, Math.min(1, (progress - moveStarts) / (moveEnds - moveStarts)));
}
