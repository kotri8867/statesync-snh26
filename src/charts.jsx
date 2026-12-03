// charts.jsx: small hand-made SVG charts (no chart library, so nothing extra to download).
import { useId } from "react";

const W = 320;
const H = 160;
const PAD_X = 18;
const TOP = 22;
const BOTTOM = 26;

function describe(kind, labels, series) {
  if (!series.length) return `${kind} with no data yet`;
  return `${kind}: ` + series.map((v, i) => `${labels[i] ?? i + 1} ${v}`).join(", ");
}

function Gradient({ id }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--w1)" }} />
        <stop offset="1" style={{ stopColor: "var(--w2)" }} />
      </linearGradient>
    </defs>
  );
}

export function BarChart({ series, labels }) {
  const id = "g" + useId().replace(/:/g, "");
  if (!series.length) return <p className="empty">Add numbers in the editor to draw this chart.</p>;
  const max = Math.max(1, ...series);
  const slot = (W - PAD_X * 2) / series.length;
  const bw = Math.min(46, slot * 0.62);
  const plotH = H - TOP - BOTTOM;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={describe("Bar chart", labels, series)}>
      <Gradient id={id} />
      <line x1={PAD_X} x2={W - PAD_X} y1={H - BOTTOM} y2={H - BOTTOM} className="axis" />
      {series.map((v, i) => {
        const h = Math.max(2, (v / max) * plotH);
        const x = PAD_X + slot * i + (slot - bw) / 2;
        const y = H - BOTTOM - h;
        return (
          <g key={i}>
            <rect x={x} y={y} width={bw} height={h} rx="6" className="bar" style={{ fill: `url(#${id})` }} />
            <text x={x + bw / 2} y={y - 6} textAnchor="middle" className="chart-num">{v}</text>
            <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="chart-label">{labels[i] ?? ""}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function LineChart({ series, labels }) {
  const id = "g" + useId().replace(/:/g, "");
  if (series.length < 2) return <p className="empty">Add at least two numbers to draw a line.</p>;
  const max = Math.max(1, ...series);
  const min = Math.min(0, ...series);
  const span = max - min || 1;
  const plotH = H - TOP - BOTTOM;
  const step = (W - PAD_X * 2) / (series.length - 1);
  const pts = series.map((v, i) => [PAD_X + step * i, TOP + plotH - ((v - min) / span) * plotH]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${pts.at(-1)[0].toFixed(1)} ${H - BOTTOM} L${pts[0][0].toFixed(1)} ${H - BOTTOM} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={describe("Line chart", labels, series)}>
      <Gradient id={id} />
      <line x1={PAD_X} x2={W - PAD_X} y1={H - BOTTOM} y2={H - BOTTOM} className="axis" />
      <path d={area} style={{ fill: `url(#${id})` }} className="area" />
      <path d={line} className="stroke" fill="none" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p[0]} cy={p[1]} r="3.6" className="dot" />
          <text x={p[0]} y={H - 8} textAnchor="middle" className="chart-label">{labels[i] ?? ""}</text>
        </g>
      ))}
    </svg>
  );
}
