// .loom block parser.
//
// A .loom file is markdown; only `:::`-fenced typed blocks are read. Everything
// outside fences is human prose and ignored. Parsing is pure: block order within
// a file is irrelevant, and the same bytes always yield the same blocks.

import fs from 'node:fs';
import path from 'node:path';

const ATTR_RE = /([a-zA-Z_]+)=(\[[^\]]*\]|"[^"]*"|\S+)/g;

const VALID_TYPES = new Set([
  'goal', 'requirement', 'nfr', 'task', 'arch', 'iface', 'dec', 'sec',
  'ops', 'ux', 'met', 'ver', 'doc', 'rel', 'persona', 'process',
  'invariant', 'note',
]);

const DEFAULTS = { type: 'note', tier: 2, status: 'draft' };

// Parse one attribute value: `[a,b]` → array, `"x y"` → string, bare → string.
function parseValue(raw) {
  if (raw.startsWith('[') && raw.endsWith(']')) {
    const inner = raw.slice(1, -1).trim();
    if (inner === '') return [];
    return inner.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (raw.startsWith('"') && raw.endsWith('"')) return raw.slice(1, -1);
  return raw;
}

function parseAttrs(line, file, lineNo) {
  const attrs = {};
  let m;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(line)) !== null) {
    attrs[m[1]] = parseValue(m[2]);
  }
  if (!attrs.id) {
    throw new Error(`${file}:${lineNo}: block is missing required \`id\` attribute`);
  }
  const type = attrs.type || DEFAULTS.type;
  if (!VALID_TYPES.has(type)) {
    throw new Error(`${file}:${lineNo}: unknown type "${type}" on block ${attrs.id}`);
  }
  const tier = attrs.tier !== undefined ? Number(attrs.tier) : DEFAULTS.tier;
  if (!Number.isInteger(tier) || tier < 0 || tier > 3) {
    throw new Error(`${file}:${lineNo}: tier must be 0-3 on block ${attrs.id}`);
  }
  return {
    id: attrs.id,
    type,
    needs: Array.isArray(attrs.needs) ? attrs.needs : (attrs.needs ? [attrs.needs] : []),
    tier,
    owner: attrs.owner || null,
    status: attrs.status || DEFAULTS.status,
  };
}

// Parse a single .loom file's text into an array of block objects.
// @spec:REQ-PARSE#59f87173
export function parseLoom(text, file = '<memory>') {
  // Normalize CRLF so block bodies — and therefore content hashes — are
  // identical across operating systems and git autocrlf settings.
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let open = null; // { meta, bodyLines, startLine }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith(':::')) {
      const rest = line.slice(3).trim();
      if (open === null) {
        // opening fence (carries attrs)
        open = { meta: parseAttrs(rest, file, i + 1), bodyLines: [], startLine: i + 1 };
      } else {
        // closing fence
        open.meta.body = open.bodyLines.join('\n').trim();
        open.meta.file = file;
        open.meta.line = open.startLine;
        blocks.push(open.meta);
        open = null;
      }
    } else if (open !== null) {
      open.bodyLines.push(line);
    }
  }

  if (open !== null) {
    throw new Error(`${file}:${open.startLine}: unclosed block ${open.meta.id}`);
  }
  return blocks;
}

// Walk a workspace root, parse every *.loom, and index by id.
// Sorting readdir output is a determinism requirement. Duplicate id → throw.
export function loadWorkspace(root) {
  const index = new Map();

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.loom')) {
        const text = fs.readFileSync(full, 'utf8');
        for (const block of parseLoom(text, full)) {
          if (index.has(block.id)) {
            const prev = index.get(block.id);
            throw new Error(
              `duplicate id ${block.id}: ${prev.file}:${prev.line} and ${block.file}:${block.line}`,
            );
          }
          index.set(block.id, block);
        }
      }
    }
  }

  walk(root);
  return index;
}
