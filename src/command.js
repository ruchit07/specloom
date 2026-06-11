// Command emitter — the cross-agent orchestration playbook.
//
// True slash commands only exist in some tools, so we write the same playbook
// into each tool's native command location and always emit a universal
// SPECLOOM_SHIP.md any agent can follow. The playbook is the autopilot: the
// agent drives all seven stages itself and the human only answers three
// in-chat checkpoints — spec review, code review, release go/no-go.

import fs from 'node:fs';
import path from 'node:path';

// @spec:REQ-AUTOPILOT#809a7ad7
const PLAYBOOK = `# specloom-ship — hand over a requirement; the agent drives it to shipped

The user gives you ONE thing: a requirement — a short paragraph, or a path to a requirements
markdown file. You (the agent) drive SpecLoom's whole pipeline from it. The engine owns stage
state and every gate; the human only answers three in-chat checkpoints.
Never ask the human to run a command. Never advance past a checkpoint without their explicit
in-chat approval.

## 0 · Setup (only if specs/ does not exist yet)
\`\`\`bash
npx @ruchit07/specloom init && npx @ruchit07/specloom adapt all && npx @ruchit07/specloom command all
rm specs/example-feature.loom   # the sample's approved-but-unanchored blocks would block the build gate
\`\`\`

## 1 · Start
\`\`\`bash
specloom flow start "<the requirement paragraph>"   # or, when handed a file:
specloom flow start --from requirements.md
\`\`\`
Note the FEAT id it prints and pass it to every later command — features can run concurrently.

## 2 · Draft the whole spec (no human involvement yet)
Draft blocks for all four spec stages into \`specs/<slug>/\`, every block \`status=draft\`
(\`specloom flow status\` / \`flow next\` describe the current stage if unsure):
- discover — GOAL-*, MET-*                                   (analyst + pm)
- specify  — REQ-* with acceptance lines A1, A2, ... · UX-*  (pm + ux)
- design   — ARCH-*, IFACE-*, DEC-* one per decision, SEC-*, NFR-*  (architect + security)
- plan     — TASK-* of ≤1 day, each \`needs=[REQ-...]\`        (engineer)
If anything is ambiguous, ask the human a focused question (\`NEED: <question>\`) — never invent.

## ✋ CHECKPOINT 1 — SPEC REVIEW
Present compactly in chat: the goal, every REQ with its acceptance lines, each decision with its
consequence, and the task list. Ask: **approve, or what should change?**
- On change requests: revise the drafts, re-present, stay at this checkpoint.
- On approval: set those blocks to \`status=approved\`, then run \`specloom flow approve <FEAT>\`
  four times — discover, specify, design, plan must each pass.

## 3 · Build + verify (no human involvement yet)
For each TASK in dependency order:
\`\`\`bash
specloom compile --task TASK-xxx --persona engineer   # implement ONLY from this bundle
\`\`\`
Anchor every implementing unit with \`@spec:<ID>#hash\` (\`specloom hash <ID>\`); write one test
per acceptance line. Run \`specloom verify\` until clean, then draft VER-* blocks recording the
traceability (REQ → A# → test → result), \`status=draft\`.

## ✋ CHECKPOINT 2 — CODE REVIEW
Present in chat: a summary of the diff, the A# → test traceability table, the test results, and
the \`verify\` output. On approval: approve the VER-* blocks, then \`specloom flow approve\`
twice — build, then verify.

## 4 · Ship prep (no human involvement yet)
Draft OPS-* (deploy/rollback), DOC-* (what changed, for users), REL-* (go/no-go evidence), then:
\`\`\`bash
specloom export <FEAT>   # docs/<slug>/: spec.md, architecture.md, decisions/, verification.md, release.md
\`\`\`

## ✋ CHECKPOINT 3 — RELEASE GO/NO-GO
Present in chat: the release summary and the exported doc paths. On approval: approve the ship
blocks, run \`specloom flow approve\` once more — the feature is SHIPPED. Close with the artifact
inventory: code, tests, \`specs/<slug>/\`, \`docs/<slug>/\`.

## Hard rules
- The human's ONLY job is the three checkpoints (plus answering NEED questions). Everything
  else — every command above — is yours.
- Never set \`status=approved\` and never run \`flow approve\` except immediately after an explicit
  in-chat approval at a checkpoint.
- Gates are mechanical. If \`flow approve\` blocks, fix exactly what it names and retry — never
  work around the engine.
- Missing information is a question to the human (\`NEED: ...\`), never a guess.
`;

// Per-tool destinations. The universal playbook is always written too.
export const COMMAND_TARGETS = {
  claude: '.claude/commands/specloom-ship.md',
  cursor: '.cursor/commands/specloom-ship.md',
  copilot: '.github/prompts/specloom-ship.prompt.md',
  windsurf: '.windsurf/workflows/specloom-ship.md',
  generic: 'SPECLOOM_SHIP.md',
};

function write(root, rel) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, PLAYBOOK, 'utf8');
  return rel;
}

// emitCommands('all' | target, root) → array of written paths.
// @spec:REQ-COMMAND#924f3a1b
export function emitCommands(target, root) {
  if (target === 'all') {
    return Object.values(COMMAND_TARGETS).map((rel) => write(root, rel));
  }
  if (!COMMAND_TARGETS[target]) {
    throw new Error(`unknown command target "${target}" (use ${Object.keys(COMMAND_TARGETS).join(', ')}, all)`);
  }
  // A single named target still gets the universal playbook alongside it.
  const written = [write(root, COMMAND_TARGETS[target])];
  if (target !== 'generic') written.push(write(root, COMMAND_TARGETS.generic));
  return written;
}
