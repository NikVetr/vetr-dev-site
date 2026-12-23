/** @typedef {import('../../shared/tutorial/tutorial.js').TutorialDone} TutorialDone */

/** A preset or seed click can launch a worker. @param {string} figure @returns {TutorialDone} */
export function redraw(figure) {
  return { on: 'click', watch: figure, when: () => !!document.querySelector(`${figure}:not([data-stale])`) };
}

// The number beside a slider holds its value in natural units, even for a log slider.
// For Monte Carlo panels, wait for the page to replace the stale result as well.
/** @param {string} id @param {(value: number) => boolean} goal @param {string} [figure]
 * @returns {TutorialDone} */
export function setPair(id, goal, figure) {
  return {
    on: 'input', at: `#${id}-range, #${id}-number`, watch: figure,
    when() {
      const field = /** @type {HTMLInputElement} */ (document.getElementById(`${id}-number`));
      return !field.matches('[aria-invalid="true"]') && goal(field.valueAsNumber)
        && (!figure || !!document.querySelector(`${figure}:not([data-stale])`));
    },
  };
}
