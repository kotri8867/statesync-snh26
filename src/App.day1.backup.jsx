import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

// ---------- small helpers ----------
const empty = { step: 1, name: "", email: "", skills: "", why: "" };
const WS_KEY = "statesync-workspace"; // which workspace this browser uses
const DEVICE_KEY = "statesync-device"; // a name for this browser/device
const localKey = (ws) => `statesync-local:${ws}`; // the saved copy on THIS device

const randomCode = (n) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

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

// Ask the cloud (Supabase) for the saved state of a workspace.
async function fetchCloud(ws) {
  try {
    const { data, error } = await supabase
      .from("workspaces")
      .select("state, device")
      .eq("id", ws)
      .maybeSingle();
    if (error || !data) return null;
    return { snap: data.state, device: data.device };
  } catch {
    return null; // offline or network error
  }
}

// Send a snapshot to the cloud. Returns true if it worked.
async function pushCloud(ws, snap) {
  try {
    const { error } = await supabase.from("workspaces").upsert({
      id: ws,
      state: snap,
      device: DEVICE,
      updated_at: new Date(snap.updatedAt).toISOString(),
    });
    return !error;
  } catch {
    return false;
  }
}

// ---------- the app ----------
export default function App() {
  const [ws, setWs] = useState(getWorkspace);
  const [data, setData] = useState(empty);
  const [phase, setPhase] = useState("loading"); // loading | welcome | form
  const [found, setFound] = useState(null); // the newest saved state we found
  const [online, setOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState("saved"); // saved | saving | pending | error
  const [codeInput, setCodeInput] = useState("");

  const latest = useRef(null); // the newest snapshot, kept for syncing later
  const timer = useRef(null);

  // 1) When the workspace changes: look for saved work (this device + cloud).
  useEffect(() => {
    let cancelled = false;
    setPhase("loading");
    (async () => {
      const local = readJSON(localKey(ws));
      const cloud = await fetchCloud(ws);
      if (cancelled) return;

      // pick whichever copy is newest
      let best = null;
      if (local) best = { snap: local, from: "this device" };
      if (cloud && (!best || cloud.snap.updatedAt > best.snap.updatedAt))
        best = { snap: cloud.snap, from: `the cloud (saved on ${cloud.device})` };

      if (best) {
        setFound(best);
        setPhase("welcome");
      } else {
        setData(empty);
        setPhase("form");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ws]);

  // 2) Watch the internet turning on/off. When it comes back, send the pending save.
  useEffect(() => {
    const goOnline = async () => {
      setOnline(true);
      if (latest.current) {
        setStatus("saving");
        const ok = await pushCloud(ws, latest.current);
        setStatus(ok ? "saved" : "error");
      }
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [ws]);

  // 3) Auto-save: every change is saved on this device at once,
  //    and sent to the cloud shortly after (if we are online).
  useEffect(() => {
    if (phase !== "form") return;
    const snap = { ...data, updatedAt: Date.now() };
    latest.current = snap;
    localStorage.setItem(localKey(ws), JSON.stringify(snap));

    clearTimeout(timer.current);
    if (!navigator.onLine) {
      setStatus("pending");
      return;
    }
    setStatus("saving");
    timer.current = setTimeout(async () => {
      const ok = await pushCloud(ws, snap);
      setStatus(ok ? "saved" : "error");
    }, 700);
  }, [data, phase, ws]);

  const set = (patch) => setData((d) => ({ ...d, ...patch }));

  const resume = () => {
    const { updatedAt, ...rest } = found.snap;
    setData({ ...empty, ...rest });
    setPhase("form");
  };

  const startFresh = () => {
    setData(empty);
    setPhase("form");
  };

  const openWorkspace = () => {
    const code = codeInput.trim().toUpperCase();
    if (!code) return;
    localStorage.setItem(WS_KEY, code);
    setCodeInput("");
    setWs(code);
  };

  // ---------- screens ----------
  const page = { maxWidth: 480, margin: "30px auto", padding: 16, textAlign: "left" };
  const box = { display: "block", width: "100%", margin: "8px 0", padding: 10, boxSizing: "border-box" };

  const statusText = {
    saved: "✅ All changes saved",
    saving: "⏳ Saving...",
    pending: "📴 Saved on this device. Will sync when online.",
    error: "⚠️ Could not reach the cloud. Saved on this device.",
  }[status];

  if (phase === "loading")
    return <div style={page}>Looking for your saved work...</div>;

  if (phase === "welcome")
    return (
      <div style={page}>
        <h2>Welcome back!</h2>
        <p>
          You were on <b>Step {found.snap.step}</b> with unsaved work. Latest copy found on{" "}
          <b>{found.from}</b>, saved at {new Date(found.snap.updatedAt).toLocaleTimeString()}.
        </p>
        <button onClick={resume}>Resume where I left off</button>{" "}
        <button onClick={startFresh}>Start fresh</button>
        <p style={{ marginTop: 24, fontSize: 13 }}>Workspace code: <b>{ws}</b></p>
      </div>
    );

  return (
    <div style={page}>
      <p>
        {online ? "🟢 Online" : "🔴 Offline"} · {statusText}
      </p>
      <p style={{ fontSize: 13 }}>
        Workspace code: <b>{ws}</b> (type this code on another device to open the same work)
      </p>

      <h2>Job Application: Step {data.step} of 3</h2>

      {data.step === 1 && (
        <>
          <input style={box} placeholder="Full name" value={data.name} onChange={(e) => set({ name: e.target.value })} />
          <input style={box} placeholder="Email" value={data.email} onChange={(e) => set({ email: e.target.value })} />
        </>
      )}
      {data.step === 2 && (
        <>
          <input style={box} placeholder="Your skills" value={data.skills} onChange={(e) => set({ skills: e.target.value })} />
          <textarea style={box} rows={6} placeholder="Why should we hire you?" value={data.why} onChange={(e) => set({ why: e.target.value })} />
        </>
      )}
      {data.step === 3 && (
        <div>
          <p><b>Name:</b> {data.name}</p>
          <p><b>Email:</b> {data.email}</p>
          <p><b>Skills:</b> {data.skills}</p>
          <p><b>Why:</b> {data.why}</p>
        </div>
      )}

      {data.step > 1 && <button onClick={() => set({ step: data.step - 1 })}>Back</button>}{" "}
      {data.step < 3 && <button onClick={() => set({ step: data.step + 1 })}>Next</button>}

      <hr style={{ margin: "24px 0" }} />
      <input
        style={{ padding: 8 }}
        placeholder="Open another workspace code"
        value={codeInput}
        onChange={(e) => setCodeInput(e.target.value)}
      />{" "}
      <button onClick={openWorkspace}>Open</button>
    </div>
  );
}
