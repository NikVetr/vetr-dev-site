# Tutorials

Each app can have a short tutorial led by the guide of its section on the landing page: Pipsqueak for Everyday tools, Monte for Academic tools and Carlo for Art (from the app's group in `shared/site-map.js`). The guides are the vendored rigs in `shared/guide-rig/`.

- **The offer.** A visitor with **Tutorials** on (the landing page's switch, on by default) is offered each app's tutorial once: the guide's head and paws peek in from the right edge of the screen beside a bubble, "Tutorial? Yes / No". On Yes the guide walks out, grips the actual first-step panel and draws it in from the right with its feet level with the bottom edge. It ducks behind the panel, which settles beside the first target. No, or starting to use the app (typing, clicking or tapping elsewhere, scrolling with the wheel or a finger), sends the guide back behind the edge. Tab moves focus to the bubble without dismissing it; it is first in the tab order after any skip link. Guides move unless motion is off: the landing page's **Animations** switch decides when the visitor has chosen on or off, and otherwise the device's reduced-motion request does (`shared/motion.js`; Windows sends that request whenever its Animation effects setting is off). With motion off the head appears and leaves without moving.
- **Once per app.** Showing the offer records the app in `vetr:tutorials-offered`, so it does not come back on its own. Turning Tutorials off stops offers (`vetr:tutorials` = `off`); turning it on again clears the record, so each app offers once more. Under automation (`navigator.webdriver`), offers appear only when `vetr:tutorials` is set to `on`, so tests and the landing-art builder see the plain app.
- **Keyboard navigation.** In guided app tutorials, press Alt+J (Option+J on Mac) to switch between the panel and the highlighted control. Press Tab from the panel to reach Jump to control when the target accepts focus. In Safari, use [Option+Tab](https://support.apple.com/guide/safari/cpsh003/mac) if Tab skips buttons.
- **Replay from the corner.** With Tutorials on, the guide peeks quietly from the lower-right edge after the first question is dismissed, after a tour ends, and on return visits. Activate its head to open the question again. Yes draws the panel back in.
- **Starting it any time.** Add `?tutorial` to an app address or select its corner guide. Additional `data-tutorial-start` buttons also work when offers are off. The two desktop demos use `?tour=1`.
- **The tutorial.** Drag the panel by its header, or use the arrow keys on its grip. **Snap back** restores automatic placement. While the panel has focus, ← and → navigate and Esc ends the tour. Focus returns when the tour ends.
- **The guide** lives behind the panel and moves only with it (`peek.js`): its head and paws show over the panel edge that faces the step's target, its body hidden behind the panel, and it looks at the target. As the panel starts to glide or is dragged, the guide retracts. Once the panel lands or the visitor releases it, the guide peeks out toward the target, including from the left or right when there is room. It releases one paw to point when its extended arm has room and a ray from its paw reaches the target. A step gets at most one gesture, and after two consecutive pointing steps the guide takes a step off. In between, its eyes follow a mouse or pen, about a dozen times a second at most and not at all while the pointer is still or the tab is hidden; on a touch screen they stay on the target. With motion off it changes edge at once and its eyes rest on the target. It never covers visible text, a control, the target or a reveal region, nor the panel's own words and buttons (`placement.js` measures each line of text through a Range, and every control): if the facing edge has no room it tries the others, and with none it stays out of sight. Click or tap the guide, or focus it and press Enter or Space, to invite it out. A side peek walks out, a top peek climbs onto the rim, and a bottom peek swings into a two-paw hang. Click the exposed body to tuck it back. A double-click gives a short visit and a middle click requests a reaction. At the end of the tour the guide grips the bottom rim and pulls the panel below the viewport. With motion off, ending dismisses the panel immediately. Restarting brings the guide back at the right edge to pull the first panel into place. Nothing advances by itself.
- **Cost.** An app loads only `tutorial.js` and `settings.js` (and the site map) until the offer or the tutorial shows. The offer loads the player, one character and the barrier scenes. A running tour also loads the pointing gestures, and accepting the animated offer loads the card-pull scene. A guide at rest schedules no frames; the rig pauses while the tab is hidden or the guide is off screen. With the mouse moving continuously, gaze-following measured about 7% of the main thread in headless Chromium (software rendering) above the same movement without a guide; with the pointer still, nothing.

The Agent Bar and ROTA demo tours use the same pieces: their own steps in `ui/tour.js` and `js/tour.js`, the panel with Monte behind it (`createTourGuide`), placed beside the target by `arrangeBeside()` under the same rules, and `cornerGuide()` for the first invitation and subsequent replays.

## Adding a tutorial

Write `tutorial.js` in the app’s folder and load it as a module after the app’s own script. Start once its controls are ready. The corner guide provides both the invitation and replay.

```html
<script type="module" src="tutorial.js"></script>
```

```js
import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'crossword',              // the app's key in shared/site-map.js, which also picks the guide
  guided: true,
  // page: 'zscore-outliers',    // a page inside the app with its own tutorial, offered separately
  steps: [
    { target: '#load-example', title: 'Answers and clues',
      text: '<p>Click <b>Load example</b>, or type your own lines.</p>',
      done: { when: () => document.getElementById('entries').value.trim() !== '' },
      reaction: 'Those are the words to lay out.' },
    { target: '#generate', title: 'Generate', text: '<p>Click <b>Generate</b>.</p>',
      done: { on: 'click', at: '#generate', watch: '#status', when: () => /^Done/.test(document.getElementById('status').textContent) } },
    { target: '#grid-filled', title: 'Your crossword', text: '<p>Here it is.</p>' },
  ],
});
```

Use short steps that do something real. Name the control in bold and give an example someone can try without an upload or an account.

With `guided: true`, the panel sits beside the target and the yellow outline marks it. A step with `done` disables Next and the right arrow until the action succeeds. The outline then moves to Next. Visitors choose when to advance and can always end the tour. Going back remembers one-time actions. Steps with a `when` condition check the current answer again after edits, when returning and before Next. **Reset step** clears that step’s completion and shows the relevant controls again. A condition already met can immediately pass. With `guided` omitted, the original corner placement and optional tasks remain available.

## Step format

| Field | Meaning |
| --- | --- |
| `target` | A selector (or a function returning an element) for what the step is about. The page scrolls it into view if needed, the panel docks clear of it and the guide peeks from the panel's edge facing it and looks at it. Leave it out for a step about the whole page; the guide then peeks from the edge facing the middle of the screen. |
| `result` | Optional selector for a result to bring into view after a guided action when the input and result cannot fit together. |
| `reveal` | Selectors for anything else the step asks the reader to look at, such as the table a readout sums up. The panel keeps clear of them too, and they are scrolled into view with the target. |
| `title` | Optional heading in the panel. |
| `text` | The instruction, as HTML written by the app (never visitor input). |
| `prepare` | Optional function to expose controls on entry, Back and Reset step. For instance, open a collapsed section. |
| `reset` | Optional function to restore this step’s view before `prepare` on Reset step. Preserve the visitor’s data. |
| `requires` | For a guided step that depends on an earlier result, give a `when` predicate, recovery `target` and `text`, and optional `watch` and `reveal` selectors. If the result becomes stale, the same step shows how to restore it. |
| `done` | What the visitor does to complete the step; leave it out for a step that only explains. See below. |
| `reaction` | The ✓ line once the step is done (default "Done."). |

`done` takes these fields:

- `on`: `'click'`, `'input'` or `'change'`, an event inside `at` (a selector) or, without `at`, inside the target.
- `when`: a function that is true once the step is done, checked after the app has handled the event. Without `on`, a valid answer can pass on entry. With `on`, the visitor must first perform the action. Clicks, input and changes recheck the condition and remove the confirmation if it no longer holds.
- `watch`: a selector. The runner checks `when` again whenever a matching element changes (attributes, children or text), for results that arrive later, such as a worker's. With `on` as well, only after the visitor has acted, so an earlier result does not count.

`tutorial()` checks the steps when the page loads and throws on a missing `text`, a `reveal` that is not a list of selectors, or a `done` without `on` or `when`; the error stays in the tutorial's own module, so the app keeps working.

## Files

- `tutorial.js`: `tutorial({app, page, guided, steps})` for an app, `offerTutorial({app, page, start})` for a page with its own tour (the demos), `guideFor(app)`. It sets `window.vetrTutorial` (`start(step)`, `go(step)`, `stop()`, `state()`) for scripts and tests.
- `settings.js`: the Tutorials setting and the record of offers, through `shared/storage.js`. The landing page's switch uses it.
- `offer.js`: the first-visit offer (the barrier scene's `left` edge, cropped to the head and paws, with the panel just past the screen edge).
- `runner.js`: the tutorial: panel, docking and scrolling, the guide's edge, steps and completion.
- `offer-entrance.js` plays the accepted offer with the real panel attached to the card-pull scene.
- `peek.js`: the guide behind the panel. Each edge is the rig's barrier scene for that edge (`peek`, and `retract` to duck back), placed so that the scene's own panel edge lies on the real panel's edge. The scene paints its panel over the body and then the paws over the edge; here that panel paint erases the canvas instead, so the real panel, under the canvas, shows through where the body was, while the paws still show over its edge. The rig's files are unchanged: the scene draws into a wrapped canvas context.
- `placement.js`: what a guide must not cover (text lines and controls), which panel edge has room (`peekSpot`), and the arrangement of a tour's panel beside its target.
- `rig.js`: loads the rig's scripts on demand, in order and once each.
- `styles.js`, `tutorial.css`: the offer's and panel's own colours, type and buttons, light and dark, with each guide's accent; linked on first use.

`shared/tests/guided-tutorial.browser.mjs` starts the tour on every interactive page in the directory and checks keyboard gating, async search, reset and cleanup on a phone. `shared/tests/tutorial.browser.mjs` checks the offer (once per app, retreat on activity, the landing switch, reduced motion, nothing loaded without an offer) and Travel Prompt's tutorial end to end. `shared/tests/guide-placement.browser.mjs` walks every step of the three corner tutorials and both demo tours at 1280 and 390 px and checks that the guide covers no text, control, target or reveal region past the panel's edge, nor the panel's own words, and that the panel keeps off the target and reveal regions; any unavoidable overlap is named with its reason. Run them with `node --test`. Set `BROWSER_ENGINE=firefox` or `BROWSER_ENGINE=webkit` to change browsers and `PLAYWRIGHT` to the matching package path. The figure editor test draws and reorders plots with touch gestures in Chromium and mouse drags in Firefox and WebKit.
