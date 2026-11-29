export function createHistoryManager({ capture, apply, onUpdate, limit = 60 } = {}) {
  let past = [];
  let future = [];
  let isApplying = false;
  let debounceTimer = null;

  const snapshotKey = (snapshot) => JSON.stringify(snapshot);

  const pushSnapshot = (snapshot, { force = false } = {}) => {
    if (!snapshot) return;
    const key = snapshotKey(snapshot);
    const last = past[past.length - 1];
    if (!force && last && last._key === key) return;
    snapshot._key = key;
    past.push(snapshot);
    if (past.length > limit) past.shift();
    future = [];
    onUpdate?.();
  };

  const record = (options = {}) => {
    if (isApplying) return;
    if (options.debounce) {
      schedule(options.debounceDelay);
      return;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    pushSnapshot(capture());
  };

  const schedule = (delay = 350) => {
    if (isApplying) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      pushSnapshot(capture());
    }, delay);
    onUpdate?.();
  };

  // Record an edit still waiting for its debounce, so Undo steps back from it and Redo can return to it.
  const flush = () => {
    if (!debounceTimer) return;
    clearTimeout(debounceTimer);
    debounceTimer = null;
    pushSnapshot(capture());
  };

  const undo = () => {
    if (isApplying) return false;
    flush();
    if (past.length <= 1) return false;
    const current = past.pop();
    future.push(current);
    const prev = past[past.length - 1];
    isApplying = true;
    apply(prev);
    isApplying = false;
    onUpdate?.();
    return true;
  };

  const redo = () => {
    if (isApplying) return false;
    flush();
    if (!future.length) return false;
    const next = future.pop();
    past.push(next);
    isApplying = true;
    apply(next);
    isApplying = false;
    onUpdate?.();
    return true;
  };

  const reset = () => {
    past = [];
    future = [];
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    onUpdate?.();
  };

  return {
    record,
    schedule,
    undo,
    redo,
    reset,
    canUndo: () => past.length > 1 || debounceTimer !== null,
    canRedo: () => future.length > 0,
    isApplying: () => isApplying,
    push: (snapshot) => pushSnapshot(snapshot, { force: true }),
  };
}
