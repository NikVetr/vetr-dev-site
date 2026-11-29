// Stale-run guards for asynchronous work: a render in a worker, a file read, a fetch, an
// animation loop. Each run takes a token when it starts; a newer start or a cancel()
// supersedes it, so a run checks `token.current` after every await before it writes
// anything. Edits to the inputs are recorded with touch(), so a run that finishes can
// tell which inputs changed while it worked (`token.changed()`), and leave its result
// marked out of date rather than claim to match them.

/** @typedef {{ readonly current: boolean, changed: () => string[] }} RunToken */

export function createRunGuard() {
  let generation = 0;
  let edits = 0;
  /** The number of the last edit to each input part. @type {Map<string, number>} */
  const lastEdit = new Map();
  return {
    /** Starts a run, superseding every earlier one. @returns {RunToken} */
    start() {
      const id = ++generation;
      const from = edits;
      return {
        /** No newer start() or cancel() since this run started. */
        get current() { return id === generation; },
        /** The input parts touched since this run started, oldest edit first; empty when its result matches the inputs. */
        changed: () => [...lastEdit].filter(([, at]) => at > from).sort((a, b) => a[1] - b[1]).map(([part]) => part),
      };
    },
    /** Supersedes every run started so far, without starting another. */
    cancel() { generation++; },
    /** Records an edit to an input, named by the part it belongs to. @param {string} [part] */
    touch(part = 'input') { lastEdit.set(part, ++edits); },
  };
}
