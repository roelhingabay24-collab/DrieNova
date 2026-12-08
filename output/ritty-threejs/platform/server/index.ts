import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import { CONFIG, RENDERS_DIR, ROOT_DIR, STORAGE_DIR, THUMBS_DIR } from './config.js';
import { getDb } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import {
  createSession,
  extractSessionToken,
  recordAuditEvent,
  requireOwner,
  revokeSession,
  verifyPassword,
} from './auth/session.js';
import {
  ALL_MCP_SCOPES,
  createMcpClient,
  listMcpClients,
  revokeMcpClient,
  rotateMcpClientToken,
} from './auth/mcpAuth.js';
import {
  cancelJob,
  enqueueJob,
  getJob,
  jobEvents,
  listJobs,
  retryJob,
} from './jobs/queue.js';
import { startBackgroundWorker, stopBackgroundWorker, triggerWorkerSoon } from './jobs/worker.js';
import {
  computeSceneContentHash,
  getProjectRecord,
  getProjectScenes,
  saveProjectRevision,
} from './engine/pipeline.js';
import {
  castCharactersForTopic,
  computeStageBlocking,
  ENVIRONMENT_PRESETS,
  generateProductionPlan,
  getPropScaleAndMotion,
  resolveDefaultStageLayout,
  type GeneratedProductionPlan,
  type StageLayout,
  type TopicCast,
} from './engine/scriptGenerator.js';
import { completeTitleSuggestions, generateBatchTopics, parseBatchChatRequest } from './engine/batchTitleGenerator.js';
import {
  completeGoogleOAuthCallback,
  connectAiProvider,
  connectOfficialCliProvider,
  createGoogleOAuthAuthorizeUrl,
  disconnectAiProvider,
  getActiveAiSelection,
  getRecentAiUsage,
  listAiProviders,
  refreshAiProviderModels,
  runAuthorizedAiDirector,
  runAuthorizedTitleSuggestions,
  saveGoogleOAuthAppConfig,
  setActiveAiSelection,
  testAiProviderConnection,
  type AiDirectorDecision,
  type AiProviderId,
  type DirectAiProviderId,
  type LlmTokenUsage,
} from './engine/aiProviders.js';
import { listRenderBackends, shutdownBrowserPool } from './engine/renderers/registry.js';
import {
  approveSkill,
  listSkills,
  proposeSkill,
  selectCapabilitiesForBrief,
  validateSkillInSandbox,
} from './mea/skillManager.js';
import { registerMcpGateway } from './mcp/server.js';
import { CharacterSchema, enforceSceneInvariants, PropSchema, SceneSpecSchema } from '../shared/sceneContract.js';
import { withCinematicProductionDefaults } from '../shared/productionProfile.js';
import { getDirectorIntent } from '../shared/directorIntent.js';
import { OUTPUT_PROFILES, type PropSpec, type SceneSpec } from '../shared/types.js';

const VALID_STAGE_LAYOUTS = new Set<StageLayout>(['duo', 'solo_lead', 'solo_expert', 'cutaway_only']);

function normalizeStageLayout(raw?: string): StageLayout | null {
  if (!raw) return null;
  if (raw === 'prop_focus') return 'cutaway_only';
  return VALID_STAGE_LAYOUTS.has(raw as StageLayout) ? (raw as StageLayout) : null;
}

function applyAiDirectedVideoPlan(
  plan: GeneratedProductionPlan,
  vp: NonNullable<AiDirectorDecision['videoPlan']>,
  targetDurationSec: number,
  fallbackTitle: string
): void {
  if (!vp.beats?.length) return;

  const baseCast = castCharactersForTopic(vp.topic || fallbackTitle, vp.brief || '');
  const allowSkyscraperCap = baseCast.category === 'construction_skyscraper';
  const allowHardHat = baseCast.category === 'construction_skyscraper' || baseCast.category === 'construction';

  const sanitizeHeadStyle = (raw: unknown, fallback: TopicCast['lead']['headStyle']): TopicCast['lead']['headStyle'] => {
    const parsed = CharacterSchema.shape.headStyle.safeParse(raw);
    if (!parsed.success) return fallback;
    if (parsed.data === 'tourist_cap' && !allowSkyscraperCap) return fallback;
    if (parsed.data === 'hard_hat' && !allowHardHat) return fallback;
    return parsed.data;
  };

  const mergeCastMember = (
    base: TopicCast['lead'],
    override?: NonNullable<typeof vp.leadCharacter>,
    topLevelHeadStyle?: unknown
  ): TopicCast['lead'] => {
    const hair = CharacterSchema.shape.hairStyle.safeParse(override?.hairStyle);
    const eyewear = CharacterSchema.shape.eyewear.safeParse(override?.eyewear);
    const facialHair = CharacterSchema.shape.facialHair.safeParse(override?.facialHair);
    const handProp = CharacterSchema.shape.handProp.safeParse(override?.handProp);
    return {
      ...base,
      name: typeof override?.name === 'string' && override.name.trim() ? override.name.trim() : base.name,
      role: typeof override?.role === 'string' && override.role.trim() ? override.role.trim() : base.role,
      headStyle: sanitizeHeadStyle(override?.headStyle ?? topLevelHeadStyle, base.headStyle),
      outfitColor: typeof override?.outfitColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(override.outfitColor) ? override.outfitColor : base.outfitColor,
      accentColor: typeof override?.accentColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(override.accentColor) ? override.accentColor : base.accentColor,
      hairStyle: hair.success && hair.data ? hair.data : base.hairStyle,
      eyewear: eyewear.success && eyewear.data ? eyewear.data : base.eyewear,
      facialHair: facialHair.success && facialHair.data ? facialHair.data : base.facialHair,
      handProp: handProp.success && handProp.data ? handProp.data : base.handProp,
    };
  };

  const rawLead = vp.leadCharacter ?? vp.cast?.find((c) => c.role === 'lead') ?? vp.cast?.[0];
  const rawExpert = vp.expertCharacter ?? vp.cast?.find((c) => c.role === 'expert' || c.role === 'secondary') ?? vp.cast?.[1];
  const cast: TopicCast = {
    category: baseCast.category,
    lead: mergeCastMember(baseCast.lead, rawLead, vp.headStyle),
    expert: mergeCastMember(baseCast.expert, rawExpert),
    historical: baseCast.historical,
  };

  const planEnv = vp.environmentPreset && ENVIRONMENT_PRESETS[vp.environmentPreset] ? ENVIRONMENT_PRESETS[vp.environmentPreset] : null;
  const planHeroPropParsed = PropSchema.shape.kind.safeParse(vp.heroProp);
  const planHeroProp = planHeroPropParsed.success ? planHeroPropParsed.data : null;

  // Match plan.scenes count cleanly to vp.beats.length when the AI returns 4–12 beats (cap at 12)
  const beats = vp.beats.slice(0, 12);
  const perBeatDur = Number(Math.max(1.8, Math.min(45, targetDurationSec / beats.length)).toFixed(2));
  const alignedScenes: SceneSpec[] = [];
  const isPhysicsTopic =
    baseCast.category === 'golf_sports_ballistics' ||
    baseCast.category === 'construction_skyscraper' ||
    baseCast.category === 'construction' ||
    baseCast.category === 'railroad_bridge' ||
    baseCast.category === 'space' ||
    baseCast.category === 'aviation_weather' ||
    baseCast.category === 'space_aviation' ||
    baseCast.category === 'ocean_maritime' ||
    baseCast.category === 'science_physics_lab';

  for (let sIdx = 0; sIdx < beats.length; sIdx++) {
    const b = beats[sIdx];
    const baseScene = plan.scenes[sIdx % plan.scenes.length];
    const beatParsed = SceneSpecSchema.shape.storyBeat.safeParse(b.beat);
    const storyBeat = beatParsed.success ? beatParsed.data : baseScene.storyBeat;

    const styleParsed = SceneSpecSchema.shape.visualStyle.safeParse(b.visualStyle);
    const visualStyle = styleParsed.success
      ? styleParsed.data
      : storyBeat === 'mechanism'
      ? 'technical_cutaway'
      : storyBeat === 'payoff'
      ? 'cinematic_3d'
      : baseScene.visualStyle;

    const beatEnv = b.environmentPreset && ENVIRONMENT_PRESETS[b.environmentPreset] ? ENVIRONMENT_PRESETS[b.environmentPreset] : null;
    const activeEnv = beatEnv
      ? beatEnv
      : visualStyle === 'diagram_2d'
      ? ENVIRONMENT_PRESETS.cutaway_2d
      : planEnv ?? baseScene.environment;
    const isZeroG = activeEnv.preset === 'space_station';

    const beatPropParsed = PropSchema.shape.kind.safeParse(b.propKind);
    const heroKind = beatPropParsed.success ? beatPropParsed.data : planHeroProp ?? baseScene.props[0]?.kind ?? 'pressure_chamber';

    const layout: StageLayout =
      normalizeStageLayout(b.stageLayout ?? b.castLayout) ??
      resolveDefaultStageLayout({
        beat: storyBeat,
        sceneIndex: sIdx,
        heroProp: heroKind,
        visualStyle,
      });

    const exprParsed = CharacterSchema.shape.expression.safeParse(b.expression);
    const sPoseParsed = CharacterSchema.shape.startPose.safeParse(b.startPose);
    const ePoseParsed = CharacterSchema.shape.endPose.safeParse(b.endPose);
    const expression = exprParsed.success ? exprParsed.data : baseScene.characters[0]?.expression ?? 'curious';
    const startPose = sPoseParsed.success ? sPoseParsed.data : baseScene.characters[0]?.startPose ?? 'neutral';
    const endPose = ePoseParsed.success ? ePoseParsed.data : baseScene.characters[0]?.endPose ?? 'point_right';

    const useHistorical = Boolean(cast.historical && /\b(18\d\d|17\d\d|1848|victorian|ancient|century)\b/i.test(`${b.title} ${b.narration}`));
    const blocking = computeStageBlocking({
      layout,
      beat: storyBeat,
      sceneIndex: sIdx,
      cast,
      useHistorical,
      isZeroG,
      heroProp: heroKind,
      expression,
      startPose,
      endPose,
    });

    const isCutaway = visualStyle === 'technical_cutaway';
    const propTuning = getPropScaleAndMotion(heroKind, layout === 'cutaway_only');

    const heroProp: PropSpec = {
      id: `prop_hero_${sIdx + 1}`,
      name: `${heroKind.replace(/_/g, ' ')} assembly`,
      kind: heroKind,
      position: blocking.propPos,
      rotation: { x: 0, y: blocking.propRotationY, z: 0 },
      scale: propTuning.scale,
      color: baseScene.props[0]?.color || '#38bdf8',
      accentColor: cast.lead.accentColor,
      material: isCutaway ? 'glass_cutaway' : heroKind === 'telemetry_monitor' ? 'emissive_accent' : 'brushed_metal',
      signText:
        b.signText ??
        (heroKind === 'diegetic_sign' || heroKind === 'blueprint_board'
          ? b.label || b.title
          : heroKind === 'telemetry_monitor'
          ? b.telemetry?.header
          : undefined),
      signSubtext: b.propMode || (heroKind === 'telemetry_monitor' ? b.telemetry?.badge : undefined),
      mountStyle: heroKind === 'diegetic_sign' || heroKind === 'telemetry_monitor' ? 'wall_centered' : undefined,
      telemetry: heroKind === 'telemetry_monitor' ? b.telemetry : undefined,
      cutawayRange: isCutaway ? [0.15, 0.85] : undefined,
      mechanicalMotion: propTuning.motion,
      solidRadius: heroKind === 'telemetry_monitor' ? 0 : propTuning.solidRadius,
    };

    const props: PropSpec[] = [heroProp];
    if (b.telemetry && heroKind !== 'telemetry_monitor') {
      props.push({
        id: `prop_telemetry_${sIdx + 1}`,
        name: b.telemetry.header || 'Telemetry Monitor',
        kind: 'telemetry_monitor',
        position: { x: blocking.propPos.x >= 0 ? -0.36 : 0.36, y: 0.32, z: -1.05 },
        rotation: { x: 0, y: blocking.propPos.x >= 0 ? 0.16 : -0.16, z: 0 },
        scale: 0.72,
        color: '#0f172a',
        accentColor: b.telemetry.accentColor || cast.lead.accentColor,
        material: 'emissive_accent',
        mountStyle: 'wall_centered',
        signText: b.telemetry.header,
        signSubtext: b.telemetry.badge?.toLowerCase().includes('stabil') ? 'stabilized' : 'storm_alert',
        telemetry: b.telemetry,
        mechanicalMotion: { type: 'pulse', speed: 1.5, amplitude: 0.12 },
      });
    }

    if (isPhysicsTopic && storyBeat === 'mechanism') {
      props.push({
        id: `prop_vector_${sIdx + 1}`,
        name: 'Force Callout Vector',
        kind: 'force_vector',
        position: { x: Math.max(-0.72, Math.min(0.72, blocking.propPos.x + 0.56)), y: 1.48, z: 0.15 },
        rotation: { x: 0, y: 0, z: isCutaway ? 0.42 : -0.32 },
        scale: 0.52,
        color: cast.lead.accentColor,
        accentColor: cast.lead.accentColor,
        material: 'emissive_accent',
        mechanicalMotion: { type: 'pulse', speed: 3.2, amplitude: 0.22 },
      });
    }

    // Always replace leftover template labels (e.g. "FORCE COUPLING") with per-beat AI label or beat title
    const resolvedLabel = (b.label || b.title || '').trim().toUpperCase().slice(0, 36);
    const diagramLabels = resolvedLabel
      ? [
          {
            text: resolvedLabel,
            worldPos: blocking.labelPos,
            appearAtSec: 0.4,
            disappearAtSec: Math.max(1.4, perBeatDur - 0.3),
            color: cast.lead.accentColor,
          },
        ]
      : [];

    const prevEnvPreset = sIdx > 0 ? alignedScenes[sIdx - 1].environment.preset : null;

    alignedScenes.push({
      ...baseScene,
      id: `sc_${String(sIdx + 1).padStart(2, '0')}_${crypto.randomUUID().slice(0, 6)}`,
      order: sIdx,
      title: b.title || baseScene.title,
      durationSec: perBeatDur,
      narrativePurpose: b.purpose || baseScene.narrativePurpose,
      storyBeat,
      visualStyle,
      narration: {
        ...baseScene.narration,
        text: b.narration || baseScene.narration.text,
      },
      environment: structuredClone(activeEnv),
      characters: blocking.characters,
      props,
      camera: structuredClone(blocking.camera),
      audioCues: [
        { timeSec: 0.15, kind: sIdx === 0 ? 'whoosh' : 'pop', volume: 0.65, label: 'Scene entry transition' },
        {
          timeSec: Number((perBeatDur * 0.48).toFixed(2)),
          kind: storyBeat === 'escalation' ? 'impact' : storyBeat === 'payoff' ? 'chime' : 'mechanical_whir',
          volume: 0.7,
          label: 'Key mechanism accent',
        },
      ],
      overlays: {
        ...baseScene.overlays,
        diagramLabels,
      },
      continuity: {
        inheritsEnvironmentFromPrev: sIdx > 0 && prevEnvPreset === activeEnv.preset,
        persistentCharacterIds: blocking.characters.map((c) => c.id),
        transitionIn: sIdx === 0 ? 'cut' : sIdx % 2 === 0 ? 'crossfade' : 'zoom_match',
        transitionDurationSec: sIdx === 0 ? 0 : 0.25,
      },
    });
  }

  plan.scenes = enforceSceneInvariants(alignedScenes.map(scene => withCinematicProductionDefaults(scene)));
  plan.hook = plan.scenes[0]?.narration.text || plan.hook;
  plan.outline = plan.scenes.map((sc) => ({
    beat: sc.storyBeat,
    title: sc.title,
    summary: sc.narrativePurpose,
    durationSec: sc.durationSec,
  }));
  plan.fullNarration = plan.scenes.map((sc) => sc.narration.text).join(' ');
}

export async function createServer(options?: { startWorker?: boolean }): Promise<FastifyInstance> {
  getDb();
  seedDatabase();

  const app = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  // Security headers
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'SAMEORIGIN');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  // Serve rendered MP4s & scene thumbnails under /storage
  await app.register(fastifyStatic, {
    root: STORAGE_DIR,
    prefix: '/storage/',
    decorateReply: false,
  });

  // Serve built SPA if present
  const webDist = path.join(ROOT_DIR, 'dist', 'web');
  if (fs.existsSync(webDist)) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      decorateReply: true,
    });
  }

  // Health & system telemetry (public minimal check)
  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'leor-studio',
    version: CONFIG.rendererVersion,
    cpuOnlyEnforced: true,
    cpus: os.cpus().length,
    freeMemMb: Math.round(os.freemem() / (1024 * 1024)),
    backends: listRenderBackends(),
  }));

  // --- Owner Auth ---
  app.post('/api/auth/login', async (req, reply) => {
    const body = z.object({ username: z.string(), password: z.string() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Username and password required.' });

    const db = getDb();
    const user = db.prepare(`SELECT * FROM users WHERE username = ?`).get(body.data.username) as Record<string, unknown> | undefined;
    if (!user || !verifyPassword(body.data.password, String(user.password_hash), String(user.password_salt))) {
      recordAuditEvent({ actorType: 'anonymous', actorId: body.data.username, action: 'auth.login', resourceType: 'session', status: 'denied' });
      return reply.code(401).send({ error: 'Invalid credentials.' });
    }

    const session = createSession(String(user.id));
    recordAuditEvent({ actorType: 'owner', actorId: String(user.id), action: 'auth.login', resourceType: 'session', status: 'ok' });
    reply.header('Set-Cookie', `leor_session=${encodeURIComponent(session.token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${72 * 3600}`);
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: { id: user.id, username: user.username, displayName: user.display_name, role: user.role },
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = extractSessionToken(req);
    if (token) revokeSession(token);
    reply.header('Set-Cookie', 'leor_session=; HttpOnly; Path=/; Max-Age=0');
    return { ok: true };
  });

  app.get('/api/auth/me', async (req, reply) => {
    const user = requireOwner(req);
    if (!user) return reply.code(401).send({ error: 'Not authenticated' });
    return { user };
  });

  // Protect all /api/* studio routes (except /api/health and /api/auth/*)
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return;
    if (req.url.startsWith('/api/health') || req.url.startsWith('/api/auth/')) return;
    const owner = requireOwner(req);
    if (!owner) {
      return reply.code(401).send({ error: 'Authentication required. Sign in to Leor Studio.' });
    }
  });

  // --- Dashboard Overview ---
  app.get('/api/dashboard', async () => {
    const db = getDb();
    const projects = db.prepare(`SELECT * FROM projects WHERE status != 'archived' ORDER BY updated_at DESC LIMIT 20`).all();
    const recentArtifacts = db.prepare(
      `SELECT ra.*, p.title as project_title FROM render_artifacts ra JOIN projects p ON p.id = ra.project_id ORDER BY ra.created_at DESC LIMIT 12`
    ).all();
    const jobs = listJobs(undefined, 25);
    const failedJobs = jobs.filter((j) => j.status === 'failed');
    const recentAudits = db.prepare(`SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 20`).all();
    const skillsSummary = db.prepare(`SELECT status, COUNT(*) as count FROM skills GROUP BY status`).all();
    const refSources = db.prepare(`SELECT id, channel_name, handle, catalog_count, analyzed_count FROM reference_sources`).all();
    return {
      projects,
      recentArtifacts,
      jobs,
      failedJobsCount: failedJobs.length,
      recentAudits,
      skillsSummary,
      refSources,
      system: {
        cpus: os.cpus().length,
        cpuModel: os.cpus()[0]?.model || 'CPU',
        totalMemGb: Number((os.totalmem() / 1e9).toFixed(1)),
        freeMemGb: Number((os.freemem() / 1e9).toFixed(1)),
        backends: listRenderBackends(),
      },
    };
  });

  // --- Projects CRUD, Duplicate, Archive, Script & Storyboard, Rollback ---
  function resolveProjectThumbnailUrl(projectId: string): string | null {
    const projDir = path.join(RENDERS_DIR, projectId);
    if (fs.existsSync(projDir)) {
      const files = fs.readdirSync(projDir);
      const preferred = [
        files.find((f) => /keyframe_v12_sh04/i.test(f)),
        files.find((f) => /keyframe_sh01|keyframe_sh05/i.test(f)),
        files.find((f) => /^keyframe_.*\.(png|jpg)$/i.test(f)),
        files.find((f) => /storyboard\.(jpg|png)$/i.test(f)),
      ].find(Boolean);
      if (preferred) {
        return `/storage/renders/${encodeURIComponent(projectId)}/${encodeURIComponent(preferred)}`;
      }
    }
    const db = getDb();
    const sceneThumb = db
      .prepare(`SELECT cached_thumb_path FROM scenes WHERE project_id = ? AND cached_thumb_path IS NOT NULL ORDER BY scene_order ASC LIMIT 1`)
      .get(projectId) as { cached_thumb_path?: string } | undefined;
    if (sceneThumb?.cached_thumb_path && fs.existsSync(sceneThumb.cached_thumb_path)) {
      const rel = path.relative(STORAGE_DIR, sceneThumb.cached_thumb_path).replace(/\\/g, '/');
      if (!rel.startsWith('..')) return `/storage/${rel}`;
    }
    if (fs.existsSync(THUMBS_DIR)) {
      const match = fs.readdirSync(THUMBS_DIR).find((f) => f.includes(projectId));
      if (match) return `/storage/thumbnails/${encodeURIComponent(match)}`;
    }
    return null;
  }

  app.get('/api/projects', async () => {
    const db = getDb();
    const rows = db.prepare(`SELECT * FROM projects ORDER BY updated_at DESC`).all() as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const pid = String(r.id);
      const sceneCount = (db.prepare(`SELECT COUNT(*) as c FROM scenes WHERE project_id = ?`).get(pid) as { c: number }).c;
      const artifacts = db
        .prepare(
          `SELECT id, version_label, filename, duration_sec, width, height, file_size_bytes, renderer_backend, is_accepted, created_at
           FROM render_artifacts WHERE project_id = ? ORDER BY created_at DESC`
        )
        .all(pid) as Array<Record<string, unknown>>;
      const latestArtifact = artifacts[0] || null;
      return {
        ...getProjectRecord(pid)!,
        sceneCount,
        artifactCount: artifacts.length,
        latestArtifact,
        artifacts,
        thumbnailUrl: resolveProjectThumbnailUrl(pid),
      };
    });
  });

  app.post('/api/projects', async (req, reply) => {
    const body = z.object({
      title: z.string().min(2).max(160),
      topic: z.string().min(2).max(300),
      brief: z.string().max(3000).optional(),
      aspectRatio: z.enum(['shorts_9_16', 'landscape_16_9', 'square_1_1']).default('shorts_9_16'),
      targetDurationSec: z.number().min(5).max(180).default(60),
      renderBackend: z.enum(['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu']).default('three-swiftshader-cpu'),
      autoGenerateStoryboard: z.boolean().default(true),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid project payload', details: body.error.flatten() });

    const db = getDb();
    const id = `proj_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const audioMix = {
      narrationVoice: 'en-US-AndrewNeural',
      narrationRate: '+4%',
      musicStyle: 'curious_pulse' as const,
      musicVolumeDb: -18,
      sfxVolumeDb: -8,
      targetLoudnessLufs: -16,
    };

    db.prepare(
      `INSERT INTO projects (id, title, topic, brief, status, aspect_ratio, target_duration_sec, render_backend, reference_ids_json, audio_mix_json, current_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '["ref_ricks_clips_3000"]', ?, 'v1.0', ?, ?)`
    ).run(
      id, body.data.title, body.data.topic, body.data.brief || body.data.topic,
      body.data.autoGenerateStoryboard ? 'storyboarded' : 'draft',
      body.data.aspectRatio, body.data.targetDurationSec, body.data.renderBackend,
      JSON.stringify(audioMix), now, now
    );

    if (body.data.autoGenerateStoryboard) {
      const plan = generateProductionPlan({
        topic: body.data.topic,
        brief: body.data.brief || body.data.topic,
        targetDurationSec: body.data.targetDurationSec,
        renderBackend: body.data.renderBackend,
        voice: audioMix.narrationVoice,
        rate: audioMix.narrationRate,
      });
      db.prepare(
        `INSERT INTO scripts (id, project_id, version, hook, outline_json, full_narration, storyboard_json, fact_notes_json, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`
      ).run(`scr_${crypto.randomUUID().slice(0, 10)}`, id, plan.hook, JSON.stringify(plan.outline), plan.fullNarration, JSON.stringify(plan.scenes.map((s) => ({ sceneId: s.id, title: s.title, beat: s.storyBeat }))), JSON.stringify(plan.factNotes), now);

      const profile = OUTPUT_PROFILES[body.data.aspectRatio];
      const ins = db.prepare(`INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`);
      for (const sc of plan.scenes) {
        const h = computeSceneContentHash({ scene: sc, width: profile.width, height: profile.height, fps: profile.fps, backend: body.data.renderBackend, audioMix });
        ins.run(sc.id, id, sc.order, JSON.stringify(sc), h, now);
      }
    }

    saveProjectRevision({ projectId: id, versionLabel: 'v1.0', changeSummary: 'Project created', reason: 'New production brief', createdBy: 'owner' });
    return reply.code(201).send({ project: getProjectRecord(id), scenes: getProjectScenes(id) });
  });

  app.get('/api/projects/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const project = getProjectRecord(id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const db = getDb();
    const scenes = db.prepare(`SELECT id, scene_order, spec_json, content_hash, cached_video_path, cached_thumb_path, spec_version, updated_at FROM scenes WHERE project_id = ? ORDER BY scene_order ASC`).all(id) as Array<Record<string, unknown>>;
    const scripts = db.prepare(`SELECT * FROM scripts WHERE project_id = ? ORDER BY version DESC LIMIT 5`).all(id);
    const artifacts = db.prepare(`SELECT * FROM render_artifacts WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    const qualityReports = db.prepare(`SELECT * FROM quality_reports WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    const revisions = db.prepare(`SELECT id, version_label, change_summary, reason, created_by, created_at FROM project_revisions WHERE project_id = ? ORDER BY created_at DESC`).all(id);
    const jobs = listJobs(id, 30);

    return {
      project,
      scenes: scenes.map((s) => ({
        ...(JSON.parse(String(s.spec_json)) as SceneSpec),
        contentHash: String(s.content_hash),
        hasCachedRender: Boolean(s.cached_video_path && fs.existsSync(String(s.cached_video_path))),
        thumbUrl: s.cached_thumb_path && fs.existsSync(String(s.cached_thumb_path))
          ? `/storage/thumbnails/${path.basename(String(s.cached_thumb_path))}`
          : null,
      })),
      scripts,
      artifacts,
      qualityReports: qualityReports.map((q: unknown) => JSON.parse(String((q as Record<string, unknown>).report_json))),
      revisions,
      jobs,
    };
  });

  app.patch('/api/projects/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const p = getProjectRecord(id);
    if (!p) return reply.code(404).send({ error: 'Project not found' });
    const patch = req.body as Record<string, unknown>;
    const db = getDb();
    db.prepare(
      `UPDATE projects SET title = ?, topic = ?, brief = ?, status = ?, aspect_ratio = ?, target_duration_sec = ?, render_backend = ?, audio_mix_json = ?, updated_at = ? WHERE id = ?`
    ).run(
      String(patch.title ?? p.title),
      String(patch.topic ?? p.topic),
      String(patch.brief ?? p.brief),
      String(patch.status ?? p.status),
      String(patch.aspectRatio ?? p.aspectRatio),
      Number(patch.targetDurationSec ?? p.targetDurationSec),
      String(patch.renderBackend ?? p.renderBackend),
      JSON.stringify(patch.audioMix ? { ...p.audioMix, ...(patch.audioMix as Record<string, unknown>) } : p.audioMix),
      new Date().toISOString(),
      id
    );
    return { project: getProjectRecord(id) };
  });

  app.post('/api/projects/:id/duplicate', async (req, reply) => {
    const { id } = req.params as { id: string };
    const p = getProjectRecord(id);
    if (!p) return reply.code(404).send({ error: 'Project not found' });
    const db = getDb();
    const newId = `proj_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO projects (id, title, topic, brief, status, aspect_ratio, target_duration_sec, render_backend, reference_ids_json, audio_mix_json, current_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'storyboarded', ?, ?, ?, ?, ?, 'v1.0', ?, ?)`
    ).run(newId, `${p.title} (Copy)`, p.topic, p.brief, p.aspectRatio, p.targetDurationSec, p.renderBackend, JSON.stringify(p.referenceIds), JSON.stringify(p.audioMix), now, now);

    const scenes = getProjectScenes(id);
    const ins = db.prepare(`INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`);
    for (const sc of scenes) {
      const cloned = { ...sc, id: `sc_${String(sc.order + 1).padStart(2, '0')}_${crypto.randomUUID().slice(0, 6)}` };
      const profile = OUTPUT_PROFILES[p.aspectRatio];
      const h = computeSceneContentHash({ scene: cloned, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
      ins.run(cloned.id, newId, cloned.order, JSON.stringify(cloned), h, now);
    }
    return reply.code(201).send({ project: getProjectRecord(newId) });
  });

  app.post('/api/projects/:id/generate-storyboard', async (req, reply) => {
    const { id } = req.params as { id: string };
    const p = getProjectRecord(id);
    if (!p) return reply.code(404).send({ error: 'Project not found' });
    const body = (req.body || {}) as { targetDurationSec?: number; brief?: string };
    const dur = Number(body.targetDurationSec || p.targetDurationSec);
    const plan = generateProductionPlan({
      topic: p.topic,
      brief: body.brief || p.brief,
      targetDurationSec: dur,
      renderBackend: p.renderBackend,
      voice: p.audioMix.narrationVoice,
      rate: p.audioMix.narrationRate,
    });
    const db = getDb();
    const now = new Date().toISOString();
    const verRow = db.prepare(`SELECT COALESCE(MAX(version), 0) as v FROM scripts WHERE project_id = ?`).get(id) as { v: number };
    db.prepare(
      `INSERT INTO scripts (id, project_id, version, hook, outline_json, full_narration, storyboard_json, fact_notes_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(`scr_${crypto.randomUUID().slice(0, 10)}`, id, verRow.v + 1, plan.hook, JSON.stringify(plan.outline), plan.fullNarration, JSON.stringify(plan.scenes.map((s) => ({ sceneId: s.id, title: s.title, beat: s.storyBeat }))), JSON.stringify(plan.factNotes), now);

    db.prepare(`DELETE FROM scenes WHERE project_id = ?`).run(id);
    const profile = OUTPUT_PROFILES[p.aspectRatio];
    const ins = db.prepare(`INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`);
    for (const sc of plan.scenes) {
      const h = computeSceneContentHash({ scene: sc, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
      ins.run(sc.id, id, sc.order, JSON.stringify(sc), h, now);
    }
    db.prepare(`UPDATE projects SET status = 'storyboarded', target_duration_sec = ?, updated_at = ? WHERE id = ?`).run(dur, now, id);
    saveProjectRevision({ projectId: id, versionLabel: p.currentVersion, changeSummary: `Regenerated ${plan.scenes.length} storyboard scenes`, reason: 'Studio regeneration', createdBy: 'owner' });
    return { plan };
  });

  app.patch('/api/projects/:id/scenes/:sceneId', async (req, reply) => {
    const { id, sceneId } = req.params as { id: string; sceneId: string };
    const p = getProjectRecord(id);
    if (!p) return reply.code(404).send({ error: 'Project not found' });
    const db = getDb();
    const row = db.prepare(`SELECT spec_json, spec_version FROM scenes WHERE id = ? AND project_id = ?`).get(sceneId, id) as { spec_json: string; spec_version: number } | undefined;
    if (!row) return reply.code(404).send({ error: 'Scene not found' });

    const current = JSON.parse(row.spec_json) as SceneSpec;
    const patch = req.body as Partial<SceneSpec>;
    const merged: SceneSpec = {
      ...current,
      ...patch,
      narration: patch.narration ? { ...current.narration, ...patch.narration } : current.narration,
      camera: patch.camera ? { ...current.camera, ...patch.camera } : current.camera,
      environment: patch.environment ? { ...current.environment, ...patch.environment } : current.environment,
      overlays: patch.overlays ? { ...current.overlays, ...patch.overlays } : current.overlays,
      id: current.id,
      specVersion: row.spec_version + 1,
    };
    const enforced = enforceSceneInvariants([merged])[0];
    const profile = OUTPUT_PROFILES[p.aspectRatio];
    const h = computeSceneContentHash({ scene: enforced, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
    db.prepare(`UPDATE scenes SET spec_json = ?, content_hash = ?, cached_video_path = NULL, spec_version = ?, updated_at = ? WHERE id = ?`).run(
      JSON.stringify(enforced), h, enforced.specVersion, new Date().toISOString(), enforced.id
    );
    saveProjectRevision({ projectId: id, versionLabel: p.currentVersion, changeSummary: `Edited scene "${enforced.title}"`, reason: 'Studio Video Editor update', createdBy: 'owner' });
    return { scene: enforced, contentHash: h };
  });

  app.post('/api/projects/:id/rollback/:revisionId', async (req, reply) => {
    const { id, revisionId } = req.params as { id: string; revisionId: string };
    const db = getDb();
    const rev = db.prepare(`SELECT * FROM project_revisions WHERE id = ? AND project_id = ?`).get(revisionId, id) as Record<string, unknown> | undefined;
    if (!rev) return reply.code(404).send({ error: 'Revision not found' });
    const snap = JSON.parse(String(rev.snapshot_json)) as { project: Record<string, unknown>; scenes: SceneSpec[] };
    const now = new Date().toISOString();
    const p = getProjectRecord(id)!;
    const profile = OUTPUT_PROFILES[p.aspectRatio];

    db.prepare(`DELETE FROM scenes WHERE project_id = ?`).run(id);
    const ins = db.prepare(`INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const sc of snap.scenes) {
      const h = computeSceneContentHash({ scene: sc, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
      ins.run(sc.id, id, sc.order, JSON.stringify(sc), h, sc.specVersion || 1, now);
    }
    saveProjectRevision({ projectId: id, versionLabel: p.currentVersion, changeSummary: `Rolled back to revision ${rev.version_label} (${revisionId})`, reason: 'Owner rollback', createdBy: 'owner' });
    return { ok: true, restoredScenesCount: snap.scenes.length };
  });

  // --- Authorized AI Provider Connections (OAuth, Official CLI, MCP & Optional API Key) ---
  app.get('/api/ai/providers', async () => listAiProviders());

  // Official Google OAuth 2.0 PKCE App Setup & Redirect Flow (Gemini)
  app.post('/api/ai/oauth/gemini/config', async (req, reply) => {
    const body = z.object({ clientId: z.string().min(8), clientSecret: z.string().min(6) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Valid Google OAuth Client ID and Client Secret required.' });
    saveGoogleOAuthAppConfig(body.data.clientId, body.data.clientSecret);
    return { ok: true, state: listAiProviders() };
  });

  app.get('/api/ai/oauth/gemini/start', async (req, reply) => {
    try {
      const proto = req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']) : 'http';
      const host = String(req.headers.host || `${CONFIG.host}:${CONFIG.port}`);
      const origin = `${proto}://${host}`;
      const { authUrl } = createGoogleOAuthAuthorizeUrl(origin);
      return reply.redirect(authUrl);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/ai/oauth/gemini/callback', async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error?: string };
    if (q.error) {
      return reply.redirect(`/?oauth_error=${encodeURIComponent(q.error)}`);
    }
    if (!q.code || !q.state) {
      return reply.redirect(`/?oauth_error=${encodeURIComponent('Missing OAuth authorization code or state.')}`);
    }
    try {
      await completeGoogleOAuthCallback({ code: q.code, state: q.state });
      return reply.redirect('/?connected=gemini');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.redirect(`/?oauth_error=${encodeURIComponent(msg.slice(0, 180))}`);
    }
  });

  // Official Provider CLI Account Authorization (Claude Code / OpenAI Codex / Gemini CLI)
  app.post('/api/ai/providers/:provider/connect-cli', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    if (!['gemini', 'claude', 'openai'].includes(provider)) {
      return reply.code(400).send({ error: 'Provider must be claude, gemini, or openai.' });
    }
    const body = (req.body || {}) as { verifyOnly?: boolean };
    try {
      const result = await connectOfficialCliProvider(provider as DirectAiProviderId, !body.verifyOnly);
      return { ...result, state: listAiProviders() };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Optional API Key Alternative
  app.post('/api/ai/providers/:provider/connect', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    if (!['gemini', 'claude', 'openai'].includes(provider)) {
      return reply.code(400).send({ error: 'Provider must be gemini, claude, or openai.' });
    }
    const body = z.object({
      apiKey: z.string().min(6),
      baseUrl: z.string().url().optional(),
      selectedModel: z.string().optional(),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Valid API key required.' });
    try {
      const conn = await connectAiProvider({
        provider: provider as DirectAiProviderId,
        apiKey: body.data.apiKey,
        baseUrl: body.data.baseUrl,
        selectedModel: body.data.selectedModel,
      });
      return { connection: conn, state: listAiProviders() };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai/providers/:provider/refresh-models', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    if (!['gemini', 'claude', 'openai'].includes(provider)) {
      return reply.code(400).send({ error: 'Invalid provider.' });
    }
    try {
      const conn = await refreshAiProviderModels(provider as DirectAiProviderId);
      return { connection: conn, state: listAiProviders() };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai/providers/:provider/test', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    if (!['gemini', 'claude', 'openai'].includes(provider)) {
      return reply.code(400).send({ error: 'Invalid provider.' });
    }
    const result = await testAiProviderConnection(provider as DirectAiProviderId);
    return result;
  });

  // Live MCP gateway verification & real tool discovery (distinct from AI account auth!)
  app.get('/api/mcp/verify', async () => {
    const started = performance.now();
    const res = await app.inject({ method: 'GET', url: '/.well-known/oauth-protected-resource' });
    const oauthMeta = res.statusCode === 200 ? res.json() : null;
    const clients = listMcpClients();
    const nowMs = Date.now();
    const enrichedClients = clients.map((c) => {
      const expired = Boolean(c.expiresAt && new Date(c.expiresAt).getTime() < nowMs);
      const connectionState = c.revokedAt
        ? 'revoked'
        : expired
        ? 'expired'
        : c.lastUsedAt
        ? 'connected'
        : 'awaiting_handshake';
      return { ...c, connectionState };
    });
    const toolsList = [
      'get_application_capabilities', 'list_projects', 'create_project', 'get_project', 'update_project',
      'analyze_reference', 'get_reference_findings', 'generate_script', 'generate_storyboard',
      'create_scene', 'update_scene', 'revise_scene', 'list_assets', 'generate_asset',
      'animate_scene', 'configure_camera', 'generate_narration', 'configure_audio', 'preview_scene',
      'render_scene', 'render_video', 'get_render_status', 'cancel_render', 'review_video',
      'compare_versions', 'export_video', 'list_skills', 'propose_skill', 'validate_skill',
      'submit_patch', 'get_project_history',
    ];
    return {
      ok: res.statusCode === 200,
      endpoint: `${CONFIG.publicBaseUrl}/mcp`,
      oauthDiscoveryOk: res.statusCode === 200,
      oauthMetadata: oauthMeta,
      discoveredToolsCount: toolsList.length,
      discoveredTools: toolsList,
      clients: enrichedClients,
      latencyMs: Math.round(performance.now() - started),
    };
  });

  app.delete('/api/ai/providers/:provider', async (req, reply) => {
    const { provider } = req.params as { provider: string };
    if (!['gemini', 'claude', 'openai'].includes(provider)) {
      return reply.code(400).send({ error: 'Invalid provider.' });
    }
    disconnectAiProvider(provider as DirectAiProviderId);
    return { ok: true, state: listAiProviders() };
  });

  app.patch('/api/ai/selection', async (req, reply) => {
    const body = z.object({
      provider: z.enum(['local', 'gemini', 'claude', 'openai']),
      model: z.string().nullable().optional(),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid AI selection.' });
    try {
      const active = setActiveAiSelection(body.data.provider as AiProviderId, body.data.model ?? null);
      return { active, state: listAiProviders() };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/ai/usage', async () => ({
    summary: listAiProviders().totalUsage,
    logs: getRecentAiUsage(60),
  }));

  // --- AI Director Conversational & Autonomous Batch Command Endpoint ---
  app.post('/api/director/command', async (req, reply) => {
    const body = z.object({
      prompt: z.string().min(2),
      projectId: z.string().optional(),
      targetDurationSec: z.number().min(5).max(180).optional(),
      aspectRatio: z.enum(['shorts_9_16', 'landscape_16_9', 'square_1_1']).optional(),
      autoRender: z.boolean().optional(),
      draft: z.boolean().optional(),
      titlesOnly: z.boolean().optional(),
      titles: z.array(z.string().min(3)).max(20).optional(),
      titleContext: z.object({
        request: z.string().min(1).max(1200),
        count: z.number().int().min(1).max(20),
        previousTitles: z.array(z.string().max(180)).max(60),
      }).optional(),
      provider: z.enum(['local', 'gemini', 'claude', 'openai']).optional(),
      model: z.string().nullable().optional(),
      attachments: z.array(z.object({ name: z.string(), content: z.string() })).max(4).optional(),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Prompt required' });

    const key = req.headers['idempotency-key'];
    if (key !== undefined && (typeof key !== 'string' || !/^[\w.-]{1,200}$/.test(key))) {
      return reply.code(400).send({ error: 'Invalid idempotency key.' });
    }
    const db = getDb();
    const requestHash = key ? crypto.createHash('sha256').update(JSON.stringify(body.data)).digest('hex') : '';
    const findReplay = () => key ? db.prepare('SELECT request_hash, response_json FROM director_requests WHERE idempotency_key = ?').get(key) as
      { request_hash: string; response_json: string } | undefined : undefined;
    const replay = findReplay();
    if (replay) {
      if (replay.request_hash !== requestHash) return reply.code(409).send({ error: 'This request key already belongs to a different storyboard request.' });
      return JSON.parse(replay.response_json);
    }

    const meaPlan = selectCapabilitiesForBrief(body.data.prompt);
    const prompt = body.data.prompt;
    const lower = prompt.toLowerCase();
    const aspectRatio = body.data.aspectRatio || 'shorts_9_16';
    const storedSelection = getActiveAiSelection();
    const effectiveProvider: AiProviderId = body.data.provider || storedSelection.provider || 'local';
    const effectiveModel = body.data.model !== undefined ? body.data.model : storedSelection.model;
    const parsed = parseBatchChatRequest(prompt);
    const { titleContext, titlesOnly } = body.data;
    const intent = getDirectorIntent(prompt, {
      hasTitles: Boolean(body.data.titles?.length),
      hasTitleContext: Boolean(titleContext),
      hasAttachments: Boolean(body.data.attachments?.length),
      titlesOnly,
    });
    if (intent === 'greeting') {
      return { action: 'replied', message: 'Hi! Tell me a video topic, or ask for a list of ideas.' };
    }
    if (intent === 'clarify') {
      return { action: 'replied', message: 'What should I generate again? Give me a video topic or ask for a new list of titles.' };
    }
    if (intent === 'titles' || intent === 'fresh_titles') {
      const refinement = intent === 'fresh_titles' ? titleContext : undefined;
      const request = (refinement?.request ?? prompt).slice(0, 1200);
      const hasCount = parsed.count > 1 || /\b1\s*(?:titles?|ideas?|topics?|items?)\b/i.test(prompt);
      const count = hasCount ? parsed.count : refinement?.count ?? parsed.count;
      const previousTitles = titleContext?.previousTitles ?? [];
      let suggestions: string[] = [];
      let usage: LlmTokenUsage | null = null;
      if (effectiveProvider !== 'local') {
        try {
          ({ titles: suggestions, usage } = await runAuthorizedTitleSuggestions({
            provider: effectiveProvider,
            model: effectiveModel,
            request,
            feedback: refinement ? prompt.slice(0, 1200) : '',
            count,
            previousTitles,
            targetDurationSec: body.data.targetDurationSec ?? 30,
            attachments: body.data.attachments,
          }));
        } catch {
          // Title ideas can be completed locally if the provider is unavailable.
        }
      }
      const accepted = completeTitleSuggestions(request, count, previousTitles, suggestions);
      const fallbackUsed = effectiveProvider !== 'local' && accepted.some(title => !suggestions.some(suggestion => suggestion.trim() === title));
      return {
        action: 'suggested_titles',
        message: `${accepted.length} ${refinement ? 'fresh ' : ''}video ${accepted.length === 1 ? 'idea' : 'ideas'}.${fallbackUsed ? ' Leor filled in ideas locally.' : ''}`,
        titleRequest: request,
        titles: accepted,
        count: accepted.length,
        aiUsage: usage,
        meaCapabilities: meaPlan,
      };
    }

    // 1. When an authorized external AI account (Gemini / Claude / OpenAI) is selected, let it plan & direct intelligently!
    // Also run AI Director when the user clicked 1 suggested title so it generates custom beats, cast, props, and labels!
    let aiUsage: LlmTokenUsage | null = null;
    let aiDirectedPlan: Awaited<ReturnType<typeof runAuthorizedAiDirector>>['decision'] | null = null;
    const singleChosenTitle = body.data.titles?.length === 1 ? body.data.titles[0] : null;

    if (effectiveProvider !== 'local' && (!body.data.titles?.length || singleChosenTitle)) {
      const activeProj = body.data.projectId && !singleChosenTitle ? getProjectRecord(body.data.projectId) : null;
      const activeSummary = activeProj
        ? `id=${activeProj.id}, title="${activeProj.title}", scenes=${getProjectScenes(activeProj.id).length}, version=${activeProj.currentVersion}`
        : undefined;
      const directorPrompt = singleChosenTitle
        ? `Create a full animated explainer video storyboard (action: "create_video") for the exact title: "${singleChosenTitle}". Additional user note: ${prompt}`
        : prompt;
      try {
        const res = await runAuthorizedAiDirector({
          provider: effectiveProvider,
          model: effectiveModel,
          prompt: directorPrompt,
          targetDurationSec: body.data.targetDurationSec ?? 30,
          activeProjectSummary: activeSummary,
          attachments: body.data.attachments,
        });
        aiDirectedPlan = res.decision;
        aiUsage = res.usage;
      } catch (err) {
        return reply.code(400).send({
          error: `Connected ${effectiveProvider} request failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    // Handle LLM-requested quality review on active project
    if (aiDirectedPlan?.action === 'review_quality' && body.data.projectId) {
      const db = getDb();
      const rep = db
        .prepare(`SELECT report_json FROM quality_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`)
        .get(body.data.projectId) as { report_json: string } | undefined;
      return {
        action: 'quality_reviewed',
        message: rep
          ? `${aiDirectedPlan.reply} Latest QA report loaded.`
          : 'No QA report exists yet for this project—render it first to generate quality metrics.',
        projectId: body.data.projectId,
        qualityReport: rep ? JSON.parse(rep.report_json) : null,
        aiUsage,
        meaCapabilities: meaPlan,
      };
    }

    // Direct revision or render command on an existing active project
    if (
      body.data.projectId &&
      !body.data.titles?.length &&
      (!aiDirectedPlan || aiDirectedPlan.action === 'revise_scene' || aiDirectedPlan.action === 'render_project')
    ) {
      const p = getProjectRecord(body.data.projectId);
      if (p) {
        const scenes = getProjectScenes(p.id);
        if (aiDirectedPlan?.action === 'render_project' || (!aiDirectedPlan && (lower.includes('render') || lower.includes('export')))) {
          const job = enqueueJob({
            projectId: p.id,
            kind: 'render_video',
            payload: { draft: Boolean(body.data.draft || lower.includes('draft')), changeSummary: `AI Director render: ${prompt}`, actorId: 'owner' },
          });
          triggerWorkerSoon();
          return {
            action: 'queued_render',
            message: aiDirectedPlan?.reply || `Queued CPU render job ${job.id} for "${p.title}".`,
            jobId: job.id,
            projectId: p.id,
            aiUsage,
            meaCapabilities: meaPlan,
          };
        }
        const m = /scene\s+(\d+)/i.exec(prompt);
        const wantsRevision =
          aiDirectedPlan?.action === 'revise_scene' ||
          Boolean(m || lower.includes('zoom') || lower.includes('closer') || lower.includes('shock') || lower.includes('cutaway'));
        if (wantsRevision) {
          const idx =
            aiDirectedPlan?.revision?.sceneIndex !== undefined
              ? Math.max(0, Math.min(scenes.length - 1, aiDirectedPlan.revision.sceneIndex))
              : m
              ? Math.max(0, Math.min(scenes.length - 1, Number(m[1]) - 1))
              : 0;
          const target = scenes[idx];
          if (target) {
            if (aiDirectedPlan?.revision?.narrationText) {
              target.narration.text = aiDirectedPlan.revision.narrationText;
            }
            if (aiDirectedPlan?.revision?.zoomCloser || lower.includes('zoom') || lower.includes('closer')) {
              target.camera.endPos.z = Math.max(2.6, target.camera.endPos.z - 0.85);
              target.camera.easing = 'dramatic_push';
            }
            if (aiDirectedPlan?.revision?.expression && target.characters[0]) {
              target.characters[0].expression = aiDirectedPlan.revision.expression;
            } else if (lower.includes('shock') && target.characters[0]) {
              target.characters[0].expression = 'shocked';
              target.characters[0].endPose = 'hands_up_shock';
            }
            if (aiDirectedPlan?.revision?.endPose && target.characters[0]) {
              target.characters[0].endPose = aiDirectedPlan.revision.endPose;
            }
            if (aiDirectedPlan?.revision?.switchCutaway || lower.includes('cutaway')) {
              target.visualStyle = 'technical_cutaway';
            }
            target.specVersion += 1;
            const enforced = enforceSceneInvariants([target])[0];
            const db = getDb();
            const profile = OUTPUT_PROFILES[p.aspectRatio];
            const h = computeSceneContentHash({ scene: enforced, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
            db.prepare(`UPDATE scenes SET spec_json = ?, content_hash = ?, cached_video_path = NULL, spec_version = ?, updated_at = ? WHERE id = ?`).run(
              JSON.stringify(enforced), h, enforced.specVersion, new Date().toISOString(), enforced.id
            );
            return {
              action: 'revised_scene',
              message: aiDirectedPlan?.reply || `Revised Scene ${idx + 1} ("${enforced.title}") based on your direction.`,
              sceneId: enforced.id,
              projectId: p.id,
              aiUsage,
              meaCapabilities: meaPlan,
            };
          }
        }
      }
    }

    // Parse single OR multi-video (up to 20 titles!) autonomous generation request
    const attachmentBrief = body.data.attachments?.length
      ? `\n${body.data.attachments.map((a) => `[${a.name}]: ${a.content.slice(0, 1000)}`).join('\n')}`
      : '';

    let topics: Array<{ title: string; brief: string }>;
    if (body.data.titles?.length) {
      topics = body.data.titles.slice(0, 20).map((t, idx) => ({
        title: t,
        brief:
          idx === 0 && singleChosenTitle && aiDirectedPlan?.videoPlan?.brief
            ? `${aiDirectedPlan.videoPlan.brief}${attachmentBrief}`
            : `${t}${attachmentBrief}`,
      }));
    } else if (aiDirectedPlan?.titles?.length) {
      topics = aiDirectedPlan.titles.slice(0, 20);
    } else if (aiDirectedPlan?.videoPlan) {
      topics = [{ title: aiDirectedPlan.videoPlan.title, brief: aiDirectedPlan.videoPlan.brief || prompt }];
    } else {
      topics = generateBatchTopics(parsed, `${prompt}${attachmentBrief}`);
    }

    const wantsTitlesOnly = Boolean(
      body.data.titlesOnly ?? (body.data.titles?.length ? false : aiDirectedPlan?.action === 'suggest_titles' ? true : parsed.titlesOnly)
    );
    if (wantsTitlesOnly) {
      return {
        action: 'suggested_titles',
        message:
          aiDirectedPlan?.reply ||
          `Generated ${topics.length} video ideas. Select ideas to create storyboards.`,
        titles: topics.map((t) => t.title),
        titleRequest: prompt.slice(0, 1200),
        count: topics.length,
        aiUsage,
        meaCapabilities: meaPlan,
      };
    }

    const now = new Date().toISOString();
    const defaultDur = topics.length > 1 ? 30 : 45;
    const dur = body.data.targetDurationSec ?? parsed.durationSec ?? defaultDur;
    const shouldAutoRender = body.data.autoRender === true;
    const useDraft = Boolean(body.data.draft ?? parsed.draft);
    const audioMix = { narrationVoice: 'en-US-AndrewNeural', narrationRate: '+6%', musicStyle: 'curious_pulse' as const, musicVolumeDb: -18, sfxVolumeDb: -8, targetLoudnessLufs: -16 };
    const profile = OUTPUT_PROFILES[aspectRatio];
    const insProject = db.prepare(
      `INSERT INTO projects (id, title, topic, brief, status, aspect_ratio, target_duration_sec, render_backend, reference_ids_json, audio_mix_json, current_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'storyboarded', ?, ?, 'three-swiftshader-cpu', '["ref_ricks_clips_3000"]', ?, 'v1.0', ?, ?)`
    );
    const insScene = db.prepare(
      `INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`
    );
    const insScript = db.prepare(
      `INSERT INTO scripts (id, project_id, version, hook, outline_json, full_narration, storyboard_json, fact_notes_json, created_at)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`
    );

    const createdItems: Array<{
      projectId: string;
      title: string;
      sceneCount: number;
      durationSec: number;
      jobId: string | null;
      status: string;
    }> = [];

    db.exec('BEGIN IMMEDIATE');
    try {
      const committed = findReplay();
      if (committed) {
        db.exec('ROLLBACK');
        if (committed.request_hash !== requestHash) return reply.code(409).send({ error: 'This request key already belongs to a different storyboard request.' });
        return JSON.parse(committed.response_json);
      }
      for (let itemIdx = 0; itemIdx < topics.length; itemIdx++) {
        const item = topics[itemIdx];
        const id = `proj_${crypto.randomUUID().slice(0, 10)}`;
        insProject.run(id, item.title, item.title, item.brief, aspectRatio, dur, JSON.stringify(audioMix), now, now);
        const plan = generateProductionPlan({ topic: item.title, brief: item.brief, targetDurationSec: dur });

        // If an authorized external LLM generated custom directed beats for this single video, apply ALL fields cleanly!
        if (itemIdx === 0 && aiDirectedPlan?.videoPlan?.beats?.length) {
          applyAiDirectedVideoPlan(plan, aiDirectedPlan.videoPlan, dur, item.title);
        }

        for (const sc of plan.scenes) {
          const h = computeSceneContentHash({ scene: sc, width: profile.width, height: profile.height, fps: profile.fps, backend: 'three-swiftshader-cpu', audioMix });
          insScene.run(sc.id, id, sc.order, JSON.stringify(sc), h, now);
        }
        insScript.run(
          `scr_${crypto.randomUUID().slice(0, 10)}`, id, plan.hook, JSON.stringify(plan.outline),
          plan.scenes.map(scene => scene.narration.text).filter(Boolean).join('\n\n'),
          JSON.stringify(plan.scenes.map(scene => ({ sceneId: scene.id, title: scene.title, beat: scene.storyBeat }))),
          JSON.stringify(plan.factNotes), now,
        );
        saveProjectRevision({
          projectId: id,
          versionLabel: 'v1.0',
          changeSummary: aiUsage ? `Directed by ${aiUsage.provider}/${aiUsage.model}` : 'Created via Chat Studio',
          reason: item.title,
          createdBy: 'owner',
        });

        let jobId: string | null = null;
        if (shouldAutoRender) {
          const job = enqueueJob({
            projectId: id,
            kind: 'render_video',
            payload: {
              draft: useDraft,
              backend: 'three-swiftshader-cpu',
              changeSummary: `Autonomous render: ${item.title}`,
              actorId: 'owner',
            },
          });
          jobId = job.id;
        }

        createdItems.push({
          projectId: id,
          title: item.title,
          sceneCount: plan.scenes.length,
          durationSec: dur,
          jobId,
          status: jobId ? 'queued' : 'storyboarded',
        });
      }

      const first = createdItems[0];
      const result = createdItems.length === 1 ? {
          action: shouldAutoRender ? 'created_and_rendering' : 'created_project',
          message:
            aiDirectedPlan?.reply ||
            (shouldAutoRender
              ? `Created "${first.title}" (${first.sceneCount} scenes, ${dur}s) and started rendering.`
              : `Created "${first.title}" with ${first.sceneCount} scenes (${dur}s).`),
          projectId: first.projectId,
          jobId: first.jobId,
          sceneCount: first.sceneCount,
          items: createdItems,
          aiUsage,
          meaCapabilities: meaPlan,
        } : {
        action: shouldAutoRender ? 'created_batch_rendering' : 'created_batch',
        message:
          aiDirectedPlan?.reply ||
          (shouldAutoRender
            ? `Created ${createdItems.length} videos and queued them to render automatically (${useDraft ? 'Draft 540p' : 'HD 1080p'}, ${dur}s each).`
            : `Created ${createdItems.length} video projects ready to render.`),
        projectId: first.projectId,
        jobId: first.jobId,
        count: createdItems.length,
        items: createdItems,
        aiUsage,
        meaCapabilities: meaPlan,
      };
      if (key) db.prepare('INSERT INTO director_requests (idempotency_key, request_hash, response_json) VALUES (?, ?, ?)').run(key, requestHash, JSON.stringify(result));
      db.exec('COMMIT');
      if (shouldAutoRender) triggerWorkerSoon();
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });

  // --- Render Jobs Queue & Live SSE Stream ---
  app.get('/api/jobs', async (req) => {
    const q = req.query as { projectId?: string };
    return listJobs(q.projectId, 100);
  });

  app.post('/api/projects/:id/render', async (req, reply) => {
    const { id } = req.params as { id: string };
    const p = getProjectRecord(id);
    if (!p) return reply.code(404).send({ error: 'Project not found' });
    const body = (req.body || {}) as { draft?: boolean; sceneId?: string; backend?: string; changeSummary?: string };
    const key = req.headers['idempotency-key'];
    if (key !== undefined && (typeof key !== 'string' || !/^[\w.-]{1,200}$/.test(key))) {
      return reply.code(400).send({ error: 'Invalid idempotency key.' });
    }
    const idempotencyKey = key ? `project-render:${id}:${key}` : undefined;
    const requestHash = key ? crypto.createHash('sha256').update(JSON.stringify([
      Boolean(body.draft), body.sceneId, body.backend, body.changeSummary,
    ])).digest('hex') : undefined;
    const job = enqueueJob({
      projectId: id,
      kind: body.sceneId ? 'render_scene' : 'render_video',
      idempotencyKey,
      payload: {
        draft: Boolean(body.draft),
        sceneId: body.sceneId,
        backend: body.backend || p.renderBackend,
        changeSummary: body.changeSummary,
        actorId: 'owner',
        requestHash,
      },
    });
    if (key && job.payload.requestHash !== requestHash) return reply.code(409).send({ error: 'This request key already belongs to a different render request.' });
    triggerWorkerSoon();
    return reply.code(202).send({ job });
  });

  app.post('/api/jobs/:id/cancel', async (req) => {
    const { id } = req.params as { id: string };
    return { cancelled: cancelJob(id), job: getJob(id) };
  });

  app.post('/api/jobs/cancel-all', async () => {
    const active = listJobs(undefined, 200).filter((j) => j.status === 'queued' || j.status === 'running');
    let cancelledCount = 0;
    for (const j of active) {
      if (cancelJob(j.id)) cancelledCount++;
    }
    return { cancelledCount };
  });

  app.post('/api/jobs/:id/retry', async (req, reply) => {
    const { id } = req.params as { id: string };
    const job = retryJob(id);
    if (!job) return reply.code(400).send({ error: 'Only failed or cancelled jobs can be retried.' });
    triggerWorkerSoon();
    return { job };
  });

  app.get('/api/jobs/stream', async (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const listener = (job: unknown) => {
      reply.raw.write(`data: ${JSON.stringify(job)}\n\n`);
    };
    jobEvents.on('update', listener);
    const keepalive = setInterval(() => reply.raw.write(': keepalive\n\n'), 15000);
    req.raw.on('close', () => {
      clearInterval(keepalive);
      jobEvents.off('update', listener);
    });
    return reply;
  });

  // --- Reference Intelligence API ---
  app.get('/api/references', async () => {
    const db = getDb();
    const sources = db.prepare(`SELECT * FROM reference_sources ORDER BY updated_at DESC`).all() as Array<Record<string, unknown>>;
    const findings = db.prepare(`SELECT * FROM reference_findings ORDER BY confidence DESC, created_at DESC`).all();
    return {
      sources: sources.map((s) => ({ ...s, summary: JSON.parse(String(s.summary_json || '{}')) })),
      findings,
    };
  });

  app.post('/api/references/findings', async (req, reply) => {
    const body = z.object({
      sourceId: z.string().default('ref_ricks_clips_3000'),
      dimension: z.enum(['visual', 'animation', 'storytelling', 'audio', 'engineering']),
      title: z.string().min(3),
      observation: z.string().min(5),
      reusableRule: z.string().min(5),
      confidence: z.number().min(0).max(1).default(0.85),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid finding' });
    const db = getDb();
    const id = `rf_${crypto.randomUUID().slice(0, 10)}`;
    db.prepare(
      `INSERT INTO reference_findings (id, source_id, dimension, title, observation, evidence_json, confidence, reusable_rule, is_measurable, created_at)
       VALUES (?, ?, ?, ?, ?, '["Owner studio observation"]', ?, ?, 1, ?)`
    ).run(id, body.data.sourceId, body.data.dimension, body.data.title, body.data.observation, body.data.confidence, body.data.reusableRule, new Date().toISOString());
    return reply.code(201).send({ id });
  });

  // --- Asset Library API ---
  app.get('/api/assets', async () => {
    const db = getDb();
    return db.prepare(`SELECT * FROM assets ORDER BY category, name`).all();
  });

  app.post('/api/assets', async (req, reply) => {
    const body = z.object({
      name: z.string().min(2),
      category: z.string().min(2),
      kind: z.string().min(2),
      tags: z.array(z.string()).default([]),
      config: z.record(z.unknown()).default({}),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid asset' });
    const db = getDb();
    const id = `asset_${crypto.randomUUID().slice(0, 10)}`;
    db.prepare(`INSERT INTO assets (id, name, category, kind, version, provenance, tags_json, config_json, created_at) VALUES (?, ?, ?, ?, '1.0.0', 'Owner Created Procedural Asset', ?, ?, ?)`).run(
      id, body.data.name, body.data.category, body.data.kind, JSON.stringify(body.data.tags), JSON.stringify(body.data.config), new Date().toISOString()
    );
    return reply.code(201).send({ id });
  });

  // --- Quality Reports API ---
  app.get('/api/quality', async () => {
    const db = getDb();
    const rows = db.prepare(
      `SELECT qr.*, p.title as project_title FROM quality_reports qr JOIN projects p ON p.id = qr.project_id ORDER BY qr.created_at DESC LIMIT 30`
    ).all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      projectTitle: r.project_title,
      artifactId: r.artifact_id,
      ...JSON.parse(String(r.report_json)),
    }));
  });

  // --- MEA Skills & Dev Patches API ---
  app.get('/api/skills', async () => ({
    skills: listSkills(),
    devPatches: getDb().prepare(`SELECT * FROM dev_patches ORDER BY created_at DESC LIMIT 20`).all(),
  }));

  app.post('/api/skills', async (req, reply) => {
    const body = z.object({
      name: z.string().min(3),
      capabilityDomain: z.string().min(2),
      description: z.string().min(5),
      instructions: z.string().min(5),
      testScript: z.string().min(5),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid skill definition' });
    const skill = proposeSkill({
      ...body.data,
      inputsSchema: { type: 'object' },
      outputsSchema: { type: 'object' },
      actorId: 'owner',
    });
    return reply.code(201).send({ skill });
  });

  app.post('/api/skills/:id/validate', async (req) => {
    const { id } = req.params as { id: string };
    return validateSkillInSandbox(id, 'owner');
  });

  app.post('/api/skills/:id/approve', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return { skill: approveSkill(id) };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- Private MCP Client Management API ---
  app.get('/api/mcp-clients', async () => ({
    endpoint: `${CONFIG.publicBaseUrl}/mcp`,
    oauthMetadataUrl: `${CONFIG.publicBaseUrl}/.well-known/oauth-protected-resource`,
    availableScopes: ALL_MCP_SCOPES,
    clients: listMcpClients(),
    auditLogs: getDb().prepare(`SELECT * FROM audit_events WHERE action LIKE 'mcp%' OR actor_type = 'mcp_client' ORDER BY created_at DESC LIMIT 40`).all(),
  }));

  app.post('/api/mcp-clients', async (req, reply) => {
    const body = z.object({
      name: z.string().min(2).max(100),
      clientType: z.enum(['claude_code', 'claude_remote', 'gemini_cli', 'codex_cli', 'custom']),
      scopes: z.array(z.enum(['read', 'write', 'render', 'skills', 'dev'])).min(1),
      allowedProjectIds: z.array(z.string()).nullable().optional(),
      rateLimitPerMin: z.number().min(5).max(600).optional(),
      expiresInDays: z.number().min(1).max(365).nullable().optional(),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid MCP client config', details: body.error.flatten() });
    const created = createMcpClient(body.data);
    return reply.code(201).send(created);
  });

  app.post('/api/mcp-clients/:id/rotate', async (req, reply) => {
    const { id } = req.params as { id: string };
    const rotated = rotateMcpClientToken(id);
    if (!rotated) return reply.code(404).send({ error: 'Active client not found' });
    return rotated;
  });

  app.post('/api/mcp-clients/:id/revoke', async (req, reply) => {
    const { id } = req.params as { id: string };
    const ok = revokeMcpClient(id);
    if (!ok) return reply.code(404).send({ error: 'Active client not found' });
    return { revoked: true };
  });

  // --- Settings API ---
  app.get('/api/settings', async () => {
    const rows = getDb().prepare(`SELECT key, value_json, updated_at FROM app_settings`).all() as Array<{ key: string; value_json: string; updated_at: string }>;
    const settings: Record<string, unknown> = {};
    for (const r of rows) settings[r.key] = JSON.parse(r.value_json);
    return { settings, backends: listRenderBackends(), outputProfiles: OUTPUT_PROFILES };
  });

  app.patch('/api/settings', async (req) => {
    const body = req.body as Record<string, unknown>;
    const db = getDb();
    const now = new Date().toISOString();
    const stmt = db.prepare(`INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`);
    for (const [k, v] of Object.entries(body)) {
      stmt.run(k, JSON.stringify(v), now);
    }
    return { ok: true };
  });

  // Register Private Authenticated MCP Gateway (/mcp + OAuth 2.1 metadata)
  registerMcpGateway(app);

  // SPA fallback for client-side navigation
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith('/api/') || req.url.startsWith('/mcp')) {
      return reply.code(404).send({ error: 'Not found' });
    }
    const indexHtml = path.join(webDist, 'index.html');
    if (fs.existsSync(indexHtml)) {
      return reply.type('text/html; charset=utf-8').send(fs.readFileSync(indexHtml, 'utf8'));
    }
    return reply.code(404).send({ error: 'Frontend build not found. Run npm run build:web.' });
  });

  if (options?.startWorker !== false) {
    startBackgroundWorker();
  }

  app.addHook('onClose', async () => {
    stopBackgroundWorker();
    await shutdownBrowserPool();
  });

  return app;
}

// Start server directly when run as entrypoint (fileURLToPath handles Windows paths with spaces cleanly)
const isDirectRun = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  process.on('unhandledRejection', (reason) => {
    console.error('[Leor Studio] Caught unhandled promise rejection (server stays live):', reason);
  });
  createServer({ startWorker: true })
    .then(async (app) => {
      await app.listen({ port: CONFIG.port, host: CONFIG.host });
      console.log(`Leor Studio listening at http://${CONFIG.host}:${CONFIG.port}`);
      console.log(`Private MCP endpoint: http://${CONFIG.host}:${CONFIG.port}/mcp`);
      console.log(`Owner login username: ${CONFIG.ownerUsername}`);
    })
    .catch((err) => {
      console.error('Failed to start Leor Studio:', err);
      process.exit(1);
    });
}
