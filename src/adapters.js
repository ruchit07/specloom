// Adapters — emit the per-tool protocol file.
//
// One source of truth (the .loom workspace); each tool gets a native, tiny
// protocol file. Critical token rule: these files are loaded on EVERY request,
// so they carry ONLY the protocol (~250 tokens) — never project knowledge.
//
// Shared files (CLAUDE.md, AGENTS.md, copilot-instructions.md) often already
// exist in a user's project. The protocol therefore lives between begin/end
// markers: appended after existing content, replaced in place on re-runs,
// and prior content is never touched.

import fs from 'node:fs';
import path from 'node:path';

const BEGIN = '<!-- specloom:begin -->';
const END = '<!-- specloom:end -->';

const PROTOCOL = `SpecLoom is active in this repo. The \`.loom\` workspace under \`specloom/specs/\` is the single source of truth.

When the user hands you a requirement (a sentence, a paragraph, or a markdown file), drive it
end-to-end with the ship playbook — \`/specloom-ship\` if your tool has commands, otherwise follow
\`SPECLOOM_SHIP.md\` at the repo root. The user only reviews three in-chat checkpoints.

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

// @spec:REQ-ADAPT#23fb1b0c
function writeTarget(target, root) {
  const { path: rel, prefix } = TARGETS[target];
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const section = `${BEGIN}\n${PROTOCOL}\n${END}\n`;

  if (!fs.existsSync(full)) {
    fs.writeFileSync(full, prefix + section, 'utf8');
    return rel;
  }
  const current = fs.readFileSync(full, 'utf8');
  const b = current.indexOf(BEGIN);
  const e = current.indexOf(END);
  const next =
    b !== -1 && e > b
      ? current.slice(0, b) + section.trimEnd() + current.slice(e + END.length)
      : current.replace(/\n*$/, '\n\n') + section;
  fs.writeFileSync(full, next, 'utf8');
  return rel;
}

// adapt('all' | target, root) → array of written paths.
export function adapt(target, root) {
  if (target === 'all') {
    return Object.keys(TARGETS).map((t) => writeTarget(t, root));
  }
  if (!TARGETS[target]) {
    throw new Error(`unknown adapter target "${target}" (use ${Object.keys(TARGETS).join(', ')}, all)`);
  }
  return [writeTarget(target, root)];
}
