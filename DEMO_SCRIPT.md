# Demo video script (target 4:40, maximum 5:00)

Record your own screen with your own voice. Judges score presentation, and they should hear you explain your project.

## Before you record
1. Use the live link. Show the address bar at the start.
2. Two devices: your **laptop** (Chrome) and your **phone** (same link, signed in). If you cannot film the phone, use an Incognito window on the laptop as the second device and place the two side by side (Windows key + Left / Right).
3. Create two accounts beforehand so nothing slows you down: yours (owner) and a friend's or a second email (viewer). Keep the passwords somewhere you can read them. Never show the passwords on screen.
4. Record with Windows key + Alt + R (Xbox Game Bar). Turn the microphone on. Stop with the same keys.
5. Rehearse twice. Speak slowly and point at what you describe.

## Shot list with words to say (use your own words, these are suggestions)

### 0:00 Intro and sign-in (30 s)
Show the sign-in screen. Say: "Most websites forget where you were when you change device, lose the internet, close the browser or crash. StateSync Studio rebuilds your exact working state, not just your saved data." Sign in on the laptop. Point at the six stages: "The workflow has six stages."

### 0:30 State capture (30 s) on the laptop
- Change the big title to "My Shop". Go to **Configure**, click a widget. Open **Calc**, type `48.2 * 1.12`. Scroll a little.
- Go to **Data**, paste a few lines, but do NOT press Apply yet.
- Open **Sync**, point at "Captured right now". Say: "It captures the stage, the selected widget, the open panel, scroll position, my calculation, even text I pasted but did not apply. That is the state list from the problem statement."

### 1:00 Cross-device recovery (30 s)
- On the phone, sign in with the same email and password. **Welcome back** appears. Read the list out loud, including "Pasted data waiting".
- Click **Resume where I left off**. Same stage, same widget, same pasted text. Press **Apply** on the phone: the chart changes on the laptop.

### 1:30 Synchronization and conflicts (50 s)
- Change the title on the laptop. The phone updates live.
- Laptop: **Demo** tab, **Go offline**. Edit a widget title to "From laptop". Open **Sync** and show "Waiting to sync".
- Phone: edit the same widget title to "From phone".
- Laptop: **Come back online**. The **Two versions found** screen appears. Choose **Keep both**.
- Say: "Nothing is overwritten silently. It compares both versions with the last agreed copy."

### 2:20 Safe sharing with real roles (50 s)
- Laptop: **Share** stage. Show the link and QR code.
- Second device: open the link, create/sign in with the second account. It opens as **Viewer**: the title is locked and Add buttons are disabled. Edit on the laptop: the viewer sees it live.
- Laptop: in **People with access**, change the viewer to **Editor**. The other device switches to Editor within seconds. Then **Remove**.
- Say: "These roles are enforced by the database with row level security, not only by hiding buttons."

### 3:10 Return later, crash, unfinished action (50 s)
- Close the second device's tab, change something on the laptop, reopen: **While you were away** lists what changed.
- **Demo** tab, **Crash now**, then **Restore my exact state**.
- **Publish**: fill step 1, press Next, stop on step 2. On the phone it opens on step 2 with the same answers. Finish and **Publish dashboard**.

### 4:00 Bonus and close (40 s)
- **Ctrl+K**, type "review", Enter. **History** tab: restore a point, then **Undo**.
- Say: "That is state capture, synchronization, conflict resolution, cross-device recovery, offline and online transition, and restoration of unfinished workflows, with accounts and database-enforced permissions on top. It is built with React, Vite and Supabase and hosted on Vercel. I built it with AI assistance, Claude, which is disclosed in my README, and I can explain the code."

## Checklist against the problem statement
- [ ] UI position (scroll)
- [ ] Unsaved work (offline edit waiting to sync, pasted data not applied)
- [ ] Workflow stage
- [ ] Selected components
- [ ] Temporary calculations
- [ ] Navigation state (tab, stage)
- [ ] Permissions (real roles)
- [ ] Partially completed actions (wizard)
- [ ] Change devices, lose connectivity, close browsers, switch tabs, crashes, return after days
- [ ] Conflict resolution
