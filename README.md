# SpecLoom

> **Stop making your AI agent re-read your docs.** SpecLoom turns your specs into small, linked blocks and *compiles* exactly the context one task needs — a few hundred tokens instead of "load the whole docs folder." It also catches the moment your spec and your code drift apart.

**By [Ruchit Suthar](https://ruchitsuthar.com)** — Software Architect & Technical Leader.
📖 Background: [SpecLoom: Deterministic Context for Coding Agents](https://ruchitsuthar.com/blog/developer-productivity/specloom-deterministic-context-for-coding-agents/)

---

## The problem, in one picture

When you ask Claude Code / Cursor / Copilot to build a feature, the agent has to *find* and *read* your PRD, your architecture notes, and a big rules file — every single turn. That's slow, expensive, and **non-deterministic**: the same request pulls different context on different runs, so you get different results. Worse, nothing notices when the code changes and the spec quietly goes stale.

SpecLoom fixes the parts that don't need a brain. You write specs as small typed blocks with IDs. A plain, deterministic program (no LLM) figures out *which* blocks a given task depends on and hands the agent just those. And every piece of code you ship gets a tiny `@spec:` stamp, so a build check can tell you the day a spec no longer matches its code.

---

## With vs. without SpecLoom

You're asking an agent to implement the signup endpoint.

#### ❌ Without SpecLoom

```
You:    "Implement signup per our spec."
Agent:  reads docs/prd.md (8k tokens)
        reads docs/architecture.md (14k tokens)
        reads CLAUDE.md rules (3k tokens)
        ...guesses which parts matter → ~25k tokens of context, mostly irrelevant
Result: works, but: different context next run, no record of what it saw,
        and 3 weeks later nobody knows if the spec still matches the code.
```

#### ✅ With SpecLoom

```
You:    npx specloom compile --task TASK-001 --persona engineer | pbcopy
        (paste into the agent)
Bundle: CONSTITUTION + engineer contract + TASK-001 + REQ-001 (A1–A3) + NFR-001 + GOAL-001
        → ~370 tokens. Exactly the dependency closure of this one task. Nothing else.
Agent:  implements, stamps each unit with @spec:REQ-001#a1b2c3d4, writes one test per A#.
Later:  npx specloom verify  →  STALE REQ-001  (the spec changed; this code didn't)
        a real build failure, not an archaeology project.
```

| | Without | With SpecLoom |
|---|---|---|
| Context per task | ~25k tokens, agent-assembled | ~370 tokens, compiled |
| Same task, same context? | No — varies every run | Yes — byte-identical, hashed |
| "Is the spec still true?" | Nobody knows | `verify` answers it mechanically |
| Reproduce what the agent saw | Impossible | The bundle hash |

---

## Try it in 60 seconds

```bash
npx @ruchit07/specloom init            # scaffold specs/ with a worked example
npx @ruchit07/specloom adapt all       # teach Claude/Cursor/Copilot/Windsurf the protocol

# a sample feature already exists — compile its engineer bundle:
npx @ruchit07/specloom compile --task TASK-001 --persona engineer

# the drift gate (clean on a fresh workspace):
npx @ruchit07/specloom verify
```

`compile` prints the bundle to **stdout** and stats to **stderr**, so `| pbcopy`, `| your-agent`, or `> bundle.txt` all just work.

---

## A real example, end to end

**Goal:** *"Users can reset their password via an email link."* Here's the whole loop, with the developer only reviewing and approving.

**1. Write the spec as blocks** (in `specs/*.loom` — it's just markdown with `:::` fences):

```
::: id=REQ-010 type=requirement needs=[GOAL-001] tier=1 owner=pm status=approved
Password reset via a one-time email link.
Acceptance:
- A1: requesting a reset for a known email sends a link within 30s
- A2: the link is single-use and expires after 1 hour
- A3: an unknown email returns the same response (no account enumeration)
:::

::: id=TASK-010 type=task needs=[REQ-010] tier=1 owner=engineer status=approved
Implement the reset-request and reset-confirm endpoints for REQ-010 A1–A3.
:::
```

**2. Compile the task's bundle and hand it to your agent:**

```bash
npx specloom compile --task TASK-010 --persona engineer | pbcopy
# stderr: hash=9f3a… blocks=5 est_tokens=410/8000
```

The agent gets the engineer contract, the task, the requirement with its three acceptance lines, and nothing else.

**3. The agent implements — and stamps the code.** For each unit it writes a comment with the spec hash (`npx specloom hash REQ-010` prints it), and one test per acceptance line:

```js
// @spec:REQ-010#9f3a1c8e — single-use, 1h expiry (A2)
async function confirmReset(token) { ... }
```

**4. Verify before you call it done:**

```bash
npx specloom verify     # clean → ship it. STALE/ORPHAN/UNBOUND → fix first.
```

If someone later edits REQ-010 without touching the code, `verify` turns red on the next build. That's the whole point.

### Or: hand over the requirement and only answer three questions

The day-to-day mode for a busy architect. Write your requirement as a paragraph or a markdown file, invoke the `specloom-ship` command in your agent (Claude Code, Cursor, Copilot, Windsurf — `npx specloom command all` installs it into each), and the agent drives **all seven stages itself**. You never touch a terminal; you answer exactly **three in-chat checkpoints**:

1. **Spec review** — the goal, every requirement's acceptance lines, the decisions, the task list. Approve or ask for changes.
2. **Code review** — the diff, the A# → test traceability table, the clean `verify` output.
3. **Release go/no-go.**

```text
/specloom-ship requirements.md        ← the only thing you type
```

The agent may run `flow approve` only *after* your explicit in-chat approval at a checkpoint — and the gate is still mechanical, so even a misbehaving agent can't skip a stage (drafts can't compile into build bundles; the build gate runs drift detection). When it ships, the repo contains the full paper trail:

```text
specs/<feature>/      typed blocks — the source of truth
docs/<feature>/       generated by `specloom export`:
  spec.md             goals, requirements + acceptance, UX, NFRs
  architecture.md     architecture, interfaces, security
  decisions/DEC-*.md  one ADR per decision
  verification.md     REQ → A# → test traceability
  release.md          ops runbook, docs, go/no-go evidence
```

Multiple features run concurrently — each has its own state file and gates.

---

## When should you reach for this?

**Use it when:**
- You're building a **POC or MVP** with an agent and want the spec to stay honest as the code grows.
- You're burning tokens (and patience) re-feeding the same docs to your agent every turn.
- You've been bitten before by a spec that no longer matched the code and nobody noticed.

**Skip it when:**
- **You're vibe-coding a throwaway prototype.** Typed blocks are overhead when nothing ships. Spec the rewrite, not the sketch.
- **You want a full agent framework.** SpecLoom is an engine + protocol; it *pairs with* Claude Code / Cursor / Copilot / Windsurf, it doesn't replace them.
- **Nobody will maintain the `needs=[...]` links.** Wrong dependency edges → wrong bundles. `verify` catches some of that, not all.

> **The smallest way in:** even if you adopt nothing else, anchor your existing requirements with `@spec:` comments and put `specloom verify` in CI. That alone answers "is this spec still true?" for your whole team — without anyone learning the rest.

---

## The `.loom` block

A `.loom` file is plain markdown. The compiler only reads the `:::`-fenced blocks; everything else is human prose it ignores.

```
::: id=REQ-001 type=requirement needs=[GOAL-001,NFR-001] tier=1 owner=pm status=approved
Email+password signup with a verification link.
Acceptance:
- A1: a valid email + 8+ char password creates an unverified account
- A2: a verification email arrives within 30s; the link is valid 24h and single-use
:::
```

- **`needs=[...]`** — the dependency links. The compiler ships only a task's closure, so bundles stay tiny.
- **`tier`** — budget priority. `0` invariants and `1` task-core are never dropped; `2` can be summarized and `3` can be dropped under budget pressure. **Acceptance lines are never lost.**
- **`status`** — only `approved` blocks may be implemented; a `draft` block can't be compiled into a build bundle, so nothing skips ahead.

---

## The seven-stage pipeline

Ten compact persona contracts (~90 tokens each — the whole team under 1,000 tokens) map onto seven stages. Each stage is gated by a **human-owned** approval, and the engine — not the model — enforces it.

| Stage | Persona(s) | Produces | Gate (engine-checked) |
|---|---|---|---|
| discover | analyst + pm | `GOAL`, `MET` | approved problem framing |
| specify | pm + ux | `REQ` (A#), `UX` | architect review |
| design | architect + security | `ARCH/IFACE/DEC/SEC/NFR` | security sign-off |
| plan | engineer | `TASK` (≤1 day) | QA testability |
| build | engineer | code + tests + `@spec` anchors | `verify` clean |
| verify | qa + security | `VER` | zero STALE/UNBOUND |
| ship | devops + writer + release | `OPS/DOC/REL` | release go/no-go |

`PM · UX · Architect · Engineer · QA · Security · DevOps/SRE · Analyst · Tech Writer · Release`

Multiple features can run at once; each has its own state file and gate ledger under `.specloom/flow/`.

> **Solo / POC tip:** the full seven stages are for shipping a real feature with discipline. If you just want the token savings and the drift gate, you can stay in the day-to-day loop — write a block, `compile`, `verify` — and never touch `flow` at all.

---

## Commands

| Command | What it does |
|---|---|
| `specloom init` | scaffold `specs/` (never overwrites existing files) |
| `specloom adapt [claude\|cursor\|copilot\|agents\|windsurf\|all]` | emit per-tool protocol files (~250 tokens each) |
| `specloom compile --task TASK-001 [--persona engineer] [--budget 8000]` | bundle → stdout, stats → stderr |
| `specloom verify [--root specs] [--src .]` | drift gate; exit 1 on findings |
| `specloom hash REQ-001` | print the `@spec:REQ-001#<hash>` anchor to paste into code |
| `specloom ls` | list all blocks (id / type / tier / status / file) |
| `specloom command [claude\|cursor\|copilot\|windsurf\|generic\|all]` | emit the `specloom-ship` orchestration playbook |
| `specloom export [FEAT-001] [--out docs]` | render a feature's blocks to markdown docs (spec, ADRs, traceability, release) |
| `specloom flow start "<requirement>"` \| `--from req.md` | begin a feature at stage 1 (discover) |
| `specloom flow status \| next \| approve \| reject [FEAT-001]` | drive the pipeline; `approve` runs the gate and advances |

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

## How it compares

| | GitHub Spec Kit | BMAD-METHOD | **SpecLoom** |
|---|---|---|---|
| Spec form | prose docs | prose docs + templates | typed, ID'd, hashed blocks |
| Context assembly | agent reads files | agent reads files | deterministic compiler |
| Token posture | heavy | very heavy | budgeted, ~10–30× lighter |
| Drift detection | none | none | hash anchors + CI gate |
| Personas | none | large always-loaded prompts | ~90-token contracts + enforced gates |
| Multi-tool | scripts per tool | partial | adapter emitter (5 targets) |
| Determinism | no | no | byte-identical bundles, hashed |

The deep dive on *why* each of these is the way it is lives in **[ANALYSIS.md](./ANALYSIS.md)**.

---

## Good to know

- **Zero runtime dependencies.** Node ≥ 18, ESM, plain JS. The whole test suite is `node test/run.js` — deterministic e2e checks, run in CI across Linux/Windows/macOS × Node 18/20/22.
- **Cross-platform hashing.** Line endings are normalized at parse time, so block hashes match across operating systems and `git autocrlf` settings — a Windows checkout never produces false STALE findings.
- **Estimation, not tokenization.** `chars/4` is a deterministic, model-agnostic proxy — set budgets ~15% under your real target.
- **Loud failure over silent truncation.** If a bundle can't fit even after degradation, compilation *throws*. The fix is splitting the task — which is the right fix anyway.

---

## Pairs with

- **[The Spec-First Workflow](https://ruchitsuthar.com/blog/developer-productivity/ai-driven-development-spec-first-workflow/)** — the method this evolves from.
- **[ai-spec](https://github.com/ruchit07/ai-spec)** — scaffold a single AI-feature spec before you write code.

## License

MIT
</content>
</invoke>
