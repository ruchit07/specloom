#!/usr/bin/env node
// SpecLoom CLI. Flag parsing is hand-rolled (`--name value`).
// Errors print `[specloom] error: ...` and exit 2. `verify` exits 1 on findings.

import { loadWorkspace } from '../src/parser.js';
import { compile, blockHash } from '../src/compiler.js';
import { verify, formatFindings, formatGithub } from '../src/verify.js';
import { lint, formatLint } from '../src/lint.js';
import { listFlows, STAGES } from '../src/flow.js';
import { adapt } from '../src/adapters.js';
import { init } from '../src/init.js';
import { startFlow, flowStatus, flowRole, flowNext, flowApprove, flowReject } from '../src/flow.js';
import { execFileSync } from 'node:child_process';
import { emitCommands } from '../src/command.js';
import { exportFeature } from '../src/export.js';
import { paths } from '../src/paths.js';
import { migrate } from '../src/migrate.js';
import { digest } from '../src/digest.js';

// Default specs root for compile/verify/lint/hash/ls: the resolved workspace
// (`specloom/specs`, or a legacy `specs/` if one exists). `--root` overrides.
const SPECS = () => paths('.').specs;

// The CLI is designed to be piped (`compile | pbcopy`, `ls | head`). A consumer
// closing the pipe early must end us quietly, not crash with a stack trace.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (err) => {
    if (err.code === 'EPIPE') process.exit(0);
    throw err;
  });
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function fail(msg) {
  process.stderr.write(`[specloom] error: ${msg}\n`);
  process.exit(2);
}

// Who signed a gate off: explicit --by, else the local git user.name.
function approver(flags) {
  if (flags.by && flags.by !== true) return flags.by;
  try {
    return execFileSync('git', ['config', 'user.name'], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

const USAGE = `specloom <command>

  init                                                  scaffold specloom/ (specs + flow + docs)
  migrate                                               move a legacy specs/+docs/ workspace into specloom/
  adapt [claude|cursor|copilot|agents|windsurf|all]     emit protocol files
  compile --task TASK-001 [--persona engineer]
          [--budget 8000] [--root DIR]
          [--manifest-only]                             bundle -> stdout (or just hash+block ids); stats -> stderr
  digest  [FEAT-001] [--stage specify]                  compact checkpoint review of a band's blocks
  verify  [--root DIR] [--src .] [--format github]      drift gate; exit 1 on findings
  lint    [--root DIR] [--format github]                spec-quality gate; exit 1 on findings
  hash    REQ-001 [--root DIR]                          print @spec:REQ-001#<hash>
  ls      [--root DIR]                                  list all blocks
  command [claude|cursor|copilot|windsurf|generic|all]  emit the ship orchestration playbook
  export  [FEAT-001] [--out DIR] [--root .]             render a feature's blocks to markdown docs
  flow start "<requirement>" | --from req.md            begin a feature at stage 1 (discover)
  flow list                                             the board: every feature, stage, band, gate
  flow status [FEAT-001]                                show stage / band / persona / outputs / gate
  flow next   [FEAT-001] [--role po|architect|dev]      print the stage instruction (--role guards the band)
  flow approve [FEAT-001] [--src .] [--by NAME]         run the gate; advance on pass (exit 1 if blocked)
  flow reject  [FEAT-001] "<reason>" [--to STAGE]       keep the stage, or bounce back to STAGE

Team commands (async handoffs): /specloom-po → /specloom-arch → /specloom-dev   (/specloom-ship = solo, all bands)
`;

function main() {
  const [, , cmd, ...rest] = process.argv;
  const { flags, positional } = parseFlags(rest);

  try {
    switch (cmd) {
      case 'init': {
        const { created, skipped, adapted, commands } = init(positional[0] || '.');
        for (const f of created) process.stdout.write(`created ${f}\n`);
        for (const f of skipped) process.stdout.write(`skipped ${f} (exists)\n`);
        for (const f of adapted) process.stdout.write(`protocol ${f} (appended between specloom markers; your content untouched)\n`);
        for (const f of commands) process.stdout.write(`command ${f}\n`);
        process.stdout.write(
          `\nready. Hand your agent a requirement:\n` +
            `  /specloom-ship <requirement or path/to/requirements.md>\n` +
            `  (no command support in your tool? tell it: "follow SPECLOOM_SHIP.md: <requirement>")\n`,
        );
        break;
      }

      case 'adapt': {
        const target = positional[0] || 'all';
        const written = adapt(target, flags.root || '.');
        for (const f of written) process.stdout.write(`wrote ${f}\n`);
        break;
      }

      case 'compile': {
        if (!flags.task) fail('compile requires --task TASK-XXX');
        const { text, hash, manifest } = compile({
          root: flags.root || SPECS(),
          taskId: flags.task,
          persona: flags.persona || null,
          maxTokens: flags.budget ? Number(flags.budget) : undefined,
        });
        // --manifest-only: emit just the bundle header (hash + block ids), no
        // bodies — so an agent can check "do I already hold this bundle?" before
        // pulling the full text. The hash matches the full bundle's hash.
        if (flags['manifest-only']) {
          process.stdout.write(
            `<!-- specloom bundle hash=${hash} -->\n<!-- manifest ${JSON.stringify(manifest)} -->\n`,
          );
        } else {
          process.stdout.write(text);
        }
        process.stderr.write(
          `[specloom] hash=${hash} blocks=${manifest.blocks.length} ` +
            `est_tokens=${manifest.est_tokens}/${manifest.budget} ` +
            `degraded=${manifest.degraded}` +
            (manifest.dropped.length ? ` dropped=${manifest.dropped.join(',')}` : '') +
            '\n',
        );
        break;
      }

      case 'verify': {
        const { findings, ok } = verify({
          root: flags.root || SPECS(),
          src: flags.src || '.',
        });
        if (ok) {
          process.stderr.write('[specloom] verify clean\n');
          process.exit(0);
        }
        process.stdout.write((flags.format === 'github' ? formatGithub(findings) : formatFindings(findings)) + '\n');
        process.stderr.write(`[specloom] ${findings.length} finding(s)\n`);
        process.exit(1);
        break;
      }

      case 'lint': {
        const { findings, ok } = lint({ root: flags.root || SPECS() });
        if (ok) {
          process.stderr.write('[specloom] lint clean\n');
          process.exit(0);
        }
        process.stdout.write((flags.format === 'github' ? formatGithub(findings) : formatLint(findings)) + '\n');
        process.stderr.write(`[specloom] ${findings.length} lint finding(s)\n`);
        process.exit(1);
        break;
      }

      case 'hash': {
        const id = positional[0];
        if (!id) fail('hash requires a block id, e.g. `specloom hash REQ-001`');
        const index = loadWorkspace(flags.root || SPECS());
        const block = index.get(id);
        if (!block) fail(`no block ${id}`);
        process.stdout.write(`@spec:${id}#${blockHash(block)}\n`);
        break;
      }

      case 'ls': {
        const index = loadWorkspace(flags.root || SPECS());
        const rows = [...index.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
        for (const b of rows) {
          process.stdout.write(`${b.id}\t${b.type}\ttier${b.tier}\t${b.status}\t${b.file}\n`);
        }
        break;
      }

      case 'command': {
        const target = positional[0] || 'all';
        const written = emitCommands(target, flags.root || '.');
        for (const f of written) process.stdout.write(`wrote ${f}\n`);
        break;
      }

      case 'export': {
        const r = exportFeature(flags.root || '.', positional[0], { out: flags.out || null });
        if (r.written.length === 0) {
          process.stdout.write(`nothing to export for ${r.feature} (no blocks for ${r.slug})\n`);
          break;
        }
        for (const f of r.written) process.stdout.write(`wrote ${f}\n`);
        break;
      }

      case 'migrate': {
        const root = flags.root || '.';
        const { migrated, already } = migrate(root);
        if (already) {
          process.stdout.write('already consolidated — specloom/specs/ exists, nothing to do\n');
          break;
        }
        if (migrated.length === 0) {
          process.stdout.write('nothing to migrate (no legacy specs/, docs/, or .specloom/flow/ found)\n');
          break;
        }
        for (const m of migrated) process.stdout.write(`moved ${m}\n`);
        adapt('all', root); // refresh protocol wording for the new layout
        process.stdout.write('done. specloom/ is now your single artifact home.\n');
        break;
      }

      case 'digest': {
        const d = digest(flags.root || '.', positional[0], { stage: flags.stage && flags.stage !== true ? flags.stage : null });
        process.stdout.write(d.text);
        break;
      }

      case 'flow': {
        const sub = positional[0];
        const root = flags.root || '.';
        switch (sub) {
          case 'list': {
            const flows = listFlows(root);
            if (flows.length === 0) {
              process.stdout.write('no flows yet — run `specloom flow start "<requirement>"`\n');
              break;
            }
            // The team's sprint board: feature, stage, owning band, current gate.
            for (const s of flows) {
              if (s.stage === 'shipped') {
                process.stdout.write(`${s.feature}\tSHIPPED\t-\t-\t${s.slug}\n`);
                continue;
              }
              const def = STAGES.find((d) => d.id === s.stage);
              process.stdout.write(`${s.feature}\t${s.stage}\t${def.band}\t${def.gate}\t${s.slug}\n`);
            }
            break;
          }
          case 'start': {
            const desc = positional.slice(1).join(' ').trim();
            if (flags.from === true) fail('--from needs a file path');
            const state = startFlow(root, desc, { from: flags.from || null });
            process.stdout.write(
              `started ${state.feature} (${state.slug}) at stage "${state.stage}"\n` +
                `seeded ${flowStatus(root, state.feature).folder}intent.loom\n` +
                `next: specloom flow next ${state.feature}\n`,
            );
            break;
          }
          case 'status': {
            const s = flowStatus(root, positional[1]);
            if (s.shipped) {
              process.stdout.write(`${s.feature}: shipped\n`);
              break;
            }
            process.stdout.write(
              `${s.feature}  stage=${s.stage}  band=${s.band}\n` +
                `persona(s): ${s.personas.join(' + ')}\n` +
                `produce:    ${s.outputs.join(', ')} → ${s.folder}\n` +
                `gate:       ${s.gate}\n`,
            );
            break;
          }
          case 'next': {
            // With --role, refuse out-of-band work — the async team guard.
            if (flags.role && flags.role !== true) {
              const r = flowRole(root, positional[1], flags.role);
              if (!r.ok) {
                process.stderr.write(`[specloom] ${r.reason}\n`);
                process.exit(1);
              }
            }
            process.stdout.write(flowNext(root, positional[1]) + '\n');
            break;
          }
          case 'approve': {
            const r = flowApprove(root, positional[1], { src: flags.src || '.', by: approver(flags) });
            if (r.blocked) {
              process.stderr.write(`[specloom] gate blocked: ${r.reason}\n`);
              process.exit(1);
            }
            const who = r.by ? ` by ${r.by}` : '';
            if (r.shipped) process.stdout.write(`gate passed — ${r.from} approved${who}. Feature is now SHIPPED.\n`);
            else process.stdout.write(`gate passed — ${r.from} approved${who}. Now at stage "${r.stage}".\n`);
            break;
          }
          case 'reject': {
            const to = flags.to && flags.to !== true ? flags.to : null;
            const r = flowReject(root, positional[1], positional.slice(2).join(' '), { to });
            process.stdout.write(r.message + '\n');
            break;
          }
          default:
            fail(`flow needs a subcommand: list | start | status | next | approve | reject`);
        }
        break;
      }

      case undefined:
      case '--help':
      case '-h':
      case 'help':
        process.stdout.write(USAGE);
        break;

      default:
        fail(`unknown command "${cmd}"\n\n${USAGE}`);
    }
  } catch (err) {
    fail(err.message);
  }
}

main();
