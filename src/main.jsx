import { Component, Fragment, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import Gate from "./Gate.jsx";

// If anything ever crashes, this screen appears. Because every change is saved the moment it is made,
// one click restores the exact state (the app reopens on its "Welcome back" screen).
class Boundary extends Component {
  state = { err: null, key: 0 };
  static getDerivedStateFromError(err) {
    return { err };
  }
  render() {
    if (this.state.err)
      return (
        <main className="crash">
          <h1>Something broke</h1>
          <p>Your work is safe. Every change was saved on this device the moment you made it.</p>
          <button className="btn primary big" onClick={() => this.setState((s) => ({ err: null, key: s.key + 1 }))}>
            Restore my exact state
          </button>
        </main>
      );
    return <Fragment key={this.state.key}>{this.props.children}</Fragment>;
  }
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Boundary>
      <Gate />
    </Boundary>
  </StrictMode>
);

// Lets the site open without internet after it has loaded once (only on the real, deployed version).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));
}
