import { checkChoice, checkInteger, checkNumber, invalidRequest, isObject, rejectUnknown } from '../lib/params.js';
import { models as one } from './one.js';
import { models as theory } from './theory.js';
import { models as computing } from './computing.js';
import { models as evidence } from './evidence.js';

export const ENTRY = 'sum-to-zero';
/** @type {Record<string, import('./lesson.js').Model>} */
export const models = { ...one, ...theory, ...computing, ...evidence };

/** @param {unknown} params */
export function resolveParams(params = {}) {
  if (!isObject(params)) throw invalidRequest([{ code: 'wrong_type', path: 'params', message: 'must be a JSON object' }]);
  /** @type {import('../lib/params.js').Issue[]} */
  const issues = [];
  const lesson = checkChoice(Object.hasOwn(params, 'lesson') ? params.lesson : 'sweep',
    'params.lesson', Object.keys(models), 'sweep', issues);
  if (issues.length) throw invalidRequest(issues);
  const { controls } = models[lesson];
  rejectUnknown(params, ['lesson', ...Object.keys(controls)], 'params', issues);
  /** @type {Record<string, string | number> & {lesson: string}} */
  const resolved = { lesson };
  for (const [key, spec] of Object.entries(controls)) {
    const input = Object.hasOwn(params, key) ? params[key] : spec.value;
    const path = 'params.' + key;
    resolved[key] = 'options' in spec
      ? checkChoice(input, path, Object.keys(spec.options), spec.value, issues)
      : (spec.step === 1 ? checkInteger : checkNumber)(input, path, spec.min, spec.max, spec.value, issues);
  }
  if (issues.length) throw invalidRequest(issues);
  return resolved;
}

export const DEFAULTS = Object.freeze(resolveParams());

/** @param {unknown} input */
export function compute(input) {
  const { lesson, ...params } = resolveParams(input);
  return models[lesson].run(params);
}
