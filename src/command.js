// Command emitter — the cross-agent orchestration playbook.
//
// True slash commands only exist in some tools, so we write the same playbook
// into each tool's native command location and always emit a universal
// SPECLOOM_SHIP.md any agent can follow. The playbook drives SpecLoom's 7-stage
// pipeline; the human only reviews and approves at each gate.

import fs from 'node:fs';
import path from 'node:path';

const PLAYBOOK = `# specloom-ship — drive a requirement through the full SpecLoom pipeline

Run this whenever a new requirement needs to go from idea to shipped. SpecLoom's engine owns the
stage state and the gates; **you do the generative work, the human only reviews and approves.**

## First time in a repo
\`\`\`bash
npx @ruchit07/specloom init          # scaffold specs/ (constitution, pipeline, personas)
npx @ruchit07/specloom adapt all     # protocol files so every tool knows the rules
npx @ruchit07/specloom command all   # this playbook, for every tool
rm specs/example-feature.loom        # the sample's approved-but-unanchored blocks would block the build gate
\`\`\`

## Start a requirement
\`\`\`bash
specloom flow start "<one paragraph describing the requirement>"
\`\`\`

## The loop — repeat until shipped
1. \`specloom flow status\`  → current stage, persona(s), the exact block types to produce, and the gate.
2. \`specloom flow next\`    → the precise instruction for this stage. Follow it literally.
3. Adopt the named persona and produce ONLY the listed block types into \`specs/<feature>/\`.
   Every new block is \`status=draft\`. If anything is ambiguous, output \`NEED: <question>\` and STOP — never invent.
4. **Build stage only:** for each approved TASK, implement strictly from its bundle
   (\`specloom compile --task TASK-xxx --persona engineer\`), anchor every unit with \`@spec:<ID>#hash\`
   (\`specloom hash ID\`), write one test per acceptance line, then run \`specloom verify\` until clean.
5. Present the new/changed blocks (and the diff, for build) to the human. **STOP and ask for approval.**
   Do not advance the pipeline yourself.
6. On the human's explicit approval, run \`specloom flow approve\`. It runs the mechanical gate and
   advances on pass; if it refuses, fix what it names and retry. Then go back to step 1.

## Hard rules
- Never skip a stage. Drafts cannot be compiled into a build bundle — that is by design.
- Never set a block to \`status=approved\` or run \`flow approve\` on the human's behalf without explicit say-so.
- The human's only actions are: review each stage's output, mark blocks approved, and trigger \`flow approve\`.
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
