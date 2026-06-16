// Workspace layout resolver — the single source of truth for where artifacts live.
//
// Everything SpecLoom generates lives under one visible `specloom/` home:
//   specloom/specs/   the .loom source of truth (human-reviewed, committed)
//   specloom/flow/    per-feature pipeline state (machine state)
//   specloom/docs/    exported stakeholder markdown (generated)
//
// Older workspaces used a split layout (specs/ + docs/ + .specloom/flow/). To
// keep them working untouched, `paths()` auto-detects: if no `specloom/` home
// exists yet but a legacy `specs/` does, it resolves to the legacy locations.
// `specloom migrate` converts a legacy workspace into the consolidated one.

import fs from 'node:fs';
import path from 'node:path';

// paths(projectRoot) → { home, specs, flow, docs, legacy }
export function paths(root = '.') {
  const home = path.join(root, 'specloom');
  const legacy = !fs.existsSync(home) && fs.existsSync(path.join(root, 'specs'));
  if (legacy) {
    return {
      home: root,
      specs: path.join(root, 'specs'),
      flow: path.join(root, '.specloom', 'flow'),
      docs: path.join(root, 'docs'),
      legacy: true,
    };
  }
  return {
    home,
    specs: path.join(home, 'specs'),
    flow: path.join(home, 'flow'),
    docs: path.join(home, 'docs'),
    legacy: false,
  };
}
