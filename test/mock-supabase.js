// Test-only stand-in for Supabase: talks to a tiny in-memory server so two browsers can share one "database".
const SESSION_KEY = "mock-session";
const sess = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } };
const call = (body) => {
  const me = sess();
  return fetch("/api/q", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, uid: me ? me.id : null }) }).then((r) => r.json());
};
const listeners = [];
const saveSession = (user) => localStorage.setItem(SESSION_KEY, JSON.stringify(user));

class Q {
  constructor() { this.op = "select"; this.filters = {}; this.vals = null; this.single = false; }
  select() { return this; }
  insert(v) { this.op = "insert"; this.vals = v; return this; }
  update(v) { this.op = "update"; this.vals = v; return this; }
  eq(k, v) { this.filters[k] = v; return this; }
  maybeSingle() { this.single = true; return this.run(); }
  then(res, rej) { return this.run().then(res, rej); }
  run() { return call({ op: this.op, filters: this.filters, vals: this.vals, single: this.single }); }
}

export const supabase = {
  from: () => new Q(),
  rpc: (name, args) => call({ op: "rpc", name, args }),
  auth: {
    async signUp({ email, password }) {
      const r = await call({ op: "auth-up", email, password });
      if (r.error) return { data: {}, error: r.error };
      saveSession(r.data);
      return { data: { session: { user: r.data } }, error: null };
    },
    async signInWithPassword({ email, password }) {
      const r = await call({ op: "auth-in", email, password });
      if (r.error) return { data: {}, error: r.error };
      saveSession(r.data);
      return { data: { session: { user: r.data } }, error: null };
    },
    async getSession() { const u = sess(); return { data: { session: u ? { user: u } : null } }; },
    async signOut() { localStorage.removeItem(SESSION_KEY); listeners.forEach((cb) => cb("SIGNED_OUT")); return { error: null }; },
    onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); } } } }; },
  },
  channel(name, opts) {
    if (String(name).startsWith("presence-")) {
      const key = opts?.config?.presence?.key;
      return {
        isPresence: true, name, key, state: {}, timer: null,
        on(_t, _f, cb) { this.cb = cb; return this; },
        presenceState() { return this.state; },
        track(meta) { return call({ op: "p-track", name, key, meta }); },
        subscribe(s) {
          this.timer = setInterval(async () => {
            const r = await call({ op: "p-get", name });
            this.state = Object.fromEntries(Object.entries(r.data || {}).map(([k, v]) => [k, [v]]));
            this.cb && this.cb();
          }, 300);
          s && s("SUBSCRIBED");
          return this;
        },
      };
    }
    return {
      timer: null, last: -1,
      on(_t, filter, cb) { this.id = filter.filter.split("=eq.")[1]; this.cb = cb; return this; },
      subscribe(s) {
        this.timer = setInterval(async () => {
          const r = await call({ op: "select", filters: { id: this.id }, single: true });
          const v = r.data ? r.data.version : 0;
          if (this.last === -1) this.last = v;
          else if (v !== this.last) { this.last = v; this.cb({}); }
        }, 300);
        s && s("SUBSCRIBED");
        return this;
      },
    };
  },
  removeChannel(ch) { clearInterval(ch.timer); if (ch.isPresence) call({ op: "p-leave", name: ch.name, key: ch.key }); },
};
