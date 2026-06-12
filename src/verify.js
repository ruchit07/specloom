// Drift gate.
//
// Scans the source tree for `@spec:<ID>` / `@spec:<ID>#hash` anchors and reports
// three drift states. This is a CI gate: exit 1 on any finding.
//
//   STALE   — anchor hash ≠ current blockHash (spec changed after implementation)
//   ORPHAN  — anchor's block id no longer exists
//   UNBOUND — approved requirement/task with zero implementing anchors

import fs from 'node:fs';
import path from 'node:path';
import { loadWorkspace } from './parser.js';
import { blockHash } from './compiler.js';

const SRC_EXTS = new Set([
  '.js', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs', '.java', '.rb',
  '.cs', '.kt', '.swift', '.c', '.cpp', '.h', '.sql', '.sh',
]);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build']);

const ANCHOR_RE = /@spec:([A-Z][A-Z0-9_-]*[0-9A-Z])(?:#([0-9a-f]{8}))?/g;

function walkSource(dir, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSource(full, out);
    else if (entry.isFile() && SRC_EXTS.has(path.extname(entry.name))) out.push(full);
  }
}

// Returns { findings, ok }. `findings` = [{ kind, id, hash, file, line }].
// @spec:REQ-VERIFY#c16fc311
export function verify({ root, src }) {
  const index = loadWorkspace(root);
  const files = [];
  walkSource(src, files);

  const findings = [];
  const anchoredIds = new Set();

  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      let m;
      ANCHOR_RE.lastIndex = 0;
      while ((m = ANCHOR_RE.exec(lines[i])) !== null) {
        const id = m[1];
        const hash = m[2] || null;
        const block = index.get(id);
        if (!block) {
          findings.push({ kind: 'ORPHAN', id, hash, file, line: i + 1 });
          continue;
        }
        anchoredIds.add(id);
        if (hash && hash !== blockHash(block)) {
          findings.push({ kind: 'STALE', id, hash, file, line: i + 1 });
        }
      }
    }
  }

  // UNBOUND: approved requirement/task blocks with no anchor anywhere.
  for (const block of index.values()) {
    if (
      (block.type === 'requirement' || block.type === 'task') &&
      block.status === 'approved' &&
      !anchoredIds.has(block.id)
    ) {
      findings.push({ kind: 'UNBOUND', id: block.id, hash: null, file: block.file, line: block.line });
    }
  }

  // Stable ordering: kind, then id, then file:line.
  findings.sort((a, b) =>
    a.kind !== b.kind ? (a.kind < b.kind ? -1 : 1)
    : a.id !== b.id ? (a.id < b.id ? -1 : 1)
    : a.file !== b.file ? (a.file < b.file ? -1 : 1)
    : a.line - b.line,
  );

  return { findings, ok: findings.length === 0 };
}

// One TSV line per finding: kind \t id \t file:line \t hash
export function formatFindings(findings) {
  return findings
    .map((f) => `${f.kind}\t${f.id}\t${f.file}:${f.line}\t${f.hash || '-'}`)
    .join('\n');
}

// GitHub workflow annotations: one ::error per finding, so drift and lint
// findings surface inline on the PR's changed files. Works for verify
// findings ({kind}) and lint findings ({rule, msg}) alike.
// @spec:REQ-CIGATE#e2479afe
export function formatGithub(findings) {
  return findings
    .map((f) => {
      const label = f.kind || f.rule;
      const detail = f.msg || (f.hash ? `anchor ${f.hash}` : '');
      return `::error file=${f.file},line=${f.line},title=SpecLoom ${label}::${label} ${f.id}${detail ? ` — ${detail}` : ''}`;
    })
    .join('\n');
}
