import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CONFIG } from '../config.js';
import { getDb } from '../db/schema.js';
import {
  checkClientPermission,
  createOAuthAuthorizationCode,
  exchangeOAuthCode,
  verifyMcpBearerToken,
  type McpClientRecord,
  type McpScope,
} from '../auth/mcpAuth.js';
import { recordAuditEvent, requireOwner } from '../auth/session.js';
import { enqueueJob, getJob, cancelJob } from '../jobs/queue.js';
import { triggerWorkerSoon } from '../jobs/worker.js';
import {
  computeSceneContentHash,
  getProjectRecord,
  getProjectScenes,
  saveProjectRevision,
} from '../engine/pipeline.js';
import { generateProductionPlan } from '../engine/scriptGenerator.js';
import { generateSceneNarration } from '../engine/audioEngine.js';
import { evaluateProductionQuality } from '../engine/qaEngine.js';
import { listRenderBackends } from '../engine/renderers/registry.js';
import {
  listSkills,
  proposeSkill,
  selectCapabilitiesForBrief,
  submitDevPatchProposal,
  validateSkillInSandbox,
} from '../mea/skillManager.js';
import { enforceSceneInvariants, SceneSpecSchema } from '../../shared/sceneContract.js';
import { OUTPUT_PROFILES, type AspectRatioPreset, type RenderBackendId, type SceneSpec } from '../../shared/types.js';

interface McpToolDef {
  name: string;
  description: string;
  requiredScope: McpScope;
  inputSchema: Record<string, unknown>;
  schema: z.ZodTypeAny;
  projectIdExtractor?: (args: Record<string, unknown>) => string | undefined;
  handler: (args: Record<string, unknown>, client: McpClientRecord) => Promise<unknown>;
}

const MCP_PROTOCOL_VERSION = '2025-03-26';

function buildMcpTools(): McpToolDef[] {
  const db = getDb();

  return [
    {
      name: 'get_application_capabilities',
      description: 'Inspect Leor Studio platform capabilities, verified CPU-only render backends, output profiles, and granted client scopes.',
      requiredScope: 'read',
      inputSchema: { type: 'object', properties: {} },
      schema: z.object({}),
      handler: async (_args, client) => ({
        application: 'Leor Studio',
        version: CONFIG.rendererVersion,
        protocolVersion: MCP_PROTOCOL_VERSION,
        cpuOnlyMode: true,
        renderBackends: listRenderBackends(),
        outputProfiles: OUTPUT_PROFILES,
        clientIdentity: { id: client.id, name: client.name, scopes: client.scopes, allowedProjectIds: client.allowedProjectIds },
      }),
    },
    {
      name: 'list_projects',
      description: 'List video production projects accessible to this authorized MCP client.',
      requiredScope: 'read',
      inputSchema: { type: 'object', properties: { status: { type: 'string' } } },
      schema: z.object({ status: z.string().optional() }),
      handler: async (args, client) => {
        const rows = db.prepare(`SELECT id, title, topic, status, aspect_ratio, target_duration_sec, render_backend, current_version, updated_at FROM projects ORDER BY updated_at DESC`).all() as Array<Record<string, unknown>>;
        return rows.filter((r) => {
          if (args.status && r.status !== args.status) return false;
          if (client.allowedProjectIds && !client.allowedProjectIds.includes(String(r.id))) return false;
          return true;
        });
      },
    },
    {
      name: 'create_project',
      description: 'Create a new persistent video production project from a topic and brief.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['title', 'topic'],
        properties: {
          title: { type: 'string' },
          topic: { type: 'string' },
          brief: { type: 'string' },
          aspectRatio: { type: 'string', enum: ['shorts_9_16', 'landscape_16_9', 'square_1_1'] },
          targetDurationSec: { type: 'number', minimum: 5, maximum: 180 },
          renderBackend: { type: 'string', enum: ['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu'] },
        },
      },
      schema: z.object({
        title: z.string().min(2).max(160),
        topic: z.string().min(2).max(300),
        brief: z.string().max(2000).optional(),
        aspectRatio: z.enum(['shorts_9_16', 'landscape_16_9', 'square_1_1']).optional(),
        targetDurationSec: z.number().min(5).max(180).optional(),
        renderBackend: z.enum(['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu']).optional(),
      }),
      handler: async (args, client) => {
        const id = `proj_${crypto.randomUUID().slice(0, 10)}`;
        const now = new Date().toISOString();
        const audioMix = {
          narrationVoice: 'en-US-AndrewNeural',
          narrationRate: '+4%',
          musicStyle: 'curious_pulse',
          musicVolumeDb: -18,
          sfxVolumeDb: -8,
          targetLoudnessLufs: -16,
        };
        db.prepare(
          `INSERT INTO projects (id, title, topic, brief, status, aspect_ratio, target_duration_sec, render_backend, reference_ids_json, audio_mix_json, current_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, '["ref_ricks_clips_3000"]', ?, 'v1.0', ?, ?)`
        ).run(
          id,
          String(args.title),
          String(args.topic),
          String(args.brief || args.topic),
          String(args.aspectRatio || 'shorts_9_16'),
          Number(args.targetDurationSec || 60),
          String(args.renderBackend || 'three-swiftshader-cpu'),
          JSON.stringify(audioMix),
          now, now
        );
        saveProjectRevision({ projectId: id, versionLabel: 'v1.0', changeSummary: 'Project created via MCP', reason: 'Initial creation', createdBy: client.id });
        return getProjectRecord(id);
      },
    },
    {
      name: 'get_project',
      description: 'Fetch complete project state including scenes, latest script, render artifacts, and QA reports.',
      requiredScope: 'read',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      schema: z.object({ projectId: z.string().min(1) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const project = getProjectRecord(String(args.projectId));
        if (!project) throw new Error(`Project "${args.projectId}" not found.`);
        const scenes = getProjectScenes(project.id);
        const artifacts = db.prepare(`SELECT id, version_label, filename, duration_sec, width, height, fps, renderer_backend, file_size_bytes, is_accepted, created_at FROM render_artifacts WHERE project_id = ? ORDER BY created_at DESC`).all(project.id);
        const qa = db.prepare(`SELECT id, version_label, passed, blocking_defects_count, created_at FROM quality_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 5`).all(project.id);
        return { project, scenes, artifacts, recentQualityReports: qa };
      },
    },
    {
      name: 'update_project',
      description: 'Update project metadata, aspect ratio, duration target, or render backend.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['projectId'],
        properties: {
          projectId: { type: 'string' },
          title: { type: 'string' },
          brief: { type: 'string' },
          aspectRatio: { type: 'string', enum: ['shorts_9_16', 'landscape_16_9', 'square_1_1'] },
          renderBackend: { type: 'string', enum: ['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu'] },
        },
      },
      schema: z.object({
        projectId: z.string().min(1),
        title: z.string().min(2).max(160).optional(),
        brief: z.string().max(2000).optional(),
        aspectRatio: z.enum(['shorts_9_16', 'landscape_16_9', 'square_1_1']).optional(),
        renderBackend: z.enum(['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu']).optional(),
      }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        db.prepare(`UPDATE projects SET title = ?, brief = ?, aspect_ratio = ?, render_backend = ?, updated_at = ? WHERE id = ?`).run(
          String(args.title || p.title),
          String(args.brief || p.brief),
          String(args.aspectRatio || p.aspectRatio),
          String(args.renderBackend || p.renderBackend),
          new Date().toISOString(),
          p.id
        );
        return getProjectRecord(p.id);
      },
    },
    {
      name: 'analyze_reference',
      description: 'Register a reference channel or video observation into the Reference Intelligence Library.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['dimension', 'title', 'observation', 'reusableRule'],
        properties: {
          sourceId: { type: 'string' },
          dimension: { type: 'string', enum: ['visual', 'animation', 'storytelling', 'audio', 'engineering'] },
          title: { type: 'string' },
          observation: { type: 'string' },
          reusableRule: { type: 'string' },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: { type: 'array', items: { type: 'string' } },
        },
      },
      schema: z.object({
        sourceId: z.string().optional(),
        dimension: z.enum(['visual', 'animation', 'storytelling', 'audio', 'engineering']),
        title: z.string().min(3),
        observation: z.string().min(5),
        reusableRule: z.string().min(5),
        confidence: z.number().min(0).max(1).optional(),
        evidence: z.array(z.string()).optional(),
      }),
      handler: async (args) => {
        const id = `rf_${crypto.randomUUID().slice(0, 10)}`;
        const sourceId = String(args.sourceId || 'ref_ricks_clips_3000');
        db.prepare(
          `INSERT INTO reference_findings (id, source_id, dimension, title, observation, evidence_json, confidence, reusable_rule, is_measurable, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        ).run(id, sourceId, String(args.dimension), String(args.title), String(args.observation), JSON.stringify(args.evidence || ['MCP empirical observation']), Number(args.confidence ?? 0.85), String(args.reusableRule), new Date().toISOString());
        return { id, sourceId, status: 'recorded' };
      },
    },
    {
      name: 'get_reference_findings',
      description: 'Retrieve structured Reference Intelligence findings, measurements, and reusable production rules.',
      requiredScope: 'read',
      inputSchema: { type: 'object', properties: { dimension: { type: 'string' } } },
      schema: z.object({ dimension: z.string().optional() }),
      handler: async (args) => {
        const sources = db.prepare(`SELECT id, channel_name, handle, url, catalog_count, analyzed_count FROM reference_sources`).all();
        const findings = args.dimension
          ? db.prepare(`SELECT * FROM reference_findings WHERE dimension = ? ORDER BY confidence DESC`).all(String(args.dimension))
          : db.prepare(`SELECT * FROM reference_findings ORDER BY confidence DESC`).all();
        return { sources, findings };
      },
    },
    {
      name: 'generate_script',
      description: 'Generate and persist a reference-guided script, outline, and fact notes for a project.',
      requiredScope: 'write',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, targetDurationSec: { type: 'number' } } },
      schema: z.object({ projectId: z.string().min(1), targetDurationSec: z.number().min(5).max(180).optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const dur = Number(args.targetDurationSec || p.targetDurationSec);
        const plan = generateProductionPlan({ topic: p.topic, brief: p.brief, targetDurationSec: dur, voice: p.audioMix.narrationVoice, rate: p.audioMix.narrationRate, renderBackend: p.renderBackend });
        const scriptId = `scr_${crypto.randomUUID().slice(0, 10)}`;
        const verRow = db.prepare(`SELECT COALESCE(MAX(version), 0) as v FROM scripts WHERE project_id = ?`).get(p.id) as { v: number };
        db.prepare(
          `INSERT INTO scripts (id, project_id, version, hook, outline_json, full_narration, storyboard_json, fact_notes_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(scriptId, p.id, verRow.v + 1, plan.hook, JSON.stringify(plan.outline), plan.fullNarration, JSON.stringify([]), JSON.stringify(plan.factNotes), new Date().toISOString());
        db.prepare(`UPDATE projects SET status = 'scripted', target_duration_sec = ?, updated_at = ? WHERE id = ?`).run(dur, new Date().toISOString(), p.id);
        return { scriptId, version: verRow.v + 1, hook: plan.hook, outline: plan.outline, factNotes: plan.factNotes, fullNarration: plan.fullNarration };
      },
    },
    {
      name: 'generate_storyboard',
      description: 'Generate physics-validated Scene Specifications and storyboard scenes for a project.',
      requiredScope: 'write',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, targetDurationSec: { type: 'number' } } },
      schema: z.object({ projectId: z.string().min(1), targetDurationSec: z.number().min(5).max(180).optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args, client) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const dur = Number(args.targetDurationSec || p.targetDurationSec);
        const plan = generateProductionPlan({ topic: p.topic, brief: p.brief, targetDurationSec: dur, voice: p.audioMix.narrationVoice, rate: p.audioMix.narrationRate, renderBackend: p.renderBackend });
        const profile = OUTPUT_PROFILES[p.aspectRatio];
        const now = new Date().toISOString();

        db.prepare(`DELETE FROM scenes WHERE project_id = ?`).run(p.id);
        const ins = db.prepare(`INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`);
        for (const sc of plan.scenes) {
          const h = computeSceneContentHash({ scene: sc, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
          ins.run(sc.id, p.id, sc.order, JSON.stringify(sc), h, now);
        }
        db.prepare(`UPDATE projects SET status = 'storyboarded', target_duration_sec = ?, updated_at = ? WHERE id = ?`).run(dur, now, p.id);
        saveProjectRevision({ projectId: p.id, versionLabel: p.currentVersion, changeSummary: `Generated ${plan.scenes.length}-scene storyboard`, reason: 'MCP storyboard generation', createdBy: client.id });
        return { projectId: p.id, sceneCount: plan.scenes.length, scenes: plan.scenes.map((s) => ({ id: s.id, order: s.order, title: s.title, durationSec: s.durationSec, beat: s.storyBeat })) };
      },
    },
    {
      name: 'create_scene',
      description: 'Append a new validated Scene Specification to a project.',
      requiredScope: 'write',
      inputSchema: { type: 'object', required: ['projectId', 'scene'], properties: { projectId: { type: 'string' }, scene: { type: 'object' } } },
      schema: z.object({ projectId: z.string().min(1), scene: SceneSpecSchema }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const enforced = enforceSceneInvariants([args.scene as SceneSpec])[0];
        const profile = OUTPUT_PROFILES[p.aspectRatio];
        const h = computeSceneContentHash({ scene: enforced, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
        db.prepare(`INSERT INTO scenes (id, project_id, scene_order, spec_json, content_hash, spec_version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
          enforced.id, p.id, enforced.order, JSON.stringify(enforced), h, enforced.specVersion, new Date().toISOString()
        );
        return { sceneId: enforced.id, contentHash: h };
      },
    },
    {
      name: 'update_scene',
      description: 'Modify a scene specification (narration, title, duration, poses, props, camera, or overlays) without affecting other cached scenes.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['projectId', 'sceneId', 'patch'],
        properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, patch: { type: 'object' } },
      },
      schema: z.object({ projectId: z.string().min(1), sceneId: z.string().min(1), patch: z.record(z.unknown()) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args, client) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const row = db.prepare(`SELECT spec_json, spec_version FROM scenes WHERE id = ? AND project_id = ?`).get(String(args.sceneId), p.id) as { spec_json: string; spec_version: number } | undefined;
        if (!row) throw new Error('Scene not found.');
        const current = JSON.parse(row.spec_json) as SceneSpec;
        const patch = args.patch as Record<string, unknown>;
        const merged: SceneSpec = {
          ...current,
          ...(patch as Partial<SceneSpec>),
          narration: patch.narration ? { ...current.narration, ...(patch.narration as Record<string, unknown>) } : current.narration,
          camera: patch.camera ? { ...current.camera, ...(patch.camera as Record<string, unknown>) } : current.camera,
          overlays: patch.overlays ? { ...current.overlays, ...(patch.overlays as Record<string, unknown>) } : current.overlays,
          id: current.id,
          specVersion: row.spec_version + 1,
        };
        const enforced = enforceSceneInvariants([merged])[0];
        const profile = OUTPUT_PROFILES[p.aspectRatio];
        const h = computeSceneContentHash({ scene: enforced, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
        db.prepare(`UPDATE scenes SET spec_json = ?, content_hash = ?, cached_video_path = NULL, spec_version = ?, updated_at = ? WHERE id = ?`).run(
          JSON.stringify(enforced), h, enforced.specVersion, new Date().toISOString(), enforced.id
        );
        saveProjectRevision({ projectId: p.id, versionLabel: p.currentVersion, changeSummary: `Updated scene "${enforced.title}" (v${enforced.specVersion})`, reason: 'MCP scene update', createdBy: client.id });
        return { sceneId: enforced.id, specVersion: enforced.specVersion, contentHash: h };
      },
    },
    {
      name: 'revise_scene',
      description: 'Apply a natural-language creative revision instruction to a single scene while preserving all other cached scenes.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['projectId', 'sceneId', 'instruction'],
        properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, instruction: { type: 'string' }, newNarration: { type: 'string' } },
      },
      schema: z.object({ projectId: z.string().min(1), sceneId: z.string().min(1), instruction: z.string().min(3), newNarration: z.string().optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args, client) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const row = db.prepare(`SELECT spec_json, spec_version FROM scenes WHERE id = ? AND project_id = ?`).get(String(args.sceneId), p.id) as { spec_json: string; spec_version: number } | undefined;
        if (!row) throw new Error('Scene not found.');
        const sc = JSON.parse(row.spec_json) as SceneSpec;
        const instr = String(args.instruction).toLowerCase();
        if (args.newNarration) sc.narration.text = String(args.newNarration);
        if (instr.includes('zoom') || instr.includes('closer')) {
          sc.camera.endPos.z = Math.max(2.6, sc.camera.endPos.z - 0.9);
          sc.camera.easing = 'dramatic_push';
        }
        if (instr.includes('orbit')) sc.camera.easing = 'orbit_arc';
        if (instr.includes('shock') && sc.characters[0]) {
          sc.characters[0].expression = 'shocked';
          sc.characters[0].endPose = 'hands_up_shock';
        }
        if (instr.includes('cutaway')) sc.visualStyle = 'technical_cutaway';
        sc.specVersion = row.spec_version + 1;
        const enforced = enforceSceneInvariants([sc])[0];
        const profile = OUTPUT_PROFILES[p.aspectRatio];
        const h = computeSceneContentHash({ scene: enforced, width: profile.width, height: profile.height, fps: profile.fps, backend: p.renderBackend, audioMix: p.audioMix });
        db.prepare(`UPDATE scenes SET spec_json = ?, content_hash = ?, cached_video_path = NULL, spec_version = ?, updated_at = ? WHERE id = ?`).run(
          JSON.stringify(enforced), h, enforced.specVersion, new Date().toISOString(), enforced.id
        );
        saveProjectRevision({ projectId: p.id, versionLabel: p.currentVersion, changeSummary: `Revised scene "${enforced.title}": ${args.instruction}`, reason: String(args.instruction), createdBy: client.id });
        return { sceneId: enforced.id, specVersion: enforced.specVersion, contentHash: h, unaffectedScenesCached: true };
      },
    },
    {
      name: 'list_assets',
      description: 'List reusable characters, rigs, procedural 3D props, environments, and audio assets.',
      requiredScope: 'read',
      inputSchema: { type: 'object', properties: { category: { type: 'string' } } },
      schema: z.object({ category: z.string().optional() }),
      handler: async (args) => {
        return args.category
          ? db.prepare(`SELECT * FROM assets WHERE category = ? ORDER BY name`).all(String(args.category))
          : db.prepare(`SELECT * FROM assets ORDER BY category, name`).all();
      },
    },
    {
      name: 'generate_asset',
      description: 'Create and persist a new reusable procedural character, prop, or environment asset in the Asset Library.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['name', 'category', 'kind'],
        properties: { name: { type: 'string' }, category: { type: 'string' }, kind: { type: 'string' }, config: { type: 'object' }, tags: { type: 'array', items: { type: 'string' } } },
      },
      schema: z.object({ name: z.string().min(2), category: z.string(), kind: z.string(), config: z.record(z.unknown()).optional(), tags: z.array(z.string()).optional() }),
      handler: async (args) => {
        const id = `asset_${crypto.randomUUID().slice(0, 10)}`;
        db.prepare(`INSERT INTO assets (id, name, category, kind, version, provenance, tags_json, config_json, created_at) VALUES (?, ?, ?, ?, '1.0.0', 'Procedural Generator via MCP', ?, ?, ?)`).run(
          id, String(args.name), String(args.category), String(args.kind), JSON.stringify(args.tags || ['procedural']), JSON.stringify(args.config || {}), new Date().toISOString()
        );
        return { id, name: args.name, status: 'created' };
      },
    },
    {
      name: 'animate_scene',
      description: 'Configure character poses, locomotion, expressions, and mechanical prop motion for a scene.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['projectId', 'sceneId'],
        properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, expression: { type: 'string' }, startPose: { type: 'string' }, endPose: { type: 'string' }, locomotion: { type: 'string' } },
      },
      schema: z.object({ projectId: z.string(), sceneId: z.string(), expression: z.string().optional(), startPose: z.string().optional(), endPose: z.string().optional(), locomotion: z.string().optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const row = db.prepare(`SELECT spec_json, spec_version FROM scenes WHERE id = ? AND project_id = ?`).get(String(args.sceneId), String(args.projectId)) as { spec_json: string; spec_version: number } | undefined;
        if (!row) throw new Error('Scene not found.');
        const sc = JSON.parse(row.spec_json) as SceneSpec;
        if (sc.characters[0]) {
          if (args.expression) sc.characters[0].expression = args.expression as SceneSpec['characters'][0]['expression'];
          if (args.startPose) sc.characters[0].startPose = args.startPose as SceneSpec['characters'][0]['startPose'];
          if (args.endPose) sc.characters[0].endPose = args.endPose as SceneSpec['characters'][0]['endPose'];
          if (args.locomotion) sc.characters[0].locomotion.type = args.locomotion as SceneSpec['characters'][0]['locomotion']['type'];
        }
        sc.specVersion = row.spec_version + 1;
        db.prepare(`UPDATE scenes SET spec_json = ?, cached_video_path = NULL, spec_version = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(sc), sc.specVersion, new Date().toISOString(), sc.id);
        return { sceneId: sc.id, specVersion: sc.specVersion, updatedCharacter: sc.characters[0]?.name };
      },
    },
    {
      name: 'configure_camera',
      description: 'Configure 3D camera path, FOV, easing curve, and subtle impact shake for a scene.',
      requiredScope: 'write',
      inputSchema: {
        type: 'object',
        required: ['projectId', 'sceneId', 'camera'],
        properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, camera: { type: 'object' } },
      },
      schema: z.object({ projectId: z.string(), sceneId: z.string(), camera: z.record(z.unknown()) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const row = db.prepare(`SELECT spec_json, spec_version FROM scenes WHERE id = ? AND project_id = ?`).get(String(args.sceneId), String(args.projectId)) as { spec_json: string; spec_version: number } | undefined;
        if (!row) throw new Error('Scene not found.');
        const sc = JSON.parse(row.spec_json) as SceneSpec;
        sc.camera = { ...sc.camera, ...(args.camera as Partial<SceneSpec['camera']>) };
        sc.specVersion = row.spec_version + 1;
        const enforced = enforceSceneInvariants([sc])[0];
        db.prepare(`UPDATE scenes SET spec_json = ?, cached_video_path = NULL, spec_version = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(enforced), enforced.specVersion, new Date().toISOString(), enforced.id);
        return { sceneId: enforced.id, camera: enforced.camera };
      },
    },
    {
      name: 'generate_narration',
      description: 'Synthesize CPU-compatible narration audio and word-level timestamps for a specific scene.',
      requiredScope: 'write',
      inputSchema: { type: 'object', required: ['projectId', 'sceneId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, voice: { type: 'string' } } },
      schema: z.object({ projectId: z.string(), sceneId: z.string(), voice: z.string().optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const row = db.prepare(`SELECT spec_json FROM scenes WHERE id = ? AND project_id = ?`).get(String(args.sceneId), String(args.projectId)) as { spec_json: string } | undefined;
        if (!row) throw new Error('Scene not found.');
        const sc = JSON.parse(row.spec_json) as SceneSpec;
        const res = await generateSceneNarration({ text: sc.narration.text, voice: String(args.voice || sc.narration.voice), rate: sc.narration.rate, targetDurationSec: sc.durationSec });
        sc.narration.wordTimestamps = res.wordTimestamps;
        sc.narration.audioPath = res.audioPath;
        sc.narration.actualDurationSec = res.durationSec;
        db.prepare(`UPDATE scenes SET spec_json = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(sc), new Date().toISOString(), sc.id);
        return { sceneId: sc.id, provider: res.provider, durationSec: res.durationSec, wordCount: res.wordTimestamps.length };
      },
    },
    {
      name: 'configure_audio',
      description: 'Update project-wide narration voice, music style, ducking volume, and EBU R128 loudness target.',
      requiredScope: 'write',
      inputSchema: { type: 'object', required: ['projectId', 'audioMix'], properties: { projectId: { type: 'string' }, audioMix: { type: 'object' } } },
      schema: z.object({ projectId: z.string(), audioMix: z.record(z.unknown()) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const merged = { ...p.audioMix, ...(args.audioMix as Record<string, unknown>) };
        db.prepare(`UPDATE projects SET audio_mix_json = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(merged), new Date().toISOString(), p.id);
        return { projectId: p.id, audioMix: merged };
      },
    },
    {
      name: 'preview_scene',
      description: 'Queue a fast low-resolution CPU draft render for a single scene and return its persistent job ID.',
      requiredScope: 'render',
      inputSchema: { type: 'object', required: ['projectId', 'sceneId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' } } },
      schema: z.object({ projectId: z.string(), sceneId: z.string() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args, client) => {
        const job = enqueueJob({ projectId: String(args.projectId), kind: 'render_scene', payload: { sceneId: String(args.sceneId), draft: true, actorId: client.id } });
        triggerWorkerSoon();
        return { jobId: job.id, status: job.status };
      },
    },
    {
      name: 'render_scene',
      description: 'Queue a full-resolution CPU render for a single scene and return its persistent job ID.',
      requiredScope: 'render',
      inputSchema: { type: 'object', required: ['projectId', 'sceneId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, backend: { type: 'string' } } },
      schema: z.object({ projectId: z.string(), sceneId: z.string(), backend: z.enum(['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu']).optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args, client) => {
        const job = enqueueJob({ projectId: String(args.projectId), kind: 'render_scene', payload: { sceneId: String(args.sceneId), draft: false, backend: args.backend, actorId: client.id } });
        triggerWorkerSoon();
        return { jobId: job.id, status: job.status };
      },
    },
    {
      name: 'render_video',
      description: 'Queue a full project CPU-only video render (reusing cached unchanged scenes) and return a persistent job ID.',
      requiredScope: 'render',
      inputSchema: {
        type: 'object',
        required: ['projectId'],
        properties: { projectId: { type: 'string' }, draft: { type: 'boolean' }, backend: { type: 'string' }, changeSummary: { type: 'string' } },
      },
      schema: z.object({
        projectId: z.string(),
        draft: z.boolean().optional(),
        backend: z.enum(['three-swiftshader-cpu', 'canvas2d-cpu', 'native-python-cpu']).optional(),
        changeSummary: z.string().optional(),
      }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args, client) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const job = enqueueJob({
          projectId: p.id,
          kind: 'render_video',
          payload: { draft: Boolean(args.draft), backend: args.backend, changeSummary: args.changeSummary, actorId: client.id },
        });
        triggerWorkerSoon();
        return { jobId: job.id, status: job.status, projectId: p.id };
      },
    },
    {
      name: 'get_render_status',
      description: 'Inspect live progress, logs, result, or error of a persistent render job.',
      requiredScope: 'read',
      inputSchema: { type: 'object', required: ['jobId'], properties: { jobId: { type: 'string' } } },
      schema: z.object({ jobId: z.string().min(1) }),
      handler: async (args) => {
        const job = getJob(String(args.jobId));
        if (!job) throw new Error('Job not found.');
        return job;
      },
    },
    {
      name: 'cancel_render',
      description: 'Cancel a queued or running render job.',
      requiredScope: 'render',
      inputSchema: { type: 'object', required: ['jobId'], properties: { jobId: { type: 'string' } } },
      schema: z.object({ jobId: z.string().min(1) }),
      handler: async (args) => {
        const ok = cancelJob(String(args.jobId));
        return { jobId: args.jobId, cancelled: ok };
      },
    },
    {
      name: 'review_video',
      description: 'Run automated spatial, continuity, and quality review on a project.',
      requiredScope: 'read',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      schema: z.object({ projectId: z.string().min(1) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const p = getProjectRecord(String(args.projectId));
        if (!p) throw new Error('Project not found.');
        const latest = db.prepare(`SELECT report_json FROM quality_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`).get(p.id) as { report_json: string } | undefined;
        if (latest) return JSON.parse(latest.report_json);
        const scenes = getProjectScenes(p.id);
        return evaluateProductionQuality({
          projectId: p.id,
          versionLabel: p.currentVersion,
          scenes,
          frameMetrics: [],
          audioMetrics: { integratedLufs: null, truePeakDbfs: null, durationSec: p.targetDurationSec, expectedDurationSec: p.targetDurationSec },
        });
      },
    },
    {
      name: 'compare_versions',
      description: 'Compare two rendered output versions of a project side by side (metrics, cache hits, duration, QA defects).',
      requiredScope: 'read',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      schema: z.object({ projectId: z.string().min(1) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const arts = db.prepare(`SELECT * FROM render_artifacts WHERE project_id = ? ORDER BY created_at DESC LIMIT 10`).all(String(args.projectId)) as Array<Record<string, unknown>>;
        return arts.map((a) => ({
          id: a.id,
          versionLabel: a.version_label,
          filename: a.filename,
          durationSec: a.duration_sec,
          fileSizeBytes: a.file_size_bytes,
          rendererBackend: a.renderer_backend,
          changeSummary: a.change_summary,
          isAccepted: Boolean(a.is_accepted),
          metrics: JSON.parse(String(a.metrics_json || '{}')),
          createdAt: a.created_at,
        }));
      },
    },
    {
      name: 'export_video',
      description: 'Return verified download URL, SHA-256 hash, and metadata of the latest (or specified) rendered MP4.',
      requiredScope: 'read',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, versionLabel: { type: 'string' } } },
      schema: z.object({ projectId: z.string().min(1), versionLabel: z.string().optional() }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const row = args.versionLabel
          ? (db.prepare(`SELECT * FROM render_artifacts WHERE project_id = ? AND version_label = ? ORDER BY created_at DESC LIMIT 1`).get(String(args.projectId), String(args.versionLabel)) as Record<string, unknown> | undefined)
          : (db.prepare(`SELECT * FROM render_artifacts WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`).get(String(args.projectId)) as Record<string, unknown> | undefined);
        if (!row) throw new Error('No rendered MP4 artifact available yet. Run render_video first.');
        return {
          artifactId: row.id,
          versionLabel: row.version_label,
          filename: row.filename,
          downloadUrl: `${CONFIG.publicBaseUrl}/storage/renders/${row.project_id}/${row.filename}`,
          sha256Hash: row.sha256_hash,
          fileSizeBytes: row.file_size_bytes,
          durationSec: row.duration_sec,
          resolution: `${row.width}x${row.height}`,
          fps: row.fps,
        };
      },
    },
    {
      name: 'list_skills',
      description: 'List MEA Adaptive Skills, their validation status, and capability selector recommendations.',
      requiredScope: 'read',
      inputSchema: { type: 'object', properties: { brief: { type: 'string' } } },
      schema: z.object({ brief: z.string().optional() }),
      handler: async (args) => {
        if (args.brief) return selectCapabilitiesForBrief(String(args.brief));
        return { skills: listSkills() };
      },
    },
    {
      name: 'propose_skill',
      description: 'Propose a new reusable MEA skill with typed inputs, outputs, instructions, and sandbox validation test.',
      requiredScope: 'skills',
      inputSchema: {
        type: 'object',
        required: ['name', 'capabilityDomain', 'description', 'instructions', 'testScript'],
        properties: {
          name: { type: 'string' },
          capabilityDomain: { type: 'string' },
          description: { type: 'string' },
          instructions: { type: 'string' },
          testScript: { type: 'string' },
        },
      },
      schema: z.object({
        name: z.string().min(3).max(64),
        capabilityDomain: z.string().min(2),
        description: z.string().min(5),
        instructions: z.string().min(10),
        testScript: z.string().min(10),
      }),
      handler: async (args, client) => proposeSkill({
        name: String(args.name),
        capabilityDomain: String(args.capabilityDomain),
        description: String(args.description),
        inputsSchema: { type: 'object' },
        outputsSchema: { type: 'object' },
        instructions: String(args.instructions),
        testScript: String(args.testScript),
        actorId: client.id,
      }),
    },
    {
      name: 'validate_skill',
      description: 'Run a proposed or implemented MEA skill test script inside the isolated validation sandbox.',
      requiredScope: 'skills',
      inputSchema: { type: 'object', required: ['skillIdOrName'], properties: { skillIdOrName: { type: 'string' } } },
      schema: z.object({ skillIdOrName: z.string().min(1) }),
      handler: async (args, client) => validateSkillInSandbox(String(args.skillIdOrName), client.id),
    },
    {
      name: 'submit_patch',
      description: 'Isolated development-scope tool: propose a reviewable source patch (requires explicit owner approval before deployment; never executes production shell).',
      requiredScope: 'dev',
      inputSchema: {
        type: 'object',
        required: ['title', 'description', 'targetFile', 'patchContent'],
        properties: { title: { type: 'string' }, description: { type: 'string' }, targetFile: { type: 'string' }, patchContent: { type: 'string' } },
      },
      schema: z.object({ title: z.string().min(3), description: z.string().min(5), targetFile: z.string().min(2), patchContent: z.string().min(5) }),
      handler: async (args, client) => submitDevPatchProposal({
        clientId: client.id,
        title: String(args.title),
        description: String(args.description),
        targetFile: String(args.targetFile),
        patchContent: String(args.patchContent),
      }),
    },
    {
      name: 'get_project_history',
      description: 'Retrieve complete immutable project revision history and audit events.',
      requiredScope: 'read',
      inputSchema: { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      schema: z.object({ projectId: z.string().min(1) }),
      projectIdExtractor: (a) => String(a.projectId),
      handler: async (args) => {
        const revisions = db.prepare(`SELECT id, version_label, change_summary, reason, created_by, created_at FROM project_revisions WHERE project_id = ? ORDER BY created_at DESC`).all(String(args.projectId));
        return { projectId: args.projectId, revisions };
      },
    },
  ];
}

export function registerMcpGateway(app: FastifyInstance): void {
  const tools = buildMcpTools();
  const toolMap = new Map(tools.map((t) => [t.name, t]));

  // OAuth 2.1 Protected Resource Metadata (RFC 9728 — required by MCP remote clients)
  app.get('/.well-known/oauth-protected-resource', async () => ({
    resource: `${CONFIG.publicBaseUrl}/mcp`,
    authorization_servers: [CONFIG.publicBaseUrl],
    scopes_supported: ['read', 'write', 'render', 'skills', 'dev'],
    bearer_methods_supported: ['header'],
  }));

  // OAuth 2.1 Authorization Server Metadata (RFC 8414)
  app.get('/.well-known/oauth-authorization-server', async () => ({
    issuer: CONFIG.publicBaseUrl,
    authorization_endpoint: `${CONFIG.publicBaseUrl}/oauth/authorize`,
    token_endpoint: `${CONFIG.publicBaseUrl}/oauth/token`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['read', 'write', 'render', 'skills', 'dev'],
    token_endpoint_auth_methods_supported: ['none'],
  }));

  // Owner-approved OAuth authorization code endpoint
  app.post('/oauth/authorize', async (req, reply) => {
    const owner = requireOwner(req);
    if (!owner) return reply.code(401).send({ error: 'owner_authentication_required' });
    const body = z.object({
      client_id: z.string().min(1),
      redirect_uri: z.string().url(),
      code_challenge: z.string().min(16),
      scopes: z.array(z.enum(['read', 'write', 'render', 'skills', 'dev'])).min(1),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_request', details: body.error.flatten() });
    const code = createOAuthAuthorizationCode({
      clientId: body.data.client_id,
      redirectUri: body.data.redirect_uri,
      codeChallenge: body.data.code_challenge,
      scopes: body.data.scopes,
    });
    return { code, redirect_uri: body.data.redirect_uri };
  });

  // OAuth 2.1 PKCE token exchange endpoint
  app.post('/oauth/token', async (req, reply) => {
    const body = z.object({
      grant_type: z.literal('authorization_code'),
      code: z.string().min(1),
      code_verifier: z.string().min(16),
      redirect_uri: z.string().url(),
    }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' });
    const res = exchangeOAuthCode({
      code: body.data.code,
      codeVerifier: body.data.code_verifier,
      redirectUri: body.data.redirect_uri,
    });
    if (!res.ok) return reply.code(400).send({ error: res.error });
    return { access_token: res.accessToken, token_type: 'Bearer', scope: res.scopes.join(' '), expires_in: 30 * 86400 };
  });

  // Streamable HTTP MCP Endpoint (POST /mcp) — JSON-RPC 2.0 compliant
  app.post('/mcp', async (req, reply) => {
    const auth = verifyMcpBearerToken(req.headers.authorization);
    if (!auth.ok) {
      reply.header('WWW-Authenticate', `Bearer resource_metadata="${CONFIG.publicBaseUrl}/.well-known/oauth-protected-resource"`);
      return reply.code(auth.statusCode).send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: auth.message, data: { code: auth.code } },
      });
    }

    const client = auth.client;
    const rpc = req.body as { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
    if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
      return reply.code(400).send({
        jsonrpc: '2.0',
        id: rpc?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      });
    }

    reply.header('MCP-Protocol-Version', MCP_PROTOCOL_VERSION);

    if (rpc.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id: rpc.id ?? null,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: { name: 'leor-studio-mcp', version: '1.0.0' },
        },
      };
    }

    if (rpc.method === 'notifications/initialized' || rpc.method === 'ping') {
      return { jsonrpc: '2.0', id: rpc.id ?? null, result: {} };
    }

    if (rpc.method === 'tools/list') {
      // Only expose tools permitted by this client's verified scopes
      const visibleTools = tools
        .filter((t) => client.scopes.includes(t.requiredScope))
        .map((t) => ({
          name: t.name,
          description: `[scope:${t.requiredScope}] ${t.description}`,
          inputSchema: t.inputSchema,
        }));
      return { jsonrpc: '2.0', id: rpc.id ?? null, result: { tools: visibleTools } };
    }

    if (rpc.method === 'tools/call') {
      const params = (rpc.params || {}) as { name?: string; arguments?: Record<string, unknown> };
      const toolName = String(params.name || '');
      const tool = toolMap.get(toolName);
      if (!tool) {
        return {
          jsonrpc: '2.0',
          id: rpc.id ?? null,
          error: { code: -32601, message: `Unknown MCP tool "${toolName}".` },
        };
      }

      const rawArgs = (params.arguments || {}) as Record<string, unknown>;
      const parsed = tool.schema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          jsonrpc: '2.0',
          id: rpc.id ?? null,
          result: {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() }) }],
          },
        };
      }

      const projectId = tool.projectIdExtractor?.(parsed.data as Record<string, unknown>);
      const perm = checkClientPermission(client, tool.requiredScope, projectId);
      if (!perm.allowed) {
        recordAuditEvent({
          actorType: 'mcp_client',
          actorId: client.id,
          action: `mcp.tool.${tool.name}`,
          resourceType: projectId ? 'project' : 'mcp_tool',
          resourceId: projectId ?? tool.name,
          status: 'denied',
          details: { reason: perm.reason },
        });
        return reply.code(403).send({
          jsonrpc: '2.0',
          id: rpc.id ?? null,
          error: { code: -32003, message: perm.reason },
        });
      }

      try {
        const resultData = await tool.handler(parsed.data as Record<string, unknown>, client);
        recordAuditEvent({
          actorType: 'mcp_client',
          actorId: client.id,
          action: `mcp.tool.${tool.name}`,
          resourceType: projectId ? 'project' : 'mcp_tool',
          resourceId: projectId ?? tool.name,
          status: 'ok',
          details: { scope: tool.requiredScope },
        });
        return {
          jsonrpc: '2.0',
          id: rpc.id ?? null,
          result: {
            content: [{ type: 'text', text: JSON.stringify(resultData, null, 2) }],
            structuredContent: resultData,
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        recordAuditEvent({
          actorType: 'mcp_client',
          actorId: client.id,
          action: `mcp.tool.${tool.name}`,
          resourceType: projectId ? 'project' : 'mcp_tool',
          resourceId: projectId ?? tool.name,
          status: 'error',
          details: { error: msg },
        });
        return {
          jsonrpc: '2.0',
          id: rpc.id ?? null,
          result: {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ error: msg }) }],
          },
        };
      }
    }

    return {
      jsonrpc: '2.0',
      id: rpc.id ?? null,
      error: { code: -32601, message: `Unsupported MCP method "${rpc.method}".` },
    };
  });
}
