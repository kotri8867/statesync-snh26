// auth.js: accounts. Supabase Auth keeps the sign-in (email + password); the database rules in
// supabase/auth-setup.sql decide who may read or change which workspace.
import { supabase } from "./supabase";

const MODE_KEY = "ss2-mode"; // "guest" once someone chose "Continue as guest" on this device

export const wantsGuest = () => {
  try {
    return localStorage.getItem(MODE_KEY) === "guest";
  } catch {
    return false;
  }
};
export const setGuestMode = (on) => {
  try {
    if (on) localStorage.setItem(MODE_KEY, "guest");
    else localStorage.removeItem(MODE_KEY);
  } catch {
    /* ignore */
  }
};

// Plain-words versions of the errors people can actually meet
export function friendly(error) {
  const m = String((error && error.message) || error || "").toLowerCase();
  if (m.includes("invalid login")) return "That email and password do not match. Check them, or create an account.";
  if (m.includes("already registered") || m.includes("already been registered")) return "This email already has an account. Use Sign in instead.";
  if (m.includes("password") && m.includes("least")) return "Use a password with at least 6 characters.";
  if (m.includes("valid email") || m.includes("invalid email")) return "That email address does not look right.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many tries. Wait a minute, then try again.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Cannot reach the internet. Sign-in needs a connection. Guest mode works offline.";
  return "Something went wrong. Please try again.";
}

export async function currentUser() {
  try {
    const { data } = await supabase.auth.getSession();
    return data && data.session ? data.session.user : null;
  } catch {
    return null;
  }
}

export async function signUp(email, password) {
  try {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { ok: false, error: friendly(error) };
    if (!data.session) return { ok: false, needsConfirm: true, error: "Account created. Open the confirmation email, then come back and sign in." };
    return { ok: true, user: data.session.user };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

export async function signIn(email, password) {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: friendly(error) };
    return { ok: true, user: data.session.user };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

export async function signOut() {
  try {
    await supabase.auth.signOut();
  } catch {
    /* the local session is cleared anyway */
  }
}

export function onSignedOut(cb) {
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") cb();
  });
  return () => data.subscription.unsubscribe();
}

// ---- workspace access (all decided by the database) ----
export async function myWorkspace(state) {
  const { data, error } = await supabase.rpc("my_workspace", { p_state: state || null });
  if (error) throw new Error(error.message);
  return data;
}

// missing | open | owner | editor | viewer | private
export async function accessFor(ws) {
  try {
    const { data, error } = await supabase.rpc("access_for", { p_ws: ws });
    if (error || !data) return "unknown";
    return data;
  } catch {
    return "unknown"; // offline: we decide from what this device already knows
  }
}

// Open a workspace by code. Signed-in people who hold the code join private workspaces as viewers.
export async function openAccess(ws, signedIn) {
  let a = await accessFor(ws);
  if (a === "private" && signedIn) {
    const { data, error } = await supabase.rpc("join_workspace", { p_ws: ws });
    if (!error && data) a = data;
  }
  return a;
}

export async function listMembers(ws) {
  const { data, error } = await supabase.rpc("list_members", { p_ws: ws });
  if (error) return [];
  return data || [];
}
export const setMemberRole = (ws, user, role) => supabase.rpc("set_member_role", { p_ws: ws, p_user: user, p_role: role });
export const removeMember = (ws, user) => supabase.rpc("remove_member", { p_ws: ws, p_user: user });

// Words for the three kinds of access
export const ACCESS_LABEL = { guest: "Guest", owner: "Owner", editor: "Editor", viewer: "Viewer" };
