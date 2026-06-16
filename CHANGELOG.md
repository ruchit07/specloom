# Changelog

## 0.7.0 — 2026-06-16

One artifact home, an async team workflow, and two token-savers.

- **Single `specloom/` home.** All generated artifacts now live under one visible directory: `specloom/specs/` (source of truth), `specloom/flow/` (pipeline state), `specloom/docs/` (generated). A new central path resolver (`paths()`) auto-detects legacy split layouts (`specs/` + `docs/` + `.specloom/`) so existing workspaces keep working untouched, and **`specloom migrate`** moves a legacy workspace into the consolidated home (code is left alone — drift anchors carry block ids, not paths).
- **Team mode — three asynchronous role commands.** Every stage now carries a `band` (po | architect | dev), grouping the pipeline into three handoffs. New playbooks **`/specloom-po`** (discover + specify), **`/specloom-arch`** (design + plan), **`/specloom-dev`** (build → verify → ship) are emitted for every tool alongside the unchanged solo **`/specloom-ship`**. `flow next --role <band>` is the entry guard — it exits non-zero if a feature is out of your band, so nobody designs against an unapproved spec or builds against an unapproved plan.
- **Gate sign-offs + rework bounce.** `flow approve --by <name>` records who signed each gate off (`{by, at}`) for a team audit trail; `flow reject --to <stage>` bounces a feature back to an earlier band, clearing that stage's gate and every gate after it. `flow list` is now a board: feature · stage · band · gate.
- **Token-savers.** `compile --manifest-only` emits just the bundle header (hash + block ids, no bodies) so an agent can skip re-pulling an unchanged bundle; **`specloom digest [FEAT] [--stage S]`** prints a compact, deterministic checkpoint review of a band's blocks (acceptance lines verbatim) instead of the agent re-rendering full bodies in chat.
- 7 new e2e tests (28 total); README gains the team-workflow table and migration note.

## 0.6.0 — 2026-06-12

Team-grade gates: spec-quality lint, GitHub-native CI, and the pipeline standup view.

- **`specloom lint`** — deterministic spec-quality gate (exit 1 on findings): requirements without acceptance lines (`NO-ACCEPTANCE`), duplicated/non-sequential A# (`BAD-NUMBERING`), approved blocks depending on unapproved ones (`PREMATURE`), `needs` edges to missing ids (`DANGLING`). Spec-stage `flow approve` gates now also block on lint findings scoped to the feature's own folder — existence *and* well-formedness are both mechanical now.
- **GitHub-native CI**: `verify --format github` and `lint --format github` emit `::error file=…,line=…` workflow annotations, so findings appear inline on PR files. A reusable **`action.yml`** runs both gates: `- uses: ruchit07/specloom@main` is the entire team onboarding.
- **`flow list`** — one line per feature (id, stage, slug), shipped features marked: the standup view across concurrent features.
- README gains "Gate your CI in one line" and "Adopting at your scale" (solo / team / enterprise).
- 4 new e2e tests (21 total); specs `REQ-LINT`, `REQ-CIGATE`, `REQ-FLOWLIST` anchored; SpecLoom's own CI now runs its own lint (dogfood).

## 0.5.0 — 2026-06-12

One-command onboarding, and `adapt` can no longer destroy your files.

- **FIX (data loss): `adapt` never overwrites existing files.** `CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md` etc. now get the protocol **appended at the end** between `<!-- specloom:begin/end -->` markers; your content is preserved byte-for-byte and re-runs replace only the marked section (idempotent). Versions ≤ 0.4 replaced these files wholesale — if you were bitten, `git checkout` the file and re-run `init`.
- **`init` is now THE one setup command**: scaffolds `specs/`, appends the protocol to every tool's instructions file, and installs the `specloom-ship` command for Claude Code, Cursor, Copilot, Windsurf + universal `SPECLOOM_SHIP.md` — previously three commands users never discovered.
- **Fresh workspaces verify clean**: the example feature ships as `status=draft`, so `init` no longer plants UNBOUND findings (and the playbook's `rm example-feature` step is gone).
- **Protocol files are agent-first**: they now tell the agent up front — "user hands you a requirement → drive it with the ship playbook" — so the workflow is discovered even in tools without slash-command support.
- README rewritten as a three-step user guide (init → hand over requirement → answer three checkpoints) with per-tool invocation and troubleshooting.
- 2 new e2e tests (17 total); specs `REQ-ADAPT` (append/idempotency acceptance) and `REQ-INIT` anchored and gating CI.

## 0.4.0 — 2026-06-11

Autopilot: hand over a requirement, answer three in-chat checkpoints, get a shipped feature with the full paper trail.

- **Reworked `specloom-ship` playbook** (`command all`): the agent drives all seven stages itself — no human terminal commands. Exactly three human checkpoints: spec review (discover→plan batched), code review (build+verify), release go/no-go. Approving blocks / running `flow approve` is forbidden except immediately after an explicit in-chat approval; the engine's mechanical gates still make stage-skipping impossible.
- **`flow start --from <file>`**: hand over a requirements markdown file as-is. The full content seeds `specs/<slug>/intent.loom`; the slug derives from the first heading; `flow next` stays one line and points at the intent file.
- **`specloom export [FEAT] [--out docs]`** (+ `exportFeature` API): deterministically renders a feature's blocks into stakeholder docs — `spec.md`, `architecture.md`, one ADR per `DEC-*` block under `decisions/`, `verification.md`, `release.md`. Blocks remain the source of truth; empty sections write no file; re-export is byte-identical.
- 3 new e2e tests (15 total), each acceptance line mapped 1:1; specs `REQ-FLOWFROM`, `REQ-EXPORT`, `REQ-AUTOPILOT` anchored and gating CI.

## 0.1.0 — 2026-06-11

Initial release.

### Engine
- `.loom` parser: typed, ID'd blocks with `needs=[]` dependency edges; duplicate-ID and unclosed-block hard errors; line endings normalized so block hashes are identical across operating systems and `git autocrlf` settings.
- Deterministic Context Compiler: byte-identical bundles for identical inputs, SHA-256 content hash + JSON manifest in the header, post-order dependency closure with total ordering (tier, then lexicographic ID), loud failure on cycles and missing deps.
- Tiered budgeter: drops tier-3, summarizes tier-2 (acceptance lines preserved verbatim), refuses to silently truncate tier 0–1.
- Drift gate (`verify`): STALE / ORPHAN / UNBOUND findings from `@spec:ID#hash` anchors; TSV output; exit 1 on findings (CI gate).

### Orchestration
- Pipeline state machine (`flow start|status|next|approve|reject`): seven stages (discover → specify → design → plan → build → verify → ship) with engine-run mechanical gates; advances only on explicit human approval.
- Spec-stage gates are feature-scoped to `specs/<slug>/` — one feature's artifacts never satisfy another's gate; feature IDs are never recycled.
- Cross-agent ship command (`command`): emits the orchestration playbook for Claude Code, Cursor, Copilot, Windsurf, and a universal `SPECLOOM_SHIP.md`.

### Surface
- Adapters (`adapt`): ~250-token protocol files for five targets; never project knowledge.
- Scaffolder (`init`): constitution, pipeline (generated from the engine's stage table), example feature, ten ~90-token persona contracts (< 1,000 tokens combined).
- Zero runtime dependencies; Node ≥ 18; 12 deterministic e2e tests; CI across Linux/Windows/macOS × Node 18/20/22; SpecLoom's own specs are anchored and gate its CI (dogfood).
