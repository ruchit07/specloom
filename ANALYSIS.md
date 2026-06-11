# SpecLoom — Analysis

**A spec-driven development (SDD) framework for agent-driven SDLC, designed for token efficiency and deterministic context.**

This is the design rationale behind SpecLoom. The core engine described here was prototyped and tested end-to-end (deterministic compile, budget enforcement, drift detection, multi-tool adapters); measured numbers below come from that prototype and are reproduced by `node test/run.js`.

---

## 1. The landscape and why a new framework

Two frameworks dominate the SDD space today, and both teach us something:

**GitHub Spec Kit** popularized the `constitution → specify → plan → tasks → implement` flow. Its strength is a clean staged pipeline; its weakness is that artifacts are free-form markdown prose. Agents must *read and interpret* whole documents on every step, there is no machine-checkable link between a spec sentence and the code that implements it, and nothing stops the spec and the code from silently diverging after sprint two.

**BMAD-METHOD** popularized rich agent personas (Analyst, PM, Architect, Dev, QA, Scrum Master...) that simulate a real product team. Its strength is role discipline; its weakness is cost and drift: personas are large always-loaded prompts, every agent invocation re-ships large documents into context, and role behavior is "flavor text" the model may or may not honor — there is no engine enforcing the gates.

Both share a deeper structural flaw: **the LLM is used as the runtime for everything**, including work that needs no intelligence at all — deciding which files to read, assembling context, checking whether a stage is complete, tracking what depends on what. That is the single largest source of both token waste and non-determinism.

## 2. The eight challenges (and how SpecLoom solves each)

### C1. Token bloat — context is re-shipped wholesale
In prose-based SDD, implementing one task means loading the PRD, the architecture doc, and the persona prompt — routinely 20–60k tokens per agent call, mostly irrelevant to the task at hand. Rules files (`CLAUDE.md`, `.cursor/rules`) get stuffed with project knowledge and are then re-read on *every single request*.

**Solution — compile, don't read.** Specs are written as small typed blocks with IDs and explicit `needs=[...]` dependencies. A deterministic compiler resolves the transitive closure for one task and emits a minimal bundle. Measured result: a complete engineer bundle for a real task (constitution + persona contract + task + requirement + NFR + goal) compiles to **~370 estimated tokens** — versus tens of thousands for "read the docs folder." Rules files emitted for each tool contain *only the protocol* (~250 tokens), never project knowledge, because rules are the one thing paid for on every request.

### C2. Non-deterministic context assembly
When the agent "decides what to read," the same task yields different context on different runs — so output quality is unreproducible and debugging is folklore.

**Solution — the Deterministic Context Compiler (DCC).** Same workspace + same task ID + same budget ⇒ byte-identical bundle, with a SHA-256 content hash in the header. File walking is sorted, graph traversal order is total (tier, then lexicographic ID), and budgeting is a pure function. The bundle hash goes into commit messages and CI logs, so any output can be traced to the exact context that produced it. Verified in tests: two compiles of the same task are byte-identical.

### C3. Spec/code drift
Specs rot the moment code evolves. No mainstream SDD framework can answer "is this spec still true?" mechanically.

**Solution — hash anchors + a verify gate.** Implemented code carries comments like `@spec:REQ-001#a1b2c3d4`, where the hash is the spec block's content hash at implementation time. `specloom verify` (a CI gate, exit 1 on findings) reports three drift states: **STALE** (spec changed after code was written), **ORPHAN** (anchor points to a deleted block), **UNBOUND** (approved requirement with zero implementing anchors). Drift becomes a build failure, not an archaeology project.

### C4. Tool lock-in
Frameworks target one tool; teams use several (Claude Code, Cursor, Copilot, Windsurf).

**Solution — one source of truth, compiled adapters.** The `.loom` workspace is the single source; `specloom adapt all` emits native, tiny protocol files: `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/specloom.mdc`, `.github/copilot-instructions.md`, `.windsurf/rules/specloom.md`. Every tool learns the same protocol: compile a bundle, work only from it, anchor your code, run verify.

### C5. Role theater — personas as vibes, not contracts
A 2,000-token persona biography doesn't change model behavior much; it changes the bill.

**Solution — personas as compact contracts with gates.** Each persona is a ~90-token block: ROLE / DO / DON'T / OUT (output schema) / GATE (rejection criteria). The pipeline engine — not the model — enforces stage transitions: a block with `status=draft` cannot be compiled into an implementation bundle; only `status=approved`. The persona's GATE line tells the agent what to reject; the engine makes skipping the gate impossible.

### C6. No verification loop
"Spec → code" without machine-checkable acceptance is just longer prompting.

**Solution — acceptance as first-class atoms.** Every requirement carries numbered acceptance lines (`A1`, `A2`, ...). The protocol requires a 1:1 mapping from acceptance line to test, and QA's output is a traceability table (REQ → A# → test → result). The budgeter is acceptance-aware: when degrading a block to fit budget, acceptance lines are preserved verbatim while prose is summarized.

### C7. Context-window ceilings on large projects
A serious product's spec corpus won't fit in any window — and shouldn't need to.

**Solution — closure, tiers, and loud failure.** Bundles contain only the dependency closure of one task. Blocks carry a tier: 0 = invariants (never dropped), 1 = task-core (never dropped), 2 = supporting (summarizable), 3 = background (droppable). If a bundle still exceeds budget after degradation, the compiler **fails with an error instead of silently truncating** — silent truncation is the root cause of confident hallucination. The fix is splitting the task, which is the correct fix anyway.

### C8. Ambiguity about the human's role
Full automation either stalls on questions or, worse, guesses.

**Solution — the NEED protocol + human-owned gates.** Agents are instructed (in every bundle's operating rules): if information is missing, output exactly `NEED: <block-id or question>` and stop. Inventing requirements is a protocol violation. Stage-gate approvals (PM approval, security sign-off, release go/no-go) are explicitly human or human-delegated decisions recorded as status changes on blocks — an auditable, append-only trail alongside the DEC-* decision ledger.

## 3. The "pseudo engine" principle

The framework's central design rule: **anything that doesn't require intelligence runs as deterministic code at zero token cost.** Parsing, dependency resolution, ordering, budgeting, gate enforcement, drift checking, adapter emission, traceability — all engine. The LLM is invoked only for genuinely generative steps: writing specs, designing, coding, reviewing. This is the inverse of BMAD/Spec Kit, where the model orchestrates itself. It is also why determinism is achievable at all: you cannot make a model deterministic, but you can make everything *around* it deterministic.

## 4. The default persona team

Ten personas mirror the minimal team that ships large-scale software, mapped onto a seven-stage pipeline with gate artifacts:

| Stage | Personas | Output blocks | Gate |
|---|---|---|---|
| 1. discover | analyst + pm | GOAL-*, MET-* | PM approves problem framing |
| 2. specify | pm + ux | REQ-* (with A#), UX-* | Architect review |
| 3. design | architect + security | ARCH-*, IFACE-*, DEC-*, SEC-*, NFR-* | Security sign-off |
| 4. plan | engineer lead | TASK-* (≤1 day each) | QA testability check |
| 5. build | engineer | code + tests + @spec anchors | `specloom verify` clean |
| 6. verify | qa + security | VER-* evidence per A# | zero STALE/UNBOUND |
| 7. ship | devops + release + writer | OPS-*, REL-*, DOC-* | Release go/no-go |

The roster: **PM, UX, Architect, Engineer, QA, Security, DevOps/SRE, Analyst, Tech Writer, Release Manager.** Each is a compact contract (§C5), not a biography. The full set of ten persona contracts costs **under 1,000 tokens combined** — less than one BMAD persona.

### 4.1 Orchestration: the state machine and the cross-agent command

The pipeline above is also a deterministic state machine in the engine (`specloom flow`). It owns *which stage a feature is on*, runs each stage's **mechanical gate**, and advances only on explicit human approval — the model never decides when to move forward. Spec-stage gates require approved blocks of the expected types; the build and verify gates run drift detection. Because a `draft` block cannot be compiled into a build bundle, no stage can be skipped.

The orchestration itself is portable. `specloom command` emits one playbook — *compile, generate only this stage's blocks, present, stop for approval, then `flow approve`* — into each tool's native command location (Claude Code, Cursor, Copilot, Windsurf) plus a universal `SPECLOOM_SHIP.md`. The result is the goal of agent-driven SDLC stated plainly: the developer does no manual work other than review and approval, and the engine — not the prompt — guarantees the discipline. This is the orchestration layer the roadmap's MCP server (§13 of the implementation plan) was anticipating; the CLI form lands first because it works in every tool today.

## 5. Token economics, concretely

Where the savings come from, in priority order:

1. **Closure not corpus.** Per-task bundles ship 5–15 blocks instead of whole documents. Typical bundle: 400–3,000 tokens against a corpus of any size.
2. **Rules files carry rules only.** The always-loaded protocol file is ~250 tokens. Project knowledge never lives there.
3. **Reference, don't repeat.** Blocks cite each other by ID (`needs=[REQ-001]`); shared definitions exist once. The compiler inlines exactly once per bundle.
4. **Tiered degradation with protected core.** Budget pressure removes background first, summarizes support second, and never touches invariants or acceptance criteria.
5. **Persona contracts at ~90 tokens** instead of multi-thousand-token role prompts.
6. **NEED-and-stop** replaces speculative generation — the most expensive tokens are the wrong ones.

Order-of-magnitude effect: a task that costs ~30k input tokens per agent turn under document-reading SDD costs ~1–3k under compiled bundles, a **10–30× reduction**, with *higher* fidelity because the context is exactly the dependency closure and nothing else.

## 6. Honest limitations and mitigations

**Authoring friction.** Typed blocks are more effort than prose. Mitigation: a PM-persona bundle exists precisely to convert prose into blocks; the format is still just markdown with fences.
**Estimation, not tokenization.** `chars/4` is a proxy, not a tokenizer. It is deterministic and model-agnostic; budgets should be set ~15% under the real target. A pluggable tokenizer is a roadmap item, deliberately not a core dependency (zero-dep core is a feature).
**Graph discipline.** Wrong `needs=[]` edges yield wrong bundles. Mitigation: `verify` flags unbound blocks, the architect gate reviews traceability, and cycles fail compilation loudly.
**Hash anchors add comment noise.** One short comment per implementing unit is the cost of mechanical traceability; teams that have lived through spec rot consider this cheap.

## 7. Positioning summary

| | Spec Kit | BMAD | **SpecLoom** |
|---|---|---|---|
| Spec form | prose docs | prose docs + templates | typed, ID'd, hashed blocks |
| Context assembly | agent reads files | agent reads files | deterministic compiler |
| Token posture | heavy | very heavy | budgeted, ~10–30× lighter |
| Drift detection | none | none | hash anchors + CI gate |
| Personas | none | large prompts | ~90-token contracts + engine-enforced gates |
| Multi-tool | scripts per tool | partial | adapter emitter (5 targets) |
| Determinism | no | no | byte-identical bundles, hashed |
