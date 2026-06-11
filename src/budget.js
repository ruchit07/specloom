// Token estimator + tiered budgeter.
//
// Estimation is deterministic and model-agnostic: ceil(chars/4). It is a proxy,
// not a tokenizer — set budgets ~15% under the real target. Degradation is
// acceptance-aware: acceptance lines are never lost, and tier 0-1 is never
// touched. If a bundle still exceeds budget after degradation, we throw rather
// than silently truncate (silent truncation is the root of confident hallucination).

export function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

const ACCEPTANCE_RE = /^[-*]\s*A\d+:|^Acceptance/i;

// Summarize a tier-2 block body: keep the first paragraph and every acceptance
// line verbatim, drop the rest, and mark it `(summarized)`.
function summarizeBody(body) {
  const lines = body.split('\n');
  const kept = [];
  let firstParaDone = false;
  for (const line of lines) {
    const isAcceptance = ACCEPTANCE_RE.test(line.trim());
    if (isAcceptance) {
      kept.push(line);
      continue;
    }
    if (!firstParaDone) {
      if (line.trim() === '') {
        firstParaDone = true;
        continue;
      }
      kept.push(line);
    }
  }
  return kept.join('\n').trim() + '\n(summarized)';
}

// `render(block)` turns one block into its rendered text; the budgeter uses it
// to measure and to mutate bodies in place when summarizing.
//
// Returns { blocks, dropped, degraded, estTokens }. `blocks` is the final list
// (with summarized bodies applied); `dropped` is the ids removed.
// @spec:REQ-BUDGET#7ef5b627
export function applyBudget(blocks, maxTokens, render) {
  const total = (bs) => bs.reduce((sum, b) => sum + estimateTokens(render(b)), 0);

  let working = blocks.map((b) => ({ ...b }));
  const dropped = [];
  let degraded = false;

  if (total(working) <= maxTokens) {
    return { blocks: working, dropped, degraded, estTokens: total(working) };
  }

  // (a) drop tier-3 blocks, last-resolved first.
  for (let i = working.length - 1; i >= 0; i--) {
    if (total(working) <= maxTokens) break;
    if (working[i].tier === 3) {
      dropped.push(working[i].id);
      working.splice(i, 1);
      degraded = true;
    }
  }

  // (b) summarize tier-2 blocks, last-resolved first.
  for (let i = working.length - 1; i >= 0; i--) {
    if (total(working) <= maxTokens) break;
    if (working[i].tier === 2) {
      working[i].body = summarizeBody(working[i].body);
      working[i].summarized = true;
      degraded = true;
    }
  }

  // (c) still over budget → refuse to truncate tier 0-1.
  const final = total(working);
  if (final > maxTokens) {
    throw new Error(
      `SpecLoom refuses to silently truncate tier 0-1 context: ` +
        `bundle is ${final} est. tokens against a budget of ${maxTokens}. ` +
        `Split the task into smaller TASK-* blocks.`,
    );
  }

  return { blocks: working, dropped, degraded, estTokens: final };
}
