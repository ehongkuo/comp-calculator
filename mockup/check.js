// node mockup/check.js   Checks the estimate by hand-worked examples, then that every flow adds up.
const assert = require("assert"), E = require("./estimate"), F = require("./flow");
const near = (a, b, what) => assert(Math.abs(a - b) < 1, `${what}: ${a} should be ${b}`);

// By hand, Texas, single, $100,000 salary, 2026: taxable 100,000 - 16,100 = 83,900.
// 10% of 12,400 + 12% of 38,000 + 22% of 33,500 = 1,240 + 4,560 + 7,370 = 13,170. Payroll 7.65% = 7,650.
let t = E.taxes(100000, { filing: "single", state: "TX", stateRate: 0, pretax: 0, hsa: 0 });
near(t.federal, 13170, "Texas federal"); near(t.payroll, 7650, "Texas payroll"); near(t.state, 0, "Texas state");
// By hand, California, single, $60,000: standard deduction 5,706 x 1.03 = 5,877.18, taxable 54,122.82.
// Brackets x 1.03: 11,411.37 at 1%, 15,640.55 at 2%, 15,643.64 at 4%, 11,427.26 at 6% = 1,738.30, less the 157.59 credit = 1,580.71.
t = E.taxes(60000, { filing: "single", state: "CA", stateRate: 0, pretax: 0, hsa: 0 });
near(t.state, 1580.71, "California state"); near(t.payroll, 60000 * 0.0895, "California payroll");

let flows = 0, thin = 1;
for (const salary of [0, 60000, 180000, 900000]) for (const stock of [0, 200000, 2000000]) for (const k401 of [0, 0.1, 1]) for (const extra of [0, 1])
for (const spend of [0, 48000]) for (const change of [-0.8, 0, 1]) for (const vest of ["even", "later", "front"]) for (const state of ["CA", "TX", "NY"]) for (const filing of ["single", "married"]) for (const per of [1, 12])
  E.years({ salary, bonus: salary * 0.1, stock, vest, state, stateRate: 0.05, filing, k401, signOn: extra ? [15000, 15000] : [], afterTax: extra * 20000, hsa: extra * 4000 }, change).forEach((y, i) => {
    if (!y.gross) return;
    flows++;
    const s = F.layout(F.graph(y, spend), { x: [0, 200, 400, 700], top: 52, gap: 8, slot: 52, group: 20, srcGap: 52, bar: 12, scale: 300 / y.gross }), a = F.amounts(s, per);
    const where = JSON.stringify({ salary, stock, k401, extra, spend, change, vest, state, filing, per, year: i + 1 }), sum = (list) => list.reduce((n, x) => n + x, 0);
    for (const n of s.nodes) for (const [side, end] of [["b", !F.SOURCES.includes(n.id)], ["a", !n.end]])
      if (end) assert(Math.abs(sum(s.links.filter((l) => l[side] === n.id).map((l) => l.value)) - n.value) < 4, `${n.id} doesn't balance ${where}`);
    // The phone's top-to-bottom version of the same year.
    const g = F.graph(y, spend), d = F.down(g, { W: 343, per, scale: F.fit([g], per, 343) }), b = F.amounts(d, per);
    for (const n of d.nodes) for (const [side, end] of [["b", !F.SOURCES.includes(n.id)], ["a", !n.end]])
      if (end) assert(Math.abs(sum(d.links.filter((l) => l[side] === n.id).map((l) => l.value)) - n.value) < 4, `phone: ${n.id} doesn't balance ${where}`);
    for (const n of d.nodes) assert(n.x >= -0.5 && n.x + n.w <= 343.5, `phone: ${n.id} is off screen ${where}`);
    for (const list of [F.ins(d), d.nodes.filter((n) => n.end)]) { thin = Math.min(thin, sum(list.map((n) => n.w)) / 343); }
    for (const k in b) if (k !== "savings") assert.equal(b[k], a[k], `phone: ${k} differs ${where}`);
    const into = sum(s.nodes.filter((n) => F.SOURCES.includes(n.id)).map((n) => a[n.id])), out = sum(s.nodes.filter((n) => n.end).map((n) => a[n.id]));
    assert.equal(into, a.total, `amounts in ${where}`); assert.equal(out, a.total, `amounts out ${where}`);
    assert(s.nodes.every((n) => a[n.id] >= 0), `negative amount ${where}`);
  });
assert(thin > 0.25, `phone ribbons get too thin: ${thin}`);
console.log(`Phone ribbons fill at least ${Math.round(thin * 100)}% of the width. Hand-worked taxes match. ${flows} flows add up.`);
