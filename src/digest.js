// Checkpoint digest — a compact, deterministic review payload.
//
// At each gate the human reviews a feature's freshly drafted blocks. Rather than
// have the agent re-render full block bodies into chat (expensive, and the format
// drifts), the engine emits a tight digest: one line per block — id, status, and
// its first line — with acceptance lines kept verbatim (they are what a reviewer
// signs off). Same inputs ⇒ byte-identical output.

import path from 'node:path';
import { loadWorkspace } from './parser.js';
import { listFlows, STAGES, bandOf, typePrefix } from './flow.js';
import { paths } from './paths.js';

const ACCEPTANCE_RE = /^[-*]\s*A\d+:/;

function resolveFlow(root, feature) {
  const flows = listFlows(root);
  if (flows.length === 0) throw new Error('no flows yet — run `specloom flow start` first');
  if (feature) {
    const found = flows.find((s) => s.feature === feature || s.slug === feature);
    if (!found) throw new Error(`no flow for "${feature}"`);
    return found;
  }
  const active = flows.filter((s) => s.stage !== 'shipped');
  if (active.length === 1) return active[0];
  if (flows.length === 1) return flows[0];
  throw new Error(`multiple flows (${flows.map((s) => s.feature).join(', ')}); pass a feature id`);
}

function firstLine(body) {
  for (const line of body.split('\n')) {
    if (line.trim()) return line.trim();
  }
  return '';
}

// digest(root, feature?, {stage}) → { feature, band, stage, text }
// Covers the whole band the stage belongs to (a checkpoint spans a band).
export function digest(root, feature, { stage = null } = {}) {
  const state = resolveFlow(root, feature);
  const at = stage || (state.stage === 'shipped' ? STAGES[STAGES.length - 1].id : state.stage);
  const band = bandOf(at);
  if (!band) throw new Error(`unknown stage "${at}"`);

  // Every output type produced anywhere in this band.
  const types = new Set();
  for (const s of STAGES) {
    if (s.band === band && s.outputs[0] !== '__code__') s.outputs.forEach((t) => types.add(t));
  }

  const specsDir = paths(root).specs;
  const index = loadWorkspace(specsDir);
  const featPrefix = path.resolve(specsDir, state.slug) + path.sep;
  const blocks = [...index.values()]
    .filter((b) => path.resolve(b.file).startsWith(featPrefix) && types.has(b.type))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  const lines = [`${state.feature} — ${band} band review (${[...types].map(typePrefix).join(', ')})`];
  if (blocks.length === 0) {
    lines.push('(no blocks yet)');
  }
  for (const b of blocks) {
    lines.push(`- ${b.id} [${b.status}] ${firstLine(b.body)}`);
    // Keep acceptance lines verbatim — they are the testable contract.
    for (const line of b.body.split('\n')) {
      if (ACCEPTANCE_RE.test(line.trim())) lines.push(`    ${line.trim()}`);
    }
  }
  return { feature: state.feature, band, stage: at, text: lines.join('\n') + '\n' };
}
