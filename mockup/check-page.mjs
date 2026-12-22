// node mockup/check-page.mjs [folder for screenshots]   Walks the real page in headless Chrome.
// Phone (reduced motion) and desktop (full motion) run side by side.
// Set CHROME to the browser's path if it isn't in the usual macOS place.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const [,, shots, only] = process.argv;
if (!only) {
  const runs = ["phone", "desktop"].map((s) => new Promise((ok) => spawn(process.execPath, [import.meta.filename, shots || "", s], { stdio: "inherit" }).on("exit", ok)));
  process.exit((await Promise.all(runs)).some(Boolean) ? 1 : 0);
}
const phone = only === "phone", pause = phone ? 60 : 320, [w, h] = phone ? [375, 812] : [1280, 860];
const data = mkdtempSync(join(tmpdir(), "mockup-"));
if (shots) mkdirSync(shots, { recursive: true });
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${data}`, "about:blank"]);
const url = await new Promise((ok) => chrome.stderr.on("data", (d) => { const m = String(d).match(/ws:\S+/); if (m) ok(m[0]); }));
const ws = new WebSocket(url), waiting = new Map(), errors = []; let id = 0, session;
await new Promise((ok) => (ws.onopen = ok));
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)(d); waiting.delete(d.id); } else if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description); };
const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, (d) => (d.error ? no(new Error(method + ": " + d.error.message)) : ok(d.result))); ws.send(JSON.stringify({ id, method, params, sessionId: session })); });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const js = async (code) => { const r = await send("Runtime.evaluate", { expression: code, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(code + "\n" + r.exceptionDetails.exception?.description); return r.result.value; };
let size, taps = 0;
async function load(width, height) {
  size = width < 800 ? "phone" : "desktop"; taps = 0;
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: width < 800 });
  await send("Page.navigate", { url: new URL("index.html", import.meta.url).href }); await wait(300); await js("document.fonts.ready.then(() => 1)");
}
// Real mouse clicks, so anything covered or off screen fails.
async function tap(sel) {
  taps++; await wait(pause);
  const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; let r = e.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) { e.scrollIntoView({ block: "center" }); r = e.getBoundingClientRect(); } const x = r.x + r.width / 2, y = r.y + Math.min(r.height / 2, 60), t = document.elementFromPoint(x, y); return { x, y, hit: !!t && (e.contains(t) || t.contains(e)) }; })()`);
  assert(p, `${sel} isn't on the page`); assert(p.hit, `${sel} is covered`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 });
  await wait(pause);
}
async function type(sel, text, count = true) { if (count) taps++; await js(`{ const e = document.querySelector("${sel}"); e.focus(); e.select(); }`); await send("Input.insertText", { text }); await wait(pause); }
async function choose(state) { taps++; await js(`{ const e = document.querySelector("#state"); e.focus(); e.value = "${state}"; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }`); await wait(pause); }
const text = (sel) => js(`document.querySelector("${sel}").textContent`);
async function look(name, full) {
  await wait(pause);
  const c = await js(`(() => { const seen = (e) => e.checkVisibility() && e.getClientRects().length;
    const small = [...document.querySelectorAll("button,select,input[type=text],summary,#flow .hit")].filter(seen).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => (e.textContent || e.id || e.parentNode.dataset.n) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height));
    const cut = [...document.querySelectorAll("#flow text, button, h1, h2, p")].filter(seen).filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5; }).map((e) => e.textContent);
    const labels = [...document.querySelectorAll("#flow text")].map((e) => [e.textContent, e.getBoundingClientRect()]), hit = [];
    labels.forEach(([a, r], i) => labels.slice(i + 1).forEach(([b, q]) => { if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 3 && q.top < r.bottom - 3) hit.push(a + " / " + b); }));
    return { wide: document.documentElement.scrollWidth - innerWidth, small, cut, hit, questions: [...document.querySelectorAll(".field")].filter(seen).length }; })()`);
  assert(c.wide <= 0, `${size} ${name} scrolls sideways by ${c.wide}`); assert(c.questions <= 4, `${name}: ${c.questions} questions`);
  // The amounts on screen add up, whichever chart is showing.
  const sums = await js(`(() => { const v = {}; document.querySelectorAll(":is(g,button)[data-n]").forEach((e) => (v[e.dataset.n] = +e.getAttribute("aria-label").match(/\\$([\\d,]+)/)[1].replace(/,/g, ""))); const t = (l) => l.reduce((n, k) => n + (v[k] || 0), 0); return [t(["salary", "bonus", "signOn", "short", "vest"]), t(["spend", "cash", "k401", "afterTax", "hsa", "federal", "state", "payroll", "stock"]), v.taxes || 0, t(["federal", "state", "payroll"])]; })()`);
  assert.equal(sums[0], sums[1], `${size} ${name}: in and out`); assert.equal(sums[2], sums[3], `${size} ${name}: taxes`);
  assert.equal(await js("document.querySelector('#flow').checkVisibility() && document.querySelector('#bars').checkVisibility()"), false, "one chart at a time");
  for (const k of ["small", "cut", "hit"]) assert.deepEqual(c[k], [], `${size} ${name} ${k}`);
  if (shots) { const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!full, ...(full ? { clip: { x: 0, y: 0, ...(await js("({ width: innerWidth, height: document.documentElement.scrollHeight })")), scale: 1 } } : {}) }); writeFileSync(join(shots, `${size}-${name}.png`), Buffer.from(r.data, "base64")); }
}
const parts = () => js(`Object.fromEntries([...document.querySelectorAll(":is(g,button)[data-n]")].map((g) => [g.dataset.n, g.getAttribute("aria-label")]))`);
const start = async (w, h, state = "CA", salary = "180000") => { await load(w, h); await type("#salary", salary); await choose(state); };

try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }); session = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
  await send("Page.enable"); await send("Runtime.enable");
  if (phone) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  {
    // One full job, counting every tap and every answer.
    await load(w, h); await look("1-arrive"); assert.match(await text("#title"), /^Sample/);
    await type("#salary", "150000"); assert.match(await text("#title"), /^Sample/, "salary alone keeps the whole sample"); assert.match((await parts()).salary, /15,000/);
    await choose("CA"); await look("2-own"); let p = await parts();
    assert(!p.bonus && !p.vest && !p.k401, "the sample's pieces are gone"); assert.match(p.salary, /12,500/);
    await tap('#adds [data-add="bonus"]'); await look("3-add-bonus"); await type("#bonus", "12");
    await tap('#next [data-add="stock"]'); await type("#stock", "240k"); await tap("#vest-later"); await look("4-add-stock");
    await tap('#next [data-add="k401"]'); await type("#k401", "8"); await tap("#done");
    console.log(`${size}: full job in ${taps} interactions, counting every tap`); assert(taps <= 10);
    await look("5-full"); await look("5-full-page", true); await wait(500); assert.equal(await js("document.querySelector('#result').classList.contains('arrive')"), phone, "the arrival fade plays once"); p = await parts(); assert(p.bonus && p.vest && p.k401);
    // Edit from the flow. Other answers stay.
    await tap('button[data-n="bonus"], g[data-n="bonus"] .hit'); await look("6-edit-from-flow"); await tap("#bonus-unit-\\$"); assert.equal(await js("document.querySelector('#bonus').value"), "18,000"); await tap("#done"); assert.equal((await parts()).vest, p.vest);
    await tap('button[data-n="federal"], g[data-n="federal"] .hit'); await look("7-federal"); await tap("#filing-married"); await tap("#done"); assert.doesNotMatch((await parts()).state, /guess/);
    await js(`{ const e = document.querySelector("#price"); e.value = -60; e.dispatchEvent(new Event("input", { bubbles: true })); }`); await tap('[data-y="3"]'); await look("8-price-down", true);
    for (const n of Object.keys(await parts())) { await tap(`button[data-n="${n}"], g[data-n="${n}"] .hit`); assert.equal(await js("!document.querySelector('#panel').hidden"), true, n); await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" }); await wait(50); assert.equal(await js("document.activeElement.dataset?.n"), n, "focus returns to the part"); }
    await tap("#clear"); assert.match(await text("#title"), /^Sample/); await tap("#clear"); assert.match(await text("#title"), /your pay/);
    // Hard cases.
    await start(w, h, "TX"); assert(!(await parts()).state); await look("hard-no-bonus-no-stock");
    await start(w, h, "NY"); await look("hard-unsupported-state"); assert.match((await parts()).state, /guess/); await type("#rate", "6"); assert.doesNotMatch((await parts()).state, /guess/);
    await start(w, h); await tap('#adds [data-add="stock"]'); await type("#stock", "2m"); await tap("#done"); await look("hard-2m-grant", true);
    await start(w, h, "CA", "0"); await wait(100); await js("document.querySelector('#salary').blur()"); await look("hard-no-salary-empty"); await tap('#adds [data-add="stock"]'); await type("#stock", "200000"); await tap("#done"); await look("hard-no-salary", true);
    await start(w, h); for (const [k, v] of [["bonus", "10"], ["signOn", "30000"], ["stock", "200000"], ["k401", "10"], ["hsa", "4000"]]) { await tap(`#adds [data-add="${k}"]`); await type("#" + k, v); await tap("#done"); }
    await tap('button[data-n="cash"], g[data-n="cash"] .hit'); await type("#spend", "5000"); await tap("#done"); await look("hard-everything", true);
    await tap('#ledger [data-edit="k401"]'); await type("#afterTax", "20000"); await tap("#done"); await tap('[data-m="1"]'); await look("hard-three-savings", true);
    // Mistakes.
    await start(w, h); await tap('#adds [data-add="bonus"]'); await type("#bonus", "abc"); assert.equal(await text("#bonus-e"), ""); await js("document.querySelector('#bonus').blur()"); assert.match(await text("#bonus-e"), /Enter a number/); await look("mistake");
  }
  assert.deepEqual(errors, []); console.log(`${only}: page checks passed.`);
} finally { chrome.kill(); await wait(300); rmSync(data, { recursive: true, force: true, maxRetries: 5 }); }
