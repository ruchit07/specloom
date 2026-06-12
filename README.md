# SpecLoom

> Hand your coding agent a one-paragraph requirement. Get back working code, tests, specs, ADRs, and traceability docs — after answering **three review questions in chat**. You never write a spec block, never run a compile command; the agent and a deterministic engine do that.

**By [Ruchit Suthar](https://ruchitsuthar.com)** — Software Architect & Technical Leader.
📖 Background: [SpecLoom: Deterministic Context for Coding Agents](https://ruchitsuthar.com/blog/developer-productivity/specloom-deterministic-context-for-coding-agents/)

---

## Get started — three steps

### Step 1 — one command in your project

```bash
npx @ruchit07/specloom init
```

That's the entire setup. It is **safe for existing projects**: your `CLAUDE.md` / `AGENTS.md` / `.github/copilot-instructions.md` are **never overwritten** — SpecLoom appends its ~250-token protocol at the end between `<!-- specloom:begin/end -->` markers and leaves your content untouched (re-running updates only that section). It installs:

- `specs/` — the spec workspace (constitution, pipeline, 10 persona contracts, a sample)
- the protocol into every agent's instructions file (Claude Code, Cursor, Copilot, Windsurf, AGENTS.md)
- the **`specloom-ship`** command for every tool + a universal `SPECLOOM_SHIP.md`

### Step 2 — hand over the requirement

| Your tool | What you type |
|---|---|
| **Claude Code** | `/specloom-ship users can reset their password via an email link` |
| **Cursor** | `/specloom-ship <requirement>` |
| **Copilot (VS Code)** | `/specloom-ship` in chat *(enable `Chat: Prompt Files` in settings)* |
| **Windsurf** | the `specloom-ship` workflow |
| **Any other agent** | *"Follow SPECLOOM_SHIP.md and ship this: \<requirement\>"* |

Already have an analyzed requirement written up? Pass the file: `/specloom-ship requirements.md`.

### Step 3 — answer three questions

The agent drives all seven stages (discover → specify → design → plan → build → verify → ship) and pauses **only three times**, in chat:

1. **Spec review** — the goal, every requirement's acceptance lines (A1, A2…), the architecture decisions, the task list. *Approve, or say what to change.*
2. **Code review** — the diff, an A# → test traceability table, a clean drift check.
3. **Release go/no-go.**

That's your whole job. If the agent is missing information it asks (`NEED: …`) — it is forbidden from inventing requirements.

### What you have when it ships

```text
src/…                 code, every unit stamped @spec:REQ-xxx#hash
test/…                one test per acceptance line
specs/<feature>/      typed spec blocks — the single source of truth
docs/<feature>/       generated, stakeholder-ready:
  spec.md             requirements + acceptance criteria
  architecture.md     architecture, interfaces, security
  decisions/DEC-*.md  one ADR per decision
  verification.md     REQ → A# → test traceability
  release.md          runbook + go/no-go evidence
```

Multiple features can run concurrently — each keeps its own state and gates.

---

## Why bother? With vs. without

You ask an agent to implement signup.

**❌ Without** — the agent re-reads your PRD + architecture doc + rules file every turn (~25k tokens, mostly irrelevant), picks different context on every run, leaves no record of what it saw, and three weeks later nobody knows if the spec still matches the code.

**✅ With** — a deterministic compiler (plain code, no LLM) resolves exactly which spec blocks one task depends on and hands the agent **~370 tokens**, byte-identical on every run, hash-logged. Code is stamped with the spec's content hash, so the day someone changes the spec without the code, `npx specloom verify` turns CI red.

| | Without | With SpecLoom |
|---|---|---|
| Context per task | ~25k tokens, agent-assembled | ~370 tokens, compiled |
| Same task → same context? | no, varies per run | yes, byte-identical + hashed |
| "Is the spec still true?" | nobody knows | `verify` answers mechanically, in CI |
| Who does the bookkeeping | the LLM (your tokens) | a deterministic engine (free) |

The agent **cannot** skip your review: stage gates are enforced by the engine, not the prompt. A `draft` block can't be compiled into a build bundle, and `flow approve` only passes when the required approved artifacts and a clean drift check actually exist.

---

## Troubleshooting

- **`/specloom-ship` doesn't appear in Claude Code** — commands are read at session start; restart the session (or run `claude` fresh) after `init`.
- **`/specloom-ship` doesn't appear in Copilot** — enable **`Chat: Prompt Files`** (`"chat.promptFiles": true`) in VS Code settings, then reload. On older Copilot versions without prompt files, just say: *"Follow SPECLOOM_SHIP.md and ship this: …"* — the workflow is identical.
- **Any tool, zero setup** — every agent that can read a file can follow `SPECLOOM_SHIP.md`.
- **Upgrading from ≤ 0.4** — old versions overwrote existing `CLAUDE.md`/`AGENTS.md` on `adapt`. 0.5.0 appends between markers and never touches your content. (If you were bitten: `git checkout` the file, re-run `npx specloom init`.)

---

## Under the hood (what the agent runs so you don't have to)

A `.loom` file is markdown; only `:::`-fenced typed blocks are machine-read:

```text
::: id=REQ-010 type=requirement needs=[GOAL-001] tier=1 owner=pm status=approved
Password reset via a one-time email link.
Acceptance:
- A1: requesting a reset for a known email sends a link within 30s
- A2: the link is single-use and expires after 1 hour
:::
```

`needs=[…]` gives the compiler the dependency graph; `tier` controls what may be summarized or dropped under a token budget (**acceptance lines are never lost**); `status` gates the pipeline. The agent's loop per task:

```bash
specloom compile --task TASK-010 --persona engineer   # → minimal deterministic bundle
# implement ONLY from the bundle; stamp code with @spec:REQ-010#<hash>; 1 test per A#
specloom verify                                       # drift gate: STALE / ORPHAN / UNBOUND ⇒ exit 1
```

All commands (you'll rarely need them yourself):

| Command | What it does |
|---|---|
| `specloom init` | **the one setup command** — workspace + protocol files (append-safe) + ship command |
| `specloom flow start "<req>"` \| `--from req.md` | start a feature; `flow status/next/approve/reject` drive the stages |
| `specloom compile --task TASK-001 [--persona engineer] [--budget 8000]` | deterministic bundle → stdout |
| `specloom verify` | drift gate; exit 1 on findings — put it in CI |
| `specloom export [FEAT-001]` | render a feature's blocks → `docs/` (spec, ADRs, traceability, release) |
| `specloom hash REQ-001` · `specloom ls` | print an anchor · list all blocks |
| `specloom adapt [target\|all]` · `specloom command [target\|all]` | re-emit protocol files / ship command individually |

Programmatic API: `import { compile, verify, exportFeature, blockHash } from '@ruchit07/specloom'`.

---

## When to use it — and when not

**Use it** for POC/MVP and product work where the spec must stay honest as the code grows, where you're tired of re-feeding docs to agents, or where "does the code still match the spec?" needs a mechanical answer.

**Skip it** for throwaway prototypes (vibe-code those; spec the rewrite), or if you want a full agent runtime — SpecLoom is an engine + protocol that *pairs with* Claude Code / Cursor / Copilot / Windsurf, not a replacement for them.

**Smallest possible adoption:** anchor your existing requirements with `@spec:` comments and put `specloom verify` in CI. Drift detection alone pays the rent.

---

## How it compares

| | GitHub Spec Kit | BMAD-METHOD | **SpecLoom** |
|---|---|---|---|
| Spec form | prose docs | prose + templates | typed, ID'd, hashed blocks |
| Context assembly | agent reads files | agent reads files | deterministic compiler |
| Token posture | heavy | very heavy | budgeted, ~10–30× lighter |
| Drift detection | none | none | hash anchors + CI gate |
| Human's role | reads everything | reads everything | three review checkpoints, engine-enforced |
| Determinism | no | no | byte-identical bundles, hashed |

Deep design rationale: [ANALYSIS.md](./ANALYSIS.md).

**Design notes:** zero runtime dependencies (Node ≥ 18, plain ESM); 17 deterministic e2e tests in CI across Linux/Windows/macOS × Node 18/20/22; hashes stable across line endings (`autocrlf`-proof); token budgeting uses a deterministic `chars/4` estimate (set budgets ~15% under target); a bundle that can't fit **fails loudly** instead of silently truncating. SpecLoom's own specs are anchored and gate its CI — this repo dogfoods itself.

---

## Pairs with

- **[The Spec-First Workflow](https://ruchitsuthar.com/blog/developer-productivity/ai-driven-development-spec-first-workflow/)** — the method this evolves from.
- **[ai-spec](https://github.com/ruchit07/ai-spec)** — scaffold a single AI-feature spec before you write code.

## License

MIT
