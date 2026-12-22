// The money flow: work out the parts, lay them out, then draw. Values are yearly dollars.
(function (root) {
  const pos = (v) => Math.max(0, v || 0);
  const COLOR = { cash: "var(--cash)", stock: "var(--stock)", save: "var(--save)", tax: "var(--tax)" };
  const SOURCES = ["salary", "bonus", "signOn", "short", "vest"];
  function graph(y, spending) {
    const cashOut = pos(y.cash), short = pos(-y.cash), spend = Math.min(pos(spending), cashOut);
    const stockTax = Math.min(y.sold, y.tax), refund = pos(y.sold - stockTax), rest = pos(refund - cashOut);
    return {
      sources: [["salary", "Salary", y.salary, "cash"], ["bonus", "Bonus", y.bonus, "cash"], ["signOn", "Sign-on cash", y.signOn, "cash"], ["short", "From savings", short, "cash"], ["vest", "Stock vesting", y.vested, "stock"]],
      ends: [["spend", "Spending", spend, "cash"], ["cash", spending > 0 ? "Cash left over" : "Take-home cash", cashOut - spend, "cash"],
        ["k401", "401(k)", y.k401, "save"], ["afterTax", "After-tax 401(k)", y.afterTax, "save"], ["hsa", "HSA", y.hsa, "save"],
        ["federal", "Federal income tax", y.federal, "tax"], ["state", "State income tax", y.state, "tax"], ["payroll", "Payroll taxes", y.payroll, "tax"], ["stock", "Stock you keep", y.stock, "stock"]],
      pay: y.salary + y.bonus + y.signOn + short + rest, rest, tax: y.tax, cashTax: y.tax - stockTax, stockTax, refund,
    };
  }
  function layout(g, o) {
    const nodes = [], links = [], at = {}, live = (r) => r[2] > 0.5, [x0, x1, x2, x3] = o.x;
    const add = (id, label, x, y, value, kind, end) => nodes.push((at[id] = { id, label, x, y, value, h: value * o.scale, kind, end, out: 0, in: 0 }));
    const link = (a, b, value) => {
      const s = at[a], t = at[b], h = value * o.scale;
      if (!s || !t || !(value > 0.5)) return;
      links.push({ a, b, value, h, flat: t.end ? o.flat || 0 : 0, kind: t.kind === "tax" || t.kind === "save" ? t.kind : s.kind, x1: s.x + o.bar, x2: t.x, y1: s.y + s.out, y2: t.y + t.in });
      s.out += h; t.in += h;
    };
    const ends = g.ends.filter(live), place = {};
    let y = o.top;
    ends.forEach((r, i) => {
      if (i && r[3] !== ends[i - 1][3]) y += o.group;
      const h = r[2] * o.scale, over = o.flat && h < 44; // On phones a thin ribbon's label sits above it, not beside it.
      const slot = over ? h + 40 : Math.max(h, o.slot - o.gap);
      place[r[0]] = { y: over ? y + 40 : y + (slot - h) / 2, h, slotY: y, slotH: slot, over };
      y += slot + o.gap;
    });
    let height = y, sy = o.top;
    for (const r of g.sources.filter((r) => live(r) && r[0] !== "vest")) { add(r[0], r[1], x0, sy, r[2], r[3]); sy += r[2] * o.scale + o.srcGap; }
    const vest = g.sources.at(-1), kept = place.stock;
    if (live(vest)) add("vest", vest[1], x0, Math.max(sy + (g.pay > 0.5 ? o.group : 0), (kept ? kept.y + kept.h : height) - vest[2] * o.scale), vest[2], "stock");
    if (g.pay > 0.5) add("pay", "Cash pay", x1, o.top, g.pay, "cash");
    const taxes = ends.filter((r) => r[3] === "tax").map((r) => place[r[0]]);
    // Room for the Taxes label above its bar.
    if (taxes.length) add("taxes", "Taxes", x2, Math.max(o.top, (taxes[0].y + taxes.at(-1).y + taxes.at(-1).h - g.tax * o.scale) / 2), g.tax, "tax");
    for (const r of ends) { add(r[0], r[1], x3, place[r[0]].y, r[2], r[3], true); Object.assign(at[r[0]], place[r[0]]); }
    for (const id of SOURCES) if (id !== "vest" && at[id]) link(id, "pay", at[id].value);
    link("vest", "pay", g.rest); // Only when savings use up all the cash.
    // Cash leaves in the order it lands, so ribbons don't cross. Shares sold beyond the tax due come back as cash.
    let back = g.refund - g.rest; const returned = {};
    for (const id of ["cash", "spend"]) if (at[id]) { returned[id] = Math.min(back, at[id].value); back -= returned[id]; }
    for (const id of ["spend", "cash"]) if (at[id]) link("pay", id, at[id].value - returned[id]);
    for (const id of ["k401", "afterTax", "hsa"]) if (at[id]) link("pay", id, at[id].value);
    link("pay", "taxes", g.cashTax); link("vest", "spend", returned.spend); link("vest", "cash", returned.cash); link("vest", "taxes", g.stockTax);
    for (const id of ["federal", "state", "payroll"]) if (at[id]) link("taxes", id, at[id].value);
    if (at.stock) link("vest", "stock", at.stock.value);
    for (const n of nodes) height = Math.max(height, n.y + n.h);
    return { nodes, links, height: height + 8, rest: g.rest };
  }
  function ribbon({ x1, x2, y1, y2, h, flat = 0 }) {
    const e = x2 - flat, d = (e - x1) / 2; // flat: a straight last stretch, which leaves room for the label.
    return `M${x1},${y1}C${x1 + d},${y1} ${e - d},${y2} ${e},${y2}H${x2}V${y2 + h}H${e}C${e - d},${y2 + h} ${x1 + d},${y1 + h} ${x1},${y1 + h}Z`;
  }
  // Everything before and after a part, so selecting it traces it from start to finish.
  function trace(s, id) {
    const on = new Set([id]), walk = (n, from, to) => s.links.forEach((l) => { if (l[from] === n && !on.has(l[to])) { on.add(l[to]); walk(l[to], from, to); } });
    walk(id, "b", "a"); walk(id, "a", "b"); return on;
  }
  // Rounds the parts so the amounts on screen always add up to the same total.
  function amounts(s, per) {
    const unit = per === 12 ? 10 : 100, out = {}, sum = (list) => list.reduce((t, n) => t + n.value, 0) / per / unit;
    const from = s.nodes.filter((n) => SOURCES.includes(n.id)), to = s.nodes.filter((n) => n.end), total = Math.round(sum(from));
    for (const list of [from, to]) {
      const parts = list.map((n) => ({ id: n.id, whole: Math.floor(n.value / per / unit), rest: (n.value / per / unit) % 1 }));
      let left = total - parts.reduce((t, p) => t + p.whole, 0);
      [...parts].sort((a, b) => b.rest - a.rest).forEach((p) => { if (left-- > 0) p.whole++; });
      parts.forEach((p) => (out[p.id] = p.whole * unit));
    }
    const plus = (...ids) => ids.reduce((t, id) => t + (out[id] || 0), 0);
    out.pay = plus("salary", "bonus", "signOn", "short") + Math.round((s.rest || 0) / per / unit) * unit; out.taxes = plus("federal", "state", "payroll"); out.total = total * unit;
    return out;
  }
  const api = { graph, layout, ribbon, trace, amounts, COLOR, SOURCES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Flow = api;
})(typeof window !== "undefined" ? window : globalThis);
