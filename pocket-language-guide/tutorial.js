import { APPS } from '../shared/site-map.js';
import { tutorial } from '../shared/tutorial/tutorial.js';

const app = 'pocket-language-guide';
const page = APPS.find(a => a.key === app)?.pages?.find(p => p.path === location.pathname)?.key;
/** @typedef {import('../shared/tutorial/tutorial.js').TutorialStep} Step */
/** @param {string} selector */
const find = selector => /** @type {HTMLElement | null} */ (document.querySelector(selector));
/** @param {string} id */
const expand = id => () => find('[aria-controls="' + id + '"][aria-expanded="false"]')?.click();
const match = () => find('#board-grid.board-grid-results .board-cell:has(mark)');
const showSearch = () => { if (!find('.board-search-input')) find('#board-search')?.click(); };
/** @param {string} part */
const selectedCard = part => () => {
  const language = find('#want .want-btn[aria-pressed="true"]')?.dataset.lang;
  return find('#gallery .card[data-lang="' + language + '"] ' + part) || find('#gallery .card ' + part);
};
/** @param {string} area @returns {Step} */
const sizeStep = area => ({
  title: 'Choose a size', target: area + ' .segmented .segment:nth-child(2)',
  prepare: expand('format-body'),
  text: '<p>Try the portrait size or choose another format. Watch how the phrases flow into fewer columns on a narrow page.</p>',
  done: { on: 'click', at: area + ' .segment' },
  reaction: 'The preview updates as the text is fitted to the page.',
});

// The quiz can already be in progress when the guide is opened again.
/** @param {string} setup */
const quizTarget = setup => () => find(setup) || find('.drill-head, .drill-summary h2');
const availableTypes = () => document.querySelectorAll('#drill-kind option:enabled').length;
/** @type {Record<string, Step[]>} */
const tours = {
  gallery: [
    {
      title: 'Start with a language you read', target: '#reader .lang-picker-button',
      text: '<p>Check <b>I speak</b>. This language will appear alongside the translations on your pocket guide.</p>',
    },
    {
      title: 'Pick a destination', target: () => find('#want [data-lang="es"]') || find('#want .want-btn'),
      prepare: () => find('#want-toggle[aria-expanded="false"]')?.click(),
      text: '<p>Choose Spanish or another language you want to speak. Its card moves to the front of the gallery.</p>',
      done: { on: 'click', at: '#want .want-btn' }, reaction: 'Find your language at the top of the cards.',
    },
    {
      title: 'Read a sample', target: selectedCard('.card-preview'),
      get text() { return selectedCard('.card-preview')()?.matches('a')
        ? '<p>After the tour, select this preview to open the ASL café cheat sheets.</p>'
        : '<p>Select the preview for a closer look. Find a phrase for ordering food or asking for directions. Close the preview to return here.</p>'; },
    },
    {
      title: 'Use it on your trip', target: selectedCard('.card-actions'),
      text: '<p>After the tour, choose <b>Card</b> to prepare a printout, <b>Converse</b> to show a phrase or <b>Quiz</b> to practise. The choices depend on the language pair.</p>',
    },
  ],
  card: [
    sizeStep('#format'),
    {
      title: 'Decide what fits', target: '#content-body .bulk-actions', prepare: expand('content-body'),
      text: '<p>In <b>Content</b>, keep the sections you’ll need. Dropping a section gives the remaining phrases room for larger type. You can also turn individual entries on or off.</p>',
    },
    {
      title: 'Even out the columns', target: '#balance', prepare: expand('content-body'),
      text: '<p>If one column runs long, try <b>Balance columns</b>. Check both sides of the card before saving.</p>',
    },
    {
      title: 'Keep a copy', target: '#png',
      text: '<p>Use <b>PNG</b> for a copy you can read on your phone. For printing, choose the PDF option in the header or its More menu.</p>',
    },
  ],
  sheet: [
    sizeStep('#controls'),
    {
      title: 'Choose your vocabulary', target: '#preset',
      text: '<p>In <b>What to include</b>, try <b>Just the essentials</b>. A shorter list leaves more room per line. Scroll to the preview to check the type size.</p>',
    },
    {
      title: 'Print at the intended size', target: '#pdf', reveal: ['#paper'],
      text: '<p>Check the paper size, then use <b>Export PDF</b> for printing. PNG and SVG give you image files instead.</p>',
    },
    {
      title: 'Edit individual phrases', target: '#to-studio',
      text: '<p>For finer control, open the guide in <b>Card</b>. There you can choose individual entries and balance the columns.</p>',
    },
  ],
  conversation: [
    {
      title: 'Find a phrase', target: () => find('.board-search-input') || find('#board-search'),
      text: '<p>The tiles group phrases by topic. Open the magnifying glass to look for a word across topics.</p>',
      done: { watch: '.board-header', when: () => !!find('.board-search-input') }, reaction: 'Search is open.',
    },
    {
      title: 'Try a greeting', target: () => find('.board-search-input') || find('#board-search'), prepare: showSearch,
      text: '<p>Search for a greeting in your language, such as <b>hello</b> in English. If there are no matches, try a shorter word.</p>',
      done: { on: 'input', at: '.board-search-input', watch: '#board-grid', when: () => !!match() },
      reaction: 'A matching phrase is ready to show.',
    },
    {
      title: 'Show the translation', target: () => match() || find('.board-search-input') || find('#board-search'), prepare: showSearch,
      text: '<p>Tap a matching phrase to show its translation to the other person. When you return to the board, use × to leave search.</p>',
    },
  ],
  quiz: [
    {
      title: 'Focus your practice', target: quizTarget('.drill-pick summary'),
      get text() { return find('.drill-setup')
        ? '<p>Open <b>What to practise</b> to pick sections or individual phrases. For a first round, try just one topic.</p>'
        : '<p>The quiz tracks your round here. Finish the round to see your score and set up another one.</p>'; },
    },
    {
      title: 'Pick a challenge', target: () => quizTarget(find('.drill-setup .primary:disabled') ? '.drill-pick summary' : '#drill-kind')(),
      get text() {
        if (!find('#drill-kind')) return '<p>After this round, change the question type to practise the same phrases another way.</p>';
        if (find('.drill-setup .primary:disabled')) return '<p>Include a phrase under <b>What to practise</b> to enable a round.</p>';
        return availableTypes() === 1
          ? '<p>Only one question type fits these settings. Keep it, or select more phrases to try another type.</p>'
          : '<p>Choose a question type. Try Matching to pair phrases or Fill in the blank to recall a missing word.</p>';
      },
      done: { when: () => !!find('.drill-setup .primary:enabled, .drill-head, .drill-summary') },
      reaction: 'The round can use these settings.',
    },
    {
      title: 'Play a round', target: quizTarget('.drill-setup .primary'),
      get text() { return find('.drill-setup')
        ? '<p>Choose the number of questions and press <b>Start</b>. Keep the seed to repeat the same draw with the same settings.</p>'
        : '<p>Choose <b>Done</b> to give the questions more room. You’ll see your score at the end of the round.</p>'; },
      done: { on: 'click', at: '.drill-setup .primary', when: () => !!find('.drill-head') },
      reaction: 'The round has started.',
    },
  ],
  signal: [
    {
      title: 'Write in Morse', target: '#signal-text', reveal: ['#signal-code'],
      text: '<p>Type <b>HI</b>. Watch the letters turn into dots and dashes below the box.</p>',
      done: { when: () => find('#signal-code')?.textContent.trim() === '.... ..' },
      reaction: 'H is four dots and I is two.',
    },
    {
      title: 'Read a reply', target: '#signal-received', reveal: ['#signal-decoded'],
      text: '<p>Enter <code>.... ..</code> to decode HI. Separate letters with spaces and words with a slash.</p>',
      done: { when: () => find('#signal-decoded')?.textContent.trim().toUpperCase() === 'HI' },
      reaction: 'The space separates H from I.',
    },
    {
      title: 'Check the speed', target: '#signal-speed',
      text: '<p>Speed sets the pace of the flashes. <b>Signal</b> flashes the screen. You can read and decode Morse without starting it.</p>',
    },
  ],
  signs: [
    {
      title: 'Visit the café', target: '.sign-tabs [href="#converse"]',
      text: '<p>In <b>Converse</b> you can look up one-handed ASL signs you might use when ordering a drink. Open it if you’re on a different tab.</p>',
      done: { watch: '#sign-converse', when: () => !!find('#sign-converse:not([hidden])') },
      reaction: 'The café board is open.',
    },
    {
      title: 'Watch a sign', target: () => find('#sign-converse')?.hidden ? find('.sign-tabs [href="#converse"]') : find('.sign-tile'),
      text: '<p>In <b>Converse</b>, choose Coffee or any sign. Watch the hand shape and movement, then close the animation.</p>',
      done: { on: 'click', at: '.sign-tile' }, reaction: 'Select the same sign again whenever you want another look.',
    },
    {
      title: 'Test yourself', target: '.sign-tabs [href="#quiz"]',
      text: '<p>Open <b>Quiz</b>. You can recognize a sign you see or try making it yourself before checking the motion.</p>',
      done: { watch: '#sign-quiz', when: () => !!find('#sign-quiz:not([hidden])') }, reaction: 'Choose the direction under Practice.',
    },
    {
      title: 'Take the signs with you', target: '.sign-tabs [href="#cards"]',
      text: '<p><b>Cheat sheets</b> has printable cards. Read each row from left to right to follow the gesture.</p>',
    },
  ],
};

// Each page builds its controls after loading the selected language pair.
const key = page ?? 'gallery';
/** @type {Record<string, string>} */
const ready = {
  gallery: '#want .want-btn', card: '#format .segment', sheet: '#controls .segment',
  conversation: '.board-cell', quiz: '#drill-kind', signal: '#signal-text', signs: '.sign-tile',
};
const observer = new MutationObserver(startWhenReady);
function startWhenReady() {
  if (!find(ready[key])) return;
  observer.disconnect();
  tutorial({ app, page, steps: tours[key], guided: true });
}
observer.observe(document.body, { childList: true, subtree: true });
startWhenReady();
