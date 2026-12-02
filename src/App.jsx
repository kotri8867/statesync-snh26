import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

// ---------- what we store ----------
const empty = { step: 1, name: "", email: "", skills: "", why: "" };
const FIELDS = ["step", "name", "email", "skills", "why"];
const LABELS = { name: "Full name", email: "Email", skills: "Skills", why: "Why should we hire you?" };
const STEP_NAMES = ["Your details", "Skills & motivation", "Review"];

const WS_KEY = "statesync-workspace"; // which workspace this browser uses
const DEVICE_KEY = "statesync-device"; // a name for this browser/device
const localKey = (ws) => `statesync-local:${ws}`; // newest work on THIS device
const baseKey = (ws) => `statesync-base:${ws}`; // last copy both sides agreed on

// ---------- small helpers ----------
const randomCode = (n) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
const writeJSON = (key, value) => localStorage.setItem(key, JSON.stringify(value));

function getDeviceName() {
  let d = localStorage.getItem(DEVICE_KEY);
  if (!d) {
    d = "Device-" + randomCode(4);
    localStorage.setItem(DEVICE_KEY, d);
  }
  return d;
}

function getWorkspace() {
  let w = localStorage.getItem(WS_KEY);
  if (!w) {
    w = randomCode(6);
    localStorage.setItem(WS_KEY, w);
  }
  return w;
}

const DEVICE = getDeviceName();
const get = (obj, f) => obj?.[f] ?? empty[f];
const same = (a, b) => FIELDS.every((f) => get(a, f) === get(b, f));
const timeOf = (ms) => new Date(ms).toLocaleTimeString();

// ---------- the heart of conflict handling: a 3-way merge ----------
// local = this device, cloud = the other side, base = the last copy both agreed on.
// For every field:
//   - only one side changed it since base  -> take that side (no problem)
//   - both changed it to different values  -> CONFLICT, ask the user
function merge3(local, cloud, base) {
  const merged = {};
  const conflicts = [];
  for (const f of FIELDS) {
    const l = get(local, f);
    const c = get(cloud, f);
    const b = get(base, f);
    if (l === c) merged[f] = l;
    else if (l === b) merged[f] = c;
    else if (c === b) merged[f] = l;
    else if (f === "step") merged[f] = local.updatedAt >= cloud.updatedAt ? l : c; // navigation: newest wins
    else {
      conflicts.push({ field: f, mine: l, theirs: c });
      merged[f] = l;
    }
  }
  return { merged, conflicts };
}

// ---------- talking to the cloud ----------
async function fetchCloud(ws) {
  try {
    const { data, error } = await supabase
      .from("workspaces")
      .select("state, device, version")
      .eq("id", ws)
      .maybeSingle();
    if (error || !data) return null;
    return { snap: data.state, device: data.device, version: data.version };
  } catch {
    return null; // offline or network error
  }
}

async function conflictWith(ws) {
  const cloud = await fetchCloud(ws);
  return cloud ? { ok: false, conflict: true, cloud } : { ok: false };
}

// Save to the cloud ONLY if nobody else saved since our last sync (version check).
async function pushCloud(ws, snap, baseVersion) {
  const updated_at = new Date(snap.updatedAt).toISOString();
  try {
    if (baseVersion == null) {
      // first ever save of this workspace
      const { error } = await supabase
        .from("workspaces")
        .insert({ id: ws, state: snap, version: 1, device: DEVICE, updated_at });
      if (!error) return { ok: true, version: 1 };
      if (error.code === "23505") return await conflictWith(ws); // someone created it first
      return { ok: false };
    }
    const { data, error } = await supabase
      .from("workspaces")
      .update({ state: snap, version: baseVersion + 1, device: DEVICE, updated_at })
      .eq("id", ws)
      .eq("version", baseVersion) // only succeeds if the cloud still has the version we know
      .select("version");
    if (error) return { ok: false };
    if (data && data.length === 1) return { ok: true, version: baseVersion + 1 };
    return await conflictWith(ws); // 0 rows changed: another device saved in between
  } catch {
    return { ok: false };
  }
}

// ---------- the app ----------
export default function App() {
  const [ws, setWs] = useState(getWorkspace);
  const [data, setData] = useState(empty);
  const [phase, setPhase] = useState("loading"); // loading | welcome | conflict | form
  const [found, setFound] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [choices, setChoices] = useState({});
  const [online, setOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState("saved"); // saved | saving | pending | error
  const [codeInput, setCodeInput] = useState("");
  const [notice, setNotice] = useState("");

  const latest = useRef(null); // newest snapshot of this device
  const timer = useRef(null);
  const noticeTimer = useRef(null);
  const pushing = useRef(false);
  const dirty = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const showNotice = (text) => {
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 4000);
  };

  // The cloud has a newer copy than we know about: merge it in (or ask the user if it clashes).
  function absorbCloud(cloud, local) {
    const base = readJSON(baseKey(ws));
    const { merged, conflicts } = merge3(local, cloud.snap, base?.snap);
    if (conflicts.length) {
      setConflict({ items: conflicts, merged, cloud, local });
      setChoices({});
      setPhase("conflict");
      return "conflict";
    }
    writeJSON(baseKey(ws), { snap: cloud.snap, version: cloud.version });
    setData({ ...empty, ...merged });
    return "merged";
  }

  // Send the newest snapshot to the cloud. Handles conflicts if another device got there first.
  async function syncNow() {
    if (pushing.current) {
      dirty.current = true;
      return;
    }
    pushing.current = true;
    try {
      do {
        dirty.current = false;
        const snap = latest.current;
        if (!snap) break;
        const base = readJSON(baseKey(ws));
        if (base && same(snap, base.snap)) {
          setStatus("saved"); // nothing new to send
          break;
        }
        const res = await pushCloud(ws, snap, base ? base.version : null);
        if (res.ok) {
          writeJSON(baseKey(ws), { snap, version: res.version });
          setStatus("saved");
        } else if (res.conflict) {
          absorbCloud(res.cloud, snap);
          break;
        } else {
          setStatus("error");
          break;
        }
      } while (dirty.current);
    } finally {
      pushing.current = false;
    }
  }

  // Look at the cloud: did another device save something new? (used by live updates)
  async function checkRemote() {
    if (phaseRef.current !== "form" || !navigator.onLine || pushing.current) return;
    const cloud = await fetchCloud(ws);
    if (!cloud || phaseRef.current !== "form" || pushing.current) return;
    const base = readJSON(baseKey(ws));
    if (base && cloud.version <= base.version) return; // nothing new
    const result = absorbCloud(cloud, latest.current || { ...data, updatedAt: Date.now() });
    if (result === "merged") showNotice(`Updated live from ${cloud.device}`);
  }

  // Always keep references to the newest versions of these functions.
  const syncRef = useRef(syncNow);
  syncRef.current = syncNow;
  const checkRef = useRef(checkRemote);
  checkRef.current = checkRemote;

  // 1) When the workspace changes: compare this device with the cloud.
  useEffect(() => {
    let cancelled = false;
    setPhase("loading");
    setConflict(null);
    latest.current = null;
    (async () => {
      const local = readJSON(localKey(ws));
      const base = readJSON(baseKey(ws));
      const cloud = await fetchCloud(ws);
      if (cancelled) return;

      if (!local && !cloud) {
        setData(empty);
        setPhase("form");
        return;
      }
      if (!cloud) {
        setFound({ snap: local, from: "this device", cloud: null });
        setPhase("welcome");
        return;
      }
      if (!local) {
        setFound({ snap: cloud.snap, from: `the cloud (saved on ${cloud.device})`, cloud });
        setPhase("welcome");
        return;
      }
      const { merged, conflicts } = merge3(local, cloud.snap, base?.snap);
      if (conflicts.length) {
        setConflict({ items: conflicts, merged, cloud, local });
        setChoices({});
        setPhase("conflict");
        return;
      }
      const snap = { ...merged, updatedAt: Math.max(local.updatedAt, cloud.snap.updatedAt) };
      let from = "this device and the cloud (merged)";
      if (same(merged, local)) from = "this device";
      else if (same(merged, cloud.snap)) from = `the cloud (saved on ${cloud.device})`;
      setFound({ snap, from, cloud });
      setPhase("welcome");
    })();
    return () => {
      cancelled = true;
    };
  }, [ws]);

  // 2) Watch the internet turning on/off. When it returns, sync what we saved offline.
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      if (phaseRef.current === "form" && latest.current) {
        setStatus("saving");
        syncRef.current();
      }
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // 3) Auto-save: instantly on this device, then to the cloud shortly after.
  useEffect(() => {
    if (phase !== "form") return;
    const snap = { ...data, updatedAt: Date.now() };
    latest.current = snap;
    writeJSON(localKey(ws), snap);

    clearTimeout(timer.current);
    if (!navigator.onLine) {
      setStatus("pending");
      return;
    }
    setStatus("saving");
    timer.current = setTimeout(() => syncRef.current(), 700);
  }, [data, phase, ws]);

  // 4) Live updates: the cloud tells us when another device saves (plus a slow check as a backup).
  useEffect(() => {
    const channel = supabase
      .channel(`workspace-${ws}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "workspaces", filter: `id=eq.${ws}` },
        () => checkRef.current()
      )
      .subscribe();
    const poll = setInterval(() => checkRef.current(), 8000);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  }, [ws]);

  const set = (patch) => setData((d) => ({ ...d, ...patch }));

  const takeCloudAsBase = (cloud) => {
    if (cloud) writeJSON(baseKey(ws), { snap: cloud.snap, version: cloud.version });
  };

  const resume = () => {
    takeCloudAsBase(found.cloud);
    const rest = { ...found.snap };
    delete rest.updatedAt;
    setData({ ...empty, ...rest });
    setPhase("form");
  };

  const startFresh = () => {
    takeCloudAsBase(found.cloud);
    setData(empty);
    setPhase("form");
  };

  const applyConflict = () => {
    const out = { ...conflict.merged };
    for (const it of conflict.items) {
      const ch = choices[it.field];
      if (ch === "theirs") out[it.field] = it.theirs;
      else if (ch === "both") out[it.field] = `${it.mine}\n---\n${it.theirs}`;
      else out[it.field] = it.mine;
    }
    takeCloudAsBase(conflict.cloud);
    setData({ ...empty, ...out });
    setConflict(null);
    setChoices({});
    setPhase("form");
  };

  const openWorkspace = () => {
    const code = codeInput.trim().toUpperCase();
    if (!code) return;
    localStorage.setItem(WS_KEY, code);
    setCodeInput("");
    setWs(code);
  };

  // ---------- pieces of the screen ----------
  const Top = (
    <div className="top">
      <div className="brand">State<span>Sync</span></div>
      <div className="pills">
        <span className={`pill ${online ? "ok" : "bad"}`}>{online ? "🟢 Online" : "🔴 Offline"}</span>
        {phase === "form" && (
          <span className={`pill ${status === "saved" ? "ok" : status === "error" ? "bad" : "warn"}`}>
            {{ saved: "All changes saved", saving: "Saving...", pending: "Saved on this device", error: "Cloud unreachable" }[status]}
          </span>
        )}
      </div>
    </div>
  );

  const baseSnap = readJSON(baseKey(ws))?.snap;
  const unsynced = FIELDS.filter((f) => f !== "step" && get(data, f) !== get(baseSnap, f)).map((f) => LABELS[f]);

  const WorkspaceBox = (
    <div className="workspace">
      Workspace code: <code>{ws}</code> · type this code on another device to open the same work
      {phase === "form" && (
        <div className="row">
          <input placeholder="Open another workspace code" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} />
          <button className="btn" onClick={openWorkspace}>Open</button>
        </div>
      )}
    </div>
  );

  // ---------- screens ----------
  if (phase === "loading")
    return (<>{Top}<div className="card">Looking for your saved work...</div></>);

  if (phase === "welcome")
    return (
      <>
        {Top}
        <div className="card">
          <h2>Welcome back!</h2>
          <p>
            You were on <b>Step {found.snap.step}</b> ({STEP_NAMES[found.snap.step - 1]}) with unsaved work.
            Latest copy found on <b>{found.from}</b>, saved at {timeOf(found.snap.updatedAt)}.
          </p>
          <div className="row">
            <button className="btn primary" onClick={resume}>Resume where I left off</button>
            <button className="btn" onClick={startFresh}>Start fresh</button>
          </div>
          {WorkspaceBox}
        </div>
      </>
    );

  if (phase === "conflict") {
    const allChosen = conflict.items.every((it) => choices[it.field]);
    return (
      <>
        {Top}
        <div className="card">
          <h2>⚠️ Two versions found</h2>
          <p>
            This device and <b>{conflict.cloud.device}</b> both changed the same thing. Choose what to keep.
          </p>
          {conflict.items.map((it) => (
            <div key={it.field} style={{ marginBottom: 18 }}>
              <b>{LABELS[it.field]}</b>
              <div className={`choice ${choices[it.field] === "mine" ? "picked" : ""}`} onClick={() => setChoices({ ...choices, [it.field]: "mine" })}>
                <small>This device · changed at {timeOf(conflict.local.updatedAt)}</small>
                {it.mine || "(empty)"}
              </div>
              <div className={`choice ${choices[it.field] === "theirs" ? "picked" : ""}`} onClick={() => setChoices({ ...choices, [it.field]: "theirs" })}>
                <small>{conflict.cloud.device} · saved at {timeOf(conflict.cloud.snap.updatedAt)}</small>
                {it.theirs || "(empty)"}
              </div>
              <button className="btn" onClick={() => setChoices({ ...choices, [it.field]: "both" })}>
                {choices[it.field] === "both" ? "✔ Keeping both" : "Keep both"}
              </button>
            </div>
          ))}
          <button className="btn primary" disabled={!allChosen} onClick={applyConflict}>Apply my choices</button>
        </div>
      </>
    );
  }

  return (
    <>
      {Top}
      {!online && (
        <div className="banner offline">
          📴 <b>You are offline.</b> Your work is safe on this device and will sync when the internet returns.
          {unsynced.length > 0 && <> Waiting to sync: <b>{unsynced.join(", ")}</b>.</>}
        </div>
      )}
      <div className="card">
        <div className="steps">
          {STEP_NAMES.map((n, i) => (
            <div key={n} className={`step ${data.step >= i + 1 ? "done" : ""}`}>{i + 1}. {n}</div>
          ))}
        </div>
        <h2>Job Application: Step {data.step} of 3</h2>

        {data.step === 1 && (
          <>
            <label>Full name</label>
            <input placeholder="Full name" value={data.name} onChange={(e) => set({ name: e.target.value })} />
            <label>Email</label>
            <input placeholder="Email" value={data.email} onChange={(e) => set({ email: e.target.value })} />
          </>
        )}
        {data.step === 2 && (
          <>
            <label>Skills</label>
            <input placeholder="Your skills" value={data.skills} onChange={(e) => set({ skills: e.target.value })} />
            <label>Why should we hire you?</label>
            <textarea rows={6} placeholder="Why should we hire you?" value={data.why} onChange={(e) => set({ why: e.target.value })} />
          </>
        )}
        {data.step === 3 && (
          <div className="review">
            <p><b>Name:</b> {data.name}</p>
            <p><b>Email:</b> {data.email}</p>
            <p><b>Skills:</b> {data.skills}</p>
            <p><b>Why:</b> {data.why}</p>
          </div>
        )}

        <div className="row">
          {data.step > 1 && <button className="btn" onClick={() => set({ step: data.step - 1 })}>Back</button>}
          {data.step < 3 && <button className="btn primary" onClick={() => set({ step: data.step + 1 })}>Next</button>}
        </div>

        {WorkspaceBox}
      </div>
      {notice && <div className="toast">{notice}</div>}
    </>
  );
}
