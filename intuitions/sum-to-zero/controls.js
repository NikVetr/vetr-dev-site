import { bindPair, draggable } from '../lib/page.js';
import { escapeXml } from '../lib/plot.js';
import { models } from './compute.js';

/** @typedef {ReturnType<import('./compute.js').resolveParams>} Params */

/**
 * Repaint charts and captions on each movement, but announce only a settled
 * result. Keep each comparison case and the enlarged chart in its own dialog.
 * @param {HTMLElement} result
 */
export function captionAnnouncer(result) {
  const status = document.createElement('div');
  status.className = 'visually-hidden';
  status.setAttribute('role', 'status');
  result.after(status);
  let pending = 0;
  return (silent = false) => {
    clearTimeout(pending);
    if (silent) return;
    pending = window.setTimeout(() => {
      if (!result.getClientRects().length || document.querySelector('[data-moving]')) return;
      const text = result.innerText;
      if (status.textContent !== text) status.textContent = text;
    }, 350);
  };
}

/**
 * Each view has its own fields. All edits go through the same validated controls,
 * including when the user moves a plotted point or picks a row.
 * @param {HTMLElement} box @param {HTMLElement} issues @param {Params} params
 * @param {(key:string,value:number|string)=>void} change
 */
export function controls(box, issues, params, change) {
  box.replaceChildren();
  box.oninput = () => {
    const invalid = /** @type {HTMLInputElement} */ (box.querySelector('[aria-invalid=true]'));
    issues.hidden = !invalid;
    if (invalid) issues.textContent = `${invalid.labels[0].textContent} needs ${invalid.step === '1' ? 'a whole number' : 'a value'} from ${invalid.min} to ${invalid.max}. The figure uses the last valid value.`;
  };
  issues.hidden = true;
  for (const [key, spec] of Object.entries(models[params.lesson].controls)) {
    const field = document.createElement('div');
    field.className = 'control';
    const label = escapeXml(spec.label);
    field.dataset.key = key;
    const id = (box.id === 'controls' ? 'param' : box.id) + '-' + key;
    if ('options' in spec) {
      const options = Object.entries(spec.options);
      if (options.length === 2 && options.every(([, name]) => name.length <= 15)) {
        field.innerHTML = `<fieldset><legend>${label}</legend><div class="toggle">${options.map(([value, name]) =>
          `<label><input type="radio" name="${id}" value="${escapeXml(value)}" ${value === params[key] ? 'checked' : ''}>${escapeXml(name)}</label>`).join('')}</div></fieldset>`;
      } else {
        field.innerHTML = `<label for="${id}">${label}</label><select id="${id}">${options.map(([value, name]) =>
          `<option value="${escapeXml(value)}" ${value === params[key] ? 'selected' : ''}>${escapeXml(name)}</option>`).join('')}</select>`;
      }
      field.addEventListener('change', e => change(key, /** @type {HTMLInputElement} */ (e.target).value));
    } else {
      const limits = `min="${spec.min}" max="${spec.max}" value="${params[key]}"`;
      field.innerHTML = `<div class="control-head"><label for="${id}-number">${label}</label>
        <input type="number" id="${id}-number" ${limits} step="${spec.step === 1 ? 1 : 'any'}"></div>
        <input type="range" id="${id}-range" aria-label="${label}, slider" ${limits} step="${spec.step}">`;
      bindPair({ range: field.querySelector('input[type=range]'), number: field.querySelector('input[type=number]'),
        integer: spec.step === 1, decimals: 10, onInput: value => change(key, value) });
    }
    if (spec.hint) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = spec.hint;
      field.append(hint);
    }
    box.append(field);
  }
}

/** @param {HTMLElement} fields @param {string} key @param {string|number} value */
export function setField(fields, key, value) {
  const field = fields.querySelector(`[data-key="${key}"]`);
  const number = /** @type {HTMLInputElement} */ (field.querySelector('input[type=number]'));
  if (number) {
    number.value = String(value);
    number.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    const select = field.querySelector('select');
    if (select) {
      select.value = String(value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      const radio = /** @type {HTMLInputElement} */ (field.querySelector(`input[value="${CSS.escape(String(value))}"]`));
      radio.click();
    }
  }
}

/**
 * SVGs are rebuilt when values change. Capture on the persistent container and
 * keep the original axis, so a rescaling density cannot pull the pointer away.
 * @param {HTMLElement} plot @param {HTMLElement} fields
 */
export function bindFigure(plot, fields) {
  // Some touch browsers start panning after a few pixels when the hit target
  // is inside an SVG. Reserve only handles, leaving the rest of the plot scrollable.
  plot.addEventListener('touchstart', event => {
    if (event.cancelable && event.touches.length === 1 && event.target instanceof Element &&
        event.target.closest('[data-drag]')) event.preventDefault();
  }, { passive: false });
  plot.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const mark = event.target.closest('[data-pick]');
    if (!mark) return;
    const key = mark.getAttribute('data-pick');
    setField(fields, key, mark.getAttribute('data-value'));
    // A pick completes a numeric edit immediately, even in the enlarged view.
    fields.querySelector(`[data-key="${key}"] input[type=range]`)?.dispatchEvent(new Event('change', { bubbles: true }));
  });
  /** @type {(x:number, y:number)=>number} */
  let valueAt;
  /** @type {HTMLInputElement} */
  let slider;
  draggable(plot, {
    onStart(target, x, y) {
      const handle = /** @type {SVGGElement} */ (target.closest('[data-drag]'));
      if (!handle) return null;
      const { drag, axis, min, max, scale } = handle.dataset;
      const svg = handle.ownerSVGElement;
      const inverse = svg.getScreenCTM().inverse();
      slider = fields.querySelector(`[data-key="${drag}"] input[type=range]`);
      const lo = Number(slider.min), hi = Number(slider.max), step = Number(slider.step);
      const log = scale === 'log';
      const start = log ? Math.log(lo) : lo, end = log ? Math.log(hi) : hi;
      const origin = log ? Math.log(Number(slider.value)) : Number(slider.value);
      valueAt = (px, py) => {
        const delta = new DOMPoint(px - x, py - y, 0, 0).matrixTransform(inverse);
        const offset = (axis === 'x' ? delta.x : delta.y) / (Number(max) - Number(min));
        const v = origin + offset * (end - start);
        const snapped = lo + Math.round(((log ? Math.exp(v) : v) - lo) / step) * step;
        return Math.max(lo, Math.min(hi, Number(snapped.toFixed(10))));
      };
      plot.dataset.moving = drag;
      return drag;
    },
    onMove(key, x, y) {
      const value = valueAt(x, y);
      if (value !== Number(slider.value)) setField(fields, key, value);
    },
    onEnd() {
      delete plot.dataset.moving;
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    },
  });
}
