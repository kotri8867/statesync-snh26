// auth-ui.jsx: the sign-in screen. Left: the idea in one picture. Right: the form.
import { useState } from "react";

// Laptop and phone joined by the glowing thread, one bead per stage colour.
function Handoff() {
  const beads = [
    ["#2ee6d6", 150], ["#8f7bff", 190], ["#4da3ff", 230], ["#ffbf3c", 270], ["#ff7ad9", 310], ["#7dfc9c", 350],
  ];
  return (
    <svg className="handoff" viewBox="0 0 520 230" role="img" aria-label="A laptop and a phone joined by a glowing line, showing the same work on both">
      <defs>
        <linearGradient id="hl" x1="0" x2="1">
          <stop offset="0" stopColor="#2ee6d6" /><stop offset="0.5" stopColor="#8f7bff" /><stop offset="1" stopColor="#ff7ad9" />
        </linearGradient>
        <linearGradient id="hs" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="rgba(160,180,255,.28)" /><stop offset="1" stopColor="rgba(160,180,255,.08)" />
        </linearGradient>
      </defs>
      {/* laptop */}
      <rect x="22" y="48" width="170" height="110" rx="12" fill="url(#hs)" stroke="rgba(160,180,255,.45)" strokeWidth="2" />
      <rect x="6" y="162" width="202" height="10" rx="5" fill="rgba(160,180,255,.3)" />
      <rect x="40" y="66" width="60" height="30" rx="6" fill="#2ee6d6" opacity=".85" />
      <rect x="108" y="66" width="66" height="30" rx="6" fill="#8f7bff" opacity=".85" />
      <rect x="40" y="104" width="134" height="40" rx="6" fill="#ff7ad9" opacity=".6" />
      {/* phone */}
      <rect x="400" y="22" width="100" height="186" rx="18" fill="url(#hs)" stroke="rgba(160,180,255,.45)" strokeWidth="2" />
      <rect x="440" y="30" width="20" height="5" rx="3" fill="rgba(160,180,255,.5)" />
      <rect x="414" y="52" width="72" height="30" rx="6" fill="#2ee6d6" opacity=".85" />
      <rect x="414" y="90" width="72" height="30" rx="6" fill="#8f7bff" opacity=".85" />
      <rect x="414" y="128" width="72" height="62" rx="6" fill="#ff7ad9" opacity=".6" />
      {/* the thread */}
      <path d="M192 103 C 260 103, 330 120, 400 120" fill="none" stroke="url(#hl)" strokeWidth="4" strokeLinecap="round" className="thread-glow" />
      {beads.map(([c, x], i) => (
        <circle key={c} cx={x + 50} cy={103 + (i + 0.6) * 2.6 - 3} r="7" fill={c} className="bead-pop" style={{ animationDelay: `${i * 0.18}s` }} />
      ))}
    </svg>
  );
}

const POINTS = [
  ["◈", "Same work on every device", "Sign in on your phone and you land exactly where your laptop stopped."],
  ["⬡", "Private by default", "Your workspace is locked by the database. Only people you invite can open it."],
  ["✦", "Share without risk", "Invited people are viewers. Only you decide who may edit."],
];

export function AuthScreen({ note, canGuest, busy, onSignIn, onSignUp, onGuest }) {
  const [mode, setMode] = useState("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter your email address, like name@example.com.");
    if (password.length < 6) return setError("Use a password with at least 6 characters.");
    const res = await (mode === "up" ? onSignUp : onSignIn)(email, password);
    if (res && !res.ok) (res.needsConfirm ? setInfo : setError)(res.error);
  };

  const banner =
    note === "private"
      ? ["Private workspace", "This workspace belongs to someone else. Sign in to open it. If you do not have access yet, ask the owner for their link."]
      : note === "invite"
      ? ["You were invited", "Sign in or create an account to open the shared workspace."]
      : note === "offline"
      ? ["You are offline", "Signing in needs the internet. Guest mode still works."]
      : null;

  return (
    <div className="shell auth-shell" data-stage="design">
      <div className="aurora" aria-hidden="true" />
      <header className="topbar">
        <div className="brand"><span className="logo" aria-hidden="true" /><span>StateSync Studio</span></div>
      </header>
      <main id="main" className="auth">
        <section className="auth-hero" aria-label="What StateSync Studio does">
          <h1>Start on your laptop.<br />Finish on your phone.</h1>
          <p className="lead">A web application that remembers your exact place, even after the internet drops or the page crashes.</p>
          <Handoff />
          <ul className="auth-points">
            {POINTS.map(([icon, title, text]) => (
              <li key={title}>
                <span className="story-icon" aria-hidden="true">{icon}</span>
                <span><b>{title}</b><small>{text}</small></span>
              </li>
            ))}
          </ul>
        </section>

        <section className="auth-card" aria-labelledby="auth-title">
          <h2 id="auth-title">{mode === "in" ? "Sign in" : "Create your account"}</h2>
          <p className="muted">{mode === "in" ? "Sign in to open your workspace." : "It takes ten seconds. No payment, no spam."}</p>
          {banner && (
            <div className="auth-note" role="status"><b>{banner[0]}.</b> {banner[1]}</div>
          )}
          <div className="seg wide" role="group" aria-label="Sign in or create account">
            <button type="button" aria-pressed={mode === "in"} onClick={() => { setMode("in"); setError(""); setInfo(""); }}>Sign in</button>
            <button type="button" aria-pressed={mode === "up"} onClick={() => { setMode("up"); setError(""); setInfo(""); }}>Create account</button>
          </div>
          <form onSubmit={submit} noValidate>
            <label className="field">
              <span>Email</span>
              <input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <span className="pw">
                <input id="auth-password" type={show ? "text" : "password"} autoComplete={mode === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "up" ? "At least 6 characters" : "Your password"} />
                <button type="button" className="btn small" onClick={() => setShow((v) => !v)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
              </span>
            </div>
            <div aria-live="assertive">
              {error && <p className="auth-error" role="alert">{error}</p>}
              {info && <p className="auth-info" role="status">{info}</p>}
            </div>
            <button className="btn primary big auth-go" type="submit" disabled={busy}>
              {busy ? "One moment..." : mode === "in" ? "Sign in" : "Create account"}
            </button>
          </form>
          {canGuest && (
            <>
              <div className="or" aria-hidden="true"><span>or</span></div>
              <button className="btn guest-btn" type="button" onClick={onGuest}>
                <b>Continue as guest</b>
                <small>Try it without an account. Your work stays on this device and in an open workspace.</small>
              </button>
            </>
          )}
          <p className="fine">Sign-in is handled by Supabase Auth. This site never sees or stores your password.</p>
        </section>
      </main>
    </div>
  );
}
