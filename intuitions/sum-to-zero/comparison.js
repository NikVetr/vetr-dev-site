import { compute, resolveParams } from './compute.js';
import { bindFigure, captionAnnouncer, controls } from './controls.js';

/** @typedef {ReturnType<typeof resolveParams>} Params */
/** @typedef {import('./lesson.js').Lesson} Lesson */

/** @param {Lesson} lesson */
export function examples(lesson) {
  return lesson.scenes.map(scene => ({
    ...scene, params: resolveParams({ lesson: lesson.id, ...scene.params }),
  }));
}

/** @param {ReturnType<typeof examples>} scenes @param {Params} params */
export function matchScene(scenes, params) {
  return scenes.findIndex(s => Object.keys(params).every(key => params[key] === s.params[key]));
}

/**
 * Keep the two cases independent of the lesson's history. Only the case the
 * reader takes back to the lesson becomes an edit.
 * @param {Lesson} lesson @param {Params} current
 * @param {(params: Params) => void} use @param {(html:string)=>string} typeset
 */
export function compare(lesson, current, use, typeset) {
  const dialog = /** @type {HTMLDialogElement} */ (document.getElementById('comparison'));
  const cases = document.getElementById('cases');
  const switches = document.querySelectorAll('#switch-case button');
  // On narrow screens swap the two plots in place. Keep both sets of controls
  // mounted so edits are preserved while switching sides or rotating the phone.
  function showSide(index = 0) {
    switches.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    dialog.scrollTop = 0;
  }
  switches.forEach((button, i) => {
    if (button instanceof HTMLButtonElement) button.onclick = () => showSide(i);
  });
  const scenes = examples(lesson);
  let start = matchScene(scenes, current);
  if (start < 0) {
    start = scenes.length;
    scenes.push({ label: 'Your settings', params: current, note: '' });
  }
  document.getElementById('comparison-title').textContent = lesson.title;
  cases.replaceChildren();
  for (const [i, initial] of [0, start || 1].entries()) {
    const letter = i ? 'B' : 'A';
    const side = document.createElement('section');
    side.setAttribute('aria-label', 'Case ' + letter);
    side.innerHTML = `
      <label class="case-name">${letter}<select aria-label="Example ${letter}"></select></label>
      <div class="case-chart"></div>
      <div class="case-result"></div>
      <details><summary>Adjust settings</summary><div class="case-inputs" id="case-${letter}"></div></details>
      <p class="case-issue" role="alert" hidden></p>
      <button class="apply">Use ${letter} in lesson</button>`;
    cases.append(side);
    const select = side.querySelector('select');
    const plot = /** @type {HTMLElement} */ (side.querySelector('.case-chart'));
    const fields = /** @type {HTMLElement} */ (side.querySelector('.case-inputs'));
    const issues = /** @type {HTMLElement} */ (side.querySelector('.case-issue'));
    const apply = side.querySelector('button');
    const result = /** @type {HTMLElement} */ (side.querySelector('.case-result'));
    const announce = captionAnnouncer(result);
    fields.addEventListener('change', () => announce());
    for (const [index, scene] of scenes.entries()) select.add(new Option(scene.label, String(index)));
    const custom = new Option('Adjusted', '-1');
    custom.disabled = true;
    select.add(custom);
    let params = scenes[initial].params;
    function draw() {
      const data = compute(params);
      const selected = matchScene(scenes, params);
      select.value = String(selected);
      custom.hidden = selected !== -1;
      plot.innerHTML = lesson.figure(params, data);
      result.innerHTML = typeset(lesson.caption(params, data, true));
      if (scenes[selected]?.note) {
        const note = document.createElement('strong');
        note.className = 'observation';
        note.textContent = scenes[selected].note;
        result.prepend(note);
      }
      announce(!dialog.open);
    }
    function setup() {
      controls(fields, issues, params, (key, value) => {
        params = resolveParams({ ...params, [key]: value });
        draw();
      });
      apply.disabled = false;
      draw();
    }
    fields.addEventListener('input', () => { apply.disabled = !!fields.querySelector('[aria-invalid=true]'); });
    bindFigure(plot, fields);
    select.onchange = () => { params = scenes[Number(select.value)].params; setup(); };
    apply.onclick = () => { dialog.close(); use(params); };
    setup();
  }
  dialog.onclose = () => cases.replaceChildren();
  dialog.showModal();
  showSide();
}
