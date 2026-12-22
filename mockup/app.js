{
const $ = (id) => document.getElementById(id), esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const STATES = Object.fromEntries("AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming".split(",").map((s) => [s.slice(0, 2), s.slice(3)]));
const GUESS_RATE = 5, { k401: MAX_401K, hsa: MAX_HSA } = Estimate.LIMITS;

// null means not answered. The sample is a separate job and is never copied into the person's own.
const blank = () => ({ salary: null, state: "", rate: null, filing: null, bonus: { n: null, unit: "%" }, stock: { n: null, unit: "$", price: null, vest: null },
  signOn: { n: null, when: null }, k401: { n: null, type: null, afterTax: null }, hsa: { n: null, cover: null }, spend: { n: null } });
const SAMPLE = { ...blank(), salary: 180000, state: "CA", filing: "single", bonus: { n: 10, unit: "%" }, stock: { n: 200000, unit: "$", vest: "even" }, k401: { n: 10, type: "pretax" } };
let job = blank(), own = false, started = false, cleared = null, settled = false; // settled: the salary field has been left
let year = 0, per = 12, sel = null, panel = null, shown = null, anim = 0, scene = null, lab = {};

const exact = (v) => (v < 0 ? "−$" : "$") + Math.round(Math.abs(v)).toLocaleString("en-US");
const perText = () => (per === 12 ? "a month" : "a year");
const near = (v) => { const u = per === 12 ? 10 : 100; return Math.round(v / per / u) * u; };
const num = (t) => { const m = t.replace(/[$,%\s]/g, "").match(/^(\d+\.?\d*|\.\d+)([km]?)$/i); return m ? parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1) : NaN; };
const show = (n) => (n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: 2 }));

const stockValue = (j) => (j.stock.unit === "$" ? j.stock.n || 0 : (j.stock.n || 0) * (j.stock.price || 0));
const bonusValue = (j) => (j.bonus.unit === "$" ? j.bonus.n || 0 : ((j.salary || 0) * (j.bonus.n || 0)) / 100);
const forEstimate = (j) => ({ salary: j.salary || 0, bonus: bonusValue(j), stock: stockValue(j), vest: j.stock.vest || "even", state: j.state, stateRate: (j.rate ?? GUESS_RATE) / 100,
  signOn: j.signOn.when === "split" ? [j.signOn.n / 2, j.signOn.n / 2] : [j.signOn.n || 0], filing: j.filing || "single",
  k401: (j.k401.n || 0) / 100, roth: j.k401.type === "roth", afterTax: j.k401.afterTax || 0, hsa: j.hsa.n || 0, family: j.hsa.cover === "family" });

// Pieces someone can add. Each asks one to three questions.
const PIECES = {
  bonus: { name: "Bonus", title: "Bonus", has: (j) => j.bonus.n > 0, value: (j) => (j.bonus.unit === "%" ? `${show(j.bonus.n)}%` : exact(j.bonus.n)) },
  stock: { name: "Stock", title: "Stock", has: (j) => j.stock.n > 0, value: (j) => (j.stock.unit === "$" ? exact(j.stock.n) : `${show(j.stock.n)} shares`) },
  signOn: { name: "Sign-on cash", title: "Sign-on cash", has: (j) => j.signOn.n > 0, value: (j) => exact(j.signOn.n) },
  k401: { name: "401(k)", title: "401(k)", has: (j) => j.k401.n > 0 || j.k401.afterTax > 0, value: (j) => `${show(j.k401.n || 0)}%${j.k401.afterTax ? ` + ${exact(j.k401.afterTax)}` : ""}` },
  hsa: { name: "HSA", title: "Health savings account (HSA)", has: (j) => j.hsa.n > 0, value: (j) => exact(j.hsa.n) },
};
const steps = (list) => `<i class="bars" aria-hidden="true">${list.map((p) => `<i style="height:${p * 2.4}%"></i>`).join("")}</i>`;
const V = Estimate.VEST;
const Q = {
  salary: { label: "Yearly salary", pre: "$", max: 1e7, need: "Enter your yearly salary, or 0 if there isn’t one.", get: () => job.salary, set: (n) => (job.salary = n) },
  state: { label: "State you work in", options: () => [["", "Choose a state"], ...Object.entries(STATES)], get: () => job.state, set: (v) => { if (v) job.state = v; } },
  rate: { label: "State tax rate", post: "%", max: 20, optional: true, hint: () => `We don’t have ${STATES[job.state]}’s tax rules yet. Leave this blank to use ${GUESS_RATE}%, which is a guess.`, get: () => job.rate, set: (n) => (job.rate = n) },
  bonus: { label: "Yearly bonus", units: [["%", "%", "Percent of salary"], ["$", "$", "Dollars"]], max: () => (job.bonus.unit === "%" ? 500 : 1e7), optional: true, get: () => job.bonus.n, set: (n) => (job.bonus.n = n), unit: () => job.bonus.unit,
    setUnit(u) { const b = job.bonus; if (b.n != null && job.salary) b.n = u === "$" ? Math.round((job.salary * b.n) / 100) : +((b.n / job.salary) * 100).toFixed(2); b.unit = u; } },
  stock: { label: "Stock grant, total over 4 years", units: [["$", "$", "Dollars"], ["shares", "Shares", "Shares"]], max: 1e8, optional: true, get: () => job.stock.n, set: (n) => (job.stock.n = n), unit: () => job.stock.unit,
    setUnit(u) { const s = job.stock, was = s.other; s.other = s.n; s.n = s.n && s.price ? Math.round(u === "$" ? s.n * s.price : s.n / s.price) : was ?? null; s.unit = u; } },
  price: { label: "Price per share", pre: "$", max: 1e6, optional: true, hint: () => (job.stock.price ? "" : "Needed to turn shares into dollars."), get: () => job.stock.price, set: (n) => (job.stock.price = n) },
  vest: { label: "How it arrives", pick: [["even", "Same amount each year", steps(V.even)], ["later", "More later", steps(V.later)], ["front", "More up front", steps(V.front)], ["", "Not sure"]], get: () => job.stock.vest, set: (v) => (job.stock.vest = v),
    hint: () => (job.stock.vest ? `${V[job.stock.vest].join("%, ").replace(/, (\d+)$/, " and $1")}% in years 1 to 4.` : "We’ll assume the same amount each year.") },
  signOn: { label: "Sign-on or relocation cash", pre: "$", max: 1e7, optional: true, get: () => job.signOn.n, set: (n) => (job.signOn.n = n) },
  when: { label: "When it’s paid", pick: [["first", "All in year 1"], ["split", "Half in year 1, half in year 2"], ["", "Not sure"]], get: () => job.signOn.when, set: (v) => (job.signOn.when = v), hint: () => (job.signOn.when ? "" : "We’ll assume all in year 1.") },
  k401: { label: "Share of salary you put in", post: "%", max: 100, optional: true, get: () => job.k401.n, set: (n) => (job.k401.n = n),
    hint: () => ((job.salary * job.k401.n) / 100 > MAX_401K ? `Held at the ${exact(MAX_401K)} yearly limit.` : "") },
  type: { label: "Type", pick: [["pretax", "Traditional, taxed later"], ["roth", "Roth, taxed now"], ["", "Not sure"]], get: () => job.k401.type, set: (v) => (job.k401.type = v), hint: () => (job.k401.type ? "" : "We’ll assume traditional.") },
  afterTax: { label: "Extra after-tax 401(k), per year", pre: "$", max: 1e6, optional: true, get: () => job.k401.afterTax, set: (n) => (job.k401.afterTax = n), hint: () => "Also called a mega backdoor Roth. Leave blank if you don’t use one." },
  hsa: { label: "What you put in, per year", pre: "$", max: 1e5, optional: true, get: () => job.hsa.n, set: (n) => (job.hsa.n = n), hint: () => { const m = MAX_HSA[job.hsa.cover || "self"]; return job.hsa.n > m ? `Held at the ${exact(m)} yearly limit.` : ""; } },
  cover: { label: "Who the health plan covers", pick: [["self", "Just me"], ["family", "Me and family"], ["", "Not sure"]], get: () => job.hsa.cover, set: (v) => (job.hsa.cover = v), hint: () => (job.hsa.cover ? "" : "We’ll assume just you.") },
  spend: { label: "Monthly spending", pre: "$", max: 1e6, optional: true, hint: () => "Splits take-home cash into what you spend and what’s left over.", get: () => job.spend.n, set: (n) => (job.spend.n = n) },
  filing: { label: "How you file taxes", pick: [["single", "Single"], ["married", "Married, filing together"], ["", "Not sure"]], get: () => job.filing, set: (v) => (job.filing = v),
    hint: () => (job.filing === "married" ? "Assumes no income from your spouse." : job.filing ? "" : "We’ll assume single.") },
};
const asks = (form) => ({ basics: ["salary", "state", ...(guessState() ? ["rate"] : [])], salary: ["salary"], state: ["state", ...(guessState() ? ["rate"] : [])], bonus: ["bonus"],
  stock: ["stock", ...(job.stock.unit === "shares" ? ["price"] : []), "vest"], signOn: ["signOn", "when"], k401: ["k401", "type", "afterTax"], hsa: ["hsa", "cover"], spend: ["spend"], filing: ["filing"] })[form] || [];
const guessState = () => !!job.state && Estimate.kind(job.state) === "guess";
// Which questions each part of the flow opens.
const OPENS = { salary: "salary", bonus: "bonus", signOn: "signOn", vest: "stock", stock: "stock", k401: "k401", afterTax: "k401", hsa: "hsa", cash: "spend", spend: "spend", taxes: "filing", federal: "filing", state: "state" };
const CLEARS = { bonus: "bonus", stock: "stock", signOn: "sign-on cash", k401: "401(k)", hsa: "HSA", spend: "spending" };
const PART_OF = { bonus: "bonus", stock: "vest", signOn: "signOn", k401: "k401", hsa: "hsa", spend: "spend", salary: "salary", state: "state", filing: "federal" };

function question(id) {
  const q = Q[id], v = q.get();
  if (q.pick) return `<fieldset class="field pick"><legend>${q.label}</legend><div>${q.pick.map(([k, t, extra = ""]) => `<label><input type="radio" name="${id}" id="${id}-${k || "unsure"}" value="${k}"${(v ?? "") === k ? " checked" : ""}><span>${t}${extra}</span></label>`).join("")}</div><p class="hint" id="${id}-h"></p></fieldset>`;
  const box = q.options ? `<select id="${id}">${q.options().map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}${k ? "" : " disabled"}>${t}</option>`).join("")}</select>`
    : `${q.pre ? `<span>${q.pre}</span>` : ""}<input id="${id}" type="text" inputmode="decimal" value="${show(v)}" aria-describedby="${id}-e ${id}-h">${q.post ? `<span>${q.post}</span>` : ""}${q.units ? `<div class="unit" role="radiogroup" aria-label="${q.label}, unit">${q.units.map(([k, t, long]) => `<label><input type="radio" name="${id}-unit" id="${id}-unit-${k}" value="${k}" aria-label="${long}"${q.unit() === k ? " checked" : ""}><b>${t}</b></label>`).join("")}</div>` : ""}`;
  return `<div class="field"><label for="${id}">${q.label}</label><div class="box">${box}</div><p class="err" id="${id}-e"></p><p class="hint" id="${id}-h"></p></div>`;
}
const hints = () => Object.keys(Q).forEach((id) => { const h = $(id + "-h"); if (h) h.textContent = Q[id].hint?.() || ""; });
// Redraws a group of questions only when the list of questions changes, and keeps focus.
function ask(box, form) {
  const list = asks(form).join();
  if (box.dataset.list !== list) { const f = document.activeElement?.id; box.innerHTML = asks(form).map(question).join(""); box.dataset.list = list; if (f && box.querySelector("#" + CSS.escape(f))) $(f).focus(); }
}

const missing = () => Object.keys(PIECES).filter((k) => !PIECES[k].has(job));
const chips = () => `<div class="chips">${missing().map((k) => `<button type="button" data-add="${k}">${PIECES[k].name}</button>`).join("")}</div>`;
function side() {
  const form = !own || !started;
  document.body.classList.toggle("editing", !!panel); document.body.classList.toggle("own", own);
  $("basics").hidden = !form; $("ledger").hidden = form;
  if (form) ask($("basics"), "basics"); else { $("basics").innerHTML = ""; $("basics").dataset.list = ""; }
  $("adds").hidden = !own || !missing().length;
  if (own) $("adds").innerHTML = `<h2>What else do you get?</h2>${chips()}`;
  if (!form) {
    const rows = [["salary", "Salary", exact(job.salary)], ["state", "State", STATES[job.state]], ...Object.keys(PIECES).filter((k) => PIECES[k].has(job)).map((k) => [k, PIECES[k].name, PIECES[k].value(job)]),
      ...(job.spend.n ? [["spend", "Monthly spending", exact(job.spend.n)]] : []), ...(job.filing ? [["filing", "Taxes filed", job.filing === "married" ? "Married, together" : "Single"]] : [])];
    $("ledger").innerHTML = `<h2>Your pay</h2><ul>${rows.map(([k, t, v]) => `<li><button type="button" data-edit="${k}" aria-label="Change ${t}, ${esc(v)}"><span>${t}</span><b>${esc(v)}</b></button></li>`).join("")}</ul>`;
  }
  $("clear").hidden = !own && !cleared; $("clear").textContent = own ? "Clear my numbers" : "Bring my numbers back";
  if (panel) {
    const p = $("panel"), has = panel.form && CLEARS[panel.form] && (panel.form === "spend" ? job.spend.n > 0 : PIECES[panel.form].has(job));
    ask($("questions"), panel.form);
    $("remove").hidden = !has; if (has) $("remove").textContent = `Remove ${CLEARS[panel.form]}`;
    $("next").hidden = !panel.adding || !missing().filter((k) => k !== panel.form).length;
    const why = explain(panel.part);
    $("panel-title").textContent = panel.adding ? PIECES[panel.form].title : nodeOf(panel.part)?.label || PIECES[panel.form]?.title || Q[panel.form]?.label || "";
    $("why").textContent = why || (panel.adding ? INTRO[panel.form] : ""); $("why").hidden = !$("why").textContent;
  }
  hints();
}
const INTRO = { bonus: "Cash paid once a year, on top of salary.", stock: "Shares your employer gives you over time, also called RSUs.", signOn: "One-time cash for joining or moving.", k401: "Retirement savings that come out of your paycheck.", hsa: "Money set aside for health costs before income tax." };

function open(form, part, adding, from) {
  started = true; panel = { form, part: part || PART_OF[form], adding, from }; sel = panel.part;
  const p = $("panel"); p.hidden = false;
  p.innerHTML = `<h2 id="panel-title" tabindex="-1"></h2><p class="why" id="why"></p><form id="questions" autocomplete="off"></form><div class="acts"><button type="button" class="main" id="done">Done</button><button type="button" class="link" id="remove"></button></div><div class="next" id="next"><h3>What else do you get?</h3><div class="chips">${missing().filter((k) => k !== form).map((k) => `<button type="button" data-add="${k}">${PIECES[k].name}</button>`).join("")}</div></div>`;
  p.style.animation = "none"; p.offsetWidth; p.style.animation = "";
  draw(true);
  const phone = matchMedia("(max-width:820px)").matches, first = p.querySelector("input[type=text]");
  (first && (adding || !phone) ? first : $("panel-title")).focus({ preventScroll: true });
  if (first && document.activeElement === first) first.select();
  if (phone) { // Keep the part being changed in view above the panel.
    document.body.style.paddingBottom = p.offsetHeight + "px";
    const at = !adding && document.querySelector(partAt(sel))?.getBoundingClientRect(), room = innerHeight - p.offsetHeight;
    const y = at ? Math.max(at.top + Math.min(at.height, 80) + 16 - room, Math.min(0, at.top - 16)) : (isPhone() ? $("bars") : $("title")).getBoundingClientRect().top;
    if (Math.abs(y) > 1) scrollBy({ top: y, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  }
}
function close() {
  if (!panel) return;
  const { from, form } = panel; panel = null; sel = null; $("panel").hidden = true; $("panel").innerHTML = ""; document.body.style.paddingBottom = "";
  draw(true);
  (document.querySelector(from) || document.querySelector(`#ledger:not([hidden]) [data-edit="${form}"]`) || document.querySelector("#adds:not([hidden]) button") || $("title"))?.focus?.({ preventScroll: true });
}

const nodeOf = (id) => scene?.nodes.find((n) => n.id === id);
let now = null
function explain(id) {
  const n = nodeOf(id); if (!n || !now) return "";
  const { y, j } = now, share = `${exact(lab[id])} ${perText()}, ${Math.round((n.value / y.gross) * 100)}% of ${own ? "your" : "this"} pay.`;
  const fromStock = Math.min(lab.taxes || 0, near(Math.min(y.sold, y.tax)));
  const why = { salary: "Paid in cash through the year.", bonus: "Paid in cash.", signOn: "Paid once, not every year.", short: "Taxes and savings come to more than the cash pay this year, so the rest has to come from somewhere else.",
    vest: "Shares that arrive are taxed as pay that day.", stock: "What’s left after some shares are sold for taxes. Its value moves with the share price.", pay: "All the cash, before taxes and savings.",
    taxes: fromStock ? `${exact(lab.taxes - fromStock)} comes out of cash and ${exact(fromStock)} from selling shares.` : "Taken out of your paycheck.",
    federal: "Based on 2026 tax brackets.", payroll: "Social Security, Medicare and any state insurance. Set by law, so there’s nothing to change.",
    state: { CA: "An estimate for 2026.", guess: j.rate == null ? `A guess, using a flat ${GUESS_RATE}%.` : `Uses the flat ${show(j.rate)}% you entered.` }[Estimate.kind(j.state)] || "",
    k401: j.k401.type === "roth" ? "Taxed now, not when you take it out." : "Lowers income tax now, and is taxed when you take it out.", afterTax: "Saved from money that’s already taxed.", hsa: "Saved for health costs before federal income tax.",
    cash: j.spend.n ? "Cash left after spending." : "Cash that reaches your bank account.", spend: "The amount you entered." }[id];
  return `${share} ${why}`;
}
// Parts whose amount depends on something the person hasn't told us.
const guesses = (j) => ({ federal: !j.filing || (PIECES.k401.has(j) && !j.k401.type), state: (Estimate.kind(j.state) === "guess" && j.rate == null) || (Estimate.kind(j.state) === "CA" && !j.filing), vest: !j.stock.vest, stock: !j.stock.vest, signOn: !j.signOn.when });

const isPhone = () => $("title").clientWidth < 560, partAt = (id) => `:is(g,button)[data-n="${id}"]`;
function paint(y, spend, top, most) {
  const W = $("title").clientWidth || 800, bar = 12, phone = isPhone(), mark = own ? guesses(job) : {}, focus = document.activeElement?.dataset?.n, svg = $("flow"), empty = !(y.gross > 0);
  scene = Flow.layout(Flow.graph(y, spend * 12), { x: [0, W * 0.25, W * 0.5, W - 190], top: 52, gap: 8, slot: 52, group: 20, srcGap: 52, bar, scale: 300 / Math.max(top, 1) });
  lab = Flow.amounts(scene, per);
  svg.style.display = phone || empty ? "none" : ""; $("bars").hidden = !phone || empty;
  if (phone) { svg.innerHTML = ""; $("bars").innerHTML = bars(y, most, mark); }
  else {
    const on = sel && nodeOf(sel) ? Flow.trace(scene, sel) : null;
    svg.setAttribute("viewBox", `0 0 ${W} ${scene.height}`); svg.style.height = scene.height + "px"; $("bars").innerHTML = "";
    svg.innerHTML = scene.links.map((l) => `<path d="${Flow.ribbon(l)}" fill="${Flow.COLOR[l.kind]}" data-n="${l.b === "pay" ? l.a : l.b}"${on && !(on.has(l.a) && on.has(l.b)) ? ' class="off"' : ""}/>`).join("") +
      scene.nodes.map((n) => {
        const x = n.end ? n.x + bar + 12 : n.x, ty = n.end ? n.slotY + n.slotH / 2 - 3 : n.y - 26, hit = n.end ? [n.x - 4, n.slotY, W - n.x + 4, n.slotH] : [n.x - 4, n.y - 44, 132, Math.max(44, n.h + 44)];
        return `<g role="button" tabindex="0" data-n="${n.id}" aria-label="${named(n, mark)}"${on && !on.has(n.id) ? ' class="off"' : ""}><rect class="hit" x="${hit[0]}" y="${hit[1]}" width="${hit[2]}" height="${hit[3]}" rx="6"/><rect x="${n.x}" y="${n.y}" width="${bar}" height="${Math.max(n.h, 2)}" rx="2" fill="${Flow.COLOR[n.kind]}" pointer-events="none"/><text x="${x}" y="${ty}" pointer-events="none">${n.label}<tspan class="v" x="${x}" dy="18">${exact(lab[n.id])}${mark[n.id] ? " · guess" : ""}</tspan></text></g>`;
      }).join("");
  }
  if (focus) document.querySelector(partAt(focus))?.focus({ preventScroll: true });
}
const named = (n, mark) => `${n.label}, ${exact(lab[n.id])} ${perText()}${mark[n.id] ? ", includes a guess" : ""}`;
// Phones are too narrow for the flow, so they get bars: the same parts, order, colors and amounts, all on one scale.
function bars(y, most, mark) {
  const row = (n, inner) => `<button type="button" data-n="${n.id}" aria-label="${named(n, mark)}" class="${inner ? "inner" : ""}${sel && sel !== n.id ? " off" : ""}"><span>${n.label}</span><b>${exact(lab[n.id])}${mark[n.id] ? "<small> · guess</small>" : ""}</b><i style="width:calc((100% + ${inner ? 16 : 0}px) * ${Math.max(0.006, n.value / most)});background:${Flow.COLOR[n.kind]}"></i></button>${!own && sel === n.id ? `<p>${explain(n.id)}</p>` : ""}`;
  const group = (title, rows) => `<h3><span>${title}</span><span>${exact(lab.total)} ${perText()}</span></h3>${rows}`, ends = scene.nodes.filter((n) => n.end), taxes = nodeOf("taxes");
  return group("Where it goes", ends.map((n) => (n.kind === "tax" ? (n === ends.find((e) => e.kind === "tax") ? row(taxes) : "") + row(n, true) : row(n))).join("")) +
    group("What comes in", scene.nodes.filter((n) => Flow.SOURCES.includes(n.id)).map((n) => row(n)).join(""));
}
const NUMBERS = ["salary", "bonus", "signOn", "vested", "sold", "gross", "tax", "k401", "afterTax", "hsa", "saved", "stock", "cash", "federal", "state", "payroll"];
function draw(jump) {
  const was = own;
  if (!own && job.state && (job.salary >= 10000 || (job.salary != null && settled))) { own = true; cleared = null; year = 0; sel = null; }
  const arrive = own && !was, j = own ? job : SAMPLE, e = forEstimate(j), hasStock = e.stock > 0;
  if (!hasStock || !own) $("price").value = 0;
  const change = +$("price").value / 100, base = Estimate.years(e), ys = change ? Estimate.years(e, change) : base;
  const differ = ys.some((v) => Math.abs(v.gross - ys[0].gross) > 1), used = own && (hasStock || differ) ? year : 0, y = ys[used];
  now = { y, j };
  const top = Math.max(...base.map((v) => v.gross), ...ys.map((v) => v.gross)); // Held still as the share price falls.
  const biggest = (v) => Math.max(v.salary, v.bonus, v.signOn, v.vested, v.cash, v.tax, v.stock, v.saved, -v.cash);
  const to = { top, most: Math.max(1, ...base.map(biggest), ...ys.map(biggest)), spend: j.spend.n || 0 }; NUMBERS.forEach((k) => (to[k] = y[k]));
  cancelAnimationFrame(anim);
  // Never animate between the sample and real numbers: the frames in between would mix them.
  const from = shown, t0 = performance.now(), still = jump === true || arrive || was !== own || !from || document.hidden || matchMedia("(prefers-reduced-motion:reduce)").matches;
  const step = (t) => { const p = still ? 1 : Math.min(1, Math.max(0, (t - t0) / 250)), k = 1 - (1 - p) ** 3, v = {}; for (const f in to) v[f] = p === 1 ? to[f] : from[f] + (to[f] - from[f]) * k; shown = v; paint(v, v.spend, v.top, v.most); if (p < 1) anim = requestAnimationFrame(step); else after(); };
  const after = () => { if (panel) side(); table(); };
  const empty = !(y.gross > 0), phone = isPhone();
  $("result").classList.toggle("sample", !own); if (arrive) { $("result").classList.remove("arrive"); $("result").offsetWidth; $("result").classList.add("arrive"); }
  $("title").textContent = !own ? "Sample: a $180,000 job in California" : empty ? "No pay to show yet" : `${Math.round((y.tax / y.gross) * 100)}% of your pay goes to taxes`;
  $("sub").textContent = !own ? "Made-up numbers, per month. Enter a salary and state to see yours." : empty ? "Enter a salary or add stock to see where it goes." : "";
  $("controls").hidden = !own || empty; $("years").hidden = !(hasStock || differ); $("price-part").hidden = !own || !hasStock; $("table").hidden = empty;
  $("years").innerHTML = [0, 1, 2, 3].map((i) => `<button type="button" data-y="${i}" aria-label="Year ${i + 1}" aria-pressed="${i === used}">${i === used ? "" : '<span class="w">'}Year ${i === used ? "" : "</span>"}${i + 1}</button>`).join("");
  $("period").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.m === per));
  const pc = Math.round(change * 100), price = j.stock.unit === "shares" && j.stock.price ? `${"$" + show(+(j.stock.price * (1 + change)).toFixed(2))}` : "";
  $("price-v").textContent = [price, pc ? `${Math.abs(pc)}% ${pc < 0 ? "lower" : "higher"}` : price ? "" : "No change"].filter(Boolean).join(", ");
  $("price").setAttribute("aria-valuetext", $("price-v").textContent);
  step(t0); side();
  const dv = near(y.vested - base[used].vested), dt = near(y.tax - base[used].tax), dir = (d) => `${exact(Math.abs(d))} ${d < 0 ? "less" : "more"}`;
  $("detail").textContent = empty ? "" : !own ? (sel && !phone ? `${nodeOf(sel).label}: ${explain(sel)}` : phone ? "" : "Tap any part to follow it.")
    : pc ? `With the share price ${Math.abs(pc)}% ${pc < 0 ? "lower" : "higher"}, ${dir(dv)} stock arrives ${perText()} and taxes are ${dir(dt)}.` : y.cash < -1 ? "Taxes and savings come to more than the cash pay this year." : phone ? "Tap any amount to change it." : "Tap any part to follow it and change it.";
  assumptions(j, e, y, empty); notes(j, e);
  clearTimeout(draw.t); draw.t = setTimeout(() => { if (own && !empty) $("live").textContent = `Take-home cash ${exact(near(y.cash))}, taxes ${exact(near(y.tax))}, ${perText()}`; }, 800);
}
function assumptions(j, e, y, empty) {
  if (!own || empty) return ($("assumed").innerHTML = "");
  // Each guess as a phrase for wide screens, and as a name and value for the phone's list.
  const list = [!j.filing && ["filing", "you file as single", "Filing status", "Single"], guessState() && j.rate == null && ["state", `${GUESS_RATE}% state tax`, "State tax rate", `${GUESS_RATE}%`],
    e.stock && !j.stock.vest && ["stock", "stock arrives evenly", "Stock arrives", "Evenly"], PIECES.signOn.has(j) && !j.signOn.when && ["signOn", "sign-on cash in year 1", "Sign-on cash paid", "Year 1"],
    PIECES.k401.has(j) ? !j.k401.type && ["k401", "traditional 401(k)", "401(k) type", "Traditional"] : ["k401", "no 401(k)", "401(k)", "None"], PIECES.hsa.has(j) && !j.hsa.cover && ["hsa", "HSA for one person", "HSA covers", "Just you"], ["", "2026 taxes, full years", "Tax rules", "2026, full years"]].filter(Boolean);
  $("assumed").innerHTML = `<span class="lead">We assumed</span>${list.map(([k, t, name, value]) => `<button type="button" ${k ? `data-edit="${k}"` : "data-how"} aria-label="Assumed: ${t}. ${k ? "Change" : "See how"}"><span class="phrase">${t}</span><span class="name">${name}</span><b>${value}</b></button>`).join("")}`;
}
function table() {
  const row = (n) => `<tr><th scope="row">${n.label}</th><td>${exact(lab[n.id])}</td></tr>`, total = (t) => `<tr class="sum"><th scope="row">${t}</th><td>${exact(lab.total)}</td></tr>`;
  $("table").lastElementChild.innerHTML = `<table>${scene.nodes.filter((n) => Flow.SOURCES.includes(n.id)).map(row).join("")}${total(`Total in, ${perText()}`)}${scene.nodes.filter((n) => n.end).map(row).join("")}${total(`Total out, ${perText()}`)}</table>`;
}
function notes(j, e) {
  const kind = Estimate.kind(j.state), name = STATES[j.state];
  $("notes").innerHTML = ["Each year is a year on the job, taxed like a full calendar year. A real first year usually covers part of one.", "Monthly amounts are the year divided by 12. Real paychecks vary, and stock and bonuses arrive on set dates.",
    kind === "CA" ? "Federal rules are for 2026. California uses 2025 brackets raised by 3%, which is an estimate." : kind === "none" ? `Federal rules are for 2026. ${name} doesn’t tax wages.` : `Federal rules are for 2026. ${name} uses a flat ${show(+(e.stateRate * 100).toFixed(2))}% instead of its real brackets.`,
    ...(e.stock ? ["The share price stays the same unless you move the slider.", "Some shares are sold when stock arrives, to cover the tax withheld. If more tax is due, it comes out of cash."] : []),
    "Not included: employer 401(k) match, health insurance and stock purchase plans."].map((t) => `<li>${esc(t)}</li>`).join("");
}

// Typing updates the flow right away. Errors wait until the field is left.
document.addEventListener("input", (ev) => {
  const t = ev.target; if (t.id === "price") return draw(true);
  const [id, unit] = t.type === "radio" ? t.name.split("-") : [t.id], q = Q[id]; if (!q) return;
  if (unit) { q.setUnit(t.value); $(id).value = show(q.get()); fault(id, ""); }
  else if (q.pick) q.set(t.value || null);
  else if (q.options) q.set(t.value);
  else {
    const n = num(t.value), max = typeof q.max === "function" ? q.max() : q.max;
    if (id === "salary") settled = false;
    if (!t.value.trim()) { if (q.optional) q.set(null); else if (!own) q.set(null); else return; }
    else if (Number.isFinite(n) && n <= max) { q.set(n); fault(id, ""); } else return;
  }
  draw();
});
const fault = (id, text) => { $(id + "-e").textContent = text; $(id).setAttribute("aria-invalid", !!text); $(id).closest(".box").classList.toggle("bad", !!text); };
document.addEventListener("change", (ev) => {
  const t = ev.target, q = Q[t.id]; if (!q || t.type !== "text") return;
  const n = num(t.value), max = typeof q.max === "function" ? q.max() : q.max, none = !t.value.trim();
  fault(t.id, none ? (q.optional ? "" : q.need) : !Number.isFinite(n) ? "Enter a number, like 150,000 or 150k." : n > max ? `Enter ${show(max)} or less.` : "");
  if (Number.isFinite(n) && n <= max) t.value = show(n);
  if (t.id === "salary") settled = true; if (!own) draw();
});
document.addEventListener("submit", (ev) => { ev.preventDefault(); if (ev.target.id === "questions") { const f = document.activeElement; f?.dispatchEvent(new Event("change", { bubbles: true })); if (!$("panel").querySelector(".bad")) close(); } });
const choose = (id) => {
  if (!own) { sel = sel === id ? null : id; return draw(true); }
  if (panel?.part === id && !panel.adding) return close();
  open(OPENS[id] || null, id, false, partAt(id));
};
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-add],[data-edit],[data-how],[data-y],[data-m],[data-n],#done,#remove,#clear"); if (!b) return;
  const d = b.dataset;
  if (d.add) open(d.add, null, true, `#adds [data-add="${d.add}"]`);
  else if (d.edit) open(d.edit, null, PIECES[d.edit] && !PIECES[d.edit].has(job), b.closest("#ledger") ? `#ledger [data-edit="${d.edit}"]` : `#assumed [data-edit="${d.edit}"]`);
  else if ("how" in d) { $("how").open = true; $("how").scrollIntoView({ block: "center" }); $("how").firstElementChild.focus({ preventScroll: true }); }
  else if (d.y) { year = +d.y; draw(); document.querySelector(`[data-y="${d.y}"]`).focus(); }
  else if (d.m) { per = +d.m; draw(true); }
  else if (d.n) choose(d.n);
  else if (b.id === "done") close();
  else if (b.id === "remove") { const k = panel.form; job[k] = blank()[k]; close(); }
  else if (own) { close(); cleared = job; job = blank(); own = started = false; year = 0; shown = null; draw(true); $("salary").focus({ preventScroll: true }); scrollTo(0, 0); }
  else { job = cleared; cleared = null; own = started = true; shown = null; draw(true); }
});
document.addEventListener("keydown", (ev) => {
  const n = ev.target.closest?.("g[data-n]");
  if (n && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); choose(n.dataset.n); }
  else if (ev.key === "Escape") { if (panel) close(); else if (sel) { sel = null; draw(true); } }
});
const resize = new ResizeObserver(() => { if (shown) paint(shown, shown.spend, shown.top, shown.most); });
$("result").addEventListener("animationend", () => $("result").classList.remove("arrive")); // Play once, not again on every resize.
const start = (saved) => { if (saved?.job) ({ job, own, started, year, per } = saved); draw(true); resize.observe($("result")); };
const hot = window.claude?.hot;
hot?.snapshot(() => ({ job, own, started, year, per }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
