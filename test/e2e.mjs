import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/npm-tools/node_modules/playwright");
const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "test/dist");
const shots = path.join(root, "test/shots");
fs.mkdirSync(shots, { recursive: true });

// ---- tiny in-memory "database" server ----
const db = new Map();
const users = new Map();
const members = new Map();
const presenceRooms = new Map();
const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/q") {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      const body = JSON.parse(b);
      if (body.op && body.op.startsWith("p-")) {
        const room = presenceRooms.get(body.name) || new Map(); presenceRooms.set(body.name, room);
        if (body.op === "p-track") room.set(body.key, body.meta);
        if (body.op === "p-leave") room.delete(body.key);
        res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ data: Object.fromEntries(room) }));
      }
      const { op, filters, vals, uid } = body;
      const roleOf = (id, u) => { const r = db.get(id); if (!r) return "missing"; if (!r.owner) return "open"; if (r.owner === u) return "owner"; const m = members.get(id)?.get(u); return m ? m.role : "private"; };
      let out;
      if (op === "auth-up") {
        if (users.has(body.email)) out = { data: null, error: { message: "User already registered" } };
        else if (String(body.password).length < 6) out = { data: null, error: { message: "Password should be at least 6 characters" } };
        else { const u = { id: "u" + (users.size + 1), email: body.email, password: body.password }; users.set(body.email, u); out = { data: { id: u.id, email: u.email }, error: null }; }
      } else if (op === "auth-in") {
        const u = users.get(body.email);
        out = u && u.password === body.password ? { data: { id: u.id, email: u.email }, error: null } : { data: null, error: { message: "Invalid login credentials" } };
      } else if (op === "rpc") {
        const { name, args } = body; const ws = String(args.p_ws || "").toUpperCase();
        if (name === "access_for") out = { data: roleOf(ws, uid), error: null };
        else if (!uid) out = { data: null, error: { message: "not signed in" } };
        else if (name === "my_workspace") {
          let id = [...db].find(([, r]) => r.owner === uid)?.[0];
          if (!id) { id = "ACCT" + (db.size + 1); db.set(id, { state: args.p_state || {}, device: "Account", version: 1, owner: uid }); }
          out = { data: id, error: null };
        } else if (name === "join_workspace") {
          const r = db.get(ws);
          if (r && r.owner && r.owner !== uid) { const m = members.get(ws) || new Map(); members.set(ws, m); if (!m.has(uid)) m.set(uid, { email: [...users.values()].find((x) => x.id === uid).email, role: "viewer", added_at: Date.now() }); }
          out = { data: roleOf(ws, uid), error: null };
        } else if (name === "list_members") {
          out = { data: roleOf(ws, uid) === "owner" ? [...(members.get(ws) || new Map())].map(([user_id, m]) => ({ user_id, ...m })) : [], error: null };
        } else if (name === "set_member_role") {
          if (roleOf(ws, uid) !== "owner") out = { data: null, error: { message: "only the owner can change roles" } };
          else { const m = members.get(ws)?.get(args.p_user); if (m) m.role = args.p_role; out = { data: null, error: null }; }
        } else if (name === "remove_member") {
          if (roleOf(ws, uid) === "owner" || args.p_user === uid) members.get(ws)?.delete(args.p_user);
          out = { data: null, error: null };
        } else out = { data: null, error: { message: "unknown rpc" } };
      } else {
        const role = roleOf(filters?.id ?? vals?.id, uid);
        const row = db.get(filters?.id);
        if (op === "select") out = { data: row && ["open", "owner", "editor", "viewer"].includes(role) ? { state: row.state, device: row.device, version: row.version } : null, error: null };
        else if (op === "insert") {
          if (db.has(vals.id)) out = { data: null, error: { code: "23505" } };
          else (db.set(vals.id, { state: vals.state, device: vals.device, version: vals.version }), (out = { data: null, error: null }));
        } else if (op === "update") {
          if (row && ["open", "owner", "editor"].includes(role) && row.version === filters.version) { Object.assign(row, { state: vals.state, device: vals.device, version: vals.version }); out = { data: [{ version: row.version }], error: null }; }
          else out = { data: [], error: null };
        }
      }
      res.setHeader("content-type", "application/json"); res.end(JSON.stringify(out));
    });
    return;
  }
  const file = req.url.split("?")[0];
  if (file === "/" ) { res.setHeader("content-type", "text/html"); return res.end(`<!doctype html><html lang="en" data-theme="night"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StateSync Studio</title><link rel="stylesheet" href="/main.css"></head><body><div id="root"></div><script src="/main.js"></script></body></html>`); }
  const p = path.join(dist, file);
  if (fs.existsSync(p)) { res.setHeader("content-type", file.endsWith(".css") ? "text/css" : "text/javascript"); return res.end(fs.readFileSync(p)); }
  res.statusCode = 404; res.end("nope");
});
await new Promise((r) => server.listen(4173, r));
const URL = "http://localhost:4173/";

let pass = 0, fail = 0;
const errors = [];
let v3 = false;
const step = async (name, fn) => {
  if (process.env.V3 && !v3) return;
  try { await fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "->", String(e.message).replace(/\n+/g, " | ").slice(0, 400)); }
};
const ok = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };

const browser = await chromium.launch();
const newDevice = async (label, size = { width: 1280, height: 900 }, guest = true) => {
  const ctx = await browser.newContext({ viewport: size });
  if (guest) await ctx.addInitScript(() => { try { if (!localStorage.getItem("ss2-init")) { localStorage.setItem("ss2-init", "1"); localStorage.setItem("ss2-mode", "guest"); } } catch {} });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${label} console: ${m.text()}`); });
  return { ctx, page };
};
const A = await newDevice("A");
const pa = A.page;
let code = "";

await step("A: fresh visit opens a new workspace on the Design stage", async () => {
  await pa.goto(URL);
  await pa.getByRole("heading", { name: "Sales Overview" }).first().waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
  await pa.getByLabel("Dashboard title").waitFor({ timeout: 5000 });
  ok((await pa.getByLabel("Dashboard title").inputValue()) === "Sales Overview");
  ok((await pa.locator("article.widget").count()) === 6, "expected 6 widgets");
  ok(await pa.getByRole("navigation", { name: "Workflow stages" }).isVisible());
  code = (await pa.locator("footer code").innerText()).trim();
  ok(code.length === 6, "workspace code " + code);
});

await step("A: auto-saves to the cloud", async () => {
  await pa.waitForFunction(() => document.body.innerText.includes("All changes saved"), null, { timeout: 5000 });
  ok(db.has(code), "row exists in cloud");
});

await step("A: adding a widget and editing its title saves", async () => {
  await pa.getByRole("button", { name: "Table", exact: true }).click();
  ok((await pa.locator("article.widget").count()) === 7);
  const title = pa.getByRole("tabpanel").getByLabel("Title");
  await title.fill("Pipeline deals");
  await pa.waitForFunction((c) => true, code);
  await pa.waitForTimeout(1500);
  ok(db.get(code).version >= 2, "cloud version " + db.get(code).version);
  ok(JSON.stringify(db.get(code).state).includes("Pipeline deals"));
});

await step("A: stage thread moves to Configure and the tab is Edit", async () => {
  await pa.getByRole("navigation", { name: "Workflow stages" }).getByRole("button", { name: /Configure/ }).click();
  await pa.waitForTimeout(300);
  ok((await pa.locator(".shell").getAttribute("data-stage")) === "configure");
  ok(await pa.getByRole("tab", { name: "Edit" }).getAttribute("aria-selected") === "true");
});

await step("A: scratchpad calculator shows results", async () => {
  await pa.getByRole("tab", { name: "Calc" }).click();
  await pa.getByLabel("Scratchpad calculations").fill("# plan\n48.2 * 1.12\n(8420 + 600) / 3\n1/0");
  const txt = await pa.getByRole("tabpanel").innerText();
  ok(txt.includes("= 53.984"), "53.984 missing: " + txt);
  ok(txt.includes("= 3,006.667"), "second result missing: " + txt);
  ok(txt.includes("Cannot divide by zero"), "error message missing");
  await pa.waitForTimeout(1500);
});

// ---- device B opens the same workspace via share link ----
const B = await newDevice("B");
const pb = B.page;
await step("B: share link shows Welcome back with A's exact state", async () => {
  await pb.goto(URL + "?ws=" + code);
  await pb.getByRole("heading", { name: "Welcome back" }).waitFor({ timeout: 6000 });
  const txt = await pb.locator("main").innerText();
  ok(txt.includes("Stage: Configure"), "stage missing: " + txt);
  ok(txt.includes("Scratchpad: 3 calculations") || txt.includes("Scratchpad: 2 calculations"), "scratch line missing: " + txt);
  ok(!(await pb.url()).includes("ws="), "ws param should be stripped");
  await pb.screenshot({ path: path.join(shots, "welcome-desktop.png") });
});
await step("B: Resume restores stage, tab and widgets", async () => {
  await pb.getByRole("button", { name: "Resume where I left off" }).click();
  await pb.getByLabel("Dashboard title").waitFor();
  ok((await pb.locator("article.widget").count()) === 7);
  ok((await pb.locator(".shell").getAttribute("data-stage")) === "configure");
  ok(await pb.getByRole("tab", { name: "Calc" }).getAttribute("aria-selected") === "true");
  ok((await pb.getByLabel("Scratchpad calculations").inputValue()).includes("48.2 * 1.12"));
});

await step("Live update: B edits a widget, A sees it without refreshing", async () => {
  await pb.getByRole("tab", { name: "Edit" }).click();
  await pb.locator("article.widget").first().click();
  await pb.getByRole("tabpanel").getByLabel("Title").fill("Revenue (B)");
  await pa.waitForFunction(() => [...document.querySelectorAll("article.widget")].some((a) => a.innerText.includes("Revenue (B)")), null, { timeout: 6000 });
  const toast = await pa.locator(".toast").innerText().catch(() => "");
  ok(toast.includes("Updated live"), "toast: " + toast);
});

await step("Different widgets edited on both devices merge with no conflict", async () => {
  await pa.getByRole("tab", { name: "Edit" }).click();
  await pa.locator("article.widget").nth(1).click();
  await pa.getByRole("tabpanel").getByLabel("Title").fill("Users (A)");
  await pa.waitForTimeout(1500);
  await pb.waitForFunction(() => [...document.querySelectorAll("article.widget")].some((a) => a.innerText.includes("Users (A)")), null, { timeout: 6000 });
  ok((await pb.locator("article.widget").first().innerText()).includes("Revenue (B)"));
});

await step("Offline conflict: both edit the same widget, A returns online and chooses", async () => {
  await pa.getByRole("tab", { name: "Demo" }).click();
  await pa.getByRole("button", { name: "Go offline" }).click();
  await pa.waitForFunction(() => document.body.innerText.includes("You are offline"));
  await pa.locator("article.widget").nth(2).click();
  await pa.getByRole("tab", { name: "Edit" }).click();
  await pa.getByRole("tabpanel").getByLabel("Title").fill("Region (A offline)");
  await pa.waitForFunction(() => document.body.innerText.includes("Waiting to sync: Edited"), null, { timeout: 3000 });
  await pb.locator("article.widget").nth(2).click();
  await pb.getByRole("tab", { name: "Edit" }).click();
  await pb.getByRole("tabpanel").getByLabel("Title").fill("Region (B)");
  await pb.waitForTimeout(1500);
  await pa.getByRole("tab", { name: "Demo" }).click();
  await pa.getByRole("button", { name: "Come back online" }).click();
  await pa.getByRole("heading", { name: "Two versions found" }).waitFor({ timeout: 6000 });
  const txt = await pa.locator("main").innerText();
  ok(txt.includes("Region (A offline)") && txt.includes("Region (B)"), "both versions shown: " + txt);
  await pa.screenshot({ path: path.join(shots, "conflict-desktop.png") });
  ok(await pa.getByRole("button", { name: "Apply my choices" }).isDisabled());
  await pa.getByLabel(/Keep both/).check({ force: true });
  await pa.getByRole("button", { name: "Apply my choices" }).click();
  await pa.getByLabel("Dashboard title").waitFor();
  ok((await pa.locator("article.widget").count()) === 8, "keep both adds a widget, got " + (await pa.locator("article.widget").count()));
  await pa.waitForFunction(() => document.body.innerText.includes("All changes saved"), null, { timeout: 5000 });
  await pb.waitForFunction(() => document.querySelectorAll("article.widget").length === 8, null, { timeout: 6000 });
});

await step("Demo: 'Edit from Tablet-B' creates a live update", async () => {
  await pa.getByRole("tab", { name: "Demo" }).click();
  await pa.locator("article.widget").first().click();
  await pa.getByRole("tab", { name: "Demo" }).click();
  await pa.getByRole("button", { name: "Edit from Tablet-B" }).click();
  await pa.waitForFunction(() => [...document.querySelectorAll("article.widget")].some((a) => a.innerText.includes("edited on Tablet-B")), null, { timeout: 6000 });
});

await step("Crash and recovery: page breaks, one click restores the exact state", async () => {
  await pa.getByRole("tab", { name: "Calc" }).click();
  await pa.getByLabel("Scratchpad calculations").fill("2+2 before crash");
  await pa.getByLabel("Scratchpad calculations").fill("7*6");
  await pa.waitForTimeout(900);
  await pa.getByRole("tab", { name: "Demo" }).click();
  await pa.getByRole("button", { name: "Crash now" }).click();
  await pa.getByRole("heading", { name: "Something broke" }).waitFor({ timeout: 4000 });
  await pa.screenshot({ path: path.join(shots, "crash.png") });
  await pa.getByRole("button", { name: "Restore my exact state" }).click();
  await pa.getByRole("heading", { name: "Welcome back" }).waitFor({ timeout: 6000 });
  ok((await pa.locator("main").innerText()).includes("Stage: Configure"));
  await pa.getByRole("button", { name: "Resume where I left off" }).click();
  await pa.getByRole("tab", { name: "Calc" }).click();
  ok((await pa.getByLabel("Scratchpad calculations").inputValue()) === "7*6");
});

await step("Publish wizard keeps its step and publishes", async () => {
  await pa.getByRole("navigation", { name: "Workflow stages" }).getByRole("button", { name: /Review/ }).click();
  await pa.getByRole("heading", { name: "Before you publish" }).waitFor();
  await pa.getByRole("button", { name: "Continue to publish" }).click();
  await pa.getByLabel("Name shown to viewers").fill("Weekly sales");
  await pa.getByRole("button", { name: "Next" }).click();
  await pa.getByRole("button", { name: "Next" }).click();
  ok((await pa.locator("main").innerText()).includes("Name: Weekly sales"));
  await pa.waitForTimeout(1500);
  ok(JSON.stringify(db.get(code).state).includes('"wizardStep":3'), "wizard step synced");
  await pa.screenshot({ path: path.join(shots, "publish-desktop.png") });
  await pa.getByRole("button", { name: "Publish dashboard" }).click();
  await pa.getByRole("heading", { name: "Published" }).waitFor();
});

await step("Viewer role disables editing", async () => {
  await pa.getByRole("tab", { name: "Access" }).click();
  await pa.getByRole("button", { name: "Viewer" }).click();
  await pa.getByRole("navigation", { name: "Workflow stages" }).getByRole("button", { name: /Design/ }).click();
  ok(await pa.getByLabel("Dashboard title").isDisabled());
  ok(await pa.getByRole("button", { name: "Table", exact: true }).isDisabled());
  await pa.getByRole("tab", { name: "Access" }).click();
  await pa.getByRole("button", { name: "Editor" }).click();
});

await step("Day theme, large text, high contrast switches apply", async () => {
  await pa.getByRole("button", { name: "Day" }).click();
  await pa.getByLabel("High contrast").check();
  await pa.getByLabel("Large text").check();
  ok((await pa.evaluate(() => document.documentElement.dataset.theme)) === "day");
  ok((await pa.evaluate(() => document.documentElement.dataset.large)) === "yes");
  await pa.screenshot({ path: path.join(shots, "day-large.png") });
  await pa.getByRole("button", { name: "Night" }).click();
  await pa.getByLabel("High contrast").uncheck();
  await pa.getByLabel("Large text").uncheck();
});

await step("Sync tab shows version, waiting list and event log", async () => {
  await pa.getByRole("tab", { name: "Sync" }).click();
  const txt = await pa.getByRole("tabpanel").innerText();
  ok(txt.includes("Cloud version") && txt.includes("Event log") && txt.includes("Saved to the cloud"), txt.slice(0, 300));
});

// ---- v2 features ----
await step("Devices strip: A sees device B here, and the Sync tab lists both", async () => {
  await pa.waitForFunction(() => document.querySelector(".peers")?.getAttribute("aria-label")?.includes("1 other device"), null, { timeout: 6000 });
  await pa.getByRole("tab", { name: "Sync" }).click();
  await pa.waitForFunction(() => document.querySelector('[role="tabpanel"]')?.innerText.includes("Devices here now (2)"), null, { timeout: 5000 });
  ok((await pa.getByRole("tabpanel").innerText()).includes("This device"));
  ok((await pa.locator("svg.qr path").count()) === 1, "QR code missing");
  await pa.screenshot({ path: path.join(shots, "sync-tab.png") });
  await pa.locator(".qr-box").screenshot({ path: path.join(shots, "qr-box.png") });
});

await step("History: restore points are listed and Restore (with Undo) works", async () => {
  await pa.getByLabel("Dashboard title").fill("Alpha");
  await pa.getByRole("tab", { name: "History" }).click();
  await pa.getByRole("button", { name: "Save a restore point now" }).click();
  await pa.getByLabel("Dashboard title").fill("Beta");
  const txt = await pa.getByRole("tabpanel").innerText();
  ok(txt.includes("Published the dashboard") && txt.includes("Reached the"), "history entries: " + txt.slice(0, 300));
  await pa.screenshot({ path: path.join(shots, "history.png") });
  await pa.getByRole("tabpanel").locator("li", { hasText: "Saved by you" }).first().getByRole("button", { name: "Restore this" }).click();
  ok((await pa.getByLabel("Dashboard title").inputValue()) === "Alpha", "restored title");
  await pa.locator(".toast").getByRole("button", { name: "Undo" }).click();
  ok((await pa.getByLabel("Dashboard title").inputValue()) === "Beta", "undo returns to Beta");
});

await step("While you were away: a returning device is told what changed", async () => {
  await pb.close();
  await pa.getByLabel("Dashboard title").fill("Changed while B was away");
  await pa.waitForFunction(() => document.body.innerText.includes("All changes saved"), null, { timeout: 5000 });
  await pa.waitForTimeout(800);
  const pb2 = await B.ctx.newPage();
  pb2.on("pageerror", (e) => errors.push(`B2 pageerror: ${e.message}`));
  await pb2.goto(URL);
  await pb2.getByRole("heading", { name: "Welcome back" }).waitFor({ timeout: 6000 });
  const txt = await pb2.locator("main").innerText();
  ok(txt.includes("While you were away"), "away card missing: " + txt);
  ok(/made \d+ change/.test(txt) && txt.includes("dashboard title"), "away changes missing: " + txt);
  await pb2.screenshot({ path: path.join(shots, "welcome-away.png") });
  await pb2.getByRole("button", { name: "Resume where I left off" }).click();
  await pb2.getByLabel("Dashboard title").waitFor();
  ok((await pb2.getByLabel("Dashboard title").inputValue()) === "Changed while B was away");
  globalThis.pb2 = pb2;
});

await step("Two tabs on the same device stay in step", async () => {
  const pb2 = globalThis.pb2;
  const pb3 = await B.ctx.newPage();
  pb3.on("pageerror", (e) => errors.push(`B3 pageerror: ${e.message}`));
  await pb3.goto(URL);
  await pb3.getByRole("button", { name: "Resume where I left off" }).click();
  await pb3.getByLabel("Dashboard title").waitFor();
  await pb2.getByLabel("Dashboard title").fill("Typed in tab one");
  await pb3.waitForFunction(() => document.querySelector('input[aria-label="Dashboard title"]').value === "Typed in tab one", null, { timeout: 4000 });
  // and each tab keeps its own place
  await pb3.getByRole("navigation", { name: "Workflow stages" }).getByRole("button", { name: /Review/ }).click();
  await pb2.waitForTimeout(600);
  ok((await pb2.locator(".shell").getAttribute("data-stage")) !== "review", "other tab should keep its own stage");
  await pb3.close();
});

await step("Command bar: Ctrl+K, type, Enter jumps to a stage", async () => {
  await pa.keyboard.press("Control+k");
  await pa.getByRole("dialog", { name: "Command bar" }).waitFor({ timeout: 2000 });
  await pa.keyboard.type("review");
  await pa.screenshot({ path: path.join(shots, "palette.png") });
  await pa.keyboard.press("Enter");
  await pa.waitForTimeout(300);
  ok((await pa.locator(".shell").getAttribute("data-stage")) === "review", "stage should be review");
  ok(!(await pa.getByRole("dialog", { name: "Command bar" }).isVisible().catch(() => false)), "palette should close");
});

await step("Recovers when the cloud copy was deleted (no stuck 'Cloud unreachable')", async () => {
  db.clear();
  await pa.getByLabel("Dashboard title").fill("After the cloud was wiped");
  await pa.waitForFunction(() => document.body.innerText.includes("All changes saved"), null, { timeout: 9000 });
  await pa.waitForTimeout(500);
  ok(db.size === 1, "row should be created again, rows: " + db.size);
  ok([...db.values()][0].state.title === "After the cloud was wiped", "new row should hold the latest title");
});

// ---- visuals ----
await step("Screenshots: design stage desktop + mobile", async () => {
  await pa.getByRole("navigation", { name: "Workflow stages" }).getByRole("button", { name: /Design/ }).click();
  await pa.waitForTimeout(900);
  await pa.screenshot({ path: path.join(shots, "design-desktop.png"), fullPage: false });
  const M = await newDevice("M", { width: 390, height: 844 });
  await M.page.goto(URL + "?ws=" + code);
  await M.page.getByRole("button", { name: "Resume where I left off" }).click();
  await M.page.waitForTimeout(800);
  await M.page.screenshot({ path: path.join(shots, "design-mobile.png") });
  const overflow = await M.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  ok(!overflow, "mobile page scrolls sideways");
});


// ================= version 3: accounts, six stages, data, sharing =================
v3 = true;
const stageNav = (pg) => pg.getByRole("navigation", { name: "Workflow stages" });
const submitBtn = (pg) => pg.locator("form button[type=submit]");
const signUpAs = async (pg, email, pw) => {
  await pg.getByRole("button", { name: "Create account", exact: true }).first().click();
  await pg.getByLabel("Email").fill(email);
  await pg.getByLabel("Password", { exact: true }).fill(pw);
  await submitBtn(pg).click();
};
const signInAs = async (pg, email, pw) => {
  await pg.getByLabel("Email").fill(email);
  await pg.getByLabel("Password", { exact: true }).fill(pw);
  await submitBtn(pg).click();
};
const L = await newDevice("Laptop", { width: 1280, height: 900 }, false);
const pl = L.page;
let acct = "", shareUrl = "";

await step("Sign-in screen: shown first, validates input, offers guest mode", async () => {
  await pl.goto(URL);
  await pl.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 5000 });
  ok(await pl.getByRole("button", { name: /Continue as guest/ }).isVisible(), "guest button");
  await pl.screenshot({ path: path.join(shots, "auth-desktop.png") });
  await pl.getByLabel("Email").fill("not-an-email");
  await pl.getByLabel("Password", { exact: true }).fill("123456");
  await submitBtn(pl).click();
  ok(await pl.getByRole("alert").innerText().then((t) => /email/i.test(t)), "email error");
  await pl.getByLabel("Email").fill("anu@example.com");
  await pl.getByLabel("Password", { exact: true }).fill("123");
  await submitBtn(pl).click();
  ok(await pl.getByRole("alert").innerText().then((t) => /6 characters/.test(t)), "password error");
  await signInAs(pl, "anu@example.com", "secret1");
  await pl.getByRole("alert").filter({ hasText: /do not match/ }).waitFor({ timeout: 3000 });
});

await step("Sign up: creates the account and opens its own private workspace", async () => {
  await signUpAs(pl, "anu@example.com", "secret1");
  await pl.getByRole("button", { name: "Resume where I left off" }).click();
  await pl.getByLabel("Dashboard title").waitFor({ timeout: 5000 });
  acct = (await pl.locator("footer code").innerText()).trim();
  ok(acct.startsWith("ACCT"), "account workspace code " + acct);
  ok((await pl.locator(".pill.role").innerText()).includes("Owner"), "owner pill");
  ok([...db.values()].some((r) => r.owner), "row has an owner");
});

await step("Six stages: Design, Configure, Data, Review, Share, Publish", async () => {
  const names = await stageNav(pl).getByRole("button").evaluateAll((els) => els.map((e) => e.querySelector(".node-label").textContent));
  ok(JSON.stringify(names) === JSON.stringify(["Design", "Configure", "Data", "Review", "Share", "Publish"]), names.join(","));
  await stageNav(pl).getByRole("button", { name: /Data/ }).click();
  ok((await pl.locator(".shell").getAttribute("data-stage")) === "data");
  await pl.screenshot({ path: path.join(shots, "data-stage.png") });
});

await step("Data stage: unfinished pasted text is saved and is NOT applied yet", async () => {
  await pl.getByLabel("Dashboard title").fill("My Shop");
  await pl.getByLabel("Which widget should receive the data?").selectOption({ label: "Sales by region (Bar chart)" });
  await pl.getByLabel("Paste your data").fill("Region, Sales\nNorth, 10\nSouth, 20\nEast, 30");
  await pl.waitForFunction(() => document.body.innerText.includes("3 values found"), null, { timeout: 3000 });
  await pl.waitForFunction((c) => true, acct);
  await pl.waitForTimeout(1600);
  const st = db.get(acct).state;
  ok(st.title === "My Shop" && st.dataDraft.text.includes("North, 10"), "draft saved in cloud");
  ok(JSON.stringify(st.widgets.find((w) => w.title === "Sales by region").series) === "[42,31,56,38]", "chart untouched until Apply");
});

const P = await newDevice("Phone", { width: 390, height: 844 }, false);
const pp = P.page;
await step("Phone: wrong password is refused, correct details show Welcome back with the laptop's exact work", async () => {
  await pp.goto(URL);
  await signInAs(pp, "anu@example.com", "wrongpass");
  await pp.getByRole("alert").filter({ hasText: /do not match/ }).waitFor({ timeout: 3000 });
  await signInAs(pp, "anu@example.com", "secret1");
  await pp.getByRole("heading", { name: "Welcome back" }).waitFor({ timeout: 5000 });
  const text = await pp.locator(".story").innerText();
  ok(/My Shop/.test(text), "title in story: " + text);
  ok(/Stage: Data \(3 of 6\)/.test(text), "stage in story: " + text);
  ok(/Pasted data waiting/.test(text), "draft in story");
  await pp.screenshot({ path: path.join(shots, "phone-welcome.png") });
  await pp.getByRole("button", { name: "Resume where I left off" }).click();
  await pp.getByLabel("Paste your data").waitFor({ timeout: 4000 });
  ok((await pp.getByLabel("Paste your data").inputValue()).includes("East, 30"), "draft text restored on phone");
});

await step("Data stage: Apply puts the pasted numbers into the chart (and syncs to the laptop)", async () => {
  await pp.getByRole("button", { name: "Apply to this widget" }).click();
  await pp.waitForTimeout(1800);
  ok(JSON.stringify(db.get(acct).state.widgets.find((w) => w.title === "Sales by region").series) === "[10,20,30]", "series applied");
  ok(db.get(acct).state.dataDraft.text === "", "draft cleared");
  await pl.waitForFunction(() => document.querySelector("textarea[placeholder]")?.value === "", null, { timeout: 12000 });
});

await step("Share stage: owner sees the link, QR code and who can do what", async () => {
  await stageNav(pl).getByRole("button", { name: /Share/ }).click();
  shareUrl = await pl.getByLabel("Link").inputValue();
  ok(shareUrl.includes("?ws=" + acct), "share link " + shareUrl);
  ok(await pl.locator(".share-qr canvas, .share-qr svg").first().isVisible(), "QR visible");
  ok(await pl.getByText("People with access").isVisible());
  await pl.screenshot({ path: path.join(shots, "share-stage.png") });
});

const V = await newDevice("Viewer", { width: 1280, height: 900 }, false);
const pv = V.page;
await step("Invite link: a stranger must sign in, then joins as a viewer who sees the owner's work", async () => {
  await pv.goto(shareUrl);
  await pv.getByText("Private workspace").waitFor({ timeout: 5000 });
  ok(!(await pv.getByRole("button", { name: /Continue as guest/ }).isVisible().catch(() => false)), "no guest button for private workspace");
  await signUpAs(pv, "ravi@example.com", "secret2");
  await pv.getByRole("button", { name: "Resume where I left off" }).click();
  await pv.getByLabel("Dashboard title").waitFor({ timeout: 5000 });
  ok((await pv.getByLabel("Dashboard title").inputValue()) === "My Shop", "sees owner's title");
  ok((await pv.locator(".pill.role").innerText()).includes("Viewer"), "viewer pill");
  ok(await pv.getByLabel("Dashboard title").isDisabled(), "title locked");
  await stageNav(pv).getByRole("button", { name: /Design/ }).click();
  ok(await pv.getByRole("button", { name: "KPI card" }).isDisabled(), "add buttons locked");
});

await step("Database rule: a viewer's write is refused even when the web page is bypassed", async () => {
  const before = db.get(acct).version;
  const r = await pv.evaluate(async (ws) => {
    const me = JSON.parse(localStorage.getItem("mock-session"));
    const res = await fetch("/api/q", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "update", filters: { id: ws, version: undefined }, vals: { state: { title: "HACKED" }, device: "x", version: 99 }, uid: me.id }) });
    return res.json();
  }, acct);
  ok(!r.data || r.data.length === 0, "update must change nothing");
  ok(db.get(acct).version === before && db.get(acct).state.title === "My Shop", "owner's data untouched");
});

await step("Viewer follows the owner live", async () => {
  await pl.getByRole("navigation", { name: "Workflow stages" }).getByRole("button", { name: /Design/ }).click();
  await pl.getByLabel("Dashboard title").fill("My Shop v2");
  await pv.waitForFunction(() => document.querySelector('input[aria-label="Dashboard title"]')?.value === "My Shop v2", null, { timeout: 12000 });
});

await step("Owner sees the viewer in People with access and promotes them to editor", async () => {
  await stageNav(pl).getByRole("button", { name: /Share/ }).click();
  await pl.getByText("ravi@example.com").waitFor({ timeout: 12000 });
  await pl.getByLabel("Role of ravi@example.com").selectOption("editor");
  await pv.waitForFunction(() => document.querySelector(".pill.role")?.textContent.includes("Editor"), null, { timeout: 14000 });
  await pv.getByLabel("Dashboard title").fill("Edited by Ravi");
  await pv.waitForTimeout(1800);
  ok(db.get(acct).state.title === "Edited by Ravi", "editor's change reaches the cloud");
});

await step("Owner removes the viewer", async () => {
  await pl.getByRole("button", { name: "Remove ravi@example.com" }).click();
  await pl.waitForFunction(() => !document.body.innerText.includes("ravi@example.com"), null, { timeout: 5000 });
  ok(![...(members.get(acct) || [])].length, "membership gone");
});

const G = await newDevice("Guest", { width: 1280, height: 900 }, true);
await step("A guest cannot open a private workspace by its link", async () => {
  await G.page.goto(shareUrl);
  await G.page.getByText("Private workspace").waitFor({ timeout: 5000 });
  ok(!(await G.page.getByLabel("Dashboard title").isVisible().catch(() => false)), "no dashboard for a guest");
});

await step("Sign out: returns to the sign-in screen and removes the private copy from the device", async () => {
  await pl.getByRole("tab", { name: "Access" }).click();
  ok(await pl.getByText("anu@example.com").first().isVisible(), "account shown");
  await pl.getByRole("button", { name: "Sign out" }).click();
  await pl.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 4000 });
  const left = await pl.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ss2-local:ACCT")));
  ok(left.length === 0, "local copy removed: " + left);
  await signInAs(pl, "anu@example.com", "secret1");
  await pl.getByRole("heading", { name: "Welcome back" }).first().waitFor({ timeout: 5000 });
  await pl.getByText("First time on this device").waitFor({ timeout: 3000 });
});

await step("Guest work carries into a new account (first sign-up on a guest device)", async () => {
  const N = await newDevice("Newbie", { width: 1280, height: 900 }, true);
  const pn = N.page;
  await pn.goto(URL);
  await pn.getByLabel("Dashboard title").fill("Guest made this");
  await pn.waitForTimeout(1200);
  await pn.getByRole("tab", { name: "Access" }).click();
  await pn.getByRole("button", { name: "Sign in or create account" }).click();
  await signUpAs(pn, "mira@example.com", "secret3");
  await pn.getByRole("button", { name: "Resume where I left off" }).click();
  await pn.getByLabel("Dashboard title").waitFor({ timeout: 5000 });
  ok((await pn.getByLabel("Dashboard title").inputValue()) === "Guest made this", "guest work moved into the account");
});

console.log(`\n${pass} passed, ${fail} failed`);
const real = errors.filter((e) => !/Simulated crash|The above error occurred|Error boundaries|favicon/i.test(e));
console.log("unexpected browser errors:", real.length); real.slice(0, 8).forEach((e) => console.log("  ", e.slice(0, 200)));
await browser.close(); server.close();
