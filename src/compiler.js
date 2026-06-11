// Deterministic Context Compiler (DCC) — the core.
//
// compile({root, taskId, persona, maxTokens}) → {text, hash, manifest}
// Same inputs ⇒ byte-identical `text`. `hash` = first 12 hex of SHA-256(body).
// This is what makes any agent output traceable to the exact context that
// produced it: the hash goes in commit messages and CI logs.

import { createHash } from 'node:crypto';
import { loadWorkspace } from './parser.js';
import { resolveClosure } from './graph.js';
import { applyBudget, estimateTokens } from './budget.js';

export { estimateTokens };

const DEFAULT_BUDGET = 8000;

// The agent protocol, shipped verbatim at the top of every bundle.
const OPERATING_RULES = `## Operating rules
- Work ONLY from the blocks below. If information is missing, output exactly \`NEED: <block-id or question>\` and stop. Do not invent requirements.
- Tag every artifact with the block ids it satisfies (\`@spec:<ID>\` in code comments).
- Each acceptance line (A1, A2, ...) must map to a test or a verifiable check.`;

// First 8 hex of SHA-256(block body) — the anchor hash used by drift detection.
export function blockHash(block) {
  return createHash('sha256').update(block.body, 'utf8').digest('hex').slice(0, 8);
}

function renderBlock(block) {
  return `### [${block.id}] ${block.type}\n${block.body}`;
}

// @spec:REQ-COMPILE#488702d4
export function compile({ root, taskId, persona = null, maxTokens = DEFAULT_BUDGET }) {
  const index = loadWorkspace(root);

  // Assemble roots: CONSTITUTION (if present), PERSONA-<NAME> (if given), task.
  const rootIds = [];
  if (index.has('CONSTITUTION')) rootIds.push('CONSTITUTION');
  if (persona) {
    const pid = `PERSONA-${persona.toUpperCase()}`;
    if (!index.has(pid)) {
      throw new Error(`unknown persona "${persona}" (no block ${pid})`);
    }
    rootIds.push(pid);
  }
  if (!index.has(taskId)) {
    throw new Error(`unknown task "${taskId}"`);
  }
  rootIds.push(taskId);

  // Resolve closure, then budget it.
  const closure = resolveClosure(rootIds, index);
  const { blocks, dropped, degraded, estTokens } = applyBudget(closure, maxTokens, renderBlock);

  const manifest = {
    task: taskId,
    persona: persona || null,
    blocks: blocks.map((b) => b.id),
    dropped,
    est_tokens: estTokens,
    budget: maxTokens,
    degraded,
    files: [...new Set(blocks.map((b) => b.file))].sort(),
  };

  const body =
    OPERATING_RULES +
    '\n\n' +
    blocks.map(renderBlock).join('\n\n') +
    '\n';

  const hash = createHash('sha256').update(body, 'utf8').digest('hex').slice(0, 12);

  const header =
    `<!-- specloom bundle hash=${hash} -->\n` +
    `<!-- manifest ${JSON.stringify(manifest)} -->\n\n`;

  return { text: header + body, hash, manifest };
}
