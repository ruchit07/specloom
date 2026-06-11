# Changelog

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
