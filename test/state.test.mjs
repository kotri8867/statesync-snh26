import assert from "node:assert/strict";
import { makeAway, timeAgo, initialState, merge3, resolveConflicts, calc, scratchResults, describeChanges, describeResume, flatten, unflatten, sameState, normalize, makeWidget, parseData, viewerView, STAGES } from "../src/state.js";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const clone = (x) => JSON.parse(JSON.stringify(x));
const edit = (s, id, patch) => ({ ...s, updatedAt: Date.now(), widgets: s.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)) });

t("flatten/unflatten round trip", () => {
  const s = initialState();
  assert.ok(sameState(s, unflatten(flatten(s))));
});

t("normalize tolerates old/odd data", () => {
  const s = normalize({ step: 2, name: "x" });
  assert.equal(s.widgets.length, 6);
  assert.equal(normalize(null).stage, "design");
});

t("different widgets edited -> auto merge, no conflict", () => {
  const base = initialState();
  const local = edit(base, "w1", { title: "Money" });
  const remote = edit(base, "w2", { value: "9,999" });
  const r = merge3(local, remote, base);
  assert.equal(r.conflicts.length, 0);
  assert.equal(r.state.widgets.find((w) => w.id === "w1").title, "Money");
  assert.equal(r.state.widgets.find((w) => w.id === "w2").value, "9,999");
});

t("same widget edited differently -> conflict, user choices work", () => {
  const base = initialState();
  const local = edit(base, "w1", { title: "Mine" });
  const remote = edit(base, "w1", { title: "Theirs" });
  const r = merge3(local, remote, base);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].key, "w:w1");
  assert.equal(resolveConflicts(r, { "w:w1": "mine" }).widgets[0].title, "Mine");
  assert.equal(resolveConflicts(r, { "w:w1": "theirs" }).widgets[0].title, "Theirs");
  const both = resolveConflicts(r, { "w:w1": "both" });
  assert.equal(both.widgets.length, 7);
  assert.ok(both.widgets.at(-1).title.includes("other device"));
});

t("edited on one side, deleted on other -> conflict; 'theirs' deletes", () => {
  const base = initialState();
  const local = edit(base, "w6", { text: "changed" });
  const remote = { ...base, updatedAt: Date.now(), widgets: base.widgets.filter((w) => w.id !== "w6") };
  const r = merge3(local, remote, base);
  assert.equal(r.conflicts.length, 1);
  assert.equal(resolveConflicts(r, { "w:w6": "theirs" }).widgets.length, 5);
  assert.equal(resolveConflicts(r, { "w:w6": "mine" }).widgets.length, 6);
});

t("added widgets on both sides are both kept", () => {
  const base = initialState();
  const a = makeWidget("note", { id: "wa" }), b = makeWidget("kpi", { id: "wb" });
  const local = { ...base, updatedAt: 1, widgets: [...base.widgets, a] };
  const remote = { ...base, updatedAt: 2, widgets: [...base.widgets, b] };
  const r = merge3(local, remote, base);
  assert.equal(r.conflicts.length, 0);
  const ids = r.state.widgets.map((w) => w.id);
  assert.ok(ids.includes("wa") && ids.includes("wb"));
});

t("navigation never conflicts; keepLocalNav keeps your place", () => {
  const base = initialState();
  const local = { ...base, updatedAt: 5, stage: "review", scroll: 300 };
  const remote = { ...base, updatedAt: 9, stage: "publish", scroll: 10 };
  assert.equal(merge3(local, remote, base).conflicts.length, 0);
  assert.equal(merge3(local, remote, base).state.stage, "publish");
  assert.equal(merge3(local, remote, base, { keepLocalNav: true }).state.stage, "review");
});

t("scratchpad text conflict can be kept as both", () => {
  const base = initialState();
  const local = { ...base, updatedAt: 1, scratch: "1+1" };
  const remote = { ...base, updatedAt: 2, scratch: "2+2" };
  const r = merge3(local, remote, base);
  assert.equal(r.conflicts.length, 1);
  assert.equal(resolveConflicts(r, { scratch: "both" }).scratch, "1+1\n---\n2+2");
});

t("describeChanges is readable", () => {
  const base = initialState();
  const s = edit(base, "w1", { title: "Money" });
  assert.deepEqual(describeChanges(s, base), ['Edited "Money"']);
  assert.deepEqual(describeChanges(base, base), []);
});

t("describeResume tells the story", () => {
  const base = initialState();
  const s = { ...edit(base, "w1", { value: "$1" }), stage: "configure", selectedId: "w1", wizardStep: 2, scratch: "2*3\n10/4" };
  const text = describeResume(s, base).map((l) => l.text).join(" | ");
  assert.ok(text.includes("Configure") && text.includes("Selected") && text.includes("step 2 of 3") && text.includes("2 calculations") && text.includes("2 unsaved changes"));
});

t("calculator", () => {
  assert.equal(calc("2+3*4"), 14);
  assert.equal(calc("(2+3)*4"), 20);
  assert.equal(calc("2^3^2"), 512);
  assert.equal(calc("-5+2"), -3);
  assert.equal(calc("50%"), 0.5);
  assert.equal(calc("200 * 15%"), 30);
  assert.equal(calc("1,200 + 300"), 1500);
  assert.equal(calc("10/4"), 2.5);
  assert.throws(() => calc("1/0"), /divide by zero/);
  assert.throws(() => calc("2+"), /valid/);
  assert.throws(() => calc("alert(1)"), /valid/);
  assert.throws(() => calc("(1+2"), /Missing/);
});

t("scratchResults handles comments, blanks, errors", () => {
  const r = scratchResults("# plan\n2+2\n\nabc");
  assert.equal(r[0].result, null);
  assert.equal(r[1].result, 4);
  assert.ok(r[3].error);
});

console.log(`\n${n} tests passed`);

// ---- "While you were away" ----
{
  const base = { snap: { ...initialState(), updatedAt: 1000 }, version: 3 };
  const w = initialState();
  const cloudSnap = { ...w, title: "Renamed elsewhere", updatedAt: 5000 };
  const a = makeAway({ ...w, updatedAt: 1000 }, { snap: cloudSnap, device: "Tablet-B", version: 5 }, base);
  assert.equal(a.firstTime, false);
  assert.equal(a.device, "Tablet-B");
  assert.deepEqual(a.changes, ["Changed dashboard title"]);
  const first = makeAway(null, { snap: cloudSnap, device: "Tablet-B", version: 5 }, null);
  assert.equal(first.firstTime, true);
  assert.equal(first.changes.length, 0);
  const none = makeAway({ ...w, updatedAt: 1 }, { snap: w, device: "X", version: 3 }, base);
  assert.equal(none.changes.length, 0);
  console.log("ok - makeAway finds what other devices changed");
  const now = 10_000_000_000;
  assert.equal(timeAgo(now - 10_000, now), "a moment");
  assert.equal(timeAgo(now - 5 * 60_000, now), "5 minutes");
  assert.equal(timeAgo(now - 3 * 3600_000, now), "3 hours");
  assert.equal(timeAgo(now - 3 * 86400_000, now), "3 days");
  console.log("ok - timeAgo says it in plain words");
}

t("six stages in the right order", () => {
  assert.deepEqual(STAGES.map((x) => x.id), ["design", "configure", "data", "review", "share", "publish"]);
  assert.ok(describeResume(initialState(), null).some((l) => l.text.includes("of 6")));
});

t("parseData: chart lines, header skipped, junk counted", () => {
  const r = parseData("bar", "Region, Sales\nNorth, 42\nSouth, $31\nbad line\nEast; 56");
  assert.deepEqual(r.patch.labels, ["North", "South", "East"]);
  assert.deepEqual(r.patch.series, [42, 31, 56]);
  assert.ok(r.note.includes("1 line skipped"));
  assert.ok(parseData("line", "just words").error);
  assert.ok(parseData("bar", "").error);
});

t("parseData: table from pasted spreadsheet (tabs) pads short rows", () => {
  const r = parseData("table", "A\tB\tC\n1\t2\t3\n4\t5");
  assert.deepEqual(r.patch.columns, ["A", "B", "C"]);
  assert.deepEqual(r.patch.rows, [["1", "2", "3"], ["4", "5", ""]]);
  assert.ok(parseData("table", "only header").error);
});

t("pasted but unapplied data is part of the state, restored and noticed", () => {
  const s = { ...initialState(), dataDraft: { widgetId: "w3", text: "North, 1" } };
  assert.ok(sameState(s, unflatten(flatten(s))));
  assert.equal(normalize(JSON.parse(JSON.stringify(s))).dataDraft.text, "North, 1");
  assert.ok(describeResume(s, null).some((l) => l.text.includes("Pasted data")));
  assert.ok(!sameState(s, initialState()));
});

t("viewerView: owner's work wins, viewer keeps own place and scratchpad", () => {
  const cloud = { ...initialState(), title: "Owner title", stage: "publish", scratch: "owner calc" };
  const local = { ...initialState(), title: "stale", stage: "data", selectedId: "w2", scratch: "my calc", updatedAt: 5 };
  const v = viewerView(cloud, local);
  assert.equal(v.title, "Owner title");
  assert.equal(v.stage, "data");
  assert.equal(v.selectedId, "w2");
  assert.equal(v.scratch, "my calc");
  assert.equal(v.updatedAt, 5);
});
