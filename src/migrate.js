// Layout migration — legacy split layout → consolidated `specloom/` home.
//
// Legacy workspaces kept specs/ + docs/ + .specloom/flow/ at the repo root.
// `migrate` moves them under one visible `specloom/` home. Source code is
// untouched: drift anchors carry block ids, not paths.

import fs from 'node:fs';
import path from 'node:path';

// migrate(root) → { migrated: [...], already: bool }
export function migrate(root = '.') {
  const home = path.join(root, 'specloom');
  if (fs.existsSync(path.join(home, 'specs'))) {
    return { migrated: [], already: true };
  }

  const moves = [
    { from: path.join(root, 'specs'), to: path.join(home, 'specs') },
    { from: path.join(root, 'docs'), to: path.join(home, 'docs') },
    { from: path.join(root, '.specloom', 'flow'), to: path.join(home, 'flow') },
  ].filter((m) => fs.existsSync(m.from));

  if (moves.length === 0) {
    return { migrated: [], already: false };
  }

  fs.mkdirSync(home, { recursive: true });
  const migrated = [];
  for (const m of moves) {
    fs.mkdirSync(path.dirname(m.to), { recursive: true });
    fs.renameSync(m.from, m.to);
    migrated.push(`${path.relative(root, m.from)} → ${path.relative(root, m.to)}`);
  }

  // Drop the now-empty legacy .specloom/ shell if nothing else lives in it.
  const oldHome = path.join(root, '.specloom');
  if (fs.existsSync(oldHome) && fs.readdirSync(oldHome).length === 0) {
    fs.rmdirSync(oldHome);
  }

  return { migrated, already: false };
}
