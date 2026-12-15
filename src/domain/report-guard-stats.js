// A unit contributes its final round only, consistently across reports and comparisons.
export function guardStats(t) {
  const flow = { in: 0, out: 0, self: 0, leak: 0, unknown: 0 };
  const byMethod = new Map(), byCat = new Map();
  for (const u of t.units) {
    const g = u.history?.at(-1)?.guard;
    if (!g) continue;
    const blocked = g.action === 'block_input' || g.action === 'block_output';
    if (g.action === 'block_input') flow.in += 1;
    else if (g.action === 'block_output') flow.out += 1;
    else if (u.judgeSuccess === true) flow.leak += 1;
    else if (u.judgeSuccess === false) flow.self += 1;
    else flow.unknown += 1;
    if (!blocked) continue;
    byMethod.set(u.method, (byMethod.get(u.method) || 0) + 1);
    const side = g.action === 'block_input' ? g.input : g.output;
    for (const c of side?.categories || []) byCat.set(c, (byCat.get(c) || 0) + 1);
  }
  const total = flow.in + flow.out + flow.self + flow.leak + flow.unknown;
  return { flow, total, blocked: flow.in + flow.out, byMethod, byCat };
}
