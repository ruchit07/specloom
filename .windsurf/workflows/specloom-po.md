# specloom-po — refine a requirement into an approved spec (PO band)

You drive the PO slice of SpecLoom: discover + specify. You hand off an APPROVED spec;
the Architect picks it up later (possibly sprints later). The engine owns stage state
and gates. Never ask the human to run a command; never advance without explicit approval.

## 1 · Start a new feature, or resume one already in the PO band
```bash
specloom flow start "<the requirement paragraph>"   # or, from a file:
specloom flow start --from requirements.md
```
To resume an existing one, confirm it is yours (exits 1 if it has moved on):
```bash
specloom flow next <FEAT> --role po
```

## 2 · Draft the spec into `specloom/specs/<slug>/`, every block `status=draft`
- discover — GOAL-*, MET-*                                  (analyst + pm)
- specify  — REQ-* with acceptance lines A1, A2, ... · UX-*  (pm + ux)
If anything is ambiguous, output `NEED: <question>` and STOP — never invent.

## ✋ CHECKPOINT — SPEC REVIEW
Present compactly in chat: the goal, every REQ with its acceptance lines, the UX notes.
(`specloom digest <FEAT>` prints exactly this — a tight, deterministic review payload.)
Ask the PO: **approve, or what should change?**
On approval: set those blocks `status=approved`, then run for discover and specify:
```bash
specloom flow approve <FEAT> --by "<approver>"
```
HANDOFF: the spec is approved and parked in the architect band. Tell the team:
"FEAT-xxx spec approved — hand to the Architect: `/specloom-arch FEAT-xxx`".

## Hard rules
- Stay in the PO band: discover + specify only. Do NOT draft design/plan/task blocks.
- Approve only immediately after explicit in-chat approval. If a gate blocks, fix exactly
  what it names and retry — never work around the engine.
