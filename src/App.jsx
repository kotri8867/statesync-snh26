import { useCallback, useEffect, useRef, useState } from "react";
import {
  describeChanges,
  describeResume,
  initialState,
  makeAway,
  makeWidget,
  merge3,
  normalize,
  resolveConflicts,
  sameContent,
  parseData,
  sameState,
  STAGES,
  viewerView,
} from "./state";
import {
  baseKey,
  fetchCloud,
  getDevice,
  getWorkspace,
  joinPresence,
  localKey,
  pushCloud,
  readJSON,
  setWorkspace,
  shareLink,
  simulateOtherDevice,
  subscribe,
  writeJSON,
} from "./cloud";
import { ACCESS_LABEL, accessFor, openAccess } from "./auth";
import { addCheckpoint, loadHistory } from "./history";
import { DataStage, ShareStage } from "./stages";
import { WidgetCard } from "./widgets";
import { AccessPanel, DemoPanel, HistoryPanel, Inspector, Scratchpad, SyncPanel, hueOf, initialsOf } from "./panels";
import { CommandPalette } from "./palette";
import { Checklist, ConflictScreen, PublishWizard, ThreadNav, WelcomeScreen } from "./screens";

const DEVICE = getDevice();
const PREFS_KEY = "ss2-prefs";
const TABS = [
  ["inspector", "Edit"],
  ["scratch", "Calc"],
  ["sync", "Sync"],
  ["history", "History"],
  ["demo", "Demo"],
  ["access", "Access"],
];
const ADD_TYPES = [
  ["kpi", "KPI card"],
  ["bar", "Bar chart"],
  ["line", "Line chart"],
  ["table", "Table"],
  ["note", "Note"],
];
const randomCode = (n) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();

// ---- crash detection: was this browser tab closed unexpectedly last time? (runs once per page load) ----
const RECOVERED = (() => {
  try {
    const booted = sessionStorage.getItem("ss2-booted");
    const clean = sessionStorage.getItem("ss2-clean");
    sessionStorage.setItem("ss2-booted", "1");
    sessionStorage.removeItem("ss2-clean");
    return !!booted && !clean;
  } catch {
    return false;
  }
})();
window.addEventListener("pagehide", () => {
  try {
    sessionStorage.setItem("ss2-clean", "1");
  } catch {
    /* ignore */
  }
});
window.addEventListener("pageshow", () => {
  try {
    sessionStorage.removeItem("ss2-clean");
  } catch {
    /* ignore */
  }
});

function loadPrefs() {
  const saved = readJSON(PREFS_KEY) || {};
  const prefersStill = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { theme: "night", contrast: false, large: false, still: prefersStill, ...saved };
}

export default function App({ user = null, initialWs, initialAccess = "guest", onSignOut, onWantAccount }) {
  const [ws, setWs] = useState(() => initialWs || getWorkspace());
  const [access, setAccess] = useState(initialAccess); // guest | owner | editor | viewer (decided by the database)
  const [phase, setPhase] = useState("loading"); // loading | welcome | conflict | app
  const [data, setData] = useState(initialState);
  const [found, setFound] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [choices, setChoices] = useState({});
  const [realOnline, setRealOnline] = useState(navigator.onLine);
  const [simOffline, setSimOffline] = useState(false);
  const [status, setStatus] = useState("saved"); // saved | saving | pending | error
  const [baseInfo, setBaseInfo] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [events, setEvents] = useState([]);
  const [channel, setChannel] = useState("connecting");
  const [toast, setToast] = useState(null);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [wsInput, setWsInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [crashNow, setCrashNow] = useState(false);
  const [points, setPoints] = useState(() => loadHistory(initialWs || getWorkspace()));
  const [peers, setPeers] = useState([]);
  const [palette, setPalette] = useState(false);
  const presence = useRef(null);

  const online = realOnline && !simOffline;
  const cur = useRef(data); // always the newest state
  cur.current = data;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const timer = useRef(null);
  const toastTimer = useRef(null);
  const pushing = useRef(false);
  const again = useRef(false);
  const dirty = useRef(false); // "something changed that the cloud has not seen yet"
  const rev = useRef(0); // counts edits, so we never forget an edit made during a save

  const accessRef = useRef(access);
  accessRef.current = access;
  // Guests: the demo role decides. Accounts: the database role decides (a viewer can never edit).
  const can = access === "guest" ? data.role === "editor" : access !== "viewer";

  // ---------- small helpers ----------
  const log = useCallback((text, kind = "info") => setEvents((e) => [{ t: Date.now(), text, kind }, ...e].slice(0, 40)), []);
  const say = useCallback((text, action) => {
    setToast({ text, action });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), action ? 8000 : 4500);
  }, []);
  // a restore point: a full copy of the state you can jump back to from the History tab
  const checkpoint = useCallback(
    (label, snap, force = false) => setPoints(addCheckpoint(ws, label, snap || cur.current, DEVICE, force)),
    [ws]
  );
  const setBase = useCallback(
    (b) => {
      writeJSON(baseKey(ws), b);
      setBaseInfo(b);
    },
    [ws]
  );

  // every user edit goes through here: it stamps the time and marks "needs saving"
  const edit = useCallback((fn) => {
    rev.current++;
    dirty.current = true;
    setData((d) => ({ ...d, ...fn(d), updatedAt: Date.now() }));
  }, []);
  const patch = useCallback((p) => edit(() => p), [edit]);
  const patchWidget = useCallback(
    (id, p) => edit((d) => ({ widgets: d.widgets.map((w) => (w.id === id ? { ...w, ...p } : w)) })),
    [edit]
  );

  useEffect(() => setPoints(loadHistory(ws)), [ws]);

  // ---------- 1) page load: find saved work on this device and in the cloud ----------
  useEffect(() => {
    if (location.search.includes("ws=")) history.replaceState(null, "", location.pathname);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPhase("loading");
    setConflict(null);
    dirty.current = false;
    (async () => {
      const localRaw = readJSON(localKey(ws));
      const local = localRaw ? normalize(localRaw) : null;
      const base = readJSON(baseKey(ws));
      setBaseInfo(base);
      const cloud = onlineRef.current ? await fetchCloud(ws) : null;
      if (cancelled) return;

      if (!local && !cloud) {
        setData({ ...initialState(), updatedAt: Date.now() });
        dirty.current = true;
        setPhase("app");
        log("Started a new workspace", "ok");
        return;
      }
      if (!cloud) {
        setFound({ state: local, from: "this device", cloud: null, base: base?.snap, away: makeAway(local, null, base) });
        setPhase("welcome");
        log(onlineRef.current ? "Cloud copy not found, using this device" : "Offline, using the copy on this device", "warn");
        return;
      }
      if (!local) {
        setFound({ state: cloud.snap, from: `the cloud (saved on ${cloud.device})`, cloud, base: cloud.snap, away: makeAway(null, cloud, base) });
        setPhase("welcome");
        log(`Found work saved on ${cloud.device}`, "ok");
        return;
      }
      if (accessRef.current === "viewer") {
        setFound({ state: viewerView(cloud.snap, local), from: `the owner's workspace (saved on ${cloud.device})`, cloud, base: cloud.snap, away: makeAway(local, cloud, base) });
        setPhase("welcome");
        log("Opened as a viewer: showing the owner's newest work", "ok");
        return;
      }
      const result = merge3(local, cloud.snap, base?.snap);
      if (result.conflicts.length) {
        setConflict({ result, cloud, local });
        setChoices({});
        setPhase("conflict");
        log(`Conflict with ${cloud.device}: ${result.conflicts.length} item(s) need a choice`, "warn");
        return;
      }
      const st = result.state;
      let from = "this device and the cloud (merged)";
      if (sameState(st, local) && sameState(st, cloud.snap)) from = "this device and the cloud";
      else if (sameState(st, local)) from = "this device";
      else if (sameState(st, cloud.snap)) from = `the cloud (saved on ${cloud.device})`;
      setFound({ state: st, from, cloud, base: cloud.snap, away: makeAway(local, cloud, base) });
      setPhase("welcome");
      log(`Compared this device with the cloud: using ${from}`, "ok");
    })();
    return () => {
      cancelled = true;
    };
  }, [ws, log]);

  const restoreScroll = (y) => {
    setTimeout(() => window.scrollTo({ top: y || 0 }), 120);
    setTimeout(() => window.scrollTo({ top: y || 0 }), 450);
  };

  const resume = () => {
    if (found.cloud) setBase({ snap: found.cloud.snap, version: found.cloud.version });
    rev.current++;
    dirty.current = true;
    setData({ ...found.state, updatedAt: Date.now() });
    setPhase("app");
    checkpoint("Resumed your work", found.state, true);
    log(`Resumed at the ${found.state.stage} stage`, "ok");
    say("Restored your exact state");
    restoreScroll(found.state.scroll);
  };

  const startFresh = () => {
    if (found.cloud) setBase({ snap: found.cloud.snap, version: found.cloud.version });
    rev.current++;
    dirty.current = true;
    setData({ ...initialState(), updatedAt: Date.now() });
    setPhase("app");
    log("Started fresh", "info");
  };

  // ---------- 2) syncing ----------
  // Another device saved something: merge it in, or ask the user if the same thing changed on both sides.
  function handleRemote(cloud, local) {
    if (accessRef.current === "viewer") {
      // viewers never conflict: they simply follow the owner's newest work
      const next = viewerView(cloud.snap, local);
      const changed = !sameContent(next, local);
      setBase({ snap: cloud.snap, version: cloud.version });
      setLastSync(Date.now());
      setData(next);
      if (changed) {
        log(`Updated live from ${cloud.device}`, "ok");
        say(`Updated live from ${cloud.device}`);
      }
      return;
    }
    const base = readJSON(baseKey(ws));
    const result = merge3(local, cloud.snap, base?.snap, { keepLocalNav: true });
    if (result.conflicts.length) {
      setConflict({ result, cloud, local });
      setChoices({});
      setPhase("conflict");
      log(`Conflict with ${cloud.device}: ${result.conflicts.length} item(s) need a choice`, "warn");
      say("Two versions found. Choose what to keep.");
      return;
    }
    setBase({ snap: cloud.snap, version: cloud.version });
    setLastSync(Date.now());
    setData({ ...result.state, updatedAt: local.updatedAt });
    const n = result.takenFromRemote.length;
    if (n > 0) {
      checkpoint(`Merged changes from ${cloud.device}`, result.state);
      log(`Merged ${n} change${n > 1 ? "s" : ""} from ${cloud.device}`, "ok");
      say(`Updated live from ${cloud.device}`);
    }
  }

  async function syncNow() {
    if (pushing.current) {
      again.current = true;
      return;
    }
    pushing.current = true;
    try {
      do {
        again.current = false;
        if (phaseRef.current !== "app" || !onlineRef.current) break;
        if (accessRef.current === "viewer") {
          setStatus("saved"); // viewers never save to the cloud
          break;
        }
        const snap = cur.current;
        const base = readJSON(baseKey(ws));
        if (!dirty.current && base && sameContent(snap, base.snap)) {
          setStatus("saved");
          break;
        }
        const startRev = rev.current;
        setStatus("saving");
        const res = await pushCloud(ws, snap, base ? base.version : null, DEVICE);
        if (res.ok) {
          setBase({ snap, version: res.version });
          setLastSync(Date.now());
          if (rev.current === startRev) dirty.current = false;
          setStatus("saved");
          log(res.recreated ? "The cloud copy was missing, so it was created again from this device" : `Saved to the cloud (version ${res.version})`, "ok");
        } else if (res.conflict) {
          handleRemote(res.cloud, snap);
          break;
        } else {
          setStatus("error");
          log(`Could not save to the cloud${res.error ? ` (${res.error})` : ""}. Your work is safe on this device. Trying again soon.`, "warn");
          break;
        }
      } while (again.current);
    } finally {
      pushing.current = false;
    }
  }

  // Did another device save something new? (called by live updates, by a slow timer, and when you come back)
  async function checkRemote() {
    if (phaseRef.current !== "app" || !onlineRef.current || pushing.current) return;
    if (accessRef.current === "editor" || accessRef.current === "viewer") {
      const a = await accessFor(ws); // did the owner change my role?
      if ((a === "editor" || a === "viewer") && a !== accessRef.current) {
        setAccess(a);
        say(a === "editor" ? "The owner made you an editor" : "The owner changed you to a viewer");
        log(`Your role is now ${a}`, "info");
      } else if (a === "private") {
        say("The owner removed your access to this workspace");
        log("Access removed by the owner", "warn");
      }
    }
    const cloud = await fetchCloud(ws);
    if (!cloud || phaseRef.current !== "app" || pushing.current) return;
    const base = readJSON(baseKey(ws));
    if (base && cloud.version <= base.version) return;
    handleRemote(cloud, cur.current);
  }

  const syncRef = useRef(syncNow);
  syncRef.current = syncNow;
  const checkRef = useRef(checkRemote);
  checkRef.current = checkRemote;

  // auto-save: instantly on this device, then to the cloud shortly after (if online)
  useEffect(() => {
    if (phase !== "app") return;
    writeJSON(localKey(ws), data);
    clearTimeout(timer.current);
    if (!online) {
      setStatus("pending");
      return;
    }
    setStatus("saving");
    timer.current = setTimeout(() => syncRef.current(), 700);
  }, [data, phase, ws, online]);

  // coming back online: send what we saved while away, then look for news from other devices
  useEffect(() => {
    if (!online || phase !== "app") return;
    (async () => {
      await syncRef.current();
      await checkRef.current();
    })();
  }, [online, phase]);

  // real internet changes
  useEffect(() => {
    const on = () => {
      setRealOnline(true);
      log("Internet is back", "ok");
    };
    const off = () => {
      setRealOnline(false);
      log("Internet lost. Working offline.", "warn");
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [log]);

  // live updates from the database, plus a slow check as a safety net
  useEffect(() => {
    const unsub = subscribe(
      ws,
      () => checkRef.current(),
      (s) => setChannel(s === "SUBSCRIBED" ? "connected" : String(s).toLowerCase().replace(/_/g, " "))
    );
    const poll = setInterval(() => checkRef.current(), 8000);
    const visible = () => document.visibilityState === "visible" && checkRef.current();
    document.addEventListener("visibilitychange", visible);
    return () => {
      unsub();
      clearInterval(poll);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ws]);

  // remember how far you scrolled
  useEffect(() => {
    let t;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (phaseRef.current !== "app") return;
        const y = Math.round(window.scrollY);
        if (Math.abs(y - (cur.current.scroll || 0)) > 40) patch({ scroll: y });
      }, 500);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [patch]);

  // another browser tab on this same device changed the work: bring that change in (keep this tab's own place)
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== localKey(ws) || !e.newValue || phaseRef.current !== "app") return;
      let incoming;
      try {
        incoming = normalize(JSON.parse(e.newValue));
      } catch {
        return;
      }
      const mine = cur.current;
      if (sameContent(incoming, mine) || (incoming.updatedAt || 0) < (mine.updatedAt || 0)) return;
      setData({ ...incoming, stage: mine.stage, selectedId: mine.selectedId, tab: mine.tab, scroll: mine.scroll, wizardStep: mine.wizardStep });
      log("Updated from another tab on this device", "ok");
      say("Updated from your other tab");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [ws, log, say]);

  // if saving failed, try again every 8 seconds until it works (a short network problem fixes itself)
  useEffect(() => {
    if (status !== "error" || !online || phase !== "app") return;
    const t = setTimeout(() => syncRef.current(), 8000);
    return () => clearTimeout(t);
  }, [status, online, phase]);

  // live "devices here now" (only while online)
  useEffect(() => {
    if (phase !== "app" || !online) return;
    const h = joinPresence(ws, { device: DEVICE, stage: cur.current.stage, at: Date.now() }, setPeers);
    presence.current = h;
    return () => {
      if (h) h.leave();
      presence.current = null;
      setPeers([]);
    };
  }, [ws, phase, online]);
  useEffect(() => {
    if (presence.current) presence.current.update({ device: DEVICE, stage: data.stage, at: Date.now() });
  }, [data.stage]);

  // Ctrl+K opens the command bar
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (phaseRef.current === "app") setPalette((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // accessibility preferences
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    root.dataset.contrast = prefs.contrast ? "high" : "normal";
    root.dataset.large = prefs.large ? "yes" : "no";
    root.dataset.still = prefs.still ? "yes" : "no";
    writeJSON(PREFS_KEY, prefs);
  }, [prefs]);

  // ---------- actions ----------
  const go = (stage) => {
    const p = { stage };
    if (stage === "configure") {
      p.tab = "inspector";
      if (!cur.current.selectedId && cur.current.widgets[0]) p.selectedId = cur.current.widgets[0].id;
    }
    patch(p);
    checkpoint(`Reached the ${STAGES.find((x) => x.id === stage).label} stage`, { ...cur.current, ...p });
    window.scrollTo({ top: 0 });
  };
  const select = (id) => patch({ selectedId: id, tab: "inspector" });
  const addWidget = (type) => {
    const w = makeWidget(type);
    edit((d) => ({ widgets: [...d.widgets, w], selectedId: w.id, tab: "inspector" }));
    say(`Added ${w.title}`);
  };
  const moveWidget = (i, dir) =>
    edit((d) => {
      const list = [...d.widgets];
      const j = i + dir;
      if (j < 0 || j >= list.length) return {};
      [list[i], list[j]] = [list[j], list[i]];
      return { widgets: list };
    });
  const duplicate = (id) =>
    edit((d) => {
      const i = d.widgets.findIndex((w) => w.id === id);
      if (i < 0) return {};
      const copy = { ...JSON.parse(JSON.stringify(d.widgets[i])), id: "w_" + randomCode(5), title: d.widgets[i].title + " copy" };
      const list = [...d.widgets];
      list.splice(i + 1, 0, copy);
      return { widgets: list, selectedId: copy.id };
    });
  const remove = (id) => {
    const i = cur.current.widgets.findIndex((w) => w.id === id);
    const w = cur.current.widgets[i];
    if (!w) return;
    edit((d) => ({ widgets: d.widgets.filter((x) => x.id !== id), selectedId: d.selectedId === id ? null : d.selectedId }));
    say(`Deleted ${w.title}`, {
      label: "Undo",
      fn: () => {
        edit((d) => {
          const list = [...d.widgets];
          list.splice(Math.min(i, list.length), 0, w);
          return { widgets: list, selectedId: w.id };
        });
        setToast(null);
      },
    });
  };
  const setWizard = (p) => edit((d) => ({ wizard: { ...d.wizard, ...p } }));
  const publish = () => {
    const published = { at: Date.now(), name: cur.current.wizard.name, visibility: cur.current.wizard.visibility, widgets: cur.current.widgets.length, by: DEVICE };
    patch({ published });
    checkpoint("Published the dashboard", { ...cur.current, published }, true);
    say("Published");
    log("Dashboard published", "ok");
  };
  const unpublish = () => patch({ published: null, wizardStep: 1 });

  const applyConflict = () => {
    const state = resolveConflicts(conflict.result, choices);
    checkpoint("Before resolving the conflict (this device)", conflict.local, true);
    checkpoint("After resolving the conflict", state, true);
    setBase({ snap: conflict.cloud.snap, version: conflict.cloud.version });
    rev.current++;
    dirty.current = true;
    setData({ ...state, updatedAt: Date.now() });
    setConflict(null);
    setChoices({});
    setPhase("app");
    log("Conflict resolved", "ok");
    say("Conflict resolved");
  };

  const restore = (id) => {
    const cp = points.find((h) => h.id === id);
    if (!cp) return;
    const before = cur.current;
    checkpoint("Before restoring", before, true);
    const strip = ({ role, tab, scroll, updatedAt, ...rest }) => rest; // keep your own role, panel and scroll
    edit(() => strip(cp.snap));
    log(`Restored “${cp.label}”`, "ok");
    say(`Restored “${cp.label}”`, { label: "Undo", fn: () => { edit(() => strip(before)); setToast(null); } });
  };

  const toggleOffline = () => {
    setSimOffline((v) => {
      log(v ? "Back online (demo)" : "Went offline (demo)", v ? "ok" : "warn");
      return !v;
    });
  };
  const otherDevice = async () => {
    setBusy(true);
    const res = await simulateOtherDevice(ws, cur.current.selectedId);
    setBusy(false);
    if (res.ok || res.conflict) {
      log("Tablet-B edited the dashboard in the cloud", "info");
      say(onlineRef.current ? "Tablet-B made a change" : "Tablet-B made a change. You will see it when you go online.");
    } else say("Could not reach the cloud for the demo edit.");
  };
  const setDraft = (d) => edit(() => ({ dataDraft: d }));
  const applyData = (id, widgetPatch) => {
    const apply = (d) => ({ widgets: d.widgets.map((w) => (w.id === id ? { ...w, ...widgetPatch } : w)), dataDraft: { widgetId: id, text: "" }, selectedId: id });
    checkpoint("Applied pasted data", { ...cur.current, ...apply(cur.current) }, true);
    edit(apply);
    say("Data applied to the widget");
    log("Pasted data applied to a widget", "ok");
  };
  const switchWorkspace = async (code) => {
    const a = await openAccess(code, !!user);
    if (a === "private") return say(user ? "That workspace is private and could not be opened." : "That workspace is private. Sign in to open it.");
    if (!user) setWorkspace(code);
    history.replaceState(null, "", location.pathname);
    setSimOffline(false);
    setAccess(["owner", "editor", "viewer"].includes(a) ? a : "guest");
    setWs(code);
  };
  const newWorkspace = () => switchWorkspace(randomCode(6));
  const openWorkspace = () => {
    const code = wsInput.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return say("Use 3 to 20 letters or numbers.");
    setWsInput("");
    switchWorkspace(code);
  };
  const copyLink = async () => {
    const link = shareLink(ws);
    try {
      await navigator.clipboard.writeText(link);
      say("Link copied. Open it on another device.");
    } catch {
      say(`Copy this link: ${link}`);
    }
  };

  const saveCheckpoint = () => {
    checkpoint("Saved by you", undefined, true);
    say("Restore point saved");
  };
  const commands = [
    ...STAGES.map((s) => ({ name: `Go to ${s.label}`, group: "Stage", run: () => go(s.id) })),
    ...ADD_TYPES.map(([type, label]) => ({ name: `Add ${label}`, group: "Widgets", disabled: !can, run: () => addWidget(type) })),
    ...TABS.map(([id, label]) => ({ name: `Open the ${label} tab`, group: "Panels", run: () => patch({ tab: id }) })),
    { name: "Save a restore point", group: "History", disabled: !can, run: saveCheckpoint },
    { name: "Copy link for another device", group: "Share", run: copyLink },
    { name: simOffline ? "Come back online" : "Go offline (demo)", group: "Demo", run: toggleOffline },
    { name: prefs.theme === "night" ? "Switch to the day theme" : "Switch to the night theme", group: "Accessibility", run: () => setPrefs((x) => ({ ...x, theme: x.theme === "night" ? "day" : "night" })) },
  ];
  const others = peers.filter((p) => p.device !== DEVICE);

  if (crashNow) throw new Error("Simulated crash for the demo");

  // ---------- screens ----------
  const waiting = describeChanges(data, baseInfo?.snap);
  const selected = data.widgets.find((w) => w.id === data.selectedId) || null;
  const statusLabel = { saved: "All changes saved", saving: "Saving", pending: "Saved on this device", error: "Cloud unreachable" }[status];

  const canvas = (tools) => (
    <div className="canvas">
      {data.widgets.length === 0 && (
        <div className="empty-canvas">
          <h3>This dashboard is empty</h3>
          <p>Add a widget to begin.</p>
        </div>
      )}
      {data.widgets.map((w, i) => (
        <WidgetCard
          key={w.id}
          w={w}
          index={i}
          count={data.widgets.length}
          selected={w.id === data.selectedId}
          tools={tools}
          onSelect={() => select(w.id)}
          onMove={(d) => moveWidget(i, d)}
          onDuplicate={() => duplicate(w.id)}
          onDelete={() => remove(w.id)}
        />
      ))}
    </div>
  );

  const titleBox = (
    <input
      className="doc-title"
      aria-label="Dashboard title"
      value={data.title}
      disabled={!can}
      onChange={(e) => patch({ title: e.target.value })}
    />
  );

  let body = null;
  if (phase === "loading") body = <p className="loading">Looking for your saved work...</p>;
  if (phase === "welcome")
    body = <WelcomeScreen found={found} lines={describeResume(found.state, found.base)} ws={ws} onResume={resume} onFresh={access === "viewer" ? null : startFresh} />;
  if (phase === "conflict") body = <ConflictScreen conflict={conflict} choices={choices} setChoices={setChoices} onApply={applyConflict} />;
  if (phase === "app")
    body = (
      <div className="layout">
        <div className="main-col">
          {titleBox}
          {data.stage === "design" && (
            <>
              <div className="toolbar" role="group" aria-label="Add a widget">
                <span className="toolbar-label">Add</span>
                {ADD_TYPES.map(([type, label]) => (
                  <button key={type} className="chip" disabled={!can} onClick={() => addWidget(type)}>{label}</button>
                ))}
              </div>
              {!can && <p className="hint">Viewer role: you can look but not edit. Switch in the Access tab.</p>}
              {canvas(can)}
            </>
          )}
          {data.stage === "configure" && (
            <>
              <p className="hint">Select a widget, then change it in the Edit panel.</p>
              {canvas(false)}
            </>
          )}
          {data.stage === "data" && <DataStage data={data} can={can} onDraft={setDraft} onApply={applyData} />}
          {data.stage === "share" && <ShareStage ws={ws} link={shareLink(ws)} access={access} user={user} onCopy={copyLink} onWantAccount={onWantAccount} />}
          {data.stage === "review" && (
            <>
              <section className="panel-block">
                <h2>Before you publish</h2>
                <Checklist data={data} />
                <h3>Waiting to sync ({waiting.length})</h3>
                <ul className="list">
                  {waiting.length === 0 && <li className="muted">Nothing. Everything is in the cloud.</li>}
                  {waiting.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
                <div className="actions">
                  <button className="btn" onClick={() => go("design")}>Back to design</button>
                  <button className="btn primary" onClick={() => go("publish")}>Continue to publish</button>
                </div>
              </section>
              <h3 className="preview-title">Preview</h3>
              {canvas(false)}
            </>
          )}
          {data.stage === "publish" && (
            <PublishWizard data={data} can={can} onWizard={setWizard} onStep={(n) => patch({ wizardStep: n })} onPublish={publish} onUnpublish={unpublish} />
          )}
        </div>

        <aside className="side" aria-label="Tools">
          <div className="tabs" role="tablist" aria-label="Tools">
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" id={`tab-${id}`} aria-selected={data.tab === id} aria-controls="tabpanel" onClick={() => patch({ tab: id })}>{label}</button>
            ))}
          </div>
          <div className="tab-body" role="tabpanel" id="tabpanel" aria-labelledby={`tab-${data.tab}`}>
            {data.tab === "inspector" && (
              <Inspector widget={selected} can={can} onPatch={(p) => patchWidget(selected.id, p)} onDelete={() => remove(selected.id)} />
            )}
            {data.tab === "scratch" && <Scratchpad text={data.scratch} onChange={(t) => patch({ scratch: t })} />}
            {data.tab === "sync" && (
              <SyncPanel
                link={shareLink(ws)}
                peers={peers}
                ws={ws}
                device={DEVICE}
                online={online}
                simOffline={simOffline}
                status={status}
                base={baseInfo}
                data={data}
                lastSync={lastSync}
                events={events}
                channel={channel}
                workspaceInput={wsInput}
                setWorkspaceInput={setWsInput}
                onOpenWorkspace={openWorkspace}
                onCopyLink={copyLink}
              />
            )}
            {data.tab === "history" && <HistoryPanel items={points} data={data} can={can} onSave={saveCheckpoint} onRestore={restore} />}
            {data.tab === "demo" && (
              <DemoPanel simOffline={simOffline} onToggleOffline={toggleOffline} onOtherDevice={otherDevice} onCrash={() => setCrashNow(true)} onNewWorkspace={newWorkspace} busy={busy} guest={!user} />
            )}
            {data.tab === "access" && (
              <AccessPanel role={data.role} onRole={(r) => patch({ role: r })} prefs={prefs} onPrefs={(p) => setPrefs((x) => ({ ...x, ...p }))} access={access} user={user} ws={ws} onSignOut={onSignOut} onWantAccount={onWantAccount} />
            )}
          </div>
        </aside>
      </div>
    );

  return (
    <div className="shell" data-stage={phase === "app" ? data.stage : "design"}>
      <a className="skip" href="#main">Skip to the dashboard</a>
      <div className="aurora" aria-hidden="true" />
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <span>StateSync Studio</span>
        </div>
        {phase === "app" && <ThreadNav stage={data.stage} onGo={go} />}
        <div className="pills">
          <span className={`pill ${online ? "ok" : "bad"}`}><i className="dot" aria-hidden="true" />{online ? "Online" : "Offline"}</span>
          {phase === "app" && <span className={`pill ${status === "saved" ? "ok" : status === "error" ? "bad" : "warn"}`}>{statusLabel}</span>}
          {phase === "app" && <span className="pill role">{access === "guest" ? (can ? "Guest · editor" : "Guest · viewer") : ACCESS_LABEL[access]}</span>}
          {phase === "app" && others.length > 0 && (
            <span className="peers" role="group" aria-label={`${others.length} other device${others.length > 1 ? "s" : ""} here now`}>
              {others.slice(0, 4).map((p) => (
                <span key={p.device} className="avatar" style={{ "--hue": hueOf(p.device) }} title={`${p.device}, ${STAGES.find((x) => x.id === p.stage)?.label || "Design"} stage`}>{initialsOf(p.device)}</span>
              ))}
              <span className="peers-text">{others.length} other device{others.length > 1 ? "s" : ""} here</span>
            </span>
          )}
          {phase === "app" && <button className="btn small cmd" onClick={() => setPalette(true)} aria-label="Open the command bar" title="Command bar (Ctrl+K)">Commands <kbd>Ctrl K</kbd></button>}
          {phase === "app" && <button className="btn small" onClick={() => go("share")}>Share</button>}
          {phase === "app" && (
            <button className="me-btn" onClick={() => patch({ tab: "access" })} aria-label={user ? `Account: ${user.email}` : "Guest. Open the account panel"} title={user ? user.email : "Guest. Click to sign in"}>
              {user ? (user.email || "?").slice(0, 2).toUpperCase() : "G"}
            </button>
          )}
        </div>
      </header>

      {RECOVERED && phase !== "app" && <div className="banner info" role="status">This page was closed unexpectedly. Nothing was lost, because every change is saved the moment you make it.</div>}
      {phase === "app" && !online && (
        <div className="banner offline" role="status">
          <b>You are offline.</b> Your work is safe on this device and will sync when the connection returns.
          {waiting.length > 0 && <> Waiting to sync: {waiting.join(", ")}.</>}
        </div>
      )}

      <main id="main">{body}</main>

      <footer className="foot">
        Workspace <code>{ws}</code> on {DEVICE}
      </footer>

      <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} />

      <div className="toast-zone" role="status" aria-live="polite">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            {toast.action && <button onClick={toast.action.fn}>{toast.action.label}</button>}
          </div>
        )}
      </div>
    </div>
  );
}
