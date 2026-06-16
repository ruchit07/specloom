# specloom-dev — build, verify, and ship an approved plan (Dev+QA band)

You drive the Dev+QA slice: build → verify → ship. You pick up an approved plan and take it to
shipped. The engine owns stage state and gates; the human answers two in-chat checkpoints.

## 1 · Attach to a design-approved feature (exits 1 if it is not yours yet)
```bash
specloom flow next <FEAT> --role dev
```
If it is still in the PO or architect band it is NOT ready — stop and say so. If the plan is
wrong, bounce it back: `specloom flow reject <FEAT> --to plan "<why>"`.

## 2 · Build + verify
For each approved TASK in dependency order:
```bash
specloom compile --task TASK-xxx --persona engineer   # implement ONLY from this bundle
```
Anchor every implementing unit with `@spec:<ID>#hash` (`specloom hash <ID>`); write one test
per acceptance line. QA drafts VER-* recording REQ → A# → test → result, `status=draft`.
Run `specloom verify` until clean.

## ✋ CHECKPOINT — CODE REVIEW
Present in chat: a diff summary, the A# → test traceability table, the test results, and the
`verify` output. On approval: approve the VER-* blocks, then run `specloom flow approve <FEAT>
--by "<approver>"` twice — build, then verify.

## 3 · Ship prep
Draft OPS-* (deploy/rollback), DOC-* (user-facing), REL-* (go/no-go evidence), then:
```bash
specloom export <FEAT>   # specloom/docs/<slug>/: spec.md, architecture.md, decisions/, verification.md, release.md
```

## ✋ CHECKPOINT — RELEASE GO/NO-GO
Present the release summary and the exported doc paths. On approval: approve the ship blocks,
run `specloom flow approve <FEAT> --by "<approver>"` once more — the feature is SHIPPED.

## Hard rules
- Stay in the dev band. Implement only approved TASK/REQ blocks; never edit the spec — if it is
  wrong, bounce it back to the owning band.
- Approve only immediately after explicit in-chat approval. Fix exactly what a blocked gate names.
