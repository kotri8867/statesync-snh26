// panels.jsx: the side panel tabs (Edit, Calc, Sync, Demo, Access).
import { useEffect, useRef, useState } from "react";
import { COLORS, STAGES, WIDGET_TYPES, describeChanges, scratchResults, timeAgo, toList, toNumbers } from "./state";
import { QrCode } from "./qr";

// A text box that keeps what you are typing (even a trailing comma) while still saving parsed data.
function ListField({ label, value, parse, format, onCommit, rows, disabled, hint }) {
  const [text, setText] = useState(format(value));
  const last = useRef(format(value));
  useEffect(() => {
    const f = format(value);
    if (f !== last.current) {
      setText(f);
      last.current = f;
    }
  }, [value, format]);
  const change = (e) => {
    setText(e.target.value);
    const v = parse(e.target.value);
    last.current = format(v);
    onCommit(v);
  };
  return (
    <label className="field">
      <span>{label}</span>
      {rows ? (
        <textarea rows={rows} value={text} onChange={change} disabled={disabled} />
      ) : (
        <input value={text} onChange={change} disabled={disabled} />
      )}
      {hint && <small>{hint}</small>}
    </label>
  );
}

const fmtList = (v) => (v || []).join(", ");
const fmtRows = (rows) => (rows || []).map((r) => r.join(", ")).join("\n");
const parseRows = (t) => String(t).split("\n").filter((l) => l.trim() !== "").map((l) => l.split(",").map((c) => c.trim()));

export function Inspector({ widget, can, onPatch, onDelete }) {
  if (!widget)
    return (
      <div className="empty-panel">
        <h3>Nothing selected</h3>
        <p>Select a widget on the canvas to change its title, colour and data. The selection is saved, so another device opens with the same widget selected.</p>
      </div>
    );
  const w = widget;
  const dis = !can;
  return (
    <div className="stack">
      <h3>{WIDGET_TYPES[w.type].label}</h3>
      {dis && <p className="hint">Viewers can look but not edit. Switch your role in the Access tab.</p>}
      <label className="field">
        <span>Title</span>
        <input value={w.title} onChange={(e) => onPatch({ title: e.target.value })} disabled={dis} />
      </label>
      <div className="field">
        <span id="colour-label">Colour</span>
        <div className="swatches" role="group" aria-labelledby="colour-label">
          {COLORS.map((c) => (
            <button key={c} className={`swatch sw-${c}`} aria-label={c} aria-pressed={w.color === c} disabled={dis} onClick={() => onPatch({ color: c })} />
          ))}
        </div>
      </div>
      {w.type === "kpi" && (
        <>
          <label className="field">
            <span>Value</span>
            <input value={w.value} onChange={(e) => onPatch({ value: e.target.value })} disabled={dis} />
          </label>
          <label className="field">
            <span>Change</span>
            <input value={w.delta} onChange={(e) => onPatch({ delta: e.target.value })} disabled={dis} />
            <small>Start with a minus sign to show a drop.</small>
          </label>
        </>
      )}
      {(w.type === "bar" || w.type === "line") && (
        <>
          <ListField label="Numbers" value={w.series} parse={toNumbers} format={fmtList} onCommit={(v) => onPatch({ series: v })} disabled={dis} hint="Separate with commas, for example 12, 18, 25." />
          <ListField label="Labels" value={w.labels} parse={toList} format={fmtList} onCommit={(v) => onPatch({ labels: v })} disabled={dis} />
        </>
      )}
      {w.type === "table" && (
        <>
          <ListField label="Columns" value={w.columns} parse={toList} format={fmtList} onCommit={(v) => onPatch({ columns: v })} disabled={dis} />
          <ListField label="Rows" value={w.rows} parse={parseRows} format={fmtRows} onCommit={(v) => onPatch({ rows: v })} rows={5} disabled={dis} hint="One row per line, cells separated by commas." />
        </>
      )}
      {w.type === "note" && (
        <label className="field">
          <span>Text</span>
          <textarea rows={6} value={w.text} onChange={(e) => onPatch({ text: e.target.value })} disabled={dis} />
        </label>
      )}
      {can && (
        <button className="btn danger-btn" onClick={onDelete}>Delete this widget</button>
      )}
    </div>
  );
}

export function Scratchpad({ text, onChange }) {
  const rows = scratchResults(text).filter((r) => r.result !== null || r.error);
  return (
    <div className="stack">
      <h3>Scratchpad</h3>
      <p className="hint">Temporary calculations. One per line. They are part of your saved state, so they come back on another device.</p>
      <textarea
        className="scratch"
        rows={7}
        aria-label="Scratchpad calculations"
        placeholder={"# Quarter plan\n48.2 * 1.12\n(8420 + 600) / 3\n15% * 2400"}
        value={text}
        onChange={(e) => onChange(e.target.value)}
      />
      <ul className="results" aria-live="polite">
        {rows.length === 0 && <li className="muted">Results appear here.</li>}
        {rows.map((r, i) => (
          <li key={i} className={r.error ? "bad" : ""}>
            <code>{r.line.trim()}</code>
            <b>{r.error ? r.error : `= ${r.result.toLocaleString()}`}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

const timeOf = (ms) => new Date(ms).toLocaleTimeString();

// a steady colour and two letters for each device, so every device is easy to recognise
export const hueOf = (name) => [...String(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
export const initialsOf = (name) => {
  const clean = String(name).replace(/\(demo\)/i, "").replace(/^Device-/, "").trim();
  return clean.slice(0, 2).toUpperCase();
};

export function HistoryPanel({ items, data, can, onSave, onRestore }) {
  return (
    <div className="stack">
      <h3>History</h3>
      <p className="hint">Restore points, like a time machine. One is saved automatically when you change stage, publish, merge, or restore. They stay on this device.</p>
      <button className="btn primary" onClick={onSave} disabled={!can}>Save a restore point now</button>
      <ol className="timeline">
        {items.length === 0 && <li className="muted">No restore points yet.</li>}
        {items.map((it) => {
          const diff = describeChanges(data, it.snap);
          const stage = STAGES.find((x) => x.id === it.snap.stage);
          return (
            <li key={it.id}>
              <span className="tl-dot" aria-hidden="true" />
              <div>
                <b>{it.label}</b>
                <small>{timeAgo(it.t)} ago · {it.device} · {stage ? stage.label : "Design"} stage · {it.snap.widgets.length} widgets</small>
                <small>{diff.length ? `Restoring changes ${diff.length} thing${diff.length > 1 ? "s" : ""} now` : "Same as now"}</small>
                <button className="btn small" disabled={!can || (!diff.length && data.stage === it.snap.stage)} onClick={() => onRestore(it.id)}>Restore this</button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function SyncPanel({ link, peers, ws, device, online, simOffline, status, base, data, lastSync, events, channel, workspaceInput, setWorkspaceInput, onOpenWorkspace, onCopyLink }) {
  const waiting = describeChanges(data, base?.snap);
  const sel = data.widgets.find((w) => w.id === data.selectedId);
  const captured = [
    ["Stage", data.stage],
    ["Selected widget", sel ? sel.title : "none"],
    ["Open panel", data.tab],
    ["Scroll position", `${Math.round(data.scroll)} px`],
    ["Scratchpad lines", String(data.scratch.split("\n").filter(Boolean).length)],
    ["Publish wizard", `step ${data.wizardStep} of 3`],
    ["Role", data.role],
    ["Widgets", String(data.widgets.length)],
  ];
  return (
    <div className="stack">
      <h3>Sync Inspector</h3>
      <p className="hint">A live look behind the scenes. Everything the web application captures and how it syncs.</p>
      <dl className="facts">
        <div><dt>Connection</dt><dd>{online ? "Online" : simOffline ? "Offline (simulated)" : "Offline"}</dd></div>
        <div><dt>Save status</dt><dd>{{ saved: "All changes saved", saving: "Saving", pending: "Waiting for connection", error: "Cloud unreachable" }[status]}</dd></div>
        <div><dt>Workspace code</dt><dd><code>{ws}</code></dd></div>
        <div><dt>This device</dt><dd>{device}</dd></div>
        <div><dt>Cloud version</dt><dd>{base ? `v${base.version}` : "not saved yet"}</dd></div>
        <div><dt>Last synced</dt><dd>{lastSync ? timeOf(lastSync) : "not yet"}</dd></div>
        <div><dt>Live channel</dt><dd>{channel}</dd></div>
      </dl>

      <h4>Devices here now ({peers.length})</h4>
      <ul className="list peer-list">
        {peers.length === 0 && <li className="muted">Looking for devices...</li>}
        {peers.map((p) => (
          <li key={p.device}>
            <span className="avatar sm" style={{ "--hue": hueOf(p.device) }} aria-hidden="true">{initialsOf(p.device)}</span>
            <span>{p.device === device ? "This device" : p.device}</span>
            <small>{STAGES.find((x) => x.id === p.stage)?.label || "Design"} stage</small>
          </li>
        ))}
      </ul>

      <h4>Waiting to sync ({waiting.length})</h4>
      <ul className="list">
        {waiting.length === 0 && <li className="muted">Nothing. Everything is in the cloud.</li>}
        {waiting.map((n, i) => <li key={i}>{n}</li>)}
      </ul>

      <h4>Captured right now</h4>
      <dl className="facts compact">
        {captured.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>

      <h4>Share or switch workspace</h4>
      <button className="btn" onClick={onCopyLink}>Copy link for another device</button>
      <div className="qr-box">
        <QrCode text={link} />
        <p className="hint">Scan with a phone camera to open this workspace there. {/localhost|127\.0\.0\.1/.test(link) ? "This link only works on this laptop. After the web application is hosted, the same code works on any phone." : "It opens the Welcome back screen."}</p>
      </div>
      <div className="inline">
        <input aria-label="Workspace code to open" placeholder="Workspace code" value={workspaceInput} onChange={(e) => setWorkspaceInput(e.target.value)} />
        <button className="btn" onClick={onOpenWorkspace}>Open</button>
      </div>

      <h4>Event log</h4>
      <ol className="log">
        {events.length === 0 && <li className="muted">No events yet.</li>}
        {events.map((e, i) => (
          <li key={i} className={e.kind}><time>{timeOf(e.t)}</time> {e.text}</li>
        ))}
      </ol>

      <details>
        <summary>Show the raw saved state</summary>
        <pre>{JSON.stringify(data, null, 2)}</pre>
      </details>
    </div>
  );
}

export function DemoPanel({ simOffline, onToggleOffline, onOtherDevice, onCrash, onNewWorkspace, busy, guest }) {
  return (
    <div className="stack">
      <h3>Demo tools</h3>
      <p className="hint">Show the whole story on one laptop. Each button recreates a real situation.</p>

      <div className="demo-card">
        <b>1. Lose the internet</b>
        <p>Pauses all network use. Keep editing: changes stay on this device and the Sync tab lists them.</p>
        <button className="btn" onClick={onToggleOffline}>{simOffline ? "Come back online" : "Go offline"}</button>
      </div>
      <div className="demo-card">
        <b>2. Edit from another device</b>
        <p>Makes “Tablet-B” change the selected widget in the cloud. While online you see a live update. While offline, then editing the same widget yourself, you get the conflict screen after you come back online.</p>
        <button className="btn" onClick={onOtherDevice} disabled={busy}>Edit from Tablet-B</button>
      </div>
      <div className="demo-card">
        <b>3. Crash the page</b>
        <p>Breaks the page on purpose. One button restores your exact state.</p>
        <button className="btn danger-btn" onClick={onCrash}>Crash now</button>
      </div>
      <div className="demo-card">
        <b>4. Start over</b>
        {guest ? (
          <>
            <p>Creates a fresh guest workspace with a new code. Your old work stays in the cloud under the old code.</p>
            <button className="btn" onClick={onNewWorkspace}>New workspace</button>
          </>
        ) : (
          <p>Your account has one permanent workspace, so it follows you to every device. Use the guest mode on the sign-in screen for throwaway workspaces.</p>
        )}
      </div>
    </div>
  );
}

export function AccessPanel({ role, onRole, prefs, onPrefs, access, user, ws, onSignOut, onWantAccount }) {
  const row = (key, label, hint) => (
    <label className="check">
      <input type="checkbox" checked={!!prefs[key]} onChange={(e) => onPrefs({ [key]: e.target.checked })} />
      <span><b>{label}</b><small>{hint}</small></span>
    </label>
  );
  return (
    <div className="stack">
      <h3>Account</h3>
      {user ? (
        <div className="account-card">
          <span className="avatar" aria-hidden="true">{(user.email || "?").slice(0, 2).toUpperCase()}</span>
          <span className="who"><b>{user.email}</b><small>Signed in · workspace <code>{ws}</code></small></span>
          <button className="btn small" onClick={onSignOut}>Sign out</button>
        </div>
      ) : (
        <div className="account-card guest">
          <span className="who"><b>Guest</b><small>Anyone with the workspace code can open this. Create an account to make it private.</small></span>
          <button className="btn small primary" onClick={onWantAccount}>Sign in or create account</button>
        </div>
      )}

      <h3>Permissions</h3>
      {access === "guest" ? (
        <>
          <p className="hint">Guest demo: the role is saved and synced like everything else, but only the web page enforces it. Accounts are enforced by the database.</p>
          <div className="seg" role="group" aria-label="Role">
            {["editor", "viewer"].map((r) => (
              <button key={r} aria-pressed={role === r} onClick={() => onRole(r)}>{r === "editor" ? "Editor" : "Viewer"}</button>
            ))}
          </div>
        </>
      ) : (
        <p className="hint">
          Your role here is <b>{access}</b>. This is enforced by the database itself, not only by the buttons you see.
          {access === "viewer" && " You can look and follow along live, but changes are refused."}
        </p>
      )}

      <h3>Accessibility</h3>
      <p className="hint">Saved on this device only, because a screen and eyes differ from device to device.</p>
      <div className="seg" role="group" aria-label="Theme">
        {["night", "day"].map((t) => (
          <button key={t} aria-pressed={prefs.theme === t} onClick={() => onPrefs({ theme: t })}>{t === "night" ? "Night" : "Day"}</button>
        ))}
      </div>
      {row("contrast", "High contrast", "Stronger borders and text colours.")}
      {row("large", "Large text", "Makes everything about 20% bigger.")}
      {row("still", "Reduce motion", "Stops the moving background and animations.")}
    </div>
  );
}
