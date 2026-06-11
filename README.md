# SpecLoom

> Spec-driven development for AI agents — **compile** a deterministic, token-budgeted context bundle for one task instead of making the agent re-read your docs.

Most agent SDLC setups make the LLM the runtime for everything: deciding which files to read, assembling context, checking whether a stage is done. That is the single largest source of token waste *and* non-determinism — the same task yields different context (and different output) on every run, and specs silently drift from code after sprint two.

SpecLoom moves everything that doesn't need intelligence into a deterministic engine. You write specs as small typed blocks with IDs and dependencies; the **Deterministic Context Compiler** resolves the closure for one task and emits a minimal bundle — a real engineer bundle compiles to **~370 tokens**, not the 20–60k of "read the docs folder." Implemented code carries `@spec:<ID>#<hash>` anchors, so drift becomes a build failure instead of an archaeology project.

**By [Ruchit Suthar](https://ruchitsuthar.com)** — Software Architect & Technical Leader.
📖 Method: [SpecLoom: Deterministic Context for Coding Agents](https://ruchitsuthar.com/blog/developer-productivity/specloom-deterministic-context-for-coding-agents/)

---

## The 60-second loop

```bash
npx @ruchit07/specloom init            # scaffold specs/ (constitution, pipeline, personas, example)
npx @ruchit07/specloom adapt all       # emit tiny protocol files for Claude/Cursor/Copilot/Windsurf

# write your spec as typed blocks in specs/*.loom, then:
npx @ruchit07/specloom compile --task TASK-001 --persona engineer   # → a minimal bundle on stdout
#   ↑ pipe that into your agent, or: ... | pbcopy

npx @ruchit07/specloom verify          # drift gate — exit 1 on STALE / ORPHAN / UNBOUND
```

`compile` writes the bundle to **stdout** and stats to **stderr**, so it pipes cleanly into any tool.

---

## Full pipeline in one command (any coding agent)

When you want a requirement to go from idea to shipped with the **developer only reviewing and approving**, use the orchestration playbook. `specloom command all` writes a `specloom-ship` command into every tool's native location — Claude Code (`.claude/commands/`), Cursor (`.cursor/commands/`), Copilot (`.github/prompts/`), Windsurf (`.windsurf/workflows/`) — plus a universal `SPECLOOM_SHIP.md` any agent can follow.

```bash
npx @ruchit07/specloom init && npx @ruchit07/specloom adapt all && npx @ruchit07/specloom command all
rm specs/example-feature.loom   # the sample's approved-but-unanchored blocks would block your build gate
specloom flow start "users can reset their password via an email link"
```

A deterministic state machine then owns the seven stages and runs each gate; your agent loops:

```bash
specloom flow status     # current stage, persona(s), the block types to produce, the gate
specloom flow next       # the exact instruction for this stage — the agent follows it
#   …agent generates the stage's blocks (or, at build, code + tests + @spec anchors)…
specloom flow approve    # YOU run this after review; the gate runs and advances on pass (exit 1 if blocked)
```

| Stage | Persona(s) | Produces | Gate (engine-checked) |
|---|---|---|---|
| discover | analyst + pm | `GOAL`, `MET` | approved problem framing |
| specify | pm + ux | `REQ` (A#), `UX` | architect review |
| design | architect + security | `ARCH/IFACE/DEC/SEC/NFR` | security sign-off |
| plan | engineer | `TASK` (≤1 day) | QA testability |
| build | engineer | code + tests + `@spec` anchors | `verify` clean |
| verify | qa + security | `VER` | zero STALE/UNBOUND |
| ship | devops + writer + release | `OPS/DOC/REL` | release go/no-go |

The agent **cannot** advance the pipeline itself — `flow approve` is the human's action, and the gate is mechanical: spec stages require approved blocks of the expected types **in that feature's own `specs/<slug>/` folder** (one feature's artifacts never satisfy another's gate), and the build/verify gates run drift detection. A `draft` block can't be compiled into a build bundle, so nothing skips ahead. Multiple features can run concurrently; each has its own state file and gate ledger under `.specloom/flow/`.

---

## The `.loom` block

A `.loom` file is markdown; the compiler only reads `:::`-fenced typed blocks. Everything else is human prose and ignored.

```
::: id=REQ-001 type=requirement needs=[GOAL-001,NFR-001] tier=1 owner=pm status=approved
Email+password signup with a verification link.
Acceptance:
- A1: valid email + 8+ char password creates an unverified account
- A2: verification email arrives within 30s; link valid 24h, single-use
:::
```

`needs=[...]` drives compilation (only the dependency closure of a task ships). `tier` controls budget degradation (0 invariants and 1 task-core are never dropped; 2 supporting can be summarized; 3 background can be dropped — **acceptance lines are never lost**). `status` gates the pipeline: only `approved` blocks may be implemented.

---

## Why this matters

| | GitHub Spec Kit | BMAD-METHOD | **SpecLoom** |
|---|---|---|---|
| Spec form | prose docs | prose docs + templates | typed, ID'd, hashed blocks |
| Context assembly | agent reads files | agent reads files | deterministic compiler |
| Token posture | heavy | very heavy | budgeted, ~10–30× lighter |
| Drift detection | none | none | hash anchors + CI gate |
| Personas | none | large always-loaded prompts | ~90-token contracts + engine-enforced gates |
| Multi-tool | scripts per tool | partial | adapter emitter (5 targets) |
| Determinism | no | no | byte-identical bundles, hashed |

The engine guarantees byte-identical output for identical inputs, so any agent result is traceable to the exact context that produced it via the bundle's SHA-256 hash. See [ANALYSIS.md](./ANALYSIS.md) for the full design rationale.

---

## Commands

| Command | What it does |
|---|---|
| `specloom init` | scaffold `specs/` (never overwrites existing files) |
| `specloom adapt [claude\|cursor\|copilot\|agents\|windsurf\|all]` | emit per-tool protocol files (~250 tokens each) |
| `specloom compile --task TASK-001 [--persona engineer] [--budget 8000] [--root specs]` | bundle → stdout, stats → stderr |
| `specloom verify [--root specs] [--src .]` | drift gate; exit 1 on findings |
| `specloom hash REQ-001` | print the `@spec:REQ-001#<hash>` anchor to paste into code |
| `specloom ls` | list all blocks (id / type / tier / status / file) |
| `specloom command [claude\|cursor\|copilot\|windsurf\|generic\|all]` | emit the `specloom-ship` orchestration playbook |
| `specloom flow start "<requirement>"` | begin a feature at stage 1 (discover) |
| `specloom flow status \| next \| approve \| reject [FEAT-001]` | drive the pipeline; `approve` runs the gate and advances |

---

## The persona team

Ten compact contracts (ROLE / DO / DON'T / OUT / GATE — ~90 tokens each, **under 1,000 combined**) mirror the minimal team that ships large-scale software, mapped onto a seven-stage pipeline: **discover → specify → design → plan → build → verify → ship**. The engine — not the model — enforces stage gates: a `draft` block cannot be compiled into an implementation bundle.

`PM · UX · Architect · Engineer · QA · Security · DevOps/SRE · Analyst · Tech Writer · Release`

---

## Programmatic API

```javascript
import { compile, verify, blockHash } from '@ruchit07/specloom';

const { text, hash, manifest } = compile({
  root: 'specs',
  taskId: 'TASK-001',
  persona: 'engineer',
  maxTokens: 8000,
});
// text: the deterministic bundle · hash: 12-hex content hash · manifest: { blocks, dropped, est_tokens, ... }
```

---

## Design notes

- **Zero runtime dependencies.** Node ≥ 18, ESM, plain JS. The whole test suite is `node test/run.js` — 12 deterministic e2e checks, run in CI across Linux/Windows/macOS × Node 18/20/22.
- **Cross-platform hashing.** Line endings are normalized at parse time, so block hashes are identical across operating systems and `git autocrlf` settings — a Windows checkout never produces false STALE findings.
- **Estimation, not tokenization.** `chars/4` is a deterministic, model-agnostic proxy — set budgets ~15% under the real target.
- **Loud failure over silent truncation.** If a bundle can't fit after degradation, compilation throws. The fix is splitting the task, which is the correct fix anyway.

## When NOT to use SpecLoom

Honesty over reach. Skip it when:

- **You're prototyping.** Typed blocks are overhead when the spec changes hourly and nothing ships. Vibe-code the prototype; spec the rewrite.
- **Your team won't maintain `needs=[]` edges.** Wrong dependency edges yield wrong bundles. If nobody owns graph discipline, you'll get tidy-looking bundles with missing context — `verify` and the cycle detector catch some of this, not all.
- **You want a full agent framework.** SpecLoom is deliberately an engine + protocol, not an agent runtime. It pairs with Claude Code / Cursor / Copilot / Windsurf; it doesn't replace them.
- **One person, one repo, short-lived.** The payoff compounds with team size, agent count, and project lifetime. A solo weekend project doesn't have a drift problem yet.

The adoption wedge is the **drift gate**: even if you adopt nothing else, anchor your existing requirements and put `specloom verify` in CI. That alone answers "is this spec still true?" mechanically.

---

## Pairs with

- **[The Spec-First Workflow](https://ruchitsuthar.com/blog/developer-productivity/ai-driven-development-spec-first-workflow/)** — the method this evolves from.
- **[ai-spec](https://github.com/ruchit07/ai-spec)** — scaffold a single AI-feature spec before you write code.

---

## License

MIT
