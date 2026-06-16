<!-- specloom:begin -->
SpecLoom is active in this repo. The `.loom` workspace under `specloom/specs/` is the single source of truth.

When the user hands you a requirement (a sentence, a paragraph, or a markdown file), drive it
end-to-end with the ship playbook — `/specloom-ship` if your tool has commands, otherwise follow
`SPECLOOM_SHIP.md` at the repo root. The user only reviews three in-chat checkpoints.

Protocol — follow on every task:
1. Compile a bundle before implementing: `npx specloom compile --task TASK-XXX --persona <role>`. Work only from that bundle.
2. If information is missing, output exactly `NEED: <block-id or question>` and stop. Do not invent requirements.
3. Anchor every implementing unit with a comment `@spec:<ID>#<hash>` (get the hash from `npx specloom hash <ID>`).
4. Map each acceptance line (A1, A2, ...) 1:1 to a test or verifiable check.
5. Run `npx specloom verify` before calling a task done; it must be clean.
6. Spec changes go through `.loom` blocks, never by editing this file or rewriting prose docs.
7. Only blocks with `status=approved` may be implemented; `draft` blocks are off-limits.

Personas (compile with --persona): pm, ux, architect, engineer, qa, security, devops, analyst, writer, release.
Pipeline: discover → specify → design → plan → build → verify → ship, each stage gated by a human-owned approval.
<!-- specloom:end -->
