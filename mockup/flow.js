// The money flow: work out the parts, lay them out, then draw. Values are yearly dollars.
(function (root) {
  const pos = (v) => Math.max(0, v || 0);
  const COLOR = { cash: "var(--cash)", stock: "var(--stock)", save: "var(--save)", tax: "var(--tax)" };
  const SOURCES = ["salary", "bonus", "signOn", "short", "vest"];
  const ENDS = ["spend", "cash", "k401", "afterTax", "hsa", "federal", "state", "payroll", "stock"];
  // The parts money comes in from and ends up in, always in the same order.
  const ins = (s) => SOURCES.flatMap((id) => s.nodes.filter((n) => n.id === id)), outs = (s) => ENDS.flatMap((id) => [...s.nodes, ...(s.hidden || [])].filter((n) => n.id === id && n.end));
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
      links.push({ a, b, value, h, kind: t.kind === "tax" || t.kind === "save" ? t.kind : s.kind, x1: s.x + o.bar, x2: t.x, y1: s.y + s.out, y2: t.y + t.in });
      s.out += h; t.in += h;
    };
    const ends = g.ends.filter(live), place = {};
    let y = o.top;
    ends.forEach((r, i) => {
      if (i && r[3] !== ends[i - 1][3]) y += o.group;
      const h = r[2] * o.scale, slot = Math.max(h, o.slot - o.gap);
      place[r[0]] = { y: y + (slot - h) / 2, h, slotY: y, slotH: slot };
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
  function ribbon({ x1, x2, y1, y2, h }) {
    const d = (x2 - x1) / 2;
    return `M${x1},${y1}C${x1 + d},${y1} ${x2 - d},${y2} ${x2},${y2}V${y2 + h}C${x2 - d},${y2 + h} ${x1 + d},${y1 + h} ${x1},${y1 + h}Z`;
  }
  // Phones: the same money, top to bottom. Width is dollars. Pay on top, then buckets, then what's inside taxes and savings.
  const SHORT = { signOn: "Sign-on", short: "Savings", vest: "Stock", spend: "Spending", cash: "Take-home", afterTax: "After-tax", federal: "Federal", state: "State", payroll: "Payroll", stock: "Stock kept" };
  const BAR = 8, GAP = 4;
  // Phones have no room for seven digits in a column. The table still shows them in full.
  const brief = (v) => "$" + (v >= 999950 ? (v / 1e6).toFixed(2) + "M" : Math.round(v).toLocaleString("en-US"));
  function rows(g, per) {
    const part = ([id, label, value, kind]) => {
      const name = id === "cash" && g.ends[0][2] > 0.5 ? "Left over" : SHORT[id] || label, digits = brief(value / per);
      return { id, label, name, value, kind, min: Math.max(name.length * 6.8, digits.length * 7.4, 46) + 4 };
    };
    const top = g.sources.map(part).filter((p) => p.value > 0.5), ends = g.ends.map(part).filter((p) => p.value > 0.5), of = (kind) => ends.filter((p) => p.kind === kind);
    const save = of("save"), tax = of("tax"), many = save.length > 1;
    const middle = [...of("cash"), ...(many ? [part(["savings", "Savings", save.reduce((t, p) => t + p.value, 0), "save"])] : save), ...(tax.length ? [part(["taxes", "Taxes", g.tax, "tax"])] : []), ...of("stock")];
    // Two kinds of savings get their own endpoints. Three wouldn't fit beside the taxes, so they stay one bucket.
    return [top, middle, [...(save.length === 2 ? save : []), ...tax], save.length > 2 ? save.map((p) => ({ ...p, end: true })) : []];
  }
  // The largest scale at which every row fits, labels included.
  function fit(graphs, per, W) {
    const all = graphs.flatMap((g) => rows(g, per).slice(0, 3)), wide = (row, s) => row.reduce((t, p) => t + Math.max(p.value * s, p.min) + GAP, -GAP);
    let low = 0, high = W / Math.max(1, ...graphs.map((g) => Math.max(g.pay, g.sources.reduce((t, r) => t + r[2], 0))));
    for (let i = 0; i < 24; i++) { const s = (low + high) / 2; if (all.every((r) => wide(r, s) <= W)) low = s; else high = s; }
    return low;
  }
  function down(g, { W, per, scale, lift }) {
    const [top, middle, bottom, hidden] = rows(g, per), nodes = [], links = [], at = {};
    const cashIn = top.filter((p) => p.id !== "vest").length, joins = cashIn > 1 || (g.pay > 0.5 && g.rest > 0.5); // One source of cash needs no joining bar.
    const first = lift ? 60 : 44, Y = { top: first, pay: first + 72, middle: first + (joins ? 212 : 144), bottom: first + (joins ? 356 : 288) };
    const add = (p, x, y, slotX, slotW, end) => nodes.push((at[p.id] = { ...p, x, y, w: p.value * scale, h: BAR, slotX, slotW, end, out: 0, in: 0 }));
    const slots = (row) => row.map((p) => Math.max(p.value * scale, p.min));
    // Spread fills the whole width. Otherwise the row sits together around a centre.
    const lay = (row, y, ends, centre) => {
      const w = slots(row), used = w.reduce((t, n) => t + n, 0), gap = centre == null ? (row.length > 1 ? (W - used) / (row.length - 1) : 0) : GAP * 2 + used <= W ? Math.min(GAP * 2, (W - used) / Math.max(1, row.length - 1)) : GAP;
      const total = used + gap * (row.length - 1);
      let x = centre == null ? (row.length > 1 ? 0 : (W - used) / 2) : Math.max(0, Math.min(W - total, centre - total / 2));
      row.forEach((p, i) => { add(p, x + (w[i] - p.value * scale) / 2, y, x, w[i], ends(p)); x += w[i] + gap; });
    };
    lay(top, Y.top, () => false);
    const cash = top.filter((p) => p.id !== "vest").map((p) => at[p.id]);
    if (joins) {
      const w = g.pay * scale, x = Math.max(0, Math.min(W - w, cash[0]?.x ?? 0)); // Salary falls straight down, and the rest joins it.
      add({ id: "pay", label: "Cash pay", name: "", value: g.pay, kind: "cash" }, x, Y.pay, x, w, false);
    }
    lay(middle, Y.middle, (p) => p.id !== "taxes" && (p.id !== "savings" || hidden.length > 0));
    const from = ["savings", "taxes"].filter((id) => at[id] && !at[id].end).map((id) => at[id].x + at[id].w / 2);
    if (bottom.length) lay(bottom, Y.bottom, () => true, from.reduce((t, x) => t + x, 0) / from.length);
    const hub = joins ? "pay" : cash[0]?.id;
    const link = (a, b, value) => {
      const s = at[a], t = at[b]; if (!s || !t || !(value > 0.5)) return;
      const inner = a === "taxes" || a === "savings";
      links.push({ a, b, value, w: value * scale, kind: t.kind === "tax" || t.kind === "save" ? t.kind : s.kind, x1: s.x + s.out, x2: t.x + t.in, y1: s.y + BAR, y2: t.y, flat: inner ? 42 : 0 });
      s.out += value * scale; t.in += value * scale;
    };
    if (joins) for (const p of cash) link(p.id, "pay", p.value);
    link("vest", "pay", g.rest);
    let back = g.refund - g.rest; const returned = {};
    for (const id of ["cash", "spend"]) if (at[id]) { returned[id] = Math.min(back, at[id].value); back -= returned[id]; }
    for (const id of ["spend", "cash"]) if (at[id]) link(hub, id, at[id].value - returned[id]);
    for (const p of middle) if (p.kind === "save") link(hub, p.id, p.value);
    link(hub, "taxes", g.cashTax); link("vest", "spend", returned.spend); link("vest", "cash", returned.cash); link("vest", "taxes", g.stockTax);
    if (at.stock) link("vest", "stock", at.stock.value);
    for (const p of bottom) link(p.kind === "tax" ? "taxes" : "savings", p.id, p.value);
    return { nodes, links, height: (bottom.length ? Y.bottom : Y.middle) + 80, rest: g.rest, hidden };
  }
  function fall({ x1, x2, y1, y2, w, flat }) {
    const s = y1 + flat, d = (y2 - s) / 2; // flat: a straight first stretch, where the bucket's label sits.
    return `M${x1},${y1}V${s}C${x1},${s + d} ${x2},${y2 - d} ${x2},${y2}H${x2 + w}C${x2 + w},${y2 - d} ${x1 + w},${s + d} ${x1 + w},${s}V${y1}Z`;
  }
  // Everything before and after a part, so selecting it traces it from start to finish.
  function trace(s, id) {
    const on = new Set([id]), walk = (n, from, to) => s.links.forEach((l) => { if (l[from] === n && !on.has(l[to])) { on.add(l[to]); walk(l[to], from, to); } });
    walk(id, "b", "a"); walk(id, "a", "b"); return on;
  }
  // Rounds the parts so the amounts on screen always add up to the same total.
  function amounts(s, per) {
    const unit = per === 12 ? 10 : 100, out = {}, sum = (list) => list.reduce((t, n) => t + n.value, 0) / per / unit;
    const from = ins(s), to = outs(s), total = Math.round(sum(from));
    for (const list of [from, to]) {
      const parts = list.map((n) => ({ id: n.id, whole: Math.floor(n.value / per / unit), rest: (n.value / per / unit) % 1 }));
      let left = total - parts.reduce((t, p) => t + p.whole, 0);
      [...parts].sort((a, b) => b.rest - a.rest).forEach((p) => { if (left-- > 0) p.whole++; });
      parts.forEach((p) => (out[p.id] = p.whole * unit));
    }
    const plus = (...ids) => ids.reduce((t, id) => t + (out[id] || 0), 0);
    out.pay = plus("salary", "bonus", "signOn", "short") + Math.round((s.rest || 0) / per / unit) * unit; out.taxes = plus("federal", "state", "payroll"); out.savings = plus("k401", "afterTax", "hsa"); out.total = total * unit;
    return out;
  }
  const api = { graph, layout, ribbon, down, fall, fit, trace, amounts, ins, outs, brief, COLOR, SOURCES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Flow = api;
})(typeof window !== "undefined" ? window : globalThis);
