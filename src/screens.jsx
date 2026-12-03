// screens.jsx: the bigger pieces of the interface.
import { STAGES, labelFor, previewValue, timeAgo } from "./state";

// The "thread": the glowing line through the six stages. It is the signature of the design.
export function ThreadNav({ stage, onGo }) {
  const idx = Math.max(0, STAGES.findIndex((s) => s.id === stage));
  return (
    <nav className={`thread t-${stage}`} aria-label="Workflow stages" style={{ "--progress": idx / (STAGES.length - 1), "--n": STAGES.length }}>
      <ol>
        {STAGES.map((s, i) => {
          const inner = (
            <>
              <span className="bead" aria-hidden="true" />
              <span className="node-label">{s.label}</span>
              <span className="node-hint">{s.hint}</span>
            </>
          );
          return (
            <li key={s.id} className={`node n-${s.id}${i < idx ? " passed" : ""}${i === idx ? " here" : ""}`}>
              {onGo ? (
                <button onClick={() => onGo(s.id)} aria-current={i === idx ? "step" : undefined}>{inner}</button>
              ) : (
                <span className="static" aria-current={i === idx ? "step" : undefined}>{inner}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// "While you were away": what happened on other devices since this device was last here.
function AwayCard({ away }) {
  if (!away) return null;
  const old = away.lastHere && Date.now() - away.lastHere > 120000;
  if (!away.firstTime && !old && !away.changes.length) return null;
  return (
    <section className="away" aria-labelledby="away-title">
      <h2 id="away-title">While you were away</h2>
      {away.firstTime && (
        <p>First time on this device. Your work was last saved on {away.device}{away.savedAt ? `, ${timeAgo(away.savedAt)} ago` : ""}.</p>
      )}
      {!away.firstTime && old && <p>You were last here {timeAgo(away.lastHere)} ago.</p>}
      {away.changes.length > 0 && (
        <>
          <p>{away.device} made {away.changes.length} change{away.changes.length > 1 ? "s" : ""}:</p>
          <ul>
            {away.changes.slice(0, 5).map((c, i) => <li key={i}>{c}</li>)}
            {away.changes.length > 5 && <li className="muted">and {away.changes.length - 5} more</li>}
          </ul>
        </>
      )}
    </section>
  );
}

export function WelcomeScreen({ found, lines, ws, onResume, onFresh }) {
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <h1 id="welcome-title">Welcome back</h1>
      <p className="lead">Here is exactly where you left off.</p>
      <ThreadNav stage={found.state.stage} />
      <AwayCard away={found.away} />
      <ul className="story">
        {lines.map((l, i) => (
          <li key={i}>
            <span className="story-icon" aria-hidden="true">{l.icon}</span>
            <span>{l.text}</span>
          </li>
        ))}
      </ul>
      <p className="meta">Newest copy found on {found.from}, saved at {new Date(found.state.updatedAt || Date.now()).toLocaleTimeString()}.</p>
      <div className="actions">
        <button className="btn primary big" onClick={onResume}>Resume where I left off</button>
        {onFresh && <button className="btn" onClick={onFresh}>Start fresh</button>}
      </div>
      <p className="meta">Workspace code <code>{ws}</code></p>
    </section>
  );
}

export function ConflictScreen({ conflict, choices, setChoices, onApply }) {
  const { result, cloud, local } = conflict;
  const done = result.conflicts.every((c) => choices[c.key]);
  const auto = result.takenFromRemote.length;
  return (
    <section className="conflict" aria-labelledby="conflict-title">
      <h1 id="conflict-title">Two versions found</h1>
      <p className="lead">
        This device and {cloud.device} changed the same {result.conflicts.length > 1 ? "things" : "thing"}. Nothing has been overwritten. Choose what to keep.
      </p>
      {auto > 0 && <p className="meta">{auto} other {auto > 1 ? "changes were" : "change was"} from {cloud.device} merged automatically.</p>}
      {result.conflicts.map((c) => {
        const name = `choice-${c.key}`;
        const opts = [
          ["mine", "Keep mine", "This device", c.mine, local.updatedAt],
          ["theirs", "Keep theirs", cloud.device, c.theirs, cloud.snap.updatedAt],
        ];
        return (
          <fieldset key={c.key} className="conflict-item">
            <legend>{labelFor(c.key, local.widgets.some((w) => "w:" + w.id === c.key) ? local : cloud.snap)}</legend>
            <div className="choices">
              {opts.map(([val, title, who, json, at]) => (
                <label key={val} className={`choice${choices[c.key] === val ? " picked" : ""}`}>
                  <input type="radio" name={name} checked={choices[c.key] === val} onChange={() => setChoices({ ...choices, [c.key]: val })} />
                  <b>{title}</b>
                  <small>{who}, changed at {new Date(at || Date.now()).toLocaleTimeString()}</small>
                  <span className="preview">{previewValue(c.key, json)}</span>
                </label>
              ))}
              <label className={`choice both${choices[c.key] === "both" ? " picked" : ""}`}>
                <input type="radio" name={name} checked={choices[c.key] === "both"} onChange={() => setChoices({ ...choices, [c.key]: "both" })} />
                <b>Keep both</b>
                <small>Nothing is lost</small>
                <span className="preview">Widgets are kept side by side. Text is joined with a divider.</span>
              </label>
            </div>
          </fieldset>
        );
      })}
      <div className="actions">
        <button className="btn primary big" disabled={!done} onClick={onApply}>Apply my choices</button>
        {!done && <span className="meta">Choose an option for each item.</span>}
      </div>
    </section>
  );
}

export function Checklist({ data }) {
  const w = data.widgets;
  const emptyData = w.filter((x) => (x.type === "bar" && !(x.series || []).length) || (x.type === "line" && (x.series || []).length < 2) || (x.type === "table" && !(x.rows || []).length));
  const checks = [
    [data.title.trim() !== "", "The dashboard has a name"],
    [w.length >= 3, `At least 3 widgets (you have ${w.length})`],
    [w.every((x) => String(x.title).trim() !== ""), "Every widget has a title"],
    [emptyData.length === 0, emptyData.length ? `${emptyData.length} chart or table has no data yet` : "Every chart and table has data"],
  ];
  return (
    <ul className="checks">
      {checks.map(([ok, text], i) => (
        <li key={i} className={ok ? "ok" : "warn"}>
          <span aria-hidden="true">{ok ? "✓" : "!"}</span>
          <span><span className="sr-only">{ok ? "Passed: " : "Needs attention: "}</span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

const VISIBILITY = {
  private: ["Only me", "Nobody else can open it."],
  team: ["My team", "Anyone with the link inside your team."],
  public: ["Everyone", "Anyone with the link."],
};

export function PublishWizard({ data, can, onWizard, onStep, onPublish, onUnpublish }) {
  const { wizard, wizardStep: step, published } = data;
  if (published)
    return (
      <section className="wizard done" aria-labelledby="wiz-title">
        <h2 id="wiz-title">Published</h2>
        <p className="lead">“{published.name}” is live for {VISIBILITY[published.visibility][0].toLowerCase()}.</p>
        <ul className="story">
          <li><span className="story-icon" aria-hidden="true">◈</span><span>{published.widgets} widgets published</span></li>
          <li><span className="story-icon" aria-hidden="true">⏱</span><span>Published at {new Date(published.at).toLocaleTimeString()} from {published.by}</span></li>
        </ul>
        {can && <button className="btn" onClick={onUnpublish}>Edit again</button>}
      </section>
    );
  return (
    <section className="wizard" aria-labelledby="wiz-title">
      <h2 id="wiz-title">Publish your dashboard</h2>
      <p className="lead">Step {step} of 3. If you stop here, this exact step is saved and restored on any device.</p>
      {!can && <p className="hint">Viewers cannot publish. Switch your role in the Access tab.</p>}
      <div className="wizard-dots" aria-hidden="true">
        {[1, 2, 3].map((n) => <span key={n} className={n <= step ? "on" : ""} />)}
      </div>

      {step === 1 && (
        <label className="field">
          <span>Name shown to viewers</span>
          <input value={wizard.name} disabled={!can} onChange={(e) => onWizard({ name: e.target.value })} placeholder="For example, Weekly sales" />
        </label>
      )}
      {step === 2 && (
        <fieldset className="field">
          <legend>Who can open it</legend>
          <div className="choices">
            {Object.entries(VISIBILITY).map(([key, [title, text]]) => (
              <label key={key} className={`choice${wizard.visibility === key ? " picked" : ""}`}>
                <input type="radio" name="visibility" checked={wizard.visibility === key} disabled={!can} onChange={() => onWizard({ visibility: key })} />
                <b>{title}</b>
                <span className="preview">{text}</span>
              </label>
            ))}
          </div>
          <label className="check">
            <input type="checkbox" checked={wizard.notify} disabled={!can} onChange={(e) => onWizard({ notify: e.target.checked })} />
            <span><b>Tell viewers when I update it</b></span>
          </label>
        </fieldset>
      )}
      {step === 3 && (
        <ul className="story">
          <li><span className="story-icon" aria-hidden="true">✦</span><span>Name: {wizard.name || "(missing)"}</span></li>
          <li><span className="story-icon" aria-hidden="true">◎</span><span>Visible to: {VISIBILITY[wizard.visibility][0]}</span></li>
          <li><span className="story-icon" aria-hidden="true">◈</span><span>{data.widgets.length} widgets</span></li>
          <li><span className="story-icon" aria-hidden="true">✎</span><span>{wizard.notify ? "Viewers are told about updates" : "No update notices"}</span></li>
        </ul>
      )}

      <div className="actions">
        {step > 1 && <button className="btn" onClick={() => onStep(step - 1)}>Back</button>}
        {step < 3 && <button className="btn primary" disabled={!can || (step === 1 && !wizard.name.trim())} onClick={() => onStep(step + 1)}>Next</button>}
        {step === 3 && <button className="btn primary big" disabled={!can || !wizard.name.trim()} onClick={onPublish}>Publish dashboard</button>}
      </div>
    </section>
  );
}
