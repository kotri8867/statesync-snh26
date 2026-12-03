# Judge Guide: how to explain StateSync Studio

Read this once, slowly. Then you can explain every part of your own web application. Everything is in simple words on purpose.

## 1. The one-minute story (say this first)

"Most websites forget where you were. If you switch from your laptop to your phone, or the internet drops, or the page crashes, you lose your work and your place. StateSync Studio is a web application that remembers everything: your data, which step you were on, what you had selected, even a half-finished form. You open it on any device and it says 'Welcome back' and puts you exactly where you stopped. If two devices change the same thing, it never silently overwrites. It asks you."

Example to use: "Think of a Google Doc, but it also remembers which paragraph you were on and the half-typed comment, and it works with no internet."

## 2. The words you need

| Word | Plain meaning |
| --- | --- |
| State | Everything about where you are: your data plus your place in the workflow |
| Sync | Making the same state exist on every device |
| Cloud | The Supabase database on the internet that all devices talk to |
| Workspace code | A random code (like KR89QU) that names one person's saved work |
| Version | A counter in the cloud. Every save adds 1. It is how we notice that someone else saved first |
| Conflict | Two devices changed the same thing in different ways |
| Merge | Combining two sets of changes into one |
| Base | The last copy that this device and the cloud agreed on. It is the "before" picture |
| Realtime | The database pushing a message to other devices the moment something is saved |
| Account | An email and password. Each account owns one private workspace that follows the person to every device |
| Guest | Someone using the web application without an account. Their workspace is open to anyone with its code |
| Owner, Editor, Viewer | Owner made the workspace and controls access. Editor may change it. Viewer may only look |
| Row level security (RLS) | Rules inside the database that decide which rows each person may read or change |

## 3. The screen, from top to bottom

- **Top left**: the logo.
- **The glowing line with six circles (the "thread")**: the six stages of the workflow: Design (add widgets), Configure (edit one), Data (paste your own numbers), Review (checklist), Share (invite people), Publish (3-step wizard). The glowing circle is where you are. The colour of the whole page changes with the stage. This is the signature of the design.
- **Pills at the top right**: Online or Offline, saved status, your role (Owner, Editor, Viewer or Guest), the Share button and a round account button (your initials).
- **Canvas (left)**: the dashboard being built. Add buttons put new widgets on it.
- **Side panel (right)** with five tabs: Edit, Calc, Sync, Demo, Access.

## 4. Every feature, explained

### Feature 1: State capture
**What the user sees:** nothing to do. They just work.
**What it does:** after every change it saves a copy on the device (localStorage). The copy includes the data (widgets) and the place (stage, selected widget, open tab, scroll position, wizard step, scratchpad).
**How:** `edit()` in `App.jsx` updates the state and saves it. Navigation pieces such as scroll are saved too, after a short pause so it does not save on every pixel.
**Say:** "We capture the place, not just the data. That is what makes it feel like resuming and not just reloading."

### Feature 2: Cloud synchronization
**What it does:** sends the state to the Supabase table `workspaces`, one row per workspace.
**How:** `pushCloud()` in `cloud.js`. The first save inserts the row with version 1. Later saves update it only if the version still matches (see feature 4).
**Say:** "The cloud is the meeting point. Every device saves to it and reads from it."

### Feature 3: Workspace code and share link
**What it does:** the first visit makes a random code and remembers it. The **Share** button (and "Copy link for another device" in the Sync tab) copies a link ending with `?ws=CODE`. Opening that link on another device connects it to the same workspace.
**Say:** "No account is needed for the demo. The code is the key. A production version would add sign-in."

### Feature 4: Version check (safe saving)
**What it does:** prevents one device from erasing another's work.
**How:** the update only runs `where version = the version I last saw`. If another device saved first, zero rows change and we know there was a clash. This is called optimistic concurrency.
**Say:** "It is like a numbered ticket. You can only update the document if you hold the newest ticket number."

### Feature 5: Welcome back and Resume
**What the user sees:** a screen listing exactly where they were (for example Stage: Configure, Selected: Pipeline deals, Scratchpad: 3 calculations, No unsaved changes), with the glowing thread at the right stage and two buttons: Resume where I left off, Start fresh.
**How:** at start-up the app loads the local copy and the cloud copy, picks the newest, and shows the `WelcomeScreen` with lines built by `describeResume()`.
**Say:** "Resuming is a choice, not a surprise. The person is told what will be restored."

### Feature 6: Three-way conflict resolution (the smart part)
**What it does:** compares three things, not two: mine, theirs, and the base (the last agreed copy).
- Only I changed it: keep mine.
- Only they changed it: take theirs.
- Both changed it the same way: no conflict.
- Both changed it differently: real conflict, ask the person.
**How:** `merge3()` in `state.js`. The state is flattened into small pieces (one piece per widget, plus the order, plus simple values) so two people editing **different widgets never conflict**. Navigation pieces (stage, selection, tab, scroll) never conflict; the newest wins, because they describe where someone is, not content.
**The conflict screen:** shows both versions side by side with the time and device. Choices: **Keep mine**, **Keep theirs**, **Keep both** (widgets are kept side by side, text is joined with a divider, so nothing is lost).
**Say:** "Two-way comparison cannot tell who changed what. The base copy can. That is why we avoid false conflicts."

### Feature 7: Offline mode
**What it does:** with no internet you can keep editing. A banner says you are offline. Changes stay on the device. The Sync tab lists "Waiting to sync". When the connection returns, it saves automatically, or shows the conflict screen if needed.
**How:** the browser's online and offline events, plus `dirty` and `rev` markers in `App.jsx` that mean "there is something not in the cloud yet".
**Demo tool:** Demo tab, "Go offline", which simulates offline on one laptop.

### Feature 8: Live updates
**What it does:** when another device saves, this device updates within about a second with a small toast. If you are editing something else, your work is merged in safely.
**How:** Supabase Realtime (`subscribe()` in `cloud.js`). Safety net: a check every 8 seconds and whenever the tab becomes visible again, in case a message is missed.
**Ping-pong protection:** `sameContent()` ignores navigation changes, so two devices do not endlessly re-sync because one scrolled.

### Feature 9: Crash recovery
**What it does:** if the page crashes, a friendly screen says "Something broke" with a button **Restore my exact state**.
**How:** an ErrorBoundary in `main.jsx` catches the crash. Because state was already saved on the device, nothing is lost. A second check with sessionStorage notices if the tab was closed without a clean exit.
**Demo tool:** Demo tab, "Crash now".

### Feature 10: Unfinished workflow: the publish wizard
**What it does:** the Publish stage is a 3-step wizard (name, who can open it, review). The current step and the typed answers are part of the saved state. Stop at step 2 on your laptop, open your phone, and you are on step 2 with your answers.
**Checklist:** the Review stage checks the dashboard (has a name, at least 3 widgets, titles, data present) before publishing.
**Say:** "This is the exact scenario in the problem statement: restoring unfinished workflows."

### Feature 11: Dashboard widgets
Five types: KPI card, Bar chart, Line chart, Table, Note. The charts are hand-drawn SVG (no chart library), so they are light and fully under our control. Each widget can be selected, renamed, recoloured, moved up or down, duplicated and deleted. Delete shows an **Undo** toast.

### Feature 12: Edit tab (inspector)
Changes the selected widget: title, colour, value or numbers, labels, table rows. The text boxes keep exactly what you type (even a trailing comma) while saving the parsed data (`ListField` in `panels.jsx`).

### Feature 13: Calc tab (scratchpad)
A notepad of calculations that is part of the saved state. Lines like `48.2 * 1.12` or `15% * 2400` show results. Lines starting with `#` are comments. **Safe:** it does not use `eval`. It has its own small parser (`calc()` in `state.js`, a "recursive descent" parser), so typed text cannot run code.
**Say:** "It proves that even throwaway work resumes."

### Feature 14: Sync tab (Sync Inspector)
A live look behind the scenes: connection, save status, workspace code, device name, cloud version, last synced time, live-channel status, what is waiting to sync, everything currently captured, an event log, and the raw saved state. Judges can see the engine working.

### Feature 15: Demo tab
Four buttons to tell the whole story on one laptop: Go offline, Edit from Tablet-B (a fake second device edits the cloud copy), Crash now, New workspace.

### Feature 16: Access tab: roles and accessibility
- **Editor or Viewer**: a viewer cannot edit or publish. The role is saved and synced. **Be honest:** this is enforced in the interface only (demo). Real enforcement needs server sign-in and row-level security.
- **Night or Day theme, High contrast, Large text, Reduce motion**: saved on this device only, because eyes and screens differ per device.

### Feature 17: Accessibility and quality
Skip link, labelled buttons, live regions that announce toasts, visible keyboard focus, colour not used as the only signal (icons and text too), reduced-motion respected, no horizontal scroll on phones.

### Feature 18: Offline page loading
A service worker (`public/sw.js`) caches the page files so the web application opens even with no internet.

### Feature 19: "While you were away" (return after several days)
**What the user sees:** on the Welcome back screen, an amber card: "You were last here 3 days ago" and "Tablet-B made 2 changes: Changed dashboard title, Edited Revenue".
**How:** `makeAway()` in `state.js` compares the cloud copy with this device's last agreed copy (the base) and uses `describeChanges()` to list what is different. `timeAgo()` writes the time in plain words.
**Say:** "Returning after days is not only about restoring. The person also needs to know what changed while they were gone."

### Feature 20: History tab (time machine)
**What it does:** keeps the 12 newest restore points on this device. One is saved automatically when you change stage, publish, merge changes from another device, resolve a conflict, resume, or press "Save a restore point now". Each shows how many things restoring would change. **Restore this** brings it back, and a toast offers **Undo**. Your role, open panel and scroll are kept.
**How:** `history.js` (`addCheckpoint`) and `restore()` in `App.jsx`. Honest limit: restore points live on this device only.

### Feature 21: Two tabs on one device
**What it does:** edit in one browser tab and the other tab updates, but each tab keeps its own stage, selected widget and scroll.
**How:** the browser's `storage` event in `App.jsx`. The newest content wins, and `sameContent()` stops endless back-and-forth.
**Say:** "The problem statement lists switching tabs. This is that case."

### Feature 22: Devices here now
**What it does:** shows coloured badges for the other devices in the workspace (top bar) and a list with each device's stage (Sync tab).
**How:** Supabase Realtime Presence (`joinPresence()` in `cloud.js`). It is a bonus: if it fails, nothing else is affected.

### Feature 23: QR code
**What it does:** the Sync tab shows a QR code of the share link. Scan it with a phone camera to open the same workspace, which shows Welcome back.
**How:** `qr.jsx` is our own QR encoder (byte mode, error correction M, versions 1 to 9), tested by decoding with OpenCV. On localhost the link only works on the laptop, and after hosting it works on any phone.

### Feature 24: Command bar (Ctrl+K)
**What it does:** a search box that jumps to any stage, tab or action (add a widget, go offline, change theme, copy link, save a restore point). Keyboard only, screen-reader friendly.
**How:** `palette.jsx`.

### Feature 25: Sign up, sign in and guest mode
**What the user sees:** the first screen is a sign-in card: Sign in or Create account (email and password), or Continue as guest. After signing in, the person lands in their own workspace. On a second device, the same email and password show Welcome back with the exact place.
**How:** `auth.js` calls Supabase Auth. `Gate.jsx` is the front door: it finds the session, then asks the database `my_workspace()` for this person's one workspace (creating it the first time). Work done as a guest is copied into the new account the first time.
**Say:** "Sync across devices needs to know who you are. That is why accounts matter here."

### Feature 26: Roles enforced by the database
**What it does:** an owner, an editor or a viewer is a real rule. A viewer sees the owner's work update live but cannot change anything.
**How:** `supabase/auth-setup.sql` turns on row level security. The function `access_for()` answers "what may this person do here?", and the table's rules use it. A viewer's save simply changes zero rows, even if someone bypasses the web page. We tested exactly that.
**Be honest:** guest workspaces stay open on purpose (the guest demo role is still interface-only).

### Feature 27: Share stage and people list
**What it does:** a link and QR code. Anyone who opens it and signs in joins as a viewer. The owner sees them in "People with access" and can promote them to editor or remove them. The role change reaches the other person's screen within seconds.
**How:** `join_workspace()`, `list_members()`, `set_member_role()`, `remove_member()` in the SQL file; `ShareStage` in `stages.jsx`.
**Be honest:** the link itself is the invitation, so anyone with it who signs in becomes a viewer until removed.

### Feature 28: Data stage
**What it does:** paste lines like `North, 42` (charts) or spreadsheet rows (tables), see "3 values found", press Apply. Text you pasted but did not apply is part of the saved state, so it waits on your other devices. This is the "unsaved work" example from the problem statement.
**How:** `parseData()` in `state.js` (tested), `DataStage` in `stages.jsx`. The draft is stored as `dataDraft` in the state.

### Feature 29: Six-stage workflow
Design, Configure, Data, Review, Share, Publish. The thread, the colours and the Welcome back text all follow the six stages.

## 5. How to demo in 3 minutes

0. Sign in on the laptop. On the phone, sign in with the same details: Welcome back appears. (30 s)
1. Show the glowing thread (six stages) and widgets. (15 s)
2. Click Configure, select a widget, type in Calc: `48.2 * 1.12`. Say "I am in the middle of work." (20 s)
3. Click Share, open the link in a second window (or your phone). **Welcome back** appears with the story. Click Resume. Same stage, same widget, same calculation. (40 s)
4. Change a widget title on one side; the other updates live. (20 s)
5. Demo tab: **Go offline**, edit the same widget in both windows differently, **come back online**: the conflict screen appears. Pick **Keep both**. (50 s)
6. Demo tab: **Crash now**, then **Restore my exact state**. (15 s)
7. Go to Publish, stop at step 2, open the other device: still step 2. (20 s)
7b. Press Ctrl+K, type "review", Enter. Open the History tab and restore an earlier point, then Undo. Show the QR code in the Sync tab. (30 s)
8. Open the Sync tab and show the version, the waiting list and the event log. Close with the one-minute story.

## 6. Questions judges may ask, and good answers

**Why Supabase?** It gives a real database, live updates and a free plan, without building a server. Less code to break during the build week.

**Why not just localStorage?** localStorage is per device and per browser. It cannot reach another device.

**What if two people type in the same text box?** We resolve per field, not per letter. The person chooses, or keeps both. Per-letter merging (called a CRDT) is possible later but is much bigger.

**Is it secure?** Accounts use Supabase Auth (I never handle passwords). Private workspaces are protected by row level security in the database, so a viewer or a stranger is refused by the database itself. Guest workspaces are open by design, and sharing uses the link as the invitation. These limits are in the README.

**How does it scale?** One small row per workspace, version-checked writes, only changed workspaces are read, Realtime filtered to one workspace id. Supabase scales with the plan. A future step is storing only the differences instead of the whole state.

**What is the innovation?** It captures place as well as data, merges at fine granularity with a base copy, treats navigation as never-conflicting, and keeps the person informed ("Welcome back" story, event log) instead of syncing silently.

**Did you use AI?** Yes, Claude (Anthropic) helped write the code, tests and documents. I reviewed it and can explain it. This is disclosed in the README. No AI model runs inside the app.

**What is the hardest part?** Merging without losing work and without false conflicts: the three-way merge in `state.js`, and avoiding infinite sync loops.

**What did you test?** logic tests (merging, conflicts, calculator, away summary, data parsing), plus a browser test using simulated devices (resume, live update, auto-merge, offline conflict, crash, wizard, themes, devices strip, history, away summary, tab sync, command bar, mobile layout, sign-up, second-device sign-in, data paste, invite link, viewer refused by the database, promote and remove, sign out, guest carry-over). The QR maker was verified by decoding its output with OpenCV.

**What would you add next?** Named email invitations, password reset, per-letter co-editing, history of versions kept in the cloud, push notifications.

## 7. The files, in one line each

| File | Job |
| --- | --- |
| `src/state.js` | The brain: state shape, merge, conflicts, calculator. No screen code |
| `src/cloud.js` | Talks to Supabase (the workspace data) |
| `src/auth.js`, `src/Gate.jsx`, `src/auth-ui.jsx` | Accounts: sign-in logic, the front door that picks the workspace, the sign-in screen |
| `src/stages.jsx` | The Data and Share stages |
| `supabase/auth-setup.sql` | The database rules for accounts and sharing |
| `src/App.jsx` | Runs the sync engine and arranges the page |
| `src/screens.jsx` | Welcome back, conflict screen, publish wizard, thread |
| `src/panels.jsx` | The six side-panel tabs |
| `src/widgets.jsx`, `src/charts.jsx` | The dashboard pieces and SVG charts |
| `src/history.js`, `src/qr.jsx`, `src/palette.jsx` | Restore points, the QR maker, the command bar |
| `src/main.jsx` | Starts the app, crash catcher, service worker |
| `src/index.css` | The whole look |
| `public/sw.js` | Offline page loading |
| `test/` | The automatic tests |

## 8. Study plan (about 90 minutes in total)

1. Read sections 1 to 3. Explain the one-minute story out loud twice.
2. Run the web application and click through every tab.
3. Read each feature above while using it.
4. Practise the 3-minute demo three times.
5. Answer the questions in section 6 aloud without looking.
