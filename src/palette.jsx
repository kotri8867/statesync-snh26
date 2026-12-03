// palette.jsx: the command bar. Press Ctrl+K (or Cmd+K) anywhere, type, press Enter.
import { useEffect, useRef, useState } from "react";

export function CommandPalette({ open, onClose, commands }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef(null);
  const list = commands.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()) || (c.group || "").toLowerCase().includes(q.trim().toLowerCase()));

  useEffect(() => {
    if (open) {
      setQ("");
      setAt(0);
      if (input.current) input.current.focus();
    }
  }, [open]);

  if (!open) return null;
  const run = (c) => {
    if (!c || c.disabled) return;
    onClose();
    c.run();
  };
  const onKey = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setAt((a) => Math.min(a + 1, list.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAt((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(list[at]);
    }
  };
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command bar" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <input
          ref={input}
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          placeholder="Type a command, for example review or offline"
          aria-label="Search commands"
        />
        <ul role="listbox" aria-label="Commands">
          {list.length === 0 && <li className="muted">No command found.</li>}
          {list.map((c, i) => (
            <li key={c.name} role="option" aria-selected={i === at} aria-disabled={c.disabled || undefined}>
              <button className={i === at ? "on" : ""} disabled={c.disabled} onMouseEnter={() => setAt(i)} onClick={() => run(c)}>
                <span>{c.name}</span>
                <small>{c.group}</small>
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">Up and down to choose, Enter to run, Esc to close.</p>
      </div>
    </div>
  );
}
