// The slider covers a practical working range. The number field also accepts
// exact values outside that range, subject to the core's request validation.
import { DEFAULT_STYLE } from './core/request.js';

/** @typedef {[string, string, number, number, number, number?]} Slider */
// Fields with an automatic default carry a starting value for manual mode.
const groups = /** @type {[string, Slider[]][]} */ ([
  ['Line proportions', [
    ['degree_name_overlap', 'Horizontal name overlap', 0, 1, 0.01],
    ['prop_dist', 'Gap around decoration', 0, 0.9, 0.01],
    ['ratio_mean_b1b2_w', 'Top line / decoration width', 1, 10, 0.01],
    ['ratio_sd_b1b2_w', 'Width tolerance', 0.005, 10, 0.005],
    ['ratio_mean_b1b2_h', 'Top line / decoration height', 1, 10, 0.01],
    ['ratio_sd_b1b2_h', 'Height tolerance', 0.005, 10, 0.005],
    ['ratio_mean_b2b3_w', 'Decoration / lower line width', 0.01, 5, 0.01],
    ['ratio_sd_b2b3_w', 'Decoration width tolerance', 0.005, 10, 0.005],
    ['ratio_mean_b1_b2b3_w', 'Top line / entire lower row width', 0.1, 2, 0.005],
    ['ratio_sd_b1_b2b3_w', 'Row width tolerance', 0.005, 2, 0.005],
  ]],
  ['Helix twists', [
    ['mean_ntwists', 'Preferred twist count', 0.1, 8, 0.05],
    ['sd_ntwists', 'Twist count tolerance', 0.01, 4, 0.01],
    ['mean_iar2f', 'Width / height of one twist', 0.01, 6, 0.01, 0.5],
    ['sd_iar2f', 'Whole-twist tolerance', 0.01, 2, 0.01],
    ['iar2f_weight', 'Whole-twist penalty weight', 0, 10, 0.05],
  ]],
  ['Starting point and fit', [
    ['start_w1', 'Initial top-line width', 0.01, 1, 0.01],
    ['start_w2', 'Initial decoration width', 0.01, 1, 0.01],
    ['start_h2', 'Initial decoration height', 0.01, 1, 0.01, 0.6],
    ['big_penalty', 'Boundary penalty weight', 0, 6, 0.01], // log10
  ]],
]);

/** @param {HTMLElement} host @param {(key:string,value:number|boolean|null)=>void} commit */
export function optimizerControls(host, commit) {
  /** @type {((values: Record<string,any>)=>void)[]} */
  const sync = [];
  for (const [heading, sliders] of groups) {
    const group = document.createElement('fieldset');
    group.append(Object.assign(document.createElement('legend'), { textContent: heading }));
    for (const [key, title, min, max, step, manualStart] of sliders) {
      const logarithmic = key === 'big_penalty';
      const row = Object.assign(document.createElement('div'), { className: 'fitter-row' });
      const range = Object.assign(document.createElement('input'), { type: 'range', id: 'range-' + key, min: String(min), max: String(max), step: String(step) });
      const label = Object.assign(document.createElement('label'), { htmlFor: range.id, textContent: title, title: key });
      const number = Object.assign(document.createElement('input'), { type: 'number', step: 'any', id: 'value-' + key });
      number.setAttribute('aria-label', title + ', exact value');
      row.append(label);
      const automatic = Object.assign(document.createElement('input'), { type: 'checkbox' });
      if (manualStart !== undefined) {
        const autoLabel = Object.assign(document.createElement('label'), { className: 'fitter-auto' });
        automatic.setAttribute('aria-label', 'Automatic ' + title.toLowerCase());
        autoLabel.append(automatic, 'Auto');
        row.append(autoLabel);
        automatic.addEventListener('change', () => commit(key, automatic.checked ? null : manualStart));
      }
      row.append(range, number);
      group.append(row);
      const rangeValue = () => logarithmic ? Number((10 ** range.valueAsNumber).toPrecision(4)) : range.valueAsNumber;
      range.addEventListener('input', () => {
        number.value = String(rangeValue());
        range.setAttribute('aria-valuetext', number.value);
      });
      range.addEventListener('change', () => commit(key, rangeValue()));
      number.addEventListener('change', () => commit(key, number.valueAsNumber));
      sync.push(values => {
        const value = values[key];
        const auto = value === null && manualStart !== undefined;
        const shown = value ?? manualStart;
        automatic.checked = auto;
        range.disabled = number.disabled = auto;
        number.value = auto ? '' : String(shown);
        number.placeholder = auto ? 'Auto' : '';
        range.value = String(logarithmic ? Math.log10(shown) : shown);
        range.setAttribute('aria-valuetext', auto ? 'Automatic' : String(shown));
      });
    }
    host.append(group);
  }
  const stages = Object.assign(document.createElement('input'), { type: 'checkbox', id: 'two-stage-fit' });
  const label = Object.assign(document.createElement('label'), { className: 'fitter-auto' });
  label.append(stages, 'Search multiple starts before whole-twist refinement');
  host.append(label);
  stages.addEventListener('change', () => commit('two_stage_iar2f', stages.checked));
  return (/** @type {Record<string,any>} */ style) => {
    const values = { ...DEFAULT_STYLE, ...style, ...DEFAULT_STYLE.optimizer, ...style.optimizer };
    for (const update of sync) update(values);
    stages.checked = values.two_stage_iar2f;
  };
}
