// The three labeled switches used in the directory and Agent Bar. theme.js mounts Dark mode.
import { lightSwitch } from './light-switch.js';
import { deviceReducesMotion, motionChanges, motionChoice, motionEnabled, setMotionChoice } from './motion.js';
import { tutorialsOn, setTutorials } from './tutorial/settings.js';

export function mountSiteSwitches() {
  const motion = document.getElementById('preview-motion');
  const tutorials = document.getElementById('tutorials-toggle');
  if (!(motion instanceof HTMLButtonElement && tutorials instanceof HTMLButtonElement)) {
    throw new Error('Missing site preference switches');
  }
  const playback = lightSwitch({
    button: motion, label: 'Animations', dark: motionEnabled,
    marks: [
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14M17 5v14" stroke="currentColor" stroke-width="4"/></svg>',
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 3 15 9-15 9Z" fill="currentColor"/></svg>',
    ],
    flip: () => setMotionChoice(motionEnabled() ? 'off' : 'on'),
  });
  const offers = lightSwitch({
    button: tutorials, label: 'Tutorials', dark: tutorialsOn,
    marks: [
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M5 21 21 3" stroke="currentColor" stroke-width="2"/></svg>',
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v12H10l-5 4.5V16H3Z" fill="currentColor"/><path d="M9.6 8.2a2.4 2.4 0 1 1 3.3 2.2c-.6.3-.9.7-.9 1.4" fill="none" stroke="var(--bg)" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="14" r="1.1" fill="var(--bg)"/></svg>',
    ],
    flip: () => { setTutorials(!tutorialsOn()); show(); },
  });
  function show() {
    playback.show();
    offers.show();
    motion.title = deviceReducesMotion.matches && motionChoice() === null
      ? 'Animations default off because your device requests reduced motion. Turn on to override.'
      : 'Play or pause the panel animations and the tutorial guides';
    tutorials.title = tutorialsOn()
      ? 'Apps offer their tutorial once, with a guide at the edge of the screen. Turn off to stop the offers.'
      : 'Turn on to have each app offer its tutorial again.';
  }
  show();
  motionChanges.addEventListener('change', show);
  window.addEventListener('pageshow', show);
  window.addEventListener('storage', show);
}
