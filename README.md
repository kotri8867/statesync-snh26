# StateSync Studio

**A web application that never loses your place.** Start a piece of work on one device, close the browser, lose the internet, even crash the page, and open it again anywhere: you land exactly where you stopped.

Built for the SpectoV National Hackathon SNH'26, problem **SNH-WD-01: StateSync Web, Websites That Resume Themselves**.

- Live demo: https://statesync-snh26.vercel.app
- Demo video: _add your video link here_
- Author: _your name_ (individual participant)

## The problem

Most websites forget. You fill half a form on your laptop, then your phone shows a blank page. The connection drops and your changes vanish. Two people edit the same thing and one silently overwrites the other.

## The solution

StateSync Studio is a small dashboard builder (the "workflow") wrapped in a sync engine that captures **everything about where you are**, not only your data:

| What is captured | Example |
| --- | --- |
| Your work | widgets, titles, numbers, colours |
| Your place | stage (Design, Configure, Review, Publish), selected widget, open panel, scroll position |
| Unfinished steps | the exact step of the 3-step publish wizard |
| Scratch work | temporary calculations |

## Features (mapped to the six expected outputs)

1. **State capture**: every change, and your place in the workflow, is saved on the device instantly.
2. **State synchronization**: the same state is saved to a cloud database (Supabase) and shared between devices by a workspace code or share link.
3. **Conflict resolution**: a 3-way merge. Changes to different things merge automatically. Changes to the same thing show a screen with Keep mine, Keep theirs or Keep both.
4. **Cross-device recovery**: open the share link on another device and a "Welcome back" screen shows the story of where you were, then Resume restores it.
5. **Offline / online transition**: edit with no internet; changes queue on the device and sync when the connection returns. A banner and the Sync tab show what is waiting.
6. **Restoration of unfinished workflows**: the publish wizard remembers its step on every device.

Extra features added after re-reading the problem statement:

7. **"While you were away" summary**: when you come back after hours or days, the Welcome back screen says how long you were gone and what other devices changed.
8. **History (time machine)**: restore points are saved automatically at key moments (changing stage, publishing, merging, resolving a conflict, resuming). You can restore any of them, with Undo.
9. **Same-device tab sync**: two browser tabs on one device stay in step, while each tab keeps its own place.
10. **Devices here now**: a live strip of which devices are in the workspace and which stage each is on.
11. **QR code to continue on a phone**: the share link as a QR code, made by our own small QR encoder (no library).
12. **Command bar (Ctrl+K)**: jump to any stage, tab or action from the keyboard.

Other features: live updates between devices (Supabase Realtime plus a safety poll), crash recovery with "Restore my exact state", undo after delete, a safe calculator scratchpad, viewer and editor roles (demo), a Sync Inspector (live look at what is captured and what is waiting), demo tools for presenting on one laptop, accessibility settings (night and day themes, high contrast, large text, reduced motion), keyboard and screen-reader support, and a mobile layout.

## Tech stack

- React 19 and Vite (JavaScript)
- Supabase (Postgres database and Realtime)
- Browser localStorage and sessionStorage
- Service worker for opening the page offline
- Hosted on Vercel
- Plain CSS (no UI framework): custom properties, glass panels, animated aurora background

## Architecture

```
Browser (device A)                       Supabase (cloud)                    Browser (device B)
 React screens                            table: workspaces                   React screens
   |                                       id, state(json),                      |
 App.jsx sync engine  <---- HTTPS ---->    version, device, updated    <----  App.jsx sync engine
   |   state.js: merge3, normalize                |                              |
 localStorage (copy + base)                Realtime channel -----------------> live update
```

Files in `src/`:

- `history.js`: restore points. `qr.jsx`: QR code maker. `palette.jsx`: command bar.
- `state.js`: pure logic (state shape, flatten, 3-way merge, conflict resolution, calculator). No React, fully unit-tested.
- `cloud.js`: talks to Supabase (read, versioned write, subscribe, demo second device).
- `App.jsx`: the sync engine and page layout.
- `screens.jsx`, `panels.jsx`, `widgets.jsx`, `charts.jsx`: the interface.
- `index.css`: the whole design.

## How sync works in one paragraph

Every device keeps three things: its **current** state, the **last agreed** state (base) and the cloud copy. When a save is made, the cloud only accepts it if the version it was based on is still the newest (optimistic concurrency). If not, the engine compares current, cloud and base. Anything changed on only one side is taken automatically; anything changed differently on both sides becomes a conflict for the person to choose.

## Run it

```
npm install
npm run dev
```

Create a `.env` file with:

```
VITE_SUPABASE_URL=your project url
VITE_SUPABASE_ANON_KEY=your publishable key
```

Database setup (run once in the Supabase SQL editor):

```sql
create table if not exists public.workspaces (
  id text primary key,
  state jsonb not null,
  version integer not null default 1,
  device text,
  updated_at timestamptz not null default now()
);
alter table public.workspaces enable row level security;
create policy "demo open access" on public.workspaces for all using (true) with check (true);
grant select, insert, update on public.workspaces to anon, authenticated;
alter publication supabase_realtime add table public.workspaces;
```

## Tests

- `node test/state.test.mjs`: 14 logic tests (merge, conflicts, calculator, away summary, time words).
- `node test/e2e.mjs`: 22-step browser test with simulated devices (resume, live update, merge, offline conflict, crash, wizard, roles, themes, devices strip, history, away summary, tab sync, command bar, mobile).
- The QR maker was checked by decoding its output with OpenCV.

## Honest limitations

- Anyone with a workspace code can open that workspace. Codes are random but this is a demo-level access model. Production would add sign-in (Supabase Auth) and row-level security per user.
- Editor and viewer roles are enforced in the interface only. Real enforcement needs the server rules above.
- Text conflicts are resolved per field, not per character. Real-time co-typing (CRDT) is out of scope.

## AI and tools disclosure

This project was developed with AI assistance (Claude by Anthropic) for code generation, testing and documentation. The participant reviewed the code and can explain it (see `JUDGE_GUIDE.md`). No machine-learning model runs inside the application and no external dataset is used; the sample dashboard data is invented. Third-party services: Supabase (database), Vercel (hosting), Google Fonts (typefaces).
