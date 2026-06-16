// Pipeline state machine — the orchestration spine.
//
// SpecLoom's engine owns *which stage a feature is on*, runs each stage's
// mechanical gate, and advances ONLY on explicit human approval. The agent does
// the generative work; it never decides when to advance. State is one JSON file
// per feature under .specloom/flow/, written with sorted keys for determinism.

import fs from 'node:fs';
import path from 'node:path';
import { loadWorkspace } from './parser.js';
import { verify } from './verify.js';
import { lint } from './lint.js';
import { paths } from './paths.js';

// Single source of truth for the pipeline. init.js renders pipeline.loom from this.
export const STAGES = [
  { id: 'discover', personas: ['analyst', 'pm'], outputs: ['goal', 'met'], gate: 'PM approves problem framing' },
  { id: 'specify', personas: ['pm', 'ux'], outputs: ['requirement', 'ux'], gate: 'architect review' },
  { id: 'design', personas: ['architect', 'security'], outputs: ['arch', 'iface', 'dec', 'sec', 'nfr'], gate: 'security sign-off' },
  { id: 'plan', personas: ['engineer'], outputs: ['task'], gate: 'QA testability check' },
  { id: 'build', personas: ['engineer'], outputs: ['__code__'], gate: 'specloom verify clean' },
  { id: 'verify', personas: ['qa', 'security'], outputs: ['ver'], gate: 'zero STALE/UNBOUND' },
  { id: 'ship', personas: ['devops', 'writer', 'release'], outputs: ['ops', 'doc', 'rel'], gate: 'release go/no-go' },
];

const SHIPPED = 'shipped';

// Block type → conventional ID prefix (all uppercase, except requirement → REQ).
export function typePrefix(type) {
  return type === 'requirement' ? 'REQ' : type.toUpperCase();
}

function stageDef(stageId) {
  return STAGES.find((s) => s.id === stageId);
}

function nextStageId(stageId) {
  const i = STAGES.findIndex((s) => s.id === stageId);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1].id : SHIPPED;
}

export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'feature';
}

// Deterministic JSON: keys sorted at every level.
function stableStringify(value) {
  return JSON.stringify(value, (_key, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.keys(v).sort().reduce((acc, k) => { acc[k] = v[k]; return acc; }, {});
    }
    return v;
  }, 2);
}

function flowDir(root) {
  return paths(root).flow;
}

// On-disk specs folder for a feature, and its repo-relative form for messages
// and agent instructions (so blocks get written to the right place).
function featDir(root, slug) {
  return path.join(paths(root).specs, slug);
}
function featRel(root, slug) {
  return path.relative(root, featDir(root, slug)) || `${slug}`;
}

function statePath(root, slug) {
  return path.join(flowDir(root), `${slug}.json`);
}

// Every feature's state, sorted by slug — the team's pipeline-at-a-glance.
// @spec:REQ-FLOWLIST#ee3d7877
export function listFlows(root) {
  const dir = flowDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

function saveState(root, state) {
  const dir = flowDir(root);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(statePath(root, state.slug), stableStringify(state) + '\n', 'utf8');
}

// Resolve the state to operate on: explicit feature id, or the single active one.
export function flowState(root, feature) {
  const flows = listFlows(root);
  if (feature) {
    const found = flows.find((s) => s.feature === feature || s.slug === feature);
    if (!found) throw new Error(`no flow for "${feature}" (run \`specloom flow start\` first)`);
    return found;
  }
  const active = flows.filter((s) => s.stage !== SHIPPED);
  if (active.length === 0) {
    if (flows.length === 0) throw new Error('no flows yet — run `specloom flow start "<requirement>"`');
    throw new Error('all flows are shipped; pass a feature id to inspect one');
  }
  if (active.length > 1) {
    throw new Error(`multiple active flows (${active.map((s) => s.feature).join(', ')}); pass a feature id`);
  }
  return active[0];
}

// Title for naming: the first markdown heading, or the first non-empty line.
export function titleOf(description) {
  for (const line of description.split('\n')) {
    const t = line.trim();
    if (t) return t.replace(/^#+\s*/, '');
  }
  return description;
}

// Start a new feature at stage 1. Seeds the prose as a note block in the workspace.
// A requirement can be handed over as-is from a markdown file via `from`.
// @spec:REQ-FLOWFROM#08d439b1
export function startFlow(root, description, { from = null } = {}) {
  if (from) {
    if (!fs.existsSync(from)) throw new Error(`requirements file not found: ${from}`);
    description = fs.readFileSync(from, 'utf8').trim();
  }
  if (!description || !description.trim()) throw new Error('flow start needs a requirement description or --from <file>');
  // Next number = max existing + 1, so deleting a flow file never recycles an id.
  const existing = listFlows(root);
  const maxN = existing.reduce((max, s) => {
    const m = /^FEAT-(\d+)$/.exec(s.feature);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  const feature = `FEAT-${String(maxN + 1).padStart(3, '0')}`;
  const slug = `${feature.toLowerCase()}-${slugify(titleOf(description))}`;
  const state = { feature, slug, description: description.trim(), stage: STAGES[0].id, gates: {} };
  saveState(root, state);

  // Seed the requirement into the workspace so it is in context from step one.
  const dir = featDir(root, slug);
  fs.mkdirSync(dir, { recursive: true });
  const intent = path.join(dir, 'intent.loom');
  if (!fs.existsSync(intent)) {
    fs.writeFileSync(
      intent,
      `# ${feature} — raw requirement (the only thing a human writes by hand).\n\n` +
        `::: id=${feature} type=note tier=1 status=approved\n${state.description}\n:::\n`,
      'utf8',
    );
  }
  return state;
}

export function flowStatus(root, feature) {
  const state = flowState(root, feature);
  if (state.stage === SHIPPED) {
    return { feature: state.feature, stage: SHIPPED, shipped: true };
  }
  const def = stageDef(state.stage);
  return {
    feature: state.feature,
    slug: state.slug,
    stage: def.id,
    personas: def.personas,
    outputs: def.outputs,
    gate: def.gate,
    folder: `${featRel(root, state.slug)}/`,
  };
}

// The instruction the slash command pipes to the agent each iteration.
export function flowNext(root, feature) {
  const state = flowState(root, feature);
  if (state.stage === SHIPPED) {
    return `${state.feature} is shipped. Nothing to do.`;
  }
  const def = stageDef(state.stage);
  const outputs = def.outputs[0] === '__code__' ? 'code + tests (no new spec block types)' : def.outputs.map((t) => typePrefix(t) + '-*').join(', ');
  // Multi-line requirements (handed over via --from) live in intent.loom; the
  // instruction stays one line and points there instead of dumping the file.
  const folder = featRel(root, state.slug);
  const requirement = state.description.includes('\n')
    ? `${titleOf(state.description)}  (full text: ${folder}/intent.loom)`
    : state.description;
  const lines = [
    `STAGE: ${def.id}   FEATURE: ${state.feature}   PERSONA(S): ${def.personas.join(' + ')}`,
    `Requirement: ${requirement}`,
    ``,
    `Produce ONLY these block types into ${folder}/ : ${outputs}`,
  ];
  if (def.id === 'build') {
    lines.push(
      `For each approved TASK: compile its bundle, then implement strictly from it:`,
      `  specloom compile --task TASK-xxx --persona engineer`,
      `Anchor every implementing unit with @spec:<ID>#hash (specloom hash <ID>); write one test per acceptance line.`,
      `Run \`specloom verify\` until clean.`,
    );
  } else {
    lines.push(
      `Adopt the persona contract (it is in the compiled bundle / ${path.relative(root, path.join(paths(root).specs, 'personas'))}/).`,
      `Every new block starts as status=draft. If anything is ambiguous, output \`NEED: <question>\` and STOP — never invent.`,
    );
  }
  lines.push(
    ``,
    `GATE before advancing: ${def.gate}.`,
    `Present your output to the human and STOP. Do not advance. On explicit approval, the human (or you, only when told) runs: specloom flow approve ${state.feature}`,
  );
  return lines.join('\n');
}

// Run the current stage's mechanical gate; advance only on pass.
// @spec:REQ-FLOW#0b026ae3
export function flowApprove(root, feature, { src = '.' } = {}) {
  const state = flowState(root, feature);
  if (state.stage === SHIPPED) {
    return { advanced: false, blocked: true, reason: `${state.feature} is already shipped`, stage: SHIPPED };
  }
  const def = stageDef(state.stage);
  const specsDir = paths(root).specs;

  let blockedReason = null;

  if (def.id === 'build' || def.id === 'verify') {
    const { findings, ok } = verify({ root: specsDir, src });
    if (!ok) {
      blockedReason = `${def.gate}: ${findings.length} drift finding(s) — ${findings.map((f) => `${f.kind} ${f.id}`).join(', ')}`;
    }
  } else {
    // Spec stages: require ≥1 approved block of each expected output type
    // produced for THIS feature (under specs/<slug>/). Scoping per feature
    // means one feature's artifacts can never vacuously satisfy another's gate.
    const index = loadWorkspace(specsDir);
    const featPrefix = path.resolve(specsDir, state.slug) + path.sep;
    const approvedTypes = new Set(
      [...index.values()]
        .filter((b) => b.status === 'approved' && path.resolve(b.file).startsWith(featPrefix))
        .map((b) => b.type),
    );
    const missing = def.outputs.filter((t) => !approvedTypes.has(t));
    if (missing.length) {
      blockedReason = `${def.gate}: no approved block(s) of type ${missing.join(', ')} in ${featRel(root, state.slug)}/`;
    } else {
      // Existence is not enough: the feature's own blocks must also be
      // well-formed. Lint findings outside this feature never block it.
      // @spec:REQ-LINT#7ef1788f
      const lintHits = lint({ root: specsDir }).findings
        .filter((f) => path.resolve(f.file).startsWith(featPrefix));
      if (lintHits.length) {
        blockedReason = `${def.gate}: ${lintHits.length} lint finding(s) — ${lintHits.map((f) => `${f.rule} ${f.id}`).join(', ')}`;
      }
    }
  }

  if (blockedReason) {
    return { advanced: false, blocked: true, reason: blockedReason, stage: def.id };
  }

  const from = def.id;
  const to = nextStageId(from);
  state.gates[from] = 'approved';
  state.stage = to;
  saveState(root, state);
  return { advanced: true, blocked: false, from, stage: to, shipped: to === SHIPPED };
}

export function flowReject(root, feature, reason) {
  const state = flowState(root, feature);
  const def = stageDef(state.stage);
  return {
    stage: state.stage,
    message:
      `${state.feature} stays at stage "${state.stage}". Revise the ${def.id} blocks in ${featRel(root, state.slug)}/ ` +
      `and re-present for approval.` + (reason ? ` Reason: ${reason}` : ''),
  };
}
