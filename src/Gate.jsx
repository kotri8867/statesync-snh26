// Gate.jsx: the front door. It decides WHO is using the web application and WHICH workspace opens:
//   signed in  -> the person's own private workspace (the same one on every device),
//                 or a workspace someone shared with them (opened from a share link),
//   guest      -> an open workspace kept on this device, like before.
import { useCallback, useEffect, useState } from "react";
import App from "./App.jsx";
import { AuthScreen } from "./auth-ui.jsx";
import { accessFor, currentUser, myWorkspace, onSignedOut, openAccess, setGuestMode, signIn, signOut, signUp, wantsGuest } from "./auth";
import { baseKey, fetchCloud, getWorkspace, localKey, readJSON, writeJSON } from "./cloud";
import { initialState, normalize } from "./state";

const INVITE = (() => {
  const c = new URLSearchParams(location.search).get("ws");
  return c && /^[A-Za-z0-9_-]{3,20}$/.test(c) ? c.toUpperCase() : null;
})();
const ACCT_KEY = (uid) => `ss2-acct:${uid}`;

function applySavedPrefs() {
  const p = readJSON("ss2-prefs") || {};
  const root = document.documentElement;
  root.dataset.theme = p.theme || "night";
  root.dataset.contrast = p.contrast ? "high" : "normal";
  root.dataset.large = p.large ? "yes" : "no";
  root.dataset.still = p.still ? "yes" : "no";
}

export default function Gate() {
  const [s, setS] = useState({ status: "loading" }); // loading | out | ready
  const [busy, setBusy] = useState(false);

  useEffect(applySavedPrefs, []);

  // A brand-new account starts from the work the person did as a guest. Existing accounts are left alone,
  // so a second device correctly says "First time on this device" and shows what the first device saved.
  const seedNewAccount = useCallback(async (id, snap) => {
    const cloud = await fetchCloud(id);
    if (!cloud || cloud.version !== 1 || cloud.device !== "Account" || readJSON(localKey(id))) return;
    writeJSON(localKey(id), snap);
    writeJSON(baseKey(id), { snap, version: 1 });
  }, []);

  const openFor = useCallback(
    async (user) => {
      const me = { id: user.id, email: user.email };
      if (INVITE) {
        const a = await openAccess(INVITE, true);
        if (["owner", "editor", "viewer"].includes(a)) return setS({ status: "ready", user: me, ws: INVITE, access: a });
        if (a === "open") return setS({ status: "ready", user: me, ws: INVITE, access: "guest" });
      }
      try {
        const guestWs = localStorage.getItem("ss2-workspace");
        const guest = guestWs ? readJSON(localKey(guestWs)) : null;
        const snap = normalize(guest || initialState());
        const id = await myWorkspace(snap);
        localStorage.setItem(ACCT_KEY(me.id), id);
        await seedNewAccount(id, snap);
        setS({ status: "ready", user: me, ws: id, access: "owner" });
      } catch {
        const known = localStorage.getItem(ACCT_KEY(me.id)); // offline: use the workspace this device already knows
        if (known) setS({ status: "ready", user: me, ws: known, access: "owner" });
        else setS({ status: "out", note: "offline" });
      }
    },
    [seedNewAccount]
  );

  const openGuest = useCallback(async () => {
    const ws = getWorkspace();
    if (INVITE) {
      const a = await accessFor(ws);
      if (["private", "owner", "editor", "viewer"].includes(a)) return setS({ status: "out", note: "private" });
    }
    setS({ status: "ready", user: null, ws, access: "guest" });
  }, []);

  // first look: is someone already signed in on this device?
  useEffect(() => {
    let alive = true;
    (async () => {
      const user = await currentUser();
      if (!alive) return;
      if (user) openFor(user);
      else if (INVITE) {
        const a = await accessFor(INVITE);
        if (!alive) return;
        if (wantsGuest() && !["private", "owner", "editor", "viewer"].includes(a)) openGuest();
        else setS({ status: "out", note: ["private", "owner", "editor", "viewer"].includes(a) ? "private" : "invite" });
      } else if (wantsGuest()) openGuest();
      else setS({ status: "out", note: null });
    })();
    return () => {
      alive = false;
    };
  }, [openFor, openGuest]);

  // signing out in another tab signs out here too
  useEffect(() => onSignedOut(() => setS((x) => (x.status === "ready" && x.user ? { status: "out", note: null } : x))), []);

  const submit = (mode) => async (email, password) => {
    setBusy(true);
    const res = await (mode === "up" ? signUp : signIn)(email.trim(), password);
    if (res.ok) {
      setGuestMode(false);
      await openFor(res.user);
    }
    setBusy(false);
    return res;
  };

  const guest = () => {
    setGuestMode(true);
    openGuest();
  };

  const leave = async () => {
    if (s.user) {
      // a private workspace should not stay readable on a shared computer
      for (const k of [localKey(s.ws), baseKey(s.ws), `ss2-hist:${s.ws}`]) {
        try {
          localStorage.removeItem(k);
        } catch {
          /* ignore */
        }
      }
      localStorage.removeItem(ACCT_KEY(s.user.id));
    }
    await signOut();
    setGuestMode(false);
    setS({ status: "out", note: null });
  };

  if (s.status === "loading") return <p className="loading">Opening StateSync Studio...</p>;
  if (s.status === "out")
    return <AuthScreen note={s.note} onSignIn={submit("in")} onSignUp={submit("up")} onGuest={guest} busy={busy} canGuest={s.note !== "private"} />;
  return (
    <App
      key={`${s.user ? s.user.id : "guest"}:${s.ws}`}
      user={s.user}
      initialWs={s.ws}
      initialAccess={s.access}
      onSignOut={leave}
      onWantAccount={() => setS({ status: "out", note: null })}
    />
  );
}
