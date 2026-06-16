// Deterministic end-to-end test. No framework — plain node:assert.
// Mirrors the six checks validated in the prototype.

import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  compile, blockHash, verify, adapt, init, loadWorkspace, estimateTokens,
  startFlow, flowStatus, flowApprove, flowReject, flowRole, emitCommands, exportFeature, lint,
  paths, migrate, digest,
} from '../src/index.js';

const BIN = fileURLToPath(new URL('../bin/specloom.js', import.meta.url));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'specloom-'));
}

// Run the CLI; return { status, stdout, stderr } without throwing on non-zero.
function runCli(args, cwd) {
  try {
    const stdout = execFileSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return { status: err.status, stdout: err.stdout || '', stderr: err.stderr || '' };
  }
}

// 1. init + double compile ⇒ byte-identical, contains the expected blocks.
test('compile is byte-identical and includes constitution/persona/req', () => {
  const root = tmpdir();
  init(root);
  const specs = path.join(root, 'specloom', 'specs');
  const args = { root: specs, taskId: 'TASK-001', persona: 'engineer' };
  const a = compile(args);
  const b = compile(args);
  assert.strictEqual(a.text, b.text, 'two compiles must be byte-identical');
  assert.strictEqual(a.hash, b.hash, 'hashes must match');
  assert.ok(a.text.includes('[CONSTITUTION]'), 'bundle must include CONSTITUTION');
  assert.ok(a.text.includes('[PERSONA-ENGINEER]'), 'bundle must include PERSONA-ENGINEER');
  assert.ok(a.text.includes('[REQ-001]'), 'bundle must include REQ-001');
  assert.strictEqual(a.manifest.blocks.length, 6, 'engineer bundle is 6 blocks');
  assert.ok(a.manifest.est_tokens < 500, `bundle ${a.manifest.est_tokens} est tokens should be < 500`);
});

// 2. tiny budget ⇒ refuse to truncate (API throws, CLI exits 2).
test('compile refuses to silently truncate tier 0-1 under a tiny budget', () => {
  const root = tmpdir();
  init(root);
  const specs = path.join(root, 'specloom', 'specs');
  assert.throws(
    () => compile({ root: specs, taskId: 'TASK-001', persona: 'engineer', maxTokens: 50 }),
    /refuses to silently truncate/,
  );
  const r = runCli(['compile', '--task', 'TASK-001', '--persona', 'engineer', '--budget', '50', '--root', specs], root);
  assert.strictEqual(r.status, 2, 'CLI must exit 2 on refuse-to-truncate');
});

// 3. fresh init verifies clean (REQ-INIT A2); an approved-unanchored block is UNBOUND, exit 1 (REQ-VERIFY A3).
test('fresh init verifies clean; approved-unanchored blocks are UNBOUND and exit 1', () => {
  const root = tmpdir();
  init(root);
  const specs = path.join(root, 'specloom', 'specs');
  const emptySrc = path.join(root, 'src');
  fs.mkdirSync(emptySrc, { recursive: true });
  // A2 (REQ-INIT): no findings out of the box — the example ships as draft.
  assert.strictEqual(verify({ root: specs, src: emptySrc }).ok, true, 'fresh init must verify clean');
  // A3 (REQ-VERIFY): an approved requirement without an anchor is UNBOUND.
  fs.writeFileSync(path.join(specs, 'real.loom'),
    `::: id=REQ-777 type=requirement tier=1 status=approved\nReal requirement.\nAcceptance:\n- A1: works\n:::\n`);
  const { findings, ok } = verify({ root: specs, src: emptySrc });
  assert.strictEqual(ok, false);
  assert.ok(findings.some((f) => f.kind === 'UNBOUND' && f.id === 'REQ-777'));
  const r = runCli(['verify', '--root', specs, '--src', emptySrc], root);
  assert.strictEqual(r.status, 1, 'verify must exit 1 on findings');
});

// 4. anchors clear UNBOUND; editing the spec body produces STALE.
test('anchors bind blocks; editing the spec yields STALE', () => {
  const root = tmpdir();
  init(root);
  const specs = path.join(root, 'specloom', 'specs');
  const index = loadWorkspace(specs);
  const reqHash = blockHash(index.get('REQ-001'));
  const taskHash = blockHash(index.get('TASK-001'));
  const srcDir = path.join(root, 'src');
  fs.mkdirSync(srcDir, { recursive: true });
  fs.writeFileSync(
    path.join(srcDir, 'app.js'),
    `// @spec:REQ-001#${reqHash}\n// @spec:TASK-001#${taskHash}\nexport const signup = () => {};\n`,
  );
  const clean = verify({ root: specs, src: srcDir });
  assert.strictEqual(clean.ok, true, 'anchored approved blocks must not be UNBOUND');

  // Edit REQ-001's body → its hash changes → the anchor is now STALE.
  const featPath = path.join(specs, 'example-feature.loom');
  const edited = fs.readFileSync(featPath, 'utf8').replace(
    'Email+password signup with a verification link.',
    'Email+password signup with a verification link and CAPTCHA.',
  );
  fs.writeFileSync(featPath, edited);
  const drift = verify({ root: specs, src: srcDir });
  assert.strictEqual(drift.ok, false);
  assert.ok(drift.findings.some((f) => f.kind === 'STALE' && f.id === 'REQ-001'), 'expected STALE REQ-001');
});

// 5. adapt all writes all five protocol files.
test('adapt all writes five protocol files', () => {
  const root = tmpdir();
  adapt('all', root);
  for (const rel of [
    'CLAUDE.md',
    'AGENTS.md',
    '.cursor/rules/specloom.mdc',
    '.github/copilot-instructions.md',
    '.windsurf/rules/specloom.md',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
});

// 6. a dependency cycle fails compilation, naming the chain.
test('a cycle fails compilation naming the chain', () => {
  const root = tmpdir();
  const specs = path.join(root, 'specloom', 'specs');
  fs.mkdirSync(specs, { recursive: true });
  fs.writeFileSync(
    path.join(specs, 'cycle.loom'),
    `::: id=LOOPA type=task needs=[LOOPB] tier=1 status=approved\nA\n:::\n` +
      `::: id=LOOPB type=task needs=[LOOPA] tier=1 status=approved\nB\n:::\n`,
  );
  assert.throws(() => compile({ root: specs, taskId: 'LOOPA' }), /cycle/);
});

// 7. ten persona contracts, as compiled, cost under 1,000 tokens combined.
test('ten persona contracts are under 1000 tokens combined', () => {
  const root = tmpdir();
  init(root);
  const index = loadWorkspace(path.join(root, 'specloom', 'specs', 'personas'));
  let est = 0;
  let count = 0;
  for (const b of index.values()) {
    if (b.type !== 'persona') continue;
    est += estimateTokens(`### [${b.id}] ${b.type}\n${b.body}`);
    count++;
  }
  assert.strictEqual(count, 10, 'expected 10 persona contracts');
  assert.ok(est < 1000, `personas ${est} est tokens should be < 1000`);
});

// helper: write a .loom file into a feature's specs/<slug>/ folder.
function writeBlocks(root, slug, name, blocks) {
  const dir = path.join(root, 'specloom', 'specs', slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), blocks, 'utf8');
}

// 8. a full requirement walks every gate; gates block until artifacts/verify are ready.
test('flow advances through all seven gates and blocks when artifacts are missing', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom')); // real workflow removes the sample

  const state = startFlow(root, 'users can reset their password');
  const slug = state.slug;
  assert.strictEqual(state.feature, 'FEAT-001');
  assert.strictEqual(flowStatus(root).stage, 'discover');

  // discover gate blocks with no approved goal/met yet.
  assert.strictEqual(flowApprove(root).blocked, true);

  writeBlocks(root, slug, 'discover.loom',
    `::: id=GOAL-100 type=goal tier=1 status=approved\nReduce password-reset support tickets.\n:::\n` +
    `::: id=MET-100 type=met tier=1 status=approved\nReset tickets/week, baseline 40.\n:::\n`);
  assert.strictEqual(flowApprove(root).stage, 'specify');

  writeBlocks(root, slug, 'specify.loom',
    `::: id=REQ-100 type=requirement needs=[GOAL-100] tier=1 status=approved\nSelf-serve reset via email link.\nAcceptance:\n- A1: link valid 1h, single-use\n:::\n` +
    `::: id=UX-100 type=ux tier=1 status=approved\nReset flow incl. error + expired-link states.\n:::\n`);
  assert.strictEqual(flowApprove(root).stage, 'design');

  writeBlocks(root, slug, 'design.loom',
    `::: id=ARCH-100 type=arch tier=1 status=approved\nStateless token via signed JWT.\n:::\n` +
    `::: id=IFACE-100 type=iface tier=1 status=approved\nPOST /reset {email}.\n:::\n` +
    `::: id=DEC-100 type=dec tier=1 status=approved\nJWT over DB tokens; consequence: rotation on key change.\n:::\n` +
    `::: id=SEC-100 type=sec tier=1 status=approved\nRate-limit reset requests; no account enumeration.\n:::\n` +
    `::: id=NFR-100 type=nfr tier=1 status=approved\np95 < 200ms.\n:::\n`);
  assert.strictEqual(flowApprove(root).stage, 'plan');

  writeBlocks(root, slug, 'plan.loom',
    `::: id=TASK-100 type=task needs=[REQ-100] tier=1 status=approved\nImplement POST /reset satisfying REQ-100 A1.\n:::\n`);
  assert.strictEqual(flowApprove(root).stage, 'build');

  // build gate blocks while approved REQ/TASK are unanchored (UNBOUND).
  const srcDir = path.join(root, 'app');
  fs.mkdirSync(srcDir, { recursive: true });
  assert.strictEqual(flowApprove(root, 'FEAT-001', { src: srcDir }).blocked, true);

  const idx = loadWorkspace(path.join(root, 'specloom', 'specs'));
  fs.writeFileSync(
    path.join(srcDir, 'reset.js'),
    `// @spec:REQ-100#${blockHash(idx.get('REQ-100'))}\n// @spec:TASK-100#${blockHash(idx.get('TASK-100'))}\nexport const reset = () => {};\n`,
  );
  assert.strictEqual(flowApprove(root, 'FEAT-001', { src: srcDir }).stage, 'verify');
  assert.strictEqual(flowApprove(root, 'FEAT-001', { src: srcDir }).stage, 'ship');

  writeBlocks(root, slug, 'ship.loom',
    `::: id=OPS-100 type=ops tier=1 status=approved\nDeploy behind flag; rollback documented.\n:::\n` +
    `::: id=DOC-100 type=doc tier=1 status=approved\nReset endpoint documented.\n:::\n` +
    `::: id=REL-100 type=rel tier=1 status=approved\nGo: all gates passed.\n:::\n`);
  const shipped = flowApprove(root, 'FEAT-001', { src: srcDir });
  assert.strictEqual(shipped.shipped, true);
  assert.strictEqual(flowStatus(root, 'FEAT-001').stage, 'shipped');
});

// 9. spec-stage gates are feature-scoped: another feature's blocks never satisfy them.
test('flow gate rejects approved blocks that belong to a different feature', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  startFlow(root, 'feature A');
  // Approved goal+met exist — but in an unrelated folder, not specs/<slug>/.
  writeBlocks(root, 'unrelated', 'other.loom',
    `::: id=GOAL-500 type=goal tier=1 status=approved\nOther feature goal.\n:::\n` +
    `::: id=MET-500 type=met tier=1 status=approved\nOther metric.\n:::\n`);
  const r = flowApprove(root);
  assert.strictEqual(r.blocked, true, 'cross-feature blocks must not satisfy the gate');
});

// 10. CRLF and LF checkouts of the same spec produce the same block hash.
test('block hashes are stable across CRLF and LF line endings', () => {
  const root = tmpdir();
  const body = ['Body line.', 'Acceptance:', '- A1: works'];
  fs.writeFileSync(path.join(root, 'crlf.loom'),
    `::: id=REQ-900 type=requirement tier=1 status=approved\r\n${body.join('\r\n')}\r\n:::\r\n`);
  fs.writeFileSync(path.join(root, 'lf.loom'),
    `::: id=REQ-901 type=requirement tier=1 status=approved\n${body.join('\n')}\n:::\n`);
  const index = loadWorkspace(root);
  assert.strictEqual(index.get('REQ-900').body, index.get('REQ-901').body);
  assert.strictEqual(blockHash(index.get('REQ-900')), blockHash(index.get('REQ-901')));
});

// 11. deleting a flow file never recycles a feature id.
test('feature numbering does not recycle ids after a deletion', () => {
  const root = tmpdir();
  startFlow(root, 'first');
  const second = startFlow(root, 'second');
  fs.rmSync(path.join(root, 'specloom', 'flow'), { recursive: true, force: true });
  fs.mkdirSync(path.join(root, 'specloom', 'flow'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'specloom', 'flow', `${second.slug}.json`),
    JSON.stringify(second, null, 2),
  );
  const third = startFlow(root, 'third');
  assert.strictEqual(third.feature, 'FEAT-003', 'must be max+1, not count+1');
});

// 12. command emit writes a playbook for every target.
test('command all writes the ship playbook for every target', () => {
  const root = tmpdir();
  emitCommands('all', root);
  for (const rel of [
    '.claude/commands/specloom-ship.md',
    '.cursor/commands/specloom-ship.md',
    '.github/prompts/specloom-ship.prompt.md',
    '.windsurf/workflows/specloom-ship.md',
    'SPECLOOM_SHIP.md',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
});

// 13. a requirements markdown file is handed over as-is via --from. (REQ-FLOWFROM A1-A3)
test('flow start --from seeds a feature from a requirements file', () => {
  const root = tmpdir();
  init(root);
  const req = path.join(root, 'requirements.md');
  fs.writeFileSync(req,
    '# Password reset\n\nUsers can reset their password via a single-use email link.\n');
  const state = startFlow(root, '', { from: req });
  // A2: slug derives from the first markdown heading
  assert.strictEqual(state.slug, 'feat-001-password-reset');
  // A1: the file's full content is the seeded requirement
  const intent = fs.readFileSync(path.join(root, 'specloom', 'specs', state.slug, 'intent.loom'), 'utf8');
  assert.ok(intent.includes('single-use email link'), 'intent.loom must carry the file content');
  // A3: a missing file fails naming the path
  assert.throws(() => startFlow(root, '', { from: path.join(root, 'absent.md') }), /absent\.md/);
});

// 14. export renders deterministic stakeholder docs; blocks stay source of truth. (REQ-EXPORT A1-A3)
test('export renders deterministic markdown docs for a feature', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  const state = startFlow(root, 'password reset');
  writeBlocks(root, state.slug, 'spec.loom',
    `::: id=GOAL-200 type=goal tier=1 status=approved\nReduce reset tickets.\n:::\n` +
    `::: id=REQ-200 type=requirement needs=[GOAL-200] tier=1 status=approved\nReset via email link.\nAcceptance:\n- A1: link is single-use\n:::\n` +
    `::: id=DEC-200 type=dec tier=1 status=approved\nJWT over DB tokens; consequence: rotation on key change.\n:::\n` +
    `::: id=VER-200 type=ver tier=1 status=approved\nREQ-200 A1 -> test_reset_single_use: pass.\n:::\n`);
  const r = exportFeature(root, 'FEAT-001');
  // A1: section files plus one ADR per DEC block
  for (const rel of ['spec.md', 'verification.md', path.join('decisions', 'DEC-200.md')]) {
    assert.ok(r.written.includes(path.join('specloom', 'docs', state.slug, rel)), `missing ${rel}`);
  }
  // A3: sections with no blocks write no file; written files name the source of truth
  assert.ok(!fs.existsSync(path.join(root, 'specloom', 'docs', state.slug, 'architecture.md')), 'no arch blocks → no architecture.md');
  assert.ok(!fs.existsSync(path.join(root, 'specloom', 'docs', state.slug, 'release.md')), 'no ship blocks → no release.md');
  const spec = fs.readFileSync(path.join(root, 'specloom', 'docs', state.slug, 'spec.md'), 'utf8');
  assert.ok(spec.includes(`specs/${state.slug}/`), 'doc must name its source-of-truth folder');
  assert.ok(spec.includes('- A1: link is single-use'), 'acceptance lines must export verbatim');
  // A2: re-export is byte-identical
  exportFeature(root, 'FEAT-001');
  assert.strictEqual(fs.readFileSync(path.join(root, 'specloom', 'docs', state.slug, 'spec.md'), 'utf8'), spec);
});

// 15. the ship playbook is the autopilot: one handover, three checkpoints. (REQ-AUTOPILOT A1-A4)
test('ship playbook drives autopilot with exactly three human checkpoints', () => {
  const root = tmpdir();
  emitCommands('all', root);
  // A4: emitted for every target
  for (const rel of [
    '.claude/commands/specloom-ship.md',
    '.cursor/commands/specloom-ship.md',
    '.github/prompts/specloom-ship.prompt.md',
    '.windsurf/workflows/specloom-ship.md',
    'SPECLOOM_SHIP.md',
  ]) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    // A1: accepts a paragraph or a requirements file; no human terminal work
    assert.ok(text.includes('flow start --from'), `${rel}: must accept a requirements file`);
    assert.ok(text.includes('Never ask the human to run a command'), `${rel}: human runs nothing`);
    // A2: exactly three checkpoints, by name
    assert.strictEqual((text.match(/✋ CHECKPOINT/g) || []).length, 3, `${rel}: exactly 3 checkpoints`);
    for (const name of ['SPEC REVIEW', 'CODE REVIEW', 'RELEASE GO/NO-GO']) {
      assert.ok(text.includes(name), `${rel}: missing checkpoint ${name}`);
    }
    // A3: approval/advance only right after explicit in-chat approval
    assert.ok(text.includes('except immediately after an explicit'), `${rel}: missing approval rule`);
  }
});

// 16. adapt never destroys a user's file: append between markers, replace in place. (REQ-ADAPT A2-A4)
test('adapt appends to existing agent files and re-runs without duplicating', () => {
  const root = tmpdir();
  const userContent = '# My project\n\nAlways use tabs. Deploy on Fridays only.\n';
  fs.writeFileSync(path.join(root, 'AGENTS.md'), userContent);
  adapt('all', root);
  const after = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  // A3: prior content preserved byte-for-byte, protocol appended at the end
  assert.ok(after.startsWith(userContent), 'user content must be preserved byte-for-byte');
  assert.ok(after.indexOf('<!-- specloom:begin -->') > userContent.length - 1, 'protocol appended after user content');
  // A2: the marked section carries the protocol
  assert.ok(after.includes('<!-- specloom:end -->') && after.includes('SpecLoom is active'), 'marked protocol section');
  // A4: re-running replaces the section in place — no duplication
  adapt('all', root);
  const again = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.strictEqual((again.match(/<!-- specloom:begin -->/g) || []).length, 1, 'exactly one marked section');
  assert.ok(again.startsWith(userContent), 'user content still intact after re-run');
});

// 17. init is the one onboarding command. (REQ-INIT A1, A3)
test('init alone installs workspace, protocol files, and the ship command', () => {
  const root = tmpdir();
  init(root);
  // A1: everything the agent needs exists after a single command
  for (const rel of [
    'specloom/specs/constitution.loom',
    'CLAUDE.md',
    'AGENTS.md',
    '.github/copilot-instructions.md',
    '.claude/commands/specloom-ship.md',
    '.github/prompts/specloom-ship.prompt.md',
    'SPECLOOM_SHIP.md',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
  // A3: re-running init never overwrites scaffold files the user has edited
  const constitution = path.join(root, 'specloom', 'specs', 'constitution.loom');
  const edited = fs.readFileSync(constitution, 'utf8') + '\n# my note\n';
  fs.writeFileSync(constitution, edited);
  const second = init(root);
  assert.strictEqual(fs.readFileSync(constitution, 'utf8'), edited, 'edited scaffold file must survive re-init');
  assert.ok(second.skipped.includes('specloom/specs/constitution.loom'), 'must report the skip');
});

// 18. lint catches mechanically detectable authoring mistakes. (REQ-LINT A1-A5)
test('lint flags missing acceptance, bad numbering, premature needs, dangling edges', () => {
  const root = tmpdir();
  const specs = path.join(root, 'specloom', 'specs');
  fs.mkdirSync(specs, { recursive: true });
  fs.writeFileSync(path.join(specs, 'bad.loom'),
    `::: id=REQ-800 type=requirement tier=1 status=draft\nNo acceptance lines here.\n:::\n` +
    `::: id=REQ-801 type=requirement tier=1 status=draft\nBad numbering.\nAcceptance:\n- A1: first\n- A3: skipped two\n:::\n` +
    `::: id=REQ-802 type=requirement needs=[REQ-800] tier=1 status=approved\nApproved but leans on a draft.\nAcceptance:\n- A1: ok\n:::\n` +
    `::: id=TASK-800 type=task needs=[REQ-999] tier=1 status=draft\nPoints at nothing.\n:::\n`);
  const { findings, ok } = lint({ root: specs });
  assert.strictEqual(ok, false);
  const rules = findings.map((f) => `${f.rule}:${f.id}`);
  assert.ok(rules.includes('NO-ACCEPTANCE:REQ-800'), 'A1: missing acceptance'); // A1
  assert.ok(rules.includes('BAD-NUMBERING:REQ-801'), 'A2: non-sequential A#'); // A2
  assert.ok(rules.includes('PREMATURE:REQ-802'), 'A3: approved needs draft'); // A3
  assert.ok(rules.includes('DANGLING:TASK-800'), 'A4: needs a missing id'); // A4
  // A5: exit codes — 1 dirty, 0 clean
  assert.strictEqual(runCli(['lint', '--root', specs], root).status, 1);
  const cleanRoot = tmpdir();
  init(cleanRoot);
  assert.strictEqual(runCli(['lint', '--root', path.join(cleanRoot, 'specloom', 'specs')], cleanRoot).status, 0);
});

// 19. spec-stage gates block on lint findings in the feature's own folder. (REQ-LINT A6)
test('flow gate blocks an approved requirement that fails lint', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  const state = startFlow(root, 'lint gated feature');
  writeBlocks(root, state.slug, 'discover.loom',
    `::: id=GOAL-810 type=goal tier=1 status=approved\nGoal.\n:::\n` +
    `::: id=MET-810 type=met tier=1 status=approved\nMetric.\n:::\n`);
  assert.strictEqual(flowApprove(root).stage, 'specify');
  // Approved REQ + UX exist — but the REQ has no acceptance lines.
  writeBlocks(root, state.slug, 'specify.loom',
    `::: id=REQ-810 type=requirement needs=[GOAL-810] tier=1 status=approved\nNo acceptance lines.\n:::\n` +
    `::: id=UX-810 type=ux tier=1 status=approved\nFlow sketch.\n:::\n`);
  const blocked = flowApprove(root);
  assert.strictEqual(blocked.blocked, true, 'gate must block on lint findings');
  assert.ok(/NO-ACCEPTANCE REQ-810/.test(blocked.reason), 'reason names the lint finding');
  // Fix the requirement → the gate passes.
  writeBlocks(root, state.slug, 'specify.loom',
    `::: id=REQ-810 type=requirement needs=[GOAL-810] tier=1 status=approved\nFixed.\nAcceptance:\n- A1: works\n:::\n` +
    `::: id=UX-810 type=ux tier=1 status=approved\nFlow sketch.\n:::\n`);
  assert.strictEqual(flowApprove(root).stage, 'design');
});

// 20. the gates speak GitHub: ::error annotations and a reusable action. (REQ-CIGATE A1-A3)
test('verify and lint emit GitHub annotations; action.yml wires both', () => {
  const root = tmpdir();
  const specs = path.join(root, 'specloom', 'specs');
  fs.mkdirSync(specs, { recursive: true });
  fs.writeFileSync(path.join(specs, 'f.loom'),
    `::: id=REQ-820 type=requirement tier=1 status=approved\nUnanchored and unacceptable.\n:::\n`);
  const emptySrc = path.join(root, 'src');
  fs.mkdirSync(emptySrc, { recursive: true });
  // A1: verify --format github
  const v = runCli(['verify', '--root', specs, '--src', emptySrc, '--format', 'github'], root);
  assert.strictEqual(v.status, 1);
  assert.ok(/^::error file=.+,line=\d+,title=SpecLoom UNBOUND::/m.test(v.stdout), 'verify must emit ::error annotations');
  // A2: lint --format github
  const l = runCli(['lint', '--root', specs, '--format', 'github'], root);
  assert.strictEqual(l.status, 1);
  assert.ok(/^::error file=.+,line=\d+,title=SpecLoom NO-ACCEPTANCE::/m.test(l.stdout), 'lint must emit ::error annotations');
  // A3: the reusable action runs both gates via npx
  const action = fs.readFileSync(fileURLToPath(new URL('../action.yml', import.meta.url)), 'utf8');
  assert.ok(action.includes('npx -y @ruchit07/specloom'), 'action must run via npx');
  assert.ok(action.includes('lint') && action.includes('verify') && action.includes('--format github'), 'action must run lint and verify with annotations');
});

// 21. flow list shows every feature with its stage; shipped is marked. (REQ-FLOWLIST A1-A2)
test('flow list prints one line per feature and marks shipped', () => {
  const root = tmpdir();
  startFlow(root, 'first feature');
  startFlow(root, 'second feature');
  // Ship the first one artificially: write its state as shipped.
  const dir = path.join(root, 'specloom', 'flow');
  const f1 = JSON.parse(fs.readFileSync(path.join(dir, 'feat-001-first-feature.json'), 'utf8'));
  f1.stage = 'shipped';
  fs.writeFileSync(path.join(dir, 'feat-001-first-feature.json'), JSON.stringify(f1));
  const r = runCli(['flow', 'list'], root);
  assert.strictEqual(r.status, 0);
  const lines = r.stdout.trim().split('\n');
  assert.strictEqual(lines.length, 2, 'one line per feature'); // A1
  assert.ok(lines[0].includes('FEAT-001') && lines[0].includes('SHIPPED'), 'shipped marked'); // A2
  assert.ok(lines[1].includes('FEAT-002') && lines[1].includes('discover'), 'active stage shown'); // A1
});

// 22. migrate moves a legacy split layout into the consolidated specloom/ home.
test('migrate consolidates legacy specs/ + docs/ + .specloom/flow/ into specloom/', () => {
  const root = tmpdir();
  // Build a legacy workspace by hand: specs/, docs/, and .specloom/flow/.
  fs.mkdirSync(path.join(root, 'specs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'specs', 'constitution.loom'),
    `::: id=CONSTITUTION type=invariant tier=0 status=approved\nInvariant.\n:::\n`);
  fs.mkdirSync(path.join(root, 'docs', 'feat-001-x'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'feat-001-x', 'spec.md'), '# spec\n');
  fs.mkdirSync(path.join(root, '.specloom', 'flow'), { recursive: true });
  fs.writeFileSync(path.join(root, '.specloom', 'flow', 'feat-001-x.json'), '{"feature":"FEAT-001"}');

  // Before: paths() detects the legacy layout.
  assert.strictEqual(paths(root).legacy, true, 'legacy layout detected before migrate');

  const r = migrate(root);
  assert.strictEqual(r.already, false);
  assert.strictEqual(r.migrated.length, 3, 'specs, docs, and flow all moved');

  // After: everything lives under specloom/, the legacy shell is gone.
  assert.ok(fs.existsSync(path.join(root, 'specloom', 'specs', 'constitution.loom')));
  assert.ok(fs.existsSync(path.join(root, 'specloom', 'docs', 'feat-001-x', 'spec.md')));
  assert.ok(fs.existsSync(path.join(root, 'specloom', 'flow', 'feat-001-x.json')));
  assert.ok(!fs.existsSync(path.join(root, 'specs')), 'legacy specs/ removed');
  assert.ok(!fs.existsSync(path.join(root, '.specloom')), 'empty legacy .specloom/ removed');
  assert.strictEqual(paths(root).legacy, false, 'consolidated layout after migrate');

  // Idempotent: a second migrate is a no-op.
  assert.strictEqual(migrate(root).already, true, 'second migrate is a no-op');
});

// 23. role bands gate async handoffs: a feature can only be worked in its band.
test('flowRole guards the band; flow next --role refuses out-of-band work', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  const state = startFlow(root, 'export reports as csv');
  const slug = state.slug;

  // At discover → PO band. PO may work it; Dev may not (not ready yet).
  assert.strictEqual(flowRole(root, 'FEAT-001', 'po').ok, true);
  const devEarly = flowRole(root, 'FEAT-001', 'dev');
  assert.strictEqual(devEarly.ok, false);
  assert.ok(/not ready yet/.test(devEarly.reason), 'dev too early → not ready');
  // CLI mirrors it: exit 1 with the reason.
  assert.strictEqual(runCli(['flow', 'next', 'FEAT-001', '--role', 'dev'], root).status, 1);
  assert.strictEqual(runCli(['flow', 'next', 'FEAT-001', '--role', 'po'], root).status, 0);

  // Approve the PO band (discover + specify) → feature parks in architect band.
  writeBlocks(root, slug, 'd.loom',
    `::: id=GOAL-300 type=goal tier=1 status=approved\nSelf-serve CSV export.\n:::\n` +
    `::: id=MET-300 type=met tier=1 status=approved\nExport requests/week.\n:::\n`);
  flowApprove(root, 'FEAT-001');
  writeBlocks(root, slug, 's.loom',
    `::: id=REQ-300 type=requirement needs=[GOAL-300] tier=1 status=approved\nExport current view to CSV.\nAcceptance:\n- A1: CSV matches the on-screen rows\n:::\n` +
    `::: id=UX-300 type=ux tier=1 status=approved\nExport button + progress + error states.\n:::\n`);
  flowApprove(root, 'FEAT-001');

  // Now design → architect band. PO is already past; architect is in band.
  assert.strictEqual(flowStatus(root, 'FEAT-001').band, 'architect');
  const poLate = flowRole(root, 'FEAT-001', 'po');
  assert.strictEqual(poLate.ok, false);
  assert.ok(/already past/.test(poLate.reason), 'po after handoff → already past');
  assert.strictEqual(flowRole(root, 'FEAT-001', 'architect').ok, true);
});

// 24. gates record who signed them off, for a team's async audit trail.
test('flow approve records the approver and a timestamp on the gate', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  const state = startFlow(root, 'audit trail feature');
  writeBlocks(root, state.slug, 'd.loom',
    `::: id=GOAL-400 type=goal tier=1 status=approved\nGoal.\n:::\n` +
    `::: id=MET-400 type=met tier=1 status=approved\nMetric.\n:::\n`);
  const r = flowApprove(root, 'FEAT-001', { by: 'Ruchit' });
  assert.strictEqual(r.by, 'Ruchit');
  const stateFile = path.join(root, 'specloom', 'flow', `${state.slug}.json`);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.strictEqual(saved.gates.discover.by, 'Ruchit', 'approver recorded on the gate');
  assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(saved.gates.discover.at), 'timestamp recorded on the gate');
});

// 25. reject --to bounces a feature back to a prior band, clearing later gates.
test('flow reject --to reopens an earlier stage and clears downstream gates', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  const state = startFlow(root, 'bounce feature');
  writeBlocks(root, state.slug, 'd.loom',
    `::: id=GOAL-500 type=goal tier=1 status=approved\nGoal.\n:::\n` +
    `::: id=MET-500 type=met tier=1 status=approved\nMetric.\n:::\n`);
  flowApprove(root, 'FEAT-001');
  writeBlocks(root, state.slug, 's.loom',
    `::: id=REQ-500 type=requirement needs=[GOAL-500] tier=1 status=approved\nReq.\nAcceptance:\n- A1: works\n:::\n` +
    `::: id=UX-500 type=ux tier=1 status=approved\nUX.\n:::\n`);
  flowApprove(root, 'FEAT-001'); // now at design (architect band)
  assert.strictEqual(flowStatus(root, 'FEAT-001').stage, 'design');

  // Architect bounces the spec back to the PO.
  const r = flowReject(root, 'FEAT-001', 'REQ-500 acceptance unclear', { to: 'specify' });
  assert.strictEqual(r.reopened, true);
  assert.strictEqual(r.stage, 'specify');
  assert.strictEqual(flowStatus(root, 'FEAT-001').stage, 'specify');
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'specloom', 'flow', `${state.slug}.json`), 'utf8'));
  assert.ok(!('specify' in saved.gates), 'reopened stage gate cleared');
  assert.ok('discover' in saved.gates, 'gates before the target are kept');
});

// 26. the three role commands are emitted for every tool, alongside the solo ship command.
test('emitCommands writes po/arch/dev role playbooks for every tool', () => {
  const root = tmpdir();
  emitCommands('all', root);
  for (const rel of [
    '.claude/commands/specloom-po.md',
    '.claude/commands/specloom-arch.md',
    '.claude/commands/specloom-dev.md',
    '.cursor/commands/specloom-po.md',
    '.github/prompts/specloom-arch.prompt.md',
    '.windsurf/workflows/specloom-dev.md',
    'SPECLOOM_PO.md',
    'SPECLOOM_ARCH.md',
    'SPECLOOM_DEV.md',
    'SPECLOOM_SHIP.md',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
  // Each role playbook stays in its band and names its handoff.
  const po = fs.readFileSync(path.join(root, 'SPECLOOM_PO.md'), 'utf8');
  assert.ok(po.includes('--role po') && po.includes('/specloom-arch'), 'PO guards its band and hands off to arch');
  const dev = fs.readFileSync(path.join(root, 'SPECLOOM_DEV.md'), 'utf8');
  assert.ok(dev.includes('--role dev') && dev.includes('RELEASE GO/NO-GO'), 'Dev guards its band and ships');
});

// 27. compile --manifest-only emits the header (hash + block ids), no bodies — the
//     bundle short-circuit that lets an agent skip re-pulling an unchanged bundle.
test('compile --manifest-only emits the same hash as the full bundle, without bodies', () => {
  const root = tmpdir();
  init(root);
  const specs = path.join(root, 'specloom', 'specs');
  const full = compile({ root: specs, taskId: 'TASK-001', persona: 'engineer' });
  const r = runCli(['compile', '--task', 'TASK-001', '--persona', 'engineer', '--manifest-only', '--root', specs], root);
  assert.strictEqual(r.status, 0);
  assert.ok(r.stdout.includes(`hash=${full.hash}`), 'manifest hash matches the full bundle hash');
  assert.ok(r.stdout.includes('"blocks":'), 'manifest lists the block ids');
  assert.ok(!r.stdout.includes('## Operating rules'), 'manifest-only omits block bodies');
  assert.ok(r.stdout.length < full.text.length, 'manifest-only is smaller than the full bundle');
});

// 28. digest renders a compact, deterministic checkpoint payload for a band.
test('digest summarizes a band compactly and keeps acceptance lines verbatim', () => {
  const root = tmpdir();
  init(root);
  fs.rmSync(path.join(root, 'specloom', 'specs', 'example-feature.loom'));
  const state = startFlow(root, 'export reports as csv');
  writeBlocks(root, state.slug, 's.loom',
    `::: id=GOAL-600 type=goal tier=1 status=approved\nSelf-serve CSV export.\nLots of extra prose that should NOT appear in the digest.\n:::\n` +
    `::: id=REQ-600 type=requirement needs=[GOAL-600] tier=1 status=draft\nExport the current view to CSV.\nAcceptance:\n- A1: CSV matches the on-screen rows\n:::\n` +
    `::: id=UX-600 type=ux tier=1 status=draft\nExport button with progress.\n:::\n`);

  const d = digest(root, 'FEAT-001', { stage: 'specify' });
  assert.strictEqual(d.band, 'po', 'specify belongs to the po band');
  assert.ok(d.text.includes('- GOAL-600 [approved] Self-serve CSV export.'), 'block id + status + first line');
  assert.ok(d.text.includes('- A1: CSV matches the on-screen rows'), 'acceptance lines kept verbatim');
  assert.ok(!d.text.includes('extra prose'), 'non-first, non-acceptance body lines are dropped');
  // Deterministic: two digests are byte-identical.
  assert.strictEqual(digest(root, 'FEAT-001', { stage: 'specify' }).text, d.text);
});

// runner
let passed = 0;
let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   - ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL - ${name}\n      ${err.message}`);
    failed++;
  }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
