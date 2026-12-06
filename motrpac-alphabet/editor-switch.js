import { lightSwitch } from '../shared/light-switch.js';

const link = document.querySelector('#editor-switch');
if (link instanceof HTMLAnchorElement) {
  const mattlab = link.dataset.editor === 'mattlab';
  const button = document.createElement('button');
  button.type = 'button';
  button.id = link.id;
  link.replaceWith(button);
  lightSwitch({
    button,
    label: 'Mattlab editor (off: MotRPAC, on: Mattlab)',
    dark: () => mattlab,
    marks: ['<span class="switch-word">MotRPAC</span>', '<span class="switch-word">Mattlab</span>'],
    flip: () => {
      // Both editors save locally; their ordinary blur/pagehide handlers finish edits.
      window.location.assign(link.href);
    },
  });
  button.classList.add('editor-switch');
  button.title = mattlab ? 'Switch to the MotRPAC alphabet editor' : 'Switch to the Mattlab logo painter';
}
