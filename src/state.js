// state.js: the "brain" of StateSync Studio.
// Pure logic only (no React, no network), so it is easy to test and easy to explain.

export const STAGES = [
  { id: "design", label: "Design", hint: "Add and arrange widgets" },
  { id: "configure", label: "Configure", hint: "Edit the selected widget" },
  { id: "data", label: "Data", hint: "Paste your own numbers" },
  { id: "review", label: "Review", hint: "Check before publishing" },
  { id: "share", label: "Share", hint: "Invite people safely" },
  { id: "publish", label: "Publish", hint: "Finish the 3-step wizard" },
];

export const WIDGET_TYPES = {
  kpi: { label: "KPI card", icon: "◎" },
  bar: { label: "Bar chart", icon: "▥" },
  line: { label: "Line chart", icon: "⌁" },
  table: { label: "Table", icon: "▦" },
  note: { label: "Note", icon: "✎" },
};

export const COLORS = ["violet", "cyan", "pink", "lime", "amber"];

const SAMPLE = {
  kpi: { title: "Revenue", value: "$48.2k", delta: "+12.4%", color: "violet" },
  bar: { title: "Sales by region", labels: ["North", "South", "East", "West"], series: [42, 31, 56, 38], color: "cyan" },
  line: { title: "Weekly growth", labels: ["W1", "W2", "W3", "W4", "W5", "W6"], series: [12, 18, 15, 26, 31, 44], color: "pink" },
  table: {
    title: "Top deals",
    columns: ["Client", "Stage", "Value"],
    rows: [["Orbit Labs", "Won", "$12k"], ["Nova Retail", "Review", "$8k"], ["Helio AI", "Pitch", "$21k"]],
    color: "lime",
  },
  note: { title: "Note", text: "Write anything here. It is saved with the rest of your work.", color: "amber" },
};

const uid = () => Math.random().toString(36).slice(2, 8);

export function makeWidget(type, over = {}) {
  return { id: uid(), type, ...JSON.parse(JSON.stringify(SAMPLE[type])), ...over };
}

// Fixed ids so two devices that both start fresh create the SAME dashboard (no fake conflicts).
export function initialState() {
  return {
    title: "Sales Overview",
    widgets: [
      makeWidget("kpi", { id: "w1" }),
      makeWidget("kpi", { id: "w2", title: "Active users", value: "8,420", delta: "+5.1%", color: "cyan" }),
      makeWidget("bar", { id: "w3" }),
      makeWidget("line", { id: "w4" }),
      makeWidget("table", { id: "w5" }),
      makeWidget("note", { id: "w6" }),
    ],
    stage: "design",
    selectedId: null,
    tab: "inspector",
    scratch: "",
    dataDraft: { widgetId: null, text: "" },
    wizardStep: 1,
    wizard: { name: "", visibility: "team", notify: true },
    role: "editor",
    scroll: 0,
    published: null,
    updatedAt: 0,
  };
}

// ---------- flattening: turn the state into small pieces so we can merge piece by piece ----------
const DEFAULTS = initialState();
const SIMPLE_KEYS = ["title", "stage", "selectedId", "tab", "scratch", "dataDraft", "wizardStep", "wizard", "role", "scroll", "published"];
// "Navigation" pieces describe WHERE you are looking, not WHAT you made. Newest wins, never a conflict.
export const NAV_KEYS = ["stage", "selectedId", "tab", "scroll", "wizardStep"];

function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object")
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}

export function normalize(raw) {
  const base = initialState();
  const s = raw && typeof raw === "object" ? raw : {};
  const out = { ...base };
  for (const k of SIMPLE_KEYS) if (s[k] !== undefined) out[k] = s[k];
  if (Array.isArray(s.widgets)) out.widgets = s.widgets.filter((w) => w && w.id && WIDGET_TYPES[w.type]);
  out.updatedAt = typeof s.updatedAt === "number" ? s.updatedAt : 0;
  return out;
}

export function flatten(state) {
  const flat = {};
  for (const w of state.widgets) flat["w:" + w.id] = stable(w);
  flat.order = stable(state.widgets.map((w) => w.id));
  for (const k of SIMPLE_KEYS) flat[k] = stable(state[k] === undefined ? DEFAULTS[k] : state[k]);
  return flat;
}

export function unflatten(flat, updatedAt = 0) {
  const out = { updatedAt };
  for (const k of SIMPLE_KEYS) out[k] = flat[k] !== undefined ? JSON.parse(flat[k]) : DEFAULTS[k];
  const order = flat.order ? JSON.parse(flat.order) : [];
  const seen = new Set();
  const widgets = [];
  for (const id of order) if (flat["w:" + id] && !seen.has(id)) (seen.add(id), widgets.push(JSON.parse(flat["w:" + id])));
  for (const k of Object.keys(flat))
    if (k.startsWith("w:") && !seen.has(k.slice(2))) widgets.push(JSON.parse(flat[k]));
  out.widgets = widgets;
  return out;
}

export function sameState(a, b) {
  const fa = flatten(a);
  const fb = flatten(b);
  const keys = new Set([...Object.keys(fa), ...Object.keys(fb)]);
  for (const k of keys) if (fa[k] !== fb[k]) return false;
  return true;
}

// Same WORK? Ignores navigation (where you are looking), so scrolling alone never counts as a change.
export function sameContent(a, b) {
  const fa = flatten(a);
  const fb = flatten(b);
  const keys = new Set([...Object.keys(fa), ...Object.keys(fb)]);
  for (const k of keys) if (!NAV_KEYS.includes(k) && fa[k] !== fb[k]) return false;
  return true;
}

// ---------- the 3-way merge (the heart of conflict resolution) ----------
// local  = this device, remote = the cloud copy, base = the last copy both sides agreed on.
// For every piece:
//   only one side changed it  -> take that side automatically
//   both changed it, same way -> fine
//   both changed it, different -> CONFLICT (the user chooses)
// Navigation pieces (where you are looking) never conflict: the newest one wins.
export function merge3(local, remote, base, opts = {}) {
  const L = flatten(local);
  const R = flatten(remote);
  const B = flatten(base || initialState());
  const out = {};
  const conflicts = [];
  const takenFromRemote = [];
  const keys = new Set([...Object.keys(L), ...Object.keys(R), ...Object.keys(B)]);
  keys.delete("order");

  for (const k of keys) {
    const l = L[k], r = R[k], b = B[k];
    let pick;
    if (l === r) pick = l;
    else if (l === b) (pick = r, takenFromRemote.push(k));
    else if (r === b) pick = l;
    else if (NAV_KEYS.includes(k)) {
      const preferLocal = opts.keepLocalNav || (local.updatedAt || 0) >= (remote.updatedAt || 0);
      pick = preferLocal ? l : r;
      if (!preferLocal) takenFromRemote.push(k);
    } else {
      conflicts.push({ key: k, mine: l, theirs: r });
      pick = l;
    }
    if (pick !== undefined) out[k] = pick;
  }

  // Order of widgets: if both sides rearranged, keep the remote order and add the new local widgets at the end.
  const oL = JSON.parse(L.order), oR = JSON.parse(R.order), oB = JSON.parse((B.order) || "[]");
  let order;
  if (stable(oL) === stable(oR)) order = oL;
  else if (stable(oL) === stable(oB)) order = oR;
  else if (stable(oR) === stable(oB)) order = oL;
  else order = [...oR, ...oL.filter((id) => !oR.includes(id))];
  order = order.filter((id) => out["w:" + id] !== undefined);
  for (const k of Object.keys(out)) if (k.startsWith("w:") && !order.includes(k.slice(2))) order.push(k.slice(2));
  out.order = stable(order);

  const updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  return { flat: out, state: unflatten(out, updatedAt), conflicts, takenFromRemote };
}

// Apply the user's choices to a merge result. choice: "mine" | "theirs" | "both"
export function resolveConflicts(result, choices) {
  const flat = { ...result.flat };
  for (const c of result.conflicts) {
    const choice = choices[c.key] || "mine";
    if (choice === "theirs") {
      if (c.theirs === undefined) delete flat[c.key];
      else flat[c.key] = c.theirs;
    } else if (choice === "mine") {
      if (c.mine === undefined) delete flat[c.key];
      else flat[c.key] = c.mine;
    } else if (choice === "both") {
      if (c.key.startsWith("w:")) {
        // keep both widgets: the other device's copy becomes a new widget next to yours
        if (c.mine !== undefined) flat[c.key] = c.mine;
        if (c.theirs !== undefined) {
          const copy = JSON.parse(c.theirs);
          copy.id = "w_" + uid();
          copy.title = (copy.title || "Widget") + " (other device)";
          flat["w:" + copy.id] = stable(copy);
          flat.order = stable([...JSON.parse(flat.order), copy.id]);
        }
      } else if (typeof JSON.parse(c.mine ?? "null") === "string" && typeof JSON.parse(c.theirs ?? "null") === "string") {
        flat[c.key] = stable(JSON.parse(c.mine) + "\n---\n" + JSON.parse(c.theirs));
      } else {
        flat[c.key] = c.mine ?? c.theirs;
      }
    }
  }
  return unflatten(flat, result.state.updatedAt);
}

// ---------- human-friendly descriptions ----------
export function previewValue(key, json) {
  if (json === undefined) return "(deleted)";
  const v = JSON.parse(json);
  if (key.startsWith("w:")) {
    const t = WIDGET_TYPES[v.type]?.label || "Widget";
    if (v.type === "kpi") return `${t}: "${v.title}" showing ${v.value} (${v.delta})`;
    if (v.series) return `${t}: "${v.title}" with values ${v.series.join(", ")}`;
    if (v.type === "table") return `${t}: "${v.title}" with ${v.rows.length} rows`;
    return `${t}: "${v.title}"${v.text ? ' saying "' + v.text.slice(0, 60) + '"' : ""}`;
  }
  if (typeof v === "string") return v === "" ? "(empty)" : v;
  return JSON.stringify(v);
}

export function labelFor(key, state) {
  if (key.startsWith("w:")) {
    const w = state.widgets.find((x) => "w:" + x.id === key);
    return w ? `Widget "${w.title}"` : "A widget";
  }
  return { title: "Dashboard title", scratch: "Scratchpad", dataDraft: "Pasted data (not applied yet)", wizard: "Publish wizard answers", role: "Role", published: "Published status" }[key] || key;
}

// List of unsent changes (what is waiting to sync), in plain words.
export function describeChanges(state, base) {
  const f = flatten(state);
  const b = flatten(base || initialState());
  const notes = [];
  for (const k of Object.keys(f)) {
    if (k === "order" || NAV_KEYS.includes(k)) continue;
    if (f[k] === b[k]) continue;
    if (k.startsWith("w:")) {
      const w = JSON.parse(f[k]);
      notes.push(b[k] === undefined ? `Added "${w.title}"` : `Edited "${w.title}"`);
    } else notes.push(`Changed ${labelFor(k, state).toLowerCase()}`);
  }
  for (const k of Object.keys(b)) {
    if (k.startsWith("w:") && f[k] === undefined) notes.push(`Removed "${JSON.parse(b[k]).title}"`);
  }
  if (f.order !== b.order && !notes.length) notes.push("Rearranged widgets");
  return notes;
}

// The "Welcome back" story: exactly where you were.
export function describeResume(state, base) {
  const stage = STAGES.find((s) => s.id === state.stage) || STAGES[0];
  const sel = state.widgets.find((w) => w.id === state.selectedId);
  const changes = describeChanges(state, base);
  const calcs = scratchResults(state.scratch).filter((r) => r.result !== null || r.error).length;
  const lines = [
    { icon: "◈", text: `Dashboard: “${state.title}”` },
    { icon: "⬡", text: `Stage: ${stage.label} (${STAGES.indexOf(stage) + 1} of ${STAGES.length})` },
  ];
  if (sel) lines.push({ icon: "◎", text: `Selected: “${sel.title}” (${WIDGET_TYPES[sel.type].label})` });
  if (state.stage === "publish" || state.wizardStep > 1 || state.wizard.name)
    lines.push({ icon: "✦", text: `Publish wizard: step ${state.wizardStep} of 3${state.wizard.name ? ` (“${state.wizard.name}”)` : ""}` });
  if (state.dataDraft && state.dataDraft.text && state.dataDraft.text.trim())
    lines.push({ icon: "▤", text: "Pasted data waiting to be applied (not lost)" });
  if (calcs) lines.push({ icon: "∑", text: `Scratchpad: ${calcs} calculation${calcs > 1 ? "s" : ""}` });
  lines.push({ icon: "✎", text: changes.length ? `${changes.length} unsaved change${changes.length > 1 ? "s" : ""}: ${changes.slice(0, 3).join(", ")}${changes.length > 3 ? "…" : ""}` : "No unsaved changes" });
  if (state.scroll > 40) lines.push({ icon: "↕", text: "Scroll position will be restored" });
  return lines;
}

// ---------- safe calculator for the scratchpad (no eval!) ----------
export function calc(input) {
  const s = String(input).replace(/,/g, "").replace(/×/g, "*").replace(/÷/g, "/");
  let i = 0;
  const peek = () => {
    while (s[i] === " ") i++;
    return s[i];
  };
  const fail = (m) => {
    throw new Error(m);
  };
  function expr() {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  function term() {
    let v = power();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = power();
      if (op === "/" && r === 0) fail("Cannot divide by zero");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function power() {
    const b = unary();
    if (peek() === "^") {
      i++;
      return Math.pow(b, power());
    }
    return b;
  }
  function unary() {
    if (peek() === "-") return (i++, -unary());
    if (peek() === "+") return (i++, unary());
    let v = atom();
    while (peek() === "%") (i++, (v = v / 100));
    return v;
  }
  function atom() {
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") fail("Missing )");
      i++;
      return v;
    }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) fail("Not a valid calculation");
    i += m[0].length;
    return parseFloat(m[0]);
  }
  const v = expr();
  if (peek() !== undefined) fail("Not a valid calculation");
  if (!Number.isFinite(v)) fail("Result is too large");
  return Number(v.toFixed(6));
}

// Each line of the scratchpad becomes { line, result, error }. Empty lines and "# comments" are skipped.
export function scratchResults(text) {
  return String(text || "").split("\n").map((line) => {
    const t = line.trim();
    if (!t || t.startsWith("#")) return { line, result: null, error: null };
    try {
      return { line, result: calc(t), error: null };
    } catch (e) {
      return { line, result: null, error: e.message };
    }
  });
}

// ---------- small helpers used by the screens ----------
export const toNumbers = (text) =>
  String(text).split(",").map((x) => parseFloat(x.trim())).filter((x) => Number.isFinite(x));
export const toList = (text) => String(text).split(",").map((x) => x.trim()).filter(Boolean);

// ---------- "While you were away": what changed since this device was last here ----------
export function timeAgo(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "a moment";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
}

// local = this device's copy (or null), cloud = {snap, device, version} (or null), base = {snap, version} (or null)
export function makeAway(local, cloud, base) {
  const away = {
    firstTime: !local && !!cloud,
    lastHere: local ? local.updatedAt || null : null,
    device: cloud ? cloud.device : null,
    savedAt: cloud ? cloud.snap.updatedAt || null : null,
    changes: [],
  };
  if (cloud && base && cloud.version > base.version) away.changes = describeChanges(cloud.snap, base.snap);
  return away;
}

// ---------- the Data stage: turn pasted text into chart or table data ----------
// Charts: one "label, number" pair per line.  Tables: the first line is the column names, then one row per line.
export function parseData(type, text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const cells = (l) => l.split(/\t|,|;/).map((c) => c.trim());
  if (!lines.length) return { error: "Paste some data first." };
  if (type === "bar" || type === "line") {
    const labels = [];
    const series = [];
    let skipped = 0;
    lines.forEach((l, i) => {
      const [label, num] = cells(l);
      const n = Number(String(num).replace(/[$%\s]/g, ""));
      if (label && num !== undefined && num !== "" && Number.isFinite(n)) (labels.push(label), series.push(n));
      else if (i > 0) skipped++; // the first line is allowed to be a header such as "Region, Sales"
    });
    if (!series.length) return { error: "Use one pair per line, like  North, 42" };
    return { patch: { labels, series }, note: `${series.length} value${series.length > 1 ? "s" : ""} found${skipped ? `, ${skipped} line${skipped > 1 ? "s" : ""} skipped` : ""}` };
  }
  if (type === "table") {
    const [head, ...rest] = lines.map(cells);
    if (!head.length || !rest.length) return { error: "Use a first line of column names, then one row per line." };
    const rows = rest.map((r) => head.map((_, i) => r[i] ?? ""));
    return { patch: { columns: head, rows }, note: `${rows.length} row${rows.length > 1 ? "s" : ""} and ${head.length} column${head.length > 1 ? "s" : ""} found` };
  }
  return { error: "Choose a chart or a table." };
}

// What a VIEWER sees: always the owner's newest work, plus the viewer's own place and scratchpad.
export function viewerView(cloud, local) {
  const out = { ...cloud, updatedAt: local.updatedAt };
  for (const k of [...NAV_KEYS, "scratch"]) out[k] = local[k];
  return out;
}
