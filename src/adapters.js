// Adapters — emit the per-tool protocol file.
//
// One source of truth (the .loom workspace); each tool gets a native, tiny
// protocol file. Critical token rule: these files are loaded on EVERY request,
// so they carry ONLY the protocol (~250 tokens) — never project knowledge.

import fs from 'node:fs';
import path from 'node:path';

const PROTOCOL = `SpecLoom is active in this repo. The \`.loom\` workspace under \`specs/\` is the single source of truth.

Protocol — follow on every task:
1. Compile a bundle before implementing: \`npx specloom compile --task TASK-XXX --persona <role>\`. Work only from that bundle.
2. If information is missing, output exactly \`NEED: <block-id or question>\` and stop. Do not invent requirements.
3. Anchor every implementing unit with a comment \`@spec:<ID>#<hash>\` (get the hash from \`npx specloom hash <ID>\`).
4. Map each acceptance line (A1, A2, ...) 1:1 to a test or verifiable check.
5. Run \`npx specloom verify\` before calling a task done; it must be clean.
6. Spec changes go through \`.loom\` blocks, never by editing this file or rewriting prose docs.
7. Only blocks with \`status=approved\` may be implemented; \`draft\` blocks are off-limits.

Personas (compile with --persona): pm, ux, architect, engineer, qa, security, devops, analyst, writer, release.
Pipeline: discover → specify → design → plan → build → verify → ship, each stage gated by a human-owned approval.`;

const CURSOR_FRONTMATTER = `---
description: SpecLoom protocol
alwaysApply: true
---

`;

export const TARGETS = {
  claude: { path: 'CLAUDE.md', prefix: '' },
  agents: { path: 'AGENTS.md', prefix: '' },
  cursor: { path: '.cursor/rules/specloom.mdc', prefix: CURSOR_FRONTMATTER },
  copilot: { path: '.github/copilot-instructions.md', prefix: '' },
  windsurf: { path: '.windsurf/rules/specloom.md', prefix: '' },
};

function writeTarget(target, root) {
  const { path: rel, prefix } = TARGETS[target];
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, prefix + PROTOCOL + '\n', 'utf8');
  return rel;
}

// adapt('all' | target, root) → array of written paths.
// @spec:REQ-ADAPT#8a0c5a8f
export function adapt(target, root) {
  if (target === 'all') {
    return Object.keys(TARGETS).map((t) => writeTarget(t, root));
  }
  if (!TARGETS[target]) {
    throw new Error(`unknown adapter target "${target}" (use ${Object.keys(TARGETS).join(', ')}, all)`);
  }
  return [writeTarget(target, root)];
}
