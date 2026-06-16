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

This is the SOLO playbook — it drives all three bands in one session. On a team that hands work
off asynchronously, use the role commands instead: \`/specloom-po\` (refine the spec),
\`/specloom-arch\` (design + plan), \`/specloom-dev\` (build → ship). Each owns one band and stops
at its handoff gate.

## 0 · Setup (only if specloom/ does not exist yet)
\`\`\`bash
npx @ruchit07/specloom init   # one command: specloom/ + protocol files + this command, append-safe
\`\`\`

## 1 · Start
\`\`\`bash
specloom flow start "<the requirement paragraph>"   # or, when handed a file:
specloom flow start --from requirements.md
\`\`\`
Note the FEAT id it prints and pass it to every later command — features can run concurrently.

## 2 · Draft the whole spec (no human involvement yet)
Draft blocks for all four spec stages into \`specloom/specs/<slug>/\`, every block \`status=draft\`
(\`specloom flow status\` / \`flow next\` describe the current stage if unsure):
- discover — GOAL-*, MET-*                                   (analyst + pm)
- specify  — REQ-* with acceptance lines A1, A2, ... · UX-*  (pm + ux)
- design   — ARCH-*, IFACE-*, DEC-* one per decision, SEC-*, NFR-*  (architect + security)
- plan     — TASK-* of ≤1 day, each \`needs=[REQ-...]\`        (engineer)
If anything is ambiguous, ask the human a focused question (\`NEED: <question>\`) — never invent.

## ✋ CHECKPOINT 1 — SPEC REVIEW
Present compactly in chat: the goal, every REQ with its acceptance lines, each decision with its
consequence, and the task list. (\`specloom digest <FEAT>\` prints a compact, deterministic
review payload — cheaper than re-rendering blocks by hand.) Ask: **approve, or what should change?**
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
specloom export <FEAT>   # specloom/docs/<slug>/: spec.md, architecture.md, decisions/, verification.md, release.md
\`\`\`

## ✋ CHECKPOINT 3 — RELEASE GO/NO-GO
Present in chat: the release summary and the exported doc paths. On approval: approve the ship
blocks, run \`specloom flow approve\` once more — the feature is SHIPPED. Close with the artifact
inventory: code, tests, \`specloom/specs/<slug>/\`, \`specloom/docs/<slug>/\`.

## Hard rules
- The human's ONLY job is the three checkpoints (plus answering NEED questions). Everything
  else — every command above — is yours.
- Never set \`status=approved\` and never run \`flow approve\` except immediately after an explicit
  in-chat approval at a checkpoint.
- Gates are mechanical. If \`flow approve\` blocks, fix exactly what it names and retry — never
  work around the engine.
- Missing information is a question to the human (\`NEED: ...\`), never a guess.
`;

// === Role playbooks — the async team workflow ============================
// Each owns one band of the pipeline, checks its entry precondition, and stops
// at its handoff gate. The engine's `flow next --role` refuses out-of-band work.

const PLAYBOOK_PO = `# specloom-po — refine a requirement into an approved spec (PO band)

You drive the PO slice of SpecLoom: discover + specify. You hand off an APPROVED spec;
the Architect picks it up later (possibly sprints later). The engine owns stage state
and gates. Never ask the human to run a command; never advance without explicit approval.

## 1 · Start a new feature, or resume one already in the PO band
\`\`\`bash
specloom flow start "<the requirement paragraph>"   # or, from a file:
specloom flow start --from requirements.md
\`\`\`
To resume an existing one, confirm it is yours (exits 1 if it has moved on):
\`\`\`bash
specloom flow next <FEAT> --role po
\`\`\`

## 2 · Draft the spec into \`specloom/specs/<slug>/\`, every block \`status=draft\`
- discover — GOAL-*, MET-*                                  (analyst + pm)
- specify  — REQ-* with acceptance lines A1, A2, ... · UX-*  (pm + ux)
If anything is ambiguous, output \`NEED: <question>\` and STOP — never invent.

## ✋ CHECKPOINT — SPEC REVIEW
Present compactly in chat: the goal, every REQ with its acceptance lines, the UX notes.
(\`specloom digest <FEAT>\` prints exactly this — a tight, deterministic review payload.)
Ask the PO: **approve, or what should change?**
On approval: set those blocks \`status=approved\`, then run for discover and specify:
\`\`\`bash
specloom flow approve <FEAT> --by "<approver>"
\`\`\`
HANDOFF: the spec is approved and parked in the architect band. Tell the team:
"FEAT-xxx spec approved — hand to the Architect: \`/specloom-arch FEAT-xxx\`".

## Hard rules
- Stay in the PO band: discover + specify only. Do NOT draft design/plan/task blocks.
- Approve only immediately after explicit in-chat approval. If a gate blocks, fix exactly
  what it names and retry — never work around the engine.
`;

const PLAYBOOK_ARCH = `# specloom-arch — turn an approved spec into an approved design + plan (Architect band)

You drive the Architect slice: design + plan. You pick up a spec the PO approved and hand
off an APPROVED plan; Dev+QA build it later. The engine owns stage state and gates.

## 1 · Attach to a spec-approved feature (exits 1 if it is not yours yet)
\`\`\`bash
specloom flow next <FEAT> --role architect
\`\`\`
If it is still in the PO band it is NOT ready — stop and say so. If the spec itself is wrong,
bounce it back rather than guessing: \`specloom flow reject <FEAT> --to specify "<why>"\`.

## 2 · Draft design + plan into \`specloom/specs/<slug>/\`, every block \`status=draft\`
- design — ARCH-*, IFACE-*, DEC-* one per decision, SEC-*, NFR-*  (architect + security)
- plan   — TASK-* of ≤1 day, each \`needs=[REQ-...]\`                (engineer)
Read the approved REQ/UX first (\`specloom compile --task <REQ-or-TASK> --persona architect\`
once tasks exist). \`NEED: <question>\` and STOP on ambiguity — never invent.

## ✋ CHECKPOINT — DESIGN & PLAN REVIEW
Present in chat: each decision with its consequence, the interfaces, the security/NFR notes,
and the task list. (\`specloom digest <FEAT>\` prints a compact review payload.)
Ask: **approve, or what should change?**
On approval: set blocks \`status=approved\`, then run for design and plan:
\`\`\`bash
specloom flow approve <FEAT> --by "<approver>"
\`\`\`
HANDOFF: the plan is approved and parked in the dev band. Tell the team:
"FEAT-xxx design+plan approved — hand to Dev+QA: \`/specloom-dev FEAT-xxx\`".

## Hard rules
- Stay in the architect band: design + plan only. Do NOT write code or goal/spec blocks.
- Approve only immediately after explicit in-chat approval. Fix exactly what a blocked gate names.
`;

const PLAYBOOK_DEV = `# specloom-dev — build, verify, and ship an approved plan (Dev+QA band)

You drive the Dev+QA slice: build → verify → ship. You pick up an approved plan and take it to
shipped. The engine owns stage state and gates; the human answers two in-chat checkpoints.

## 1 · Attach to a design-approved feature (exits 1 if it is not yours yet)
\`\`\`bash
specloom flow next <FEAT> --role dev
\`\`\`
If it is still in the PO or architect band it is NOT ready — stop and say so. If the plan is
wrong, bounce it back: \`specloom flow reject <FEAT> --to plan "<why>"\`.

## 2 · Build + verify
For each approved TASK in dependency order:
\`\`\`bash
specloom compile --task TASK-xxx --persona engineer   # implement ONLY from this bundle
\`\`\`
Anchor every implementing unit with \`@spec:<ID>#hash\` (\`specloom hash <ID>\`); write one test
per acceptance line. QA drafts VER-* recording REQ → A# → test → result, \`status=draft\`.
Run \`specloom verify\` until clean.

## ✋ CHECKPOINT — CODE REVIEW
Present in chat: a diff summary, the A# → test traceability table, the test results, and the
\`verify\` output. On approval: approve the VER-* blocks, then run \`specloom flow approve <FEAT>
--by "<approver>"\` twice — build, then verify.

## 3 · Ship prep
Draft OPS-* (deploy/rollback), DOC-* (user-facing), REL-* (go/no-go evidence), then:
\`\`\`bash
specloom export <FEAT>   # specloom/docs/<slug>/: spec.md, architecture.md, decisions/, verification.md, release.md
\`\`\`

## ✋ CHECKPOINT — RELEASE GO/NO-GO
Present the release summary and the exported doc paths. On approval: approve the ship blocks,
run \`specloom flow approve <FEAT> --by "<approver>"\` once more — the feature is SHIPPED.

## Hard rules
- Stay in the dev band. Implement only approved TASK/REQ blocks; never edit the spec — if it is
  wrong, bounce it back to the owning band.
- Approve only immediately after explicit in-chat approval. Fix exactly what a blocked gate names.
`;

// command name → playbook text. specloom-ship is the solo (all-bands) playbook.
const PLAYBOOKS = {
  'specloom-ship': PLAYBOOK,
  'specloom-po': PLAYBOOK_PO,
  'specloom-arch': PLAYBOOK_ARCH,
  'specloom-dev': PLAYBOOK_DEV,
};

// Where each tool keeps a command of the given name.
const TOOL_PATH = {
  claude: (name) => `.claude/commands/${name}.md`,
  cursor: (name) => `.cursor/commands/${name}.md`,
  copilot: (name) => `.github/prompts/${name}.prompt.md`,
  windsurf: (name) => `.windsurf/workflows/${name}.md`,
  generic: (name) => `${name.toUpperCase().replace(/-/g, '_')}.md`, // SPECLOOM_SHIP.md, SPECLOOM_PO.md, ...
};

// Ship-command paths per tool — kept for backward compatibility with callers
// that reference the original single-command map.
export const COMMAND_TARGETS = Object.fromEntries(
  Object.entries(TOOL_PATH).map(([tool, fn]) => [tool, fn('specloom-ship')]),
);

function write(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  return rel;
}

// Write all four playbooks (solo + three role commands) into one tool's location.
function writeTool(tool, root) {
  return Object.entries(PLAYBOOKS).map(([name, text]) => write(root, TOOL_PATH[tool](name), text));
}

// emitCommands('all' | tool, root) → array of written paths.
// @spec:REQ-COMMAND#924f3a1b
export function emitCommands(target, root) {
  if (target === 'all') {
    return Object.keys(TOOL_PATH).flatMap((tool) => writeTool(tool, root));
  }
  if (!TOOL_PATH[target]) {
    throw new Error(`unknown command target "${target}" (use ${Object.keys(TOOL_PATH).join(', ')}, all)`);
  }
  // A single named tool still gets the universal (generic) playbooks alongside it.
  const written = writeTool(target, root);
  if (target !== 'generic') written.push(...writeTool('generic', root));
  return written;
}
