# specloom-ship — drive a requirement through the full SpecLoom pipeline

Run this whenever a new requirement needs to go from idea to shipped. SpecLoom's engine owns the
stage state and the gates; **you do the generative work, the human only reviews and approves.**

## First time in a repo
```bash
npx @ruchit07/specloom init          # scaffold specs/ (constitution, pipeline, personas)
npx @ruchit07/specloom adapt all     # protocol files so every tool knows the rules
npx @ruchit07/specloom command all   # this playbook, for every tool
rm specs/example-feature.loom        # the sample's approved-but-unanchored blocks would block the build gate
```

## Start a requirement
```bash
specloom flow start "<one paragraph describing the requirement>"
```

## The loop — repeat until shipped
1. `specloom flow status`  → current stage, persona(s), the exact block types to produce, and the gate.
2. `specloom flow next`    → the precise instruction for this stage. Follow it literally.
3. Adopt the named persona and produce ONLY the listed block types into `specs/<feature>/`.
   Every new block is `status=draft`. If anything is ambiguous, output `NEED: <question>` and STOP — never invent.
4. **Build stage only:** for each approved TASK, implement strictly from its bundle
   (`specloom compile --task TASK-xxx --persona engineer`), anchor every unit with `@spec:<ID>#hash`
   (`specloom hash ID`), write one test per acceptance line, then run `specloom verify` until clean.
5. Present the new/changed blocks (and the diff, for build) to the human. **STOP and ask for approval.**
   Do not advance the pipeline yourself.
6. On the human's explicit approval, run `specloom flow approve`. It runs the mechanical gate and
   advances on pass; if it refuses, fix what it names and retry. Then go back to step 1.

## Hard rules
- Never skip a stage. Drafts cannot be compiled into a build bundle — that is by design.
- Never set a block to `status=approved` or run `flow approve` on the human's behalf without explicit say-so.
- The human's only actions are: review each stage's output, mark blocks approved, and trigger `flow approve`.
