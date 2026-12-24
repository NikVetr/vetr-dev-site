# autoCHAIR

A real-time meeting agenda tracker with visual timeline, state persistence, and export capabilities. Runs entirely in the browser as a static site.

## Features

- **Dynamic Agenda Management**: Add, edit, delete, and reorder agenda items with drag-and-drop
- **Automatic Time Calculation**: Durations automatically calculate start/end intervals
- **Visual Timeline**: Gantt-style agenda chart with a block-anchored active-item gradient and stable post-resize annotations
- **Real-time Tracking**: Current time marker moves across the timeline, with pause/resume and explicit completion
- **Smart Time Adjustment**: Unlocked items proportionally resize when running behind/ahead
- **Locked Items**: Lock specific items to prevent their duration from being adjusted
- **Clear Status Monitors**: Agenda variance is labeled ahead/behind/on time, while the current-item panel names exactly what its timer measures
- **State Persistence**: Ordinary work saves to this browser. Opened share links, including legacy unmarked links, use isolated tab storage
- **Undo/Redo**: Use Ctrl/Cmd-Z and Ctrl/Cmd-Shift-Z outside text editors
- **Panel Layouts**: Drag panel headers to swap slots; occupancy-aware split limits keep each destination usable, while narrow or short workspaces stack
- **Bulk Editing**: Edit Item, Lead, Color, Duration, Locked, or Notes as lists, or edit all nine CSV columns with stable IDs; former six-column CSV remains import-compatible
- **Item Colors**: An arbitrary fixed-lightness HSL picker, eight compatible preset values, readable light/dark tokens, staging-safe color identity, and optional adjacent-color separation
- **Configurable Alerts**: Multiple warning offsets, sound/visual styles, previews, overtime pulses, and optional desktop notifications
- **Meeting Metadata**: Persist title, local date, location, safe meeting URL, multiple attendee groups, attendance, and structured action items
- **Shareable Links**: Review the included fields in Settings → Data, then copy a snapshot using the Import / Export choices
- **Export Options**: Export to Markdown, text, Word-compatible HTML, or JSON; completed runs export as minutes
- **Import/Export**: Full JSON import/export for backup and transfer
- **Responsive Layout**: Panels compact and reflow before the outer stage scrolls; notes and the accessible Settings drawer retain deliberate local scrolling
- **Customizable Settings**: Dark mode, density, buffer time, pinned boundaries, and more
- **Tooltips**: Helpful tooltips explain each feature

## Running Locally

The app imports the site's shared modules from `../shared/`, so serve the vetr-dev-site root rather than this folder.

### Option 1: Python HTTP Server

```bash
python3 -m http.server 8000   # from the vetr-dev-site root
```

Then open http://localhost:8000/agendamatic/ in your browser.

### Option 2: Node.js HTTP Server

```bash
npx http-server . -p 8000   # from the vetr-dev-site root
```

Then open http://localhost:8000/agendamatic/ in your browser.

### Option 3: VS Code Live Server

1. Open the vetr-dev-site root as the workspace and install the "Live Server" extension
2. Right-click on `agendamatic/index.html`
3. Select "Open with Live Server"

### Option 4: Direct File Access

Modern browsers may block ES modules when opening files directly. If you see CORS errors, use one of the server options above.

## Project Structure

```
agendamatic/
├── index.html          # Main HTML file
├── css/
│   └── styles.css      # All styles with CSS variables
├── js/
│   ├── main.js         # Entry point, initialization
│   ├── state.js        # State management, URL/localStorage
│   ├── colors.js       # Preset/custom color normalization and theme tokens
│   ├── agenda.js       # Agenda CRUD, drag-drop
│   ├── alerts.js       # Warning scheduler and alert presentation
│   ├── bulk-edit.js    # Column-list and CSV editing
│   ├── metadata.js     # Meeting details, attendee groups, and action items
│   ├── panel-swap.js   # Persistent panel-slot swapping
│   ├── staging.js      # Carry-forward item workflow
│   ├── layout-resize.js # Persistent panel split resizing
│   ├── timer.js        # Timeline, real-time tracking
│   ├── tooltips.js     # Tooltip engine
│   ├── utils.js        # Time formatting helpers
│   └── export.js       # JSON/Markdown export
├── tests/              # Playwright state and browser regressions
├── package.json        # Test tooling only; the app has no build step
├── playwright.config.js
├── example/
│   └── inspiration.html # Original design reference
└── README.md
```

## Usage

### Agenda Items

- **Add Items**: Click "+ Add Item" to add new agenda entries
- **Edit**: Click any field to edit item name, lead, or duration
- **Bulk Edit**: Click a column heading or the "Edit CSV" button; whole-agenda CSV uses `ID,Item,Lead,Color,Duration,Locked,Context,Preparation,Notes`, preserving item identity through reorders
- **Colors**: Click a row swatch to choose hue and saturation at a fixed readable lightness. The bulk Color editor also accepts preset numbers `1`–`8` or six-digit hex colors
- **Duration Format**: Enter duration as `5m`, `2.5m`, `1.5h`, `1h30.5m`, or just `30`; calculations retain tenths of a minute
- **Reorder**: Drag items by the grip handle (⋮⋮) to reorder
- **Undo/Redo**: Press Ctrl/Cmd-Z to undo an app action and Ctrl/Cmd-Shift-Z to redo it; focused text fields keep native text undo behavior
- **Lock**: Check the lock icon to prevent duration adjustment when running late
- **Delete**: Click × to remove an item

### Timeline Tracker

- **Start**: Before a run, the large meeting control shows the time until the scheduled start and starts the meeting with one click or Space
- **Stop/Resume**: Stop pauses without counting paused time; the main control then changes to Resume Meeting
- **Current Time**: Red triangle marker shows current position
- **Active Item**: Current item is highlighted by a subtle gradient anchored inside its timeline block; resize-sensitive annotations redraw after panel movement settles
- **Advance/Rewind**: Once running, the main control becomes Next Item and a fully contained Previous Item control appears; use Space and Backspace to control completion explicitly
- **Pop Out**: Open a projector-friendly view that switches among wide, stacked, and short-landscape arrangements without document scrollbars

### Export & Share

- **Metadata**: Add meeting details, attendee groups, attendance, and assigned action items before export
- **.md/.txt/.doc**: Download an agenda before a run or minutes after tracking starts
- **.json**: Download full state as JSON
- **Import**: Load a previously exported JSON file
- **Share Link**: Copy a snapshot of active and staged items and settings. The inclusion summary lists the optional fields selected under Import / Export

### Settings

- **Start Time**: Set meeting start time
- **Dark Mode**: Toggle dark color theme
- **Density**: Comfortable, Compact, or Presentation mode
- **Buffer**: Auto-add minutes between items
- **Progress Bar**: Show overall meeting progress
- **Timer Mode**: Switch between time remaining and elapsed time
- **Alerts**: Configure multiple offsets such as `5m, 60s, 0s`, preview them, and choose sound/visual/desktop delivery
- **Sync System Time**: Set the agenda start to the current time when enabled

## State Persistence

autoCHAIR preserves or transfers your agenda in three ways:

1. **Browser storage** saves ordinary edits in localStorage. If storage is blocked, the app warns you to export JSON for a full backup.
2. **Share Link** generates a URL when you press the button. Anyone with it can read item names, leads, timing, colors, settings and the selected optional fields. Header includes the meeting title, date, location, meeting URL, attendee groups and attendance. Notes, prep, context and action items each have their own switch.
3. **JSON export** saves the full agenda for backup and restore, including fields excluded from sharing.

Opening a share link creates an isolated working copy in that tab. Reloading resumes its edits. The original link continues to open its original snapshot for other recipients. Live tracker state and personal panel layout stay local. Older agenda links still open.

## Tests

Install the test dependency once, then run the browser suite:

```bash
npm install
npm test
```

For Chromium, Firefox, and WebKit coverage, install their browsers and Linux dependencies as needed, then run:

```bash
npx playwright install --with-deps chromium firefox webkit
npm run test:cross-browser
```

The Playwright suite covers state and timing, persistence and sharing, editing and exports, meeting-control phases, responsive/swappable layouts, tracker and pop-out geometry, accessibility, colors, and the parent-site route. Tests favor user-visible behavior over implementation details.

## Deployment

This is a static site that can be hosted on any web server:

- GitHub Pages
- Netlify
- Vercel
- Any static file host

Simply upload the files and ensure your server serves `index.html` for the root path.

## Browser Support

Works in all modern browsers that support:
- ES Modules
- CSS Custom Properties (Variables)
- CSS Grid
- LocalStorage
- SessionStorage
- History API

## License

All rights reserved, with use of the tool and credited use of its API permitted. See the site's [LICENSE.md](../LICENSE.md).
