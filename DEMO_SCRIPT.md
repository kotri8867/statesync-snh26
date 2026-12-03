# Demo video script (target 4:30, maximum 5:00)

Record your own screen with your own voice. Judges score presentation, and they should hear you explain your project.

## Before you record
1. Use the live link if hosted (otherwise `localhost:5173`). Show the address bar at the start.
2. Window A: normal Chrome (your laptop). Window B: Incognito (your "tablet"). Place them side by side (Windows key + Left / Right).
3. Fresh start: Demo tab, then **New workspace**.
4. Record with Windows key + Alt + R (Xbox Game Bar). Turn the microphone on. Stop with the same keys.
5. Rehearse twice. Speak slowly and point at what you describe.

## Shot list with words to say (use your own words, these are suggestions)

### 0:00 Intro (20 s)
Show the page. Say: "Most websites forget where you were when you change device, lose the internet, close the browser or crash. My web application, StateSync Studio, rebuilds your exact working state, not just your saved data."

### 0:20 State capture (30 s) in Window A
- Change the big title to "My Shop".
- Click **KPI card** to add a widget.
- Click **Configure**, click a widget so it is selected.
- Open **Calc**, type `48.2 * 1.12`.
- Scroll down a little.
- Open **Sync** and point at "Captured right now". Say: "It captures the stage, the selected widget, the open panel, scroll position, my calculation, my role and the wizard step. That is the state list from the problem statement."

### 0:50 Cross-device recovery (30 s)
- In A click **Share** (link is copied). Paste it in Window B.
- B shows **Welcome back**. Read the list out loud. Click **Resume where I left off**.
- Say: "The second device reconstructs the same stage, the same selected widget and the same calculation."

### 1:20 Synchronization (25 s)
- Change the title in A. B updates live.
- Edit widget 1 in A and widget 2 in B. Both changes stay.
- Say: "Changes to different things merge automatically, with no questions."

### 1:45 Offline and conflict (45 s)
- A: **Demo** tab, **Go offline**. The pill says Offline.
- Edit a widget title to "From laptop". Open **Sync** and show "Waiting to sync".
- B: edit the same widget title to "From tablet".
- A: **Come back online**. The **Two versions found** screen appears.
- Show both versions and choose **Keep both**.
- Say: "Nothing is overwritten silently. It uses a three-way comparison with the last agreed copy."

### 2:30 Return later (20 s)
- Close B's tab. Change something in A. Reopen B.
- Show **While you were away** listing what changed.
- Say: "After hours or days, the person is told what happened while they were gone."

### 2:50 Crash (25 s)
- **Demo** tab, **Crash now**. Show the error screen.
- Click **Restore my exact state**. Everything is back.

### 3:15 Unfinished workflow (35 s)
- Go to **Publish**. Fill step 1, press Next, stop on step 2.
- In B, open the link. It shows step 2 with the same answers.
- Finish the wizard in B and click **Publish dashboard**.
- Say: "A half-finished action continues on any device."

### 3:50 Permissions (15 s)
- **Access** tab, click **Viewer**. Editing and publishing are blocked.
- Switch back to Editor.
- Say: "The role is part of the synced state. This is a demo, and real enforcement needs sign-in, which I list as a limitation."

### 4:05 Switching tabs (10 s)
- Open a second tab on the same browser. Edit in one and show the other follow, each keeping its own place.

### 4:15 Bonus (15 s)
- **History** tab: restore an earlier point, then **Undo**.
- Press **Ctrl+K**, type "review", Enter.
- Show the QR code in the **Sync** tab.

### 4:30 Close (20 s)
Say: "That is state capture, synchronization, conflict resolution, cross-device recovery, offline and online transition, and restoring unfinished workflows. It is built with React, Vite and Supabase and hosted on Vercel. I built it with AI assistance, Claude, which is disclosed in my README, and I can explain the code."

## Checklist against the problem statement
- [ ] UI position (scroll)
- [ ] Unsaved work (offline edit waiting to sync)
- [ ] Workflow stage
- [ ] Selected components
- [ ] Temporary calculations
- [ ] Navigation state (tab, stage)
- [ ] Permissions
- [ ] Partially completed actions (wizard)
- [ ] Change devices, lose connectivity, close browsers, switch tabs, crashes, return after days
- [ ] Conflict resolution
