// The REAL Rider code is cut out of website/admin.html and executed in a vm sandbox with a stub DOM.
// `db` (Firestore) is a Proxy that throws on ANY access during rider actions, so a Firestore write or fallback fails the test.
// This is NOT a browser test: layout, CSS and real clicks are not exercised (reported as NOT RUN in the Phase 12 report).
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { existsSync, readFileSync } from "node:fs";

const HTML_PATH = new URL("../../website/admin.html", import.meta.url);
const present = existsSync(HTML_PATH);
const skip = !present && "website/admin.html not found next to backend/";
const html = present ? readFileSync(HTML_PATH, "utf8") : "";
const inline = present ? [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n") : "";

function cut(startMarker, endMarker) {
  const a = inline.indexOf(startMarker), b = inline.indexOf(endMarker, a + 1);
  assert.ok(a >= 0 && b > a, `markers not found: ${startMarker} .. ${endMarker}`);
  return inline.slice(a, b);
}
const ESC = /^const esc=.*$/m.exec(inline)?.[0] ?? "";
const RLAB = /^const RLAB=.*$/m.exec(inline)?.[0] ?? "";
const RDOC = /^const RDOC=.*$/m.exec(inline)?.[0] ?? "";
const BLOCK_RENDER = present ? cut("// ---- Phase 12: every Rider state change", "async function reviewRider(id,box){") : "";
const BLOCK_REVIEW = present ? cut("async function reviewRider(id,box){", "$('#rf').onsubmit=async e=>{") : "";
const BLOCK_CLICK = present ? cut("$('#rshowArch').onchange=drawRiders;", "// ===== Rider cash (admin) =====") : "";

function el() { return { innerHTML: "", textContent: "", hidden: false, checked: false, value: "", style: {}, dataset: {}, onclick: null, onchange: null, focused: false, focus() { this.focused = true; }, querySelector() { return (this._ta ||= el()); }, querySelectorAll() { return []; } }; }
const forbidFirestore = () => new Proxy({}, { get(_, prop) { throw new Error(`Firestore must not be used (accessed .${String(prop)})`); } });

function page({ riders = [], api = {}, db = forbidFirestore(), confirmAnswer = true } = {}) {
  const els = new Map(); const toasts = []; const state = { loads: 0, confirms: [] };
  const $ = sel => { if (!els.has(sel)) els.set(sel, el()); return els.get(sel); };
  const calls = [];
  const CholvoAdminApi = {
    reviewRiderKyc: (...a) => { calls.push(["reviewRiderKyc", ...a]); return (api.reviewRiderKyc || (async () => ({ ok: true })))(...a); },
    setRiderState: (...a) => { calls.push(["setRiderState", ...a]); return (api.setRiderState || (async () => ({ ok: true, changed: true })))(...a); }
  };
  const sandbox = { $, toast: t => toasts.push(t), CholvoAdminApi, riders, db, loadRiders: async () => { state.loads++; }, confirm: m => { state.confirms.push(m); return confirmAnswer; }, Set, String, Promise, Array, Object, RegExp };
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(`${ESC}\n${RLAB}\n${RDOC}\n${BLOCK_RENDER}\n${BLOCK_REVIEW}\n${BLOCK_CLICK}\nglobalThis.__rider={riderState,riderButtons,drawRiders,riderMsg,riderCall,riderBusy,approveRider,reviewRider,riderReasonOk};`, sandbox, { filename: "admin.html(rider section)" });
  return { ...sandbox.__rider, els, $, toasts, calls, state, sandbox, setRiders: list => { sandbox.riders = list; } };
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const gate = () => { let release; const p = new Promise(r => { release = r; }); return { p, release }; };
const btnFor = (label, card) => { const b = { disabled: false, textContent: label, closest: sel => (sel === ".card" ? card : null) }; card.buttons.push(b); return b; };
const makeCard = () => ({ buttons: [], querySelectorAll() { return this.buttons; } });
const labels = h => [...h.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1]);

const LEG = (o = {}) => ({ id: "legacy-rider-0001", name: "Rafi", phone: "01700000001", approvalStatus: "APPROVED", active: true, isOnline: false, authUid: "legacy-rider-0001", privacyAccepted: true, riderCode: "10001", ...o });
const CAN = (o = {}) => ({ id: "canon-rider-0001", name: "Canon", phone: "+8801700000002", schemaVersion: 1, status: "active", approvalStatus: "APPROVED", active: true, verification: { status: "approved", documents: [{ type: "national_id" }] }, ...o });
const NOLOGIN = (o = {}) => ({ id: "NoLoginRiderDocId0001", name: "Phone Rider", phone: "01700000009", active: true, ...o });

test("extraction: the rider section really is in the inline script and parses", { skip }, () => {
  assert.ok(BLOCK_RENDER.length > 500 && BLOCK_REVIEW.length > 300 && BLOCK_CLICK.length > 300);
  new vm.Script(inline, { filename: "admin.html inline" }); // syntax of the whole inline script
});

test("riderState: legacy and canonical riders map to the same labels, failing closed like the server", { skip }, () => {
  const { riderState: s } = page();
  assert.deepEqual(JSON.parse(JSON.stringify(s(LEG()))), { login: true, st: "APPROVED", blocked: false, paused: false, archived: false });
  assert.equal(s(LEG({ approvalStatus: undefined })).st, "PENDING"); assert.equal(s(LEG({ approvalStatus: "BLOCKED" })).blocked, true); assert.equal(s(LEG({ approvalStatus: "REJECTED" })).st, "REJECTED");
  assert.equal(s(LEG({ active: false })).paused, true); assert.equal(s(LEG({ archived: true })).archived, true);
  assert.equal(s(NOLOGIN()).login, false); assert.equal(s(LEG({ authUid: "someone-else-id" })).login, false, "authUid must equal the document id");
  for (const [status, st] of [["active", "APPROVED"], ["pending_verification", "PENDING"], ["verification_submitted", "PENDING"], ["rejected", "REJECTED"], ["suspended", "BLOCKED"], ["weird", "BLOCKED"]]) assert.equal(s(CAN({ status })).st, st, status);
  assert.equal(s(CAN({ approvalStatus: "BLOCKED" })).st, "BLOCKED", "a BLOCKED legacy mirror on an active canonical rider is treated as blocked");
  assert.equal(s(CAN({ approvalStatus: "REJECTED" })).st, "REJECTED"); assert.equal(s(CAN()).login, true);
});

test("buttons: each state offers exactly the actions the server allows; Approve is never offered for approved/blocked/rejected riders; there is no Delete", { skip }, () => {
  const p = page(); const L = r => labels(p.riderButtons(r, p.riderState(r)));
  assert.deepEqual(L(LEG({ approvalStatus: "PENDING" })), ["Review details", "Approve", "Reject", "Block", "Deactivate", "Archive"]);
  assert.deepEqual(L(LEG()), ["Review details", "Set pending", "Block", "Deactivate", "Archive"]);
  assert.deepEqual(L(LEG({ approvalStatus: "REJECTED" })), ["Review details", "Set pending", "Block", "Deactivate", "Archive"]);
  assert.deepEqual(L(LEG({ approvalStatus: "BLOCKED" })), ["Review details", "Unblock", "Deactivate", "Archive"]);
  assert.deepEqual(L(LEG({ active: false })), ["Review details", "Set pending", "Block", "Activate", "Archive"]);
  assert.deepEqual(L(LEG({ archived: true })), ["Restore"]);
  assert.deepEqual(L(NOLOGIN()), ["Deactivate", "Archive"]); assert.deepEqual(L(NOLOGIN({ active: false })), ["Activate", "Archive"]); assert.deepEqual(L(NOLOGIN({ archived: true })), ["Restore"]);
  assert.deepEqual(L(CAN()), ["Review details", "Set pending", "Block", "Deactivate", "Archive"]);
  assert.deepEqual(L(CAN({ status: "verification_submitted", approvalStatus: "PENDING" })), ["Review details", "Approve", "Reject", "Block", "Deactivate", "Archive"]);
  for (const r of [LEG(), LEG({ approvalStatus: "BLOCKED" }), CAN(), NOLOGIN()]) assert.ok(!L(r).some(x => /delete/i.test(x)));
  assert.ok(!L(LEG({ privacyAccepted: false, approvalStatus: "PENDING" })).includes("Review details"), "no details button without KYC data");
});

test("drawRiders: archived riders hidden by default, counted in the toggle label, shown on request; names are HTML-escaped; code and badges shown", { skip }, () => {
  const p = page(); const list = [LEG({ name: "<img src=x onerror=alert(1)>" }), LEG({ id: "arch-rider-00001", name: "Gone", archived: true, approvalStatus: "BLOCKED", active: false, riderCode: "10002" }), LEG({ id: "pause-rider-0001", name: "Paused", active: false })];
  p.setRiders(list); p.drawRiders();
  const out = p.$("#rdlist").innerHTML;
  assert.ok(!out.includes("<img"), "XSS: raw markup must not reach the page"); assert.ok(out.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!out.includes("Gone")); assert.equal(p.$("#rshowArchL").textContent, "Show archived riders (1)");
  assert.ok(out.includes("#10001 · ")); assert.ok(out.includes("Inactive"));
  p.$("#rshowArch").checked = true; p.drawRiders(); const all = p.$("#rdlist").innerHTML;
  assert.ok(all.includes("Gone") && all.includes("Archived") && all.includes("ARCHIVED"));
  p.setRiders([LEG({ archived: true })]); p.$("#rshowArch").checked = false; p.drawRiders(); assert.match(p.$("#rdlist").innerHTML, /No active riders/);
  p.setRiders([]); p.drawRiders(); assert.match(p.$("#rdlist").innerHTML, /No riders yet/);
  p.setRiders([NOLOGIN()]); p.drawRiders(); assert.match(p.$("#rdlist").innerHTML, /no app login/);
});

test("drawRiders: the reject panel (reason box) exists for every rider card but is hidden until Reject is pressed", { skip }, () => {
  const p = page({ riders: [LEG({ approvalStatus: "PENDING" })] }); p.drawRiders(); const out = p.$("#rdlist").innerHTML;
  assert.match(out, /<div id="rrj-legacy-rider-0001" hidden/); assert.match(out, /<textarea id="rrjt-legacy-rider-0001"[^>]*maxlength="240"/); assert.match(out, /data-rrjok="legacy-rider-0001"/); assert.match(out, /required, at least 5 characters/);
});

test("riderCall: success shows the message, refreshes the list once and releases the lock", { skip }, async () => {
  const p = page(); const card = makeCard(); const a = btnFor("Block", card), b = btnFor("Archive", card);
  await p.riderCall("r1", a, async () => ({ changed: true }), () => "Done!");
  assert.deepEqual(p.toasts, ["Done!"]); assert.equal(p.state.loads, 1); assert.equal(p.riderBusy.size, 0);
});

test("riderCall: while a request runs ALL buttons of that card are disabled, the clicked one says Working…, and a second click is refused (one request only)", { skip }, async () => {
  const p = page(); const card = makeCard(); const a = btnFor("Block", card), b = btnFor("Archive", card); const g = gate(); let started = 0;
  const first = p.riderCall("r1", a, async () => { started++; await g.p; return {}; }, () => "ok");
  await flush(); assert.equal(a.disabled, true); assert.equal(b.disabled, true); assert.equal(a.textContent, "Working…");
  await p.riderCall("r1", b, async () => { started++; return {}; }, () => "second");
  assert.equal(started, 1, "the duplicate click must not start a second request"); assert.match(p.toasts.at(-1), /Please wait/);
  g.release(); await first; assert.equal(p.state.loads, 1); assert.equal(p.riderBusy.size, 0);
});

test("riderCall: a failure shows the error, restores the buttons and label, does NOT refresh as if it worked, and never touches Firestore", { skip }, async () => {
  const p = page(); const card = makeCard(); const a = btnFor("Block", card), b = btnFor("Archive", card);
  await p.riderCall("r1", a, async () => { throw new Error("This rider is blocked. Unblock the rider first."); }, () => "never");
  assert.deepEqual(p.toasts, ["This rider is blocked. Unblock the rider first."]); assert.equal(a.disabled, false); assert.equal(b.disabled, false); assert.equal(a.textContent, "Block");
  assert.equal(p.state.loads, 0); assert.equal(p.riderBusy.size, 0);
  await p.riderCall("r1", a, async () => { throw {}; }, () => "never"); assert.equal(p.toasts.at(-1), "Could not update rider.");
  await p.riderCall("r1", a, () => { throw new Error("sync failure from validation"); }, () => "never"); assert.equal(p.toasts.at(-1), "sync failure from validation");
});

test("riderCall: different riders can run at the same time; the lock is per rider", { skip }, async () => {
  const p = page(); const g = gate(); const c1 = makeCard(), c2 = makeCard(); let n = 0;
  const first = p.riderCall("r1", btnFor("Block", c1), async () => { n++; await g.p; return {}; }, () => "1");
  await flush(); await p.riderCall("r2", btnFor("Block", c2), async () => { n++; return {}; }, () => "2"); assert.equal(n, 2); g.release(); await first;
});

test("riderMsg: warns about a live delivery, explains KYC-review outcomes and no-ops", { skip }, () => {
  const { riderMsg: m } = page();
  assert.match(m("block", { changed: true, activeDelivery: { deliveryId: "d1", status: "picked_up" } }), /WARNING.*picked up.*NOT cancelled/);
  assert.match(m("block", { changed: true }), /blocked and forced offline/); assert.doesNotMatch(m("block", { changed: true }), /WARNING/);
  assert.match(m("unblock", { changed: true, requiresKycReview: true, status: "pending_verification" }), /NOT active.*pending verification/);
  assert.match(m("unblock", { changed: true, requiresKycReview: false, active: false }), /Still inactive: press Activate/);
  assert.match(m("block", { changed: false }), /already in that state/); assert.match(m("archive", { changed: true }), /nothing|kept/i); assert.match(m("archive", { changed: true }), /Firebase Authentication/);
  assert.match(m("restore", { changed: true }), /still blocked/i); assert.match(m("reopen_review", { changed: true }), /KYC must be approved again/); assert.match(m("activate", { changed: true }), /activated/);
});

// -------------------------------------------------------- the real click handler
function click(p, matches) { const target = { closest: sel => matches[sel] ?? null }; return p.$("#rdlist").onclick({ target }); }
const bt = (ds, text = "x") => ({ dataset: ds, textContent: text, disabled: false, closest: () => null });

test("click: Approve calls ONLY the KYC API (id, 'approve'); the old client transaction is gone; Firestore untouched", { skip }, async () => {
  const p = page({ riders: [LEG({ approvalStatus: "PENDING" })] });
  await click(p, { "button[data-rap]": bt({ rap: "legacy-rider-0001" }, "Approve") }); await flush();
  assert.deepEqual(p.calls, [["reviewRiderKyc", "legacy-rider-0001", "approve"]]); assert.match(p.toasts[0], /Rider approved/); assert.equal(p.state.loads, 1);
  const noComments = (BLOCK_RENDER + BLOCK_CLICK + BLOCK_REVIEW).replace(/^\s*\/\/.*$/gm, "");
  assert.equal(/runTransaction|riderCounter|tx\.set/.test(noComments), false, "no client-side riderCode allocation remains");
  await p.approveRider("rid-0000000001"); assert.deepEqual(p.calls.at(-1), ["reviewRiderKyc", "rid-0000000001", "approve"]);
});

test("click: Reject opens the reason panel; too-short reasons are refused locally; a good reason is sent trimmed; Cancel closes the panel", { skip }, async () => {
  const p = page({ riders: [LEG({ approvalStatus: "PENDING" })] }); const id = "legacy-rider-0001";
  const panel = p.$(`#rrj-${id}`); panel.hidden = true;
  await click(p, { "button[data-rrj]": bt({ rrj: id }, "Reject") }); assert.equal(panel.hidden, false); assert.equal(panel.querySelector("textarea").focused, true); assert.equal(p.calls.length, 0, "opening the panel sends nothing");
  const ta = p.$(`#rrjt-${id}`);
  for (const bad of ["", "   ", "abc", "....", "!!!!!"]) { ta.value = bad; await click(p, { "button[data-rrjok]": bt({ rrjok: id }, "Confirm reject") }); }
  assert.equal(p.calls.length, 0, "meaningless reasons never reach the API"); assert.ok(p.toasts.every(t => /specific reason/.test(t))); assert.equal(ta.focused, true);
  ta.value = "   NID photo is blurry  "; await click(p, { "button[data-rrjok]": bt({ rrjok: id }, "Confirm reject") }); await flush();
  assert.deepEqual(p.calls, [["reviewRiderKyc", id, "reject", "NID photo is blurry"]]); assert.match(p.toasts.at(-1), /Rider rejected/);
  await click(p, { "button[data-rrjcancel]": bt({ rrjcancel: id }) }); assert.equal(panel.hidden, true);
});

test("click: state buttons call setRiderState with the right action; Block/Set pending/Archive ask for confirmation, declining sends nothing", { skip }, async () => {
  const id = "legacy-rider-0001";
  for (const action of ["block", "unblock", "activate", "deactivate", "reopen_review", "archive", "restore"]) {
    const p = page({ riders: [LEG()], api: { setRiderState: async () => ({ ok: true, changed: true }) } });
    await click(p, { "button[data-rst]": bt({ rst: `${id}|${action}` }) }); await flush();
    assert.deepEqual(p.calls, [["setRiderState", id, action]], action);
    assert.equal(p.state.confirms.length, ["block", "reopen_review", "archive"].includes(action) ? 1 : 0, `confirm for ${action}`);
    assert.equal(p.state.loads, 1);
  }
  for (const action of ["block", "reopen_review", "archive"]) { const p = page({ confirmAnswer: false }); await click(p, { "button[data-rst]": bt({ rst: `${id}|${action}` }) }); await flush(); assert.equal(p.calls.length, 0, `declined ${action}`); assert.equal(p.state.loads, 0); }
  const p = page(); await click(p, { "button[data-rst]": bt({ rst: `${id}|archive` }) }); assert.match(p.state.confirms[0], /nothing is deleted/); assert.match(p.state.confirms[0], /Firebase Authentication/);
});

test("click: when the API fails the admin sees the server message, nothing is written anywhere, the list is not refreshed as success", { skip }, async () => {
  const p = page({ riders: [LEG()], api: { setRiderState: async () => { throw new Error("This rider still has an active delivery. Reassign or finish it first."); } } });
  const card = makeCard(); const b = btnFor("Archive", card); b.dataset = { rst: "legacy-rider-0001|archive" };
  await click(p, { "button[data-rst]": b }); await flush();
  assert.deepEqual(p.toasts, ["This rider still has an active delivery. Reassign or finish it first."]); assert.equal(p.state.loads, 0); assert.equal(b.disabled, false); assert.equal(b.textContent, "Archive");
});

test("click: double-clicking an action sends ONE request", { skip }, async () => {
  const g = gate(); let sent = 0; const p = page({ api: { setRiderState: async () => { sent++; await g.p; return { changed: true }; } } });
  const card = makeCard(); const b = btnFor("Deactivate", card); b.dataset = { rst: "legacy-rider-0001|deactivate" };
  const one = click(p, { "button[data-rst]": b }); await flush(); const two = click(p, { "button[data-rst]": b }); await flush();
  assert.equal(sent, 1); g.release(); await one; await two;
});

// -------------------------------------------------------- Review details (reads only, private papers)
function reviewPage({ rider, docs, failRead = false }) {
  const db = { collection: path => ({ get: async () => { if (failRead) throw new Error("permission-denied"); return { docs: Object.entries(docs || {}).map(([id, data]) => ({ id, data: () => ({ data }) })) }; } }) };
  const p = page({ riders: [rider], db }); const box = el(); box.hidden = true; /* the real box starts with the hidden attribute */ return { p, box };
}
test("Review details: shows whether the KYC evidence is complete BEFORE the admin approves", { skip }, async () => {
  const img = "data:image/jpeg;base64,AAAA";
  let { p, box } = reviewPage({ rider: LEG({ approvalStatus: "PENDING", photo: img }), docs: { nidFront: img } }); await p.reviewRider("legacy-rider-0001", box);
  assert.match(box.innerHTML, /KYC evidence present/); assert.doesNotMatch(box.innerHTML, /incomplete/);
  ({ p, box } = reviewPage({ rider: LEG({ approvalStatus: "PENDING" }), docs: { nidFront: img } })); await p.reviewRider("legacy-rider-0001", box);
  assert.match(box.innerHTML, /KYC evidence incomplete, missing: Profile photo/); assert.match(box.innerHTML, /server will refuse approval/);
  ({ p, box } = reviewPage({ rider: LEG({ approvalStatus: "PENDING", photo: img }), docs: {} })); await p.reviewRider("legacy-rider-0001", box);
  assert.match(box.innerHTML, /missing: Document front/);
  ({ p, box } = reviewPage({ rider: LEG({ approvalStatus: "PENDING", photo: img }), docs: { nidFront: img }, failRead: true })); await p.reviewRider("legacy-rider-0001", box);
  assert.match(box.innerHTML, /Could not load the KYC papers/); assert.doesNotMatch(box.innerHTML, /KYC evidence present/, "a failed read must never look like complete evidence");
});

test("Review details: images only from in-page data URLs; private-storage KYC is listed but never linked; verification status and rejection reason are shown", { skip }, async () => {
  const img = "data:image/jpeg;base64,AAAA";
  let { p, box } = reviewPage({ rider: LEG({ approvalStatus: "PENDING", photo: img }), docs: { nidFront: img, nidBack: "https://evil.example/x.jpg" } }); await p.reviewRider("legacy-rider-0001", box);
  assert.ok(/src="data:image\/jpeg;base64,AAAA"/.test(box.innerHTML)); assert.ok(!/src="https?:/.test(box.innerHTML), "no remote/public image URLs"); assert.match(box.innerHTML, /Document back: missing/);
  ({ p, box } = reviewPage({ rider: CAN({ verification: { status: "rejected", rejectionReason: "Blurry <b>photo</b>", documents: [{ type: "national_id", storagePath: "rider-kyc/u/a.jpg" }] } }), docs: {} })); await p.reviewRider("canon-rider-0001", box);
  assert.match(box.innerHTML, /private storage: national_id/); assert.match(box.innerHTML, /never exposed through public links/); assert.ok(!/rider-kyc\//.test(box.innerHTML), "storage paths are not rendered");
  assert.match(box.innerHTML, /Verification: <b>rejected<\/b>/); assert.ok(box.innerHTML.includes("Blurry &lt;b&gt;photo&lt;/b&gt;"), "rejection reason is escaped");
  assert.doesNotMatch(box.innerHTML, /KYC evidence (present|incomplete)/, "legacy evidence notice is not shown for storage-based KYC");
  assert.equal(box.hidden, false, "first press opens the panel"); await p.reviewRider("canon-rider-0001", box); assert.equal(box.hidden, true, "pressing Review details again hides the panel");
});

// -------------------------------------------------------- static regression audit of the Rider section
test("audit: no Firestore WRITE remains in the Rider management section except the documented rider-without-login add", { skip }, () => {
  const section = cut("// ===== Riders (admin only) =====", "// ===== Rider cash (admin) =====");
  const writes = section.split("\n").filter(l => /\.(set|update|delete|add)\(|runTransaction|writeBatch/.test(l) && !/riderBusy/.test(l));
  assert.equal(writes.length, 1, writes.join("\n")); assert.match(writes[0], /db\.collection\('riders'\)\.add\(\{name,phone,active:true,createdAt:TS\}\)/);
  assert.match(section, /RETAINED direct write/); assert.ok(!/approvalStatus:\s*st|\.delete\(\)/.test(section));
});

test("audit: the Add-rider-with-login flow still goes through /api/create-rider and the riderCode display is kept", { skip }, () => {
  assert.match(inline, /fetch\('\/api\/create-rider'/); assert.ok(inline.includes("r.riderCode?'#'+esc(r.riderCode)+' · '"));
  assert.ok(/id="rf"/.test(html) && /id="rdlist"/.test(html) && /id="rshowArch"/.test(html));
});
