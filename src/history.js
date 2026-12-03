// history.js: restore points ("checkpoints"). Each one is a full copy of the state at a moment in time.
// They are kept on this device (the 12 newest), so you can jump back like a time machine.
import { readJSON, writeJSON } from "./cloud";
import { sameContent } from "./state";

const KEY = (ws) => `ss2-hist:${ws}`;
const MAX = 12;

export const loadHistory = (ws) => readJSON(KEY(ws)) || [];

// Adds a checkpoint at the top of the list. Skips it when nothing changed since the newest one (unless force).
export function addCheckpoint(ws, label, snap, device, force = false) {
  const list = loadHistory(ws);
  const top = list[0];
  if (!force && top && sameContent(top.snap, snap) && top.snap.stage === snap.stage) return list;
  const next = [{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: Date.now(), label, device, snap }, ...list].slice(0, MAX);
  writeJSON(KEY(ws), next);
  return next;
}
