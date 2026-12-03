// cloud.js: everything that talks to Supabase (the online database).
// The rule that makes sync safe is the VERSION CHECK: a device may only save if the cloud
// still has the version that device last saw. If another device saved in between, we get a
// "conflict" back instead of silently overwriting someone's work.
import { supabase } from "./supabase";
import { normalize, flatten, unflatten, initialState } from "./state";

const WS_KEY = "ss2-workspace";
const DEVICE_KEY = "ss2-device";
const randomCode = (n) => Math.random().toString(36).slice(2, 2 + n).toUpperCase();

export const localKey = (ws) => `ss2-local:${ws}`; // newest work on THIS device
export const baseKey = (ws) => `ss2-base:${ws}`; // last copy this device and the cloud agreed on

export function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
export const writeJSON = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the app still works, just without a local copy */
  }
};

export function getDevice() {
  let d = localStorage.getItem(DEVICE_KEY);
  if (!d) {
    d = "Device-" + randomCode(4);
    localStorage.setItem(DEVICE_KEY, d);
  }
  return d;
}

// The workspace code comes from (1) a share link ?ws=CODE, (2) this browser's memory, or (3) a new random code.
export function getWorkspace() {
  const fromLink = new URLSearchParams(location.search).get("ws");
  if (fromLink && /^[A-Za-z0-9_-]{3,20}$/.test(fromLink)) {
    const code = fromLink.toUpperCase();
    localStorage.setItem(WS_KEY, code);
    return code;
  }
  let w = localStorage.getItem(WS_KEY);
  if (!w) {
    w = randomCode(6);
    localStorage.setItem(WS_KEY, w);
  }
  return w;
}
export const setWorkspace = (code) => localStorage.setItem(WS_KEY, code);

export const shareLink = (ws) => `${location.origin}${location.pathname}?ws=${ws}`;

export async function fetchCloud(ws) {
  try {
    const { data, error } = await supabase
      .from("workspaces")
      .select("state, device, version")
      .eq("id", ws)
      .maybeSingle();
    if (error || !data) return null;
    return { snap: normalize(data.state), device: data.device, version: data.version };
  } catch {
    return null; // offline or network error
  }
}

async function conflictWith(ws) {
  const cloud = await fetchCloud(ws);
  return cloud ? { ok: false, conflict: true, cloud } : { ok: false };
}

// Save to the cloud ONLY if nobody else saved since our last sync.
export async function pushCloud(ws, snap, baseVersion, device) {
  const updated_at = new Date(snap.updatedAt || Date.now()).toISOString();
  try {
    if (baseVersion == null) {
      const { error } = await supabase
        .from("workspaces")
        .insert({ id: ws, state: snap, version: 1, device, updated_at });
      if (!error) return { ok: true, version: 1 };
      if (error.code === "23505") return await conflictWith(ws); // someone created it first
      return { ok: false, error: error.message };
    }
    const { data, error } = await supabase
      .from("workspaces")
      .update({ state: snap, version: baseVersion + 1, device, updated_at })
      .eq("id", ws)
      .eq("version", baseVersion) // succeeds only if the cloud still has the version we know
      .select("version");
    if (error) return { ok: false, error: error.message };
    if (data && data.length === 1) return { ok: true, version: baseVersion + 1 };
    // 0 rows changed: either another device saved in between, or the cloud copy was deleted
    const cloud = await fetchCloud(ws);
    if (cloud) return { ok: false, conflict: true, cloud };
    const check = await supabase.from("workspaces").select("id").eq("id", ws).maybeSingle();
    if (!check.error && !check.data) {
      // the row is gone (for example someone cleaned the database): create it again from this device
      const again = await supabase.from("workspaces").insert({ id: ws, state: snap, version: 1, device, updated_at });
      if (!again.error) return { ok: true, version: 1, recreated: true };
      return { ok: false, error: again.error.message };
    }
    return { ok: false, error: check.error ? check.error.message : "could not read the cloud copy" };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : "network error" };
  }
}

// Live updates: the database tells us the moment another device saves.
export function subscribe(ws, onChange, onStatus) {
  const channel = supabase
    .channel(`studio-${ws}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "workspaces", filter: `id=eq.${ws}` }, onChange)
    .subscribe((status) => onStatus && onStatus(status));
  return () => supabase.removeChannel(channel);
}

// DEMO TOOL: pretend a second device ("Tablet-B") edited the dashboard.
// It changes the widget you are looking at (or the first widget) so you can show a live update or a conflict.
export async function simulateOtherDevice(ws, widgetId) {
  const cloud = await fetchCloud(ws);
  const base = cloud ? cloud.snap : initialState();
  const widgets = base.widgets.map((w) => ({ ...w }));
  const target = widgets.find((w) => w.id === widgetId) || widgets[0];
  const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  target.title = `${String(target.title).replace(/ · edited.*$/, "")} · edited on Tablet-B ${stamp}`;
  if (target.type === "kpi") target.value = "$" + (50 + Math.floor(Math.random() * 40)) + "k";
  const next = { ...base, widgets, updatedAt: Date.now() };
  return await pushCloud(ws, next, cloud ? cloud.version : null, "Tablet-B (demo)");
}

// Who is here right now? Each open device announces itself on a live "presence" channel.
// It is a bonus feature: if it fails for any reason, the rest of the web application is unaffected.
export function joinPresence(ws, me, onList) {
  try {
    const ch = supabase.channel(`presence-${ws}`, { config: { presence: { key: me.device } } });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState();
      onList(Object.values(state).map((metas) => metas[metas.length - 1]));
    });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") ch.track(me);
    });
    return {
      update: (next) => {
        try {
          ch.track(next);
        } catch {
          /* ignore */
        }
      },
      leave: () => supabase.removeChannel(ch),
    };
  } catch {
    return null;
  }
}

export { flatten, unflatten };
