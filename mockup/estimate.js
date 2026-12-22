// Mockup only. Turns one made-up job into four yearly results. The real engine is separate work.
// Everything here is an estimate for wages only: no credits, dependents or investment income.
(function (root) {
  // Tax year 2026. Sources:
  //   Federal brackets and standard deduction: IRS Revenue Procedure 2025-32
  //   State and local tax deduction limit: IRS Publication 505 (2026)
  //   Social Security wage base: ssa.gov/oact/COLA/cbb.html. 401(k): IRS Notice 2025-67. HSA: Rev. Proc. 2025-19
  //   California disability insurance, 1.3%: EDD rates and withholding, 2026
  //   California brackets: FTB 2025 Form 540 booklet, raised 3% as a stand-in for 2026
  const FED = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37], CA = [0.01, 0.02, 0.04, 0.06, 0.08, 0.093, 0.103, 0.113, 0.123];
  const RULES = {
    single: { fed: [12400, 50400, 105700, 201775, 256225, 640600], std: 16100, medicare: 200000, caStd: 5706, credit: 153, creditEnd: 252203, step: 1250, amt: 90100, amtEnd: 500000 },
    married: { fed: [24800, 100800, 211400, 403550, 512450, 768700], std: 32200, medicare: 250000, caStd: 11412, credit: 306, creditEnd: 504411, step: 2500, amt: 140200, amtEnd: 1000000 },
  };
  const CA_ENDS = [11079, 26264, 41452, 57542, 72724, 371479, 445771, 742953], CA_2026 = 1.03;
  const LIMITS = { k401: 24500, plan: 72000, hsa: { self: 4400, family: 8750 }, ssBase: 184500 };
  const NO_TAX = ["AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"];
  // Percent of the grant that arrives in each year on the job.
  const VEST = { even: [25, 25, 25, 25], later: [5, 15, 40, 40], front: [40, 30, 20, 10] };
  const kind = (state) => (state === "CA" ? "CA" : NO_TAX.includes(state) ? "none" : "guess");
  const pos = (v) => Math.max(0, v || 0);
  const brackets = (income, ends, rates) => {
    let from = 0, tax = 0;
    [...ends, Infinity].forEach((end, i) => { tax += Math.max(0, Math.min(income, end) - from) * rates[i]; from = end; });
    return tax;
  };
  function taxes(wages, o) {
    const r = RULES[o.filing], where = kind(o.state), scale = (o.filing === "married" ? 2 : 1) * CA_2026;
    const income = pos(wages - o.pretax - o.hsa), payWages = pos(wages - o.hsa);
    let state = 0;
    if (where === "CA") {
      const agi = pos(wages - o.pretax), taxable = pos(agi - r.caStd * CA_2026); // California taxes HSA money.
      const credit = pos(r.credit * CA_2026 - Math.ceil(pos(agi - r.creditEnd * CA_2026) / r.step) * 6);
      state = pos(brackets(taxable, CA_ENDS.map((v) => v * scale), CA) + pos(taxable - 1e6) * 0.01 - credit);
    } else if (where === "guess") state = income * o.stateRate;
    const disability = where === "CA" ? wages * 0.013 : 0;
    // Federal: the standard deduction, or state taxes itemized up to the limit, whichever is larger.
    const listed = Math.min(state + disability, Math.max(10000, 40400 - 0.3 * pos(income - 505000)));
    const itemized = listed - (2 / 37) * Math.min(listed, pos(income - r.fed[5]));
    const regular = brackets(pos(income - Math.max(r.std, itemized)), r.fed, FED);
    const minimum = brackets(pos(income - pos(r.amt - 0.5 * pos(income - r.amtEnd))), [244500], [0.26, 0.28]);
    const federal = Math.max(regular, minimum);
    const payroll = 0.062 * Math.min(payWages, LIMITS.ssBase) + 0.0145 * payWages + 0.009 * pos(payWages - r.medicare) + disability;
    return { federal, state, payroll, total: federal + state + payroll };
  }
  // job: salary, bonus, signOn [year 1, year 2], stock, vest, state, stateRate, filing, k401 (0 to 1), roth, afterTax, hsa, family
  function years(job, change = 0) {
    return VEST[job.vest || "even"].map((percent, i) => {
      const { salary = 0, bonus = 0 } = job, signOn = (job.signOn || [])[i] || 0;
      const vested = pos(job.stock) * (percent / 100) * (1 + change), gross = salary + bonus + signOn + vested;
      const k401 = Math.min(salary * (job.k401 || 0), LIMITS.k401);
      const afterTax = Math.min(pos(job.afterTax), LIMITS.plan - k401), hsa = Math.min(pos(job.hsa), LIMITS.hsa[job.family ? "family" : "self"]);
      const o = { filing: job.filing || "single", state: job.state, stateRate: job.stateRate || 0, pretax: job.roth ? 0 : k401, hsa };
      const t = taxes(gross, o), before = taxes(gross - vested, o);
      // Shares sold on the day stock arrives, at the flat rates employers withhold.
      const rate = { CA: 0.1023, none: 0, guess: o.stateRate }[kind(job.state)];
      const sold = Math.min(vested, Math.min(vested, 1e6) * 0.22 + pos(vested - 1e6) * 0.37 + vested * rate + t.payroll - before.payroll);
      const saved = k401 + afterTax + hsa, stock = vested - sold;
      return { salary, bonus, signOn, vested, sold, gross, ...t, tax: t.total, k401, afterTax, hsa, saved, stock, cash: gross - t.total - saved - stock };
    });
  }
  const api = { years, taxes, kind, VEST, LIMITS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Estimate = api;
})(typeof window !== "undefined" ? window : globalThis);
