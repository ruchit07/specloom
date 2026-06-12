// Spec-quality lint — deterministic authoring checks.
//
// The flow gates check that the right approved artifacts EXIST; lint checks
// that they are WELL-FORMED. Both are mechanical — quality judgment stays
// human, but the mistakes a machine can catch never reach a reviewer:
//
//   NO-ACCEPTANCE   requirement without acceptance lines (- A1: ...)
//   BAD-NUMBERING   acceptance lines duplicated or not A1..An in order
//   PREMATURE       approved block depends on a block that is not approved
//   DANGLING        needs edge to a block id that does not exist

import { loadWorkspace } from './parser.js';

const ACCEPT_RE = /^[-*]\s*A(\d+)\s*:/;

// Returns { findings, ok }. `findings` = [{ rule, id, file, line, msg }].
// @spec:REQ-LINT#7ef1788f
export function lint({ root }) {
  const index = loadWorkspace(root);
  const findings = [];
  const add = (rule, b, msg) => findings.push({ rule, id: b.id, file: b.file, line: b.line, msg });

  for (const b of index.values()) {
    if (b.type === 'requirement') {
      const nums = [];
      for (const line of b.body.split('\n')) {
        const m = ACCEPT_RE.exec(line.trim());
        if (m) nums.push(Number(m[1]));
      }
      if (nums.length === 0) {
        add('NO-ACCEPTANCE', b, 'requirement has no acceptance lines (- A1: ...)');
      } else if (nums.some((n, i) => n !== i + 1)) {
        add('BAD-NUMBERING', b, `acceptance lines must be A1..A${nums.length} in order, got A${nums.join(', A')}`);
      }
    }
    for (const need of b.needs) {
      const dep = index.get(need);
      if (!dep) {
        add('DANGLING', b, `needs ${need}, which does not exist`);
      } else if (b.status === 'approved' && dep.status !== 'approved') {
        add('PREMATURE', b, `approved block needs ${need}, which is still ${dep.status}`);
      }
    }
  }

  // Stable ordering: rule, then id, then file:line — same contract as verify.
  findings.sort((a, b) =>
    a.rule !== b.rule ? (a.rule < b.rule ? -1 : 1)
    : a.id !== b.id ? (a.id < b.id ? -1 : 1)
    : a.file !== b.file ? (a.file < b.file ? -1 : 1)
    : a.line - b.line,
  );

  return { findings, ok: findings.length === 0 };
}

// One TSV line per finding: rule \t id \t file:line \t message
export function formatLint(findings) {
  return findings.map((f) => `${f.rule}\t${f.id}\t${f.file}:${f.line}\t${f.msg}`).join('\n');
}
