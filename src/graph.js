// Deterministic dependency closure.
//
// Given a set of root block ids, resolve the transitive closure over `needs`
// edges in a total, reproducible order: post-order DFS (dependencies emitted
// before dependents), visiting each block's deps sorted by (tier asc, id lex).
// Cycles and missing deps throw with the full requiring chain.

function sortDeps(ids, index) {
  return [...ids].sort((a, b) => {
    const ba = index.get(a);
    const bb = index.get(b);
    const ta = ba ? ba.tier : 99;
    const tb = bb ? bb.tier : 99;
    if (ta !== tb) return ta - tb;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

// Resolve the closure for a list of root ids. Returns blocks in emit order
// (deps first), union'd across roots preserving first-seen order.
export function resolveClosure(rootIds, index) {
  const emitted = [];
  const seen = new Set();
  const onStack = new Set();
  const stack = []; // requiring chain, for error messages

  function visit(id) {
    const block = index.get(id);
    if (!block) {
      const chain = [...stack, id].join(' -> ');
      throw new Error(`missing dependency ${id} (required by ${chain})`);
    }
    if (onStack.has(id)) {
      const cycle = [...stack.slice(stack.indexOf(id)), id].join(' -> ');
      throw new Error(`dependency cycle: ${cycle}`);
    }
    if (seen.has(id)) return;

    onStack.add(id);
    stack.push(id);
    for (const dep of sortDeps(block.needs, index)) {
      visit(dep);
    }
    stack.pop();
    onStack.delete(id);

    seen.add(id);
    emitted.push(block);
  }

  for (const rootId of rootIds) {
    visit(rootId);
  }
  return emitted;
}
