// Workspace scaffolder — the ONE onboarding command.
//
// `init` does everything a project needs: scaffolds `specloom/`, appends the
// protocol to every tool's instructions file (adapt), and installs the
// specloom-ship command (command). Never overwrites existing files —
// running init in an established workspace is safe.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGES, typePrefix } from './flow.js';
import { adapt } from './adapters.js';
import { emitCommands } from './command.js';
import { paths } from './paths.js';

const PKG_PERSONAS = fileURLToPath(new URL('../personas', import.meta.url));

const CONSTITUTION = `# Constitution — workspace invariants (never dropped from any bundle).

::: id=CONSTITUTION type=invariant tier=0 status=approved
The smallest change that satisfies the acceptance criteria wins.
No secrets in code, specs, or logs.
Spec precedes code: implement only blocks with status=approved.
Tests ship with the code that satisfies them.
On any uncertainty, output NEED: <block-id or question> and stop — never guess.
:::
`;

// Render pipeline.loom from STAGES so the doc never drifts from the engine.
function pipelineLoom() {
  const rows = STAGES.map((s, i) => {
    const outputs = s.outputs[0] === '__code__'
      ? 'code + tests + @spec anchors'
      : s.outputs.map((t) => typePrefix(t) + '-*').join(', ');
    return `${i + 1}. ${s.id.padEnd(9)} — ${s.personas.join(' + ').padEnd(22)} → ${outputs}   gate: ${s.gate}`;
  }).join('\n');
  return (
    `# Pipeline — the seven stages, their personas, and gate artifacts (generated from the engine).\n\n` +
    `::: id=PIPELINE type=process tier=0 status=approved\n` +
    `Seven stages, each gated by a human-owned approval. Drive them with \`specloom flow\`:\n${rows}\n\n` +
    `Every non-trivial decision is recorded as a DEC-* block (context / options / choice / consequence).\n` +
    `The DEC-* ledger is append-only; stage-gate approvals are recorded as status changes on blocks.\n` +
    `:::\n`
  );
}

// Example blocks ship as status=draft on purpose: a fresh workspace must pass
// `verify` with zero findings (approved-but-unanchored blocks would be UNBOUND).
const EXAMPLE = `# Example feature — delete this file once you are comfortable with the format.
# Blocks start as draft; a human approves them at review, and only approved blocks may be implemented.

::: id=GOAL-001 type=goal needs=[] tier=1 owner=pm status=draft
Let new users self-serve account creation so signup is not a support ticket.
Outcome: 90% of signups complete without human help.
:::

::: id=NFR-001 type=nfr needs=[] tier=1 owner=architect status=draft
Auth endpoints respond within p95 200ms and store no plaintext secrets.
:::

::: id=REQ-001 type=requirement needs=[GOAL-001,NFR-001] tier=1 owner=pm status=draft
Email+password signup with a verification link.
Acceptance:
- A1: a valid email + 8+ char password creates an unverified account
- A2: a verification email arrives within 30s; its link is valid 24h and single-use
- A3: signing up with an already-registered email returns a clear, non-enumerating error
:::

::: id=TASK-001 type=task needs=[REQ-001] tier=1 owner=engineer status=draft
Implement the signup endpoint and verification-link flow satisfying REQ-001 A1-A3.
:::
`;

// Write `relPath` under `root` with `content` if it does not already exist.
// Returns true if written, false if skipped.
function writeIfAbsent(root, relPath, content, created, skipped) {
  const full = path.join(root, relPath);
  if (fs.existsSync(full)) {
    skipped.push(relPath);
    return;
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  created.push(relPath);
}

// @spec:REQ-INIT#a03d16f8
export function init(root = '.') {
  const created = [];
  const skipped = [];

  // Scaffold into the resolved specs dir: `specloom/specs/` for a fresh or
  // already-consolidated workspace, or the legacy `specs/` if one exists.
  const specsRel = path.relative(root, paths(root).specs);

  writeIfAbsent(root, path.join(specsRel, 'constitution.loom'), CONSTITUTION, created, skipped);
  writeIfAbsent(root, path.join(specsRel, 'pipeline.loom'), pipelineLoom(), created, skipped);
  writeIfAbsent(root, path.join(specsRel, 'example-feature.loom'), EXAMPLE, created, skipped);

  // Copy the package's persona contracts into the workspace.
  for (const name of fs.readdirSync(PKG_PERSONAS).sort()) {
    if (!name.endsWith('.loom')) continue;
    const content = fs.readFileSync(path.join(PKG_PERSONAS, name), 'utf8');
    writeIfAbsent(root, path.join(specsRel, 'personas', name), content, created, skipped);
  }

  // One command onboards everything: protocol files (append-safe) + the
  // specloom-ship command for every tool.
  const adapted = adapt('all', root);
  const commands = emitCommands('all', root);

  return { created, skipped, adapted, commands };
}
