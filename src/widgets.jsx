// widgets.jsx: how each kind of dashboard widget looks.
import { WIDGET_TYPES } from "./state";
import { BarChart, LineChart } from "./charts";

function Body({ w }) {
  if (w.type === "kpi") {
    const down = String(w.delta || "").trim().startsWith("-");
    return (
      <div className="kpi">
        <div className="kpi-value">{w.value}</div>
        <div className={`kpi-delta ${down ? "down" : "up"}`}>
          <span aria-hidden="true">{down ? "▼" : "▲"}</span> {w.delta}
        </div>
      </div>
    );
  }
  if (w.type === "bar") return <BarChart series={w.series || []} labels={w.labels || []} />;
  if (w.type === "line") return <LineChart series={w.series || []} labels={w.labels || []} />;
  if (w.type === "table")
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>{(w.columns || []).map((c, i) => <th key={i}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {(w.rows || []).map((r, i) => (
              <tr key={i}>{(w.columns || []).map((_, j) => <td key={j}>{r[j] ?? ""}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return <p className="note-text">{w.text}</p>;
}

export function WidgetCard({ w, index, count, selected, tools, onSelect, onMove, onDuplicate, onDelete }) {
  const type = WIDGET_TYPES[w.type];
  return (
    <article
      className={`widget w-${w.color} t-${w.type}${selected ? " is-selected" : ""}`}
      onClick={onSelect}
      aria-label={`${type.label}: ${w.title}`}
    >
      <header className="widget-head">
        <button className="widget-title" aria-pressed={selected} onClick={onSelect} title="Select this widget">
          <span className="widget-icon" aria-hidden="true">{type.icon}</span>
          <span>{w.title || "Untitled"}</span>
        </button>
        {tools && (
          <div className="widget-tools" onClick={(e) => e.stopPropagation()}>
            <button aria-label={`Move ${w.title} earlier`} disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
            <button aria-label={`Move ${w.title} later`} disabled={index === count - 1} onClick={() => onMove(1)}>↓</button>
            <button aria-label={`Duplicate ${w.title}`} onClick={onDuplicate}>⧉</button>
            <button aria-label={`Delete ${w.title}`} className="danger" onClick={onDelete}>✕</button>
          </div>
        )}
      </header>
      <Body w={w} />
    </article>
  );
}
