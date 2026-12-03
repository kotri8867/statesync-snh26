// stages.jsx: the two stages added in version 3: Data (paste your own numbers) and Share (invite people safely).
import { useCallback, useEffect, useState } from "react";
import { WIDGET_TYPES, parseData } from "./state";
import { QrCode } from "./qr";
import { listMembers, removeMember, setMemberRole } from "./auth";

const EXAMPLE = {
  bar: "Region, Sales\nNorth, 42\nSouth, 31\nEast, 56\nWest, 38",
  line: "Week, Visitors\nW1, 120\nW2, 180\nW3, 150\nW4, 260",
  table: "Client, Stage, Value\nOrbit Labs, Won, $12k\nNova Retail, Review, $8k\nHelio AI, Pitch, $21k",
};

export function DataStage({ data, can, onDraft, onApply }) {
  const eligible = data.widgets.filter((w) => ["bar", "line", "table"].includes(w.type));
  const draft = data.dataDraft || { widgetId: null, text: "" };
  const target = eligible.find((w) => w.id === draft.widgetId) || eligible.find((w) => w.id === data.selectedId) || eligible[0] || null;
  const parsed = target && draft.text.trim() ? parseData(target.type, draft.text) : null;

  if (!target)
    return (
      <section className="panel-block">
        <h2>Bring your own data</h2>
        <p className="lead">There is no chart or table yet. Add one in the Design stage, then paste numbers here.</p>
      </section>
    );

  const hint =
    target.type === "table"
      ? "First line: column names. Then one row per line. Separate cells with commas or tabs, so you can paste straight from Excel."
      : "One pair per line: a label, then a number. A first line such as “Region, Sales” is fine.";

  return (
    <section className="panel-block data-stage" aria-labelledby="data-title">
      <h2 id="data-title">Bring your own data</h2>
      <p className="lead">Paste text from a spreadsheet and turn it into a chart or table. Unfinished text is saved too, so it is waiting on your other devices.</p>
      {!can && <p className="hint">You can look but not change this workspace.</p>}
      <label className="field">
        <span>Which widget should receive the data?</span>
        <select value={target.id} disabled={!can} onChange={(e) => onDraft({ widgetId: e.target.value, text: draft.text })}>
          {eligible.map((w) => (
            <option key={w.id} value={w.id}>{w.title} ({WIDGET_TYPES[w.type].label})</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Paste your data</span>
        <textarea rows={8} value={draft.text} disabled={!can} placeholder={EXAMPLE[target.type]} onChange={(e) => onDraft({ widgetId: target.id, text: e.target.value })} />
        <small>{hint}</small>
      </label>
      <div className="data-result" aria-live="polite">
        {parsed && parsed.error && <p className="auth-error">{parsed.error}</p>}
        {parsed && parsed.note && <p className="auth-info">✓ {parsed.note}. Press Apply to put it in “{target.title}”.</p>}
      </div>
      <div className="actions">
        <button className="btn primary" disabled={!can || !parsed || !!parsed.error} onClick={() => onApply(target.id, parsed.patch)}>Apply to this widget</button>
        <button className="btn" disabled={!can} onClick={() => onDraft({ widgetId: target.id, text: EXAMPLE[target.type] })}>Use an example</button>
        <button className="btn" disabled={!can || !draft.text} onClick={() => onDraft({ widgetId: target.id, text: "" })}>Clear</button>
      </div>
    </section>
  );
}

const WHO = [
  ["Owner", "You", "Everything, plus who can enter and what they may do"],
  ["Editor", "People you promote", "Edit widgets, paste data, publish"],
  ["Viewer", "Anyone you invite", "Look and follow along live. Cannot change anything"],
];

export function ShareStage({ ws, link, access, user, onCopy, onWantAccount }) {
  const owner = access === "owner";
  const [members, setMembers] = useState(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => setMembers(await listMembers(ws)), [ws]);
  useEffect(() => {
    if (!owner) return;
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [owner, load]);

  const change = async (m, role) => {
    setBusy(m.user_id);
    await setMemberRole(ws, m.user_id, role);
    await load();
    setBusy("");
  };
  const kick = async (m) => {
    setBusy(m.user_id);
    await removeMember(ws, m.user_id);
    await load();
    setBusy("");
  };

  return (
    <div className="share-stage">
      <section className="panel-block" aria-labelledby="share-title">
        <h2 id="share-title">Invite people</h2>
        {access === "guest" ? (
          <p className="lead">This is a guest workspace, so anyone who has the link can change it. Create an account to make it private, with viewer-only invitations.</p>
        ) : owner ? (
          <p className="lead">Send this link. Whoever opens it and signs in joins as a <b>viewer</b>. You decide below who may edit.</p>
        ) : (
          <p className="lead">You have <b>{access}</b> access to this workspace, shared by its owner.</p>
        )}
        <div className="share-row">
          <div className="share-main">
            <label className="field">
              <span>Link</span>
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
            </label>
            <div className="actions">
              <button className="btn primary" onClick={onCopy}>Copy link</button>
              {access === "guest" && <button className="btn" onClick={onWantAccount}>Create an account</button>}
            </div>
          </div>
          <div className="share-qr"><QrCode text={link} label="Scan with a phone to open this workspace" /></div>
        </div>
      </section>

      {owner && (
        <section className="panel-block" aria-labelledby="people-title">
          <h3 id="people-title">People with access</h3>
          <ul className="members">
            <li className="member me">
              <span className="avatar" aria-hidden="true">{(user.email || "?").slice(0, 2).toUpperCase()}</span>
              <span className="who"><b>{user.email}</b><small>You</small></span>
              <span className="role-tag">Owner</span>
            </li>
            {members === null && <li className="muted">Loading...</li>}
            {members && members.length === 0 && <li className="muted">Nobody yet. Anyone who opens your link and signs in will appear here.</li>}
            {(members || []).map((m) => (
              <li key={m.user_id} className="member">
                <span className="avatar" aria-hidden="true">{(m.email || "?").slice(0, 2).toUpperCase()}</span>
                <span className="who"><b>{m.email}</b><small>Joined as a viewer</small></span>
                <select aria-label={`Role of ${m.email}`} value={m.role} disabled={busy === m.user_id} onChange={(e) => change(m, e.target.value)}>
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
                <button className="btn small danger-btn" disabled={busy === m.user_id} onClick={() => kick(m)} aria-label={`Remove ${m.email}`}>Remove</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel-block" aria-labelledby="who-title">
        <h3 id="who-title">Who can do what</h3>
        <p className="hint">These rules live in the database, so they hold even if someone tries to bypass the web page.</p>
        <ul className="who-table">
          {WHO.map(([role, who, can]) => (
            <li key={role}><b>{role}</b><span>{who}</span><span>{can}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
