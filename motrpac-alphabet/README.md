# m\*alphabet

Use the [Mattlab editor](mattlab/) to paint letter and number studies with the pieces of the Mattlab mark. In the MotRPAC editor, build letters from the MotRPAC logo’s geometric pieces, adjust their positions,
stems and colours, and export SVG artwork or an installable font. The starting
alphabet includes hand-tuned designs; edits and selected variants are saved in
this browser. The MotRPAC/Mattlab lightswitch at the start of either header opens
the other editor, preserving their independent saved projects. Its position and dimensions match across both pages at each screen size.

Serve the repository root with `python3 -m http.server 8000`, then open
`http://localhost:8000/motrpac-alphabet/`. There is no build step or runtime
dependency download.

Choose a letter below the canvas and a numbered variant. Shift-click selects
multiple shapes. The existing alignment, stem and polish controls operate on
selected shapes, or on the whole letter when nothing is selected. Use Undo/Redo
to step back through edits. Cmd/Ctrl-Z and Cmd/Ctrl-Shift-Z undo and redo editor
changes; while typing in an input they retain the browser’s text-editing behaviour.
**Edit → History** jumps to any earlier step, and **Edit → Reset to Defaults**
restores the starting alphabet (also undoable). The header stays on one line:
on narrower screens Export, Import and Copy JSON are found in the File menu, and
below 1,024 px the align and distribute tools move into the Shape menu.
Export JSON to keep a portable copy of the designs;
browser storage is not a backup.
If the browser blocks or fills site storage, the editor keeps working for the
session and says so above the inspector. A file that cannot be imported is
rejected with a message and leaves the current alphabet unchanged.

**File → Export Font** previews the selected variant of every nonempty letter
and downloads a `.ttf` font. Choose logo colours or a single-colour outline font.
All letters share one scale and stand on one baseline; Q's tail descends, as in
ordinary type, and the tallest letter sets the cap height.
Widths and component sizes are preserved, with even sidebearings. Lowercase characters use the corresponding uppercase
designs. Empty selected variants are omitted and listed in the dialog; numbers
and punctuation are not designed. Colour fonts include ordinary outlines for
applications without colour-font support. The editor’s thin decorative outline
is omitted from the font; SVG export retains it.

The [API](api.md) exposes font export from the open editor and a DOM-independent
font builder from transformed contours. JSON and SVG remain the editable/vector
formats; a font contains the finished outlines.

## Checks

- `npm test`: font structure, metrics, cmap, colour layers, validation and checksums.
- `npm run check`: type-check the standalone font builder with an installed `tsc`.
- `npm run test:browser`: export, preview, download, selected variants and phone
  dialog checks in Chromium, the editor switch, and the header fit (no overlap or
  hidden overflow from 701 to 2,560 px; every control reachable, including by
  keyboard and touch). `BROWSER_ENGINE=webkit node tests/header.browser.mjs`
  repeats the header check in WebKit.
  `tests/robustness.browser.mjs` (part of `test:browser`) covers curved-lollipop
  heads, cusp curve handles, rejected imports and blocked or corrupt storage;
  `tests/overlap.browser.mjs` fails if any starting variant has pieces closer than
  40 units (a fifth of a stem), and pins the extra variants kept although their pieces overlap. Uses the repository’s existing Playwright install;
  install dependencies in another tool folder or set `PLAYWRIGHT` to its package.

Browser artifacts are written to ignored `tmp/output/alphabet-font/` at the
repository root. The font writer adds no dependencies. See
[summary.md](summary.md) for the editor’s geometry and persistence model.

No two pieces of a letter may overlap or touch; `tests/overlap.browser.mjs` checks
every starting variant and the logo letters. The M and W (the logo and its rotation)
are the anchors, and every piece has their head and stem size. C, D, G, I, J, L,
N, O, Q, T, U, V, X, Y and Z start at the M's height (1,474 editor units, one M
leg between top and bottom head centres); C, D, G and Z are the hand-tuned
designs recovered from the author's saved project with their heads moved
vertically (Z also to four-fifths of its width, keeping its bottom bar clear of
the diagonal). A, B, E, F, H, K, P, R and S cannot reach that height without pieces
touching, so they start two legs tall: A, E, F, H, P, R and S from the earlier
two-leg revision, B from the author's July design, and K re-jointed so its stem
no longer runs behind a head. Their cap-height forms, whose pieces touch, stay as
the third variant. Each letter's second variant is a generated grid design;
earlier forms, including the unchanged hand-tuned originals, follow. The letter
strip draws every letter at one scale on a common baseline.
Fresh projects and the editor’s reset-to-defaults action use these designs.
Opening an existing project restores its saved variants and selections.
