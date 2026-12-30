import './core/model.js';
import './core/optimization.js';

(function (scope) {
  'use strict';
  let running = false,
    cancelled = false;
  const send = (message) => scope.postMessage(message);
  scope.onmessage = async (event) => {
    const message = event.data || {};
    if (message.type === 'cancel') {
      cancelled = true;
      return;
    }
    if (message.type !== 'run' || running) return;
    running = true;
    try {
      const result = await scope.OptimizerJob.execute(
        message.request,
        (progress) => send({ type: 'progress', progress }),
        () => cancelled,
      );
      send({ type: 'result', result });
    } catch (error) {
      send({ type: 'error', error: { name: error?.name || 'Error', message: error?.message || String(error) } });
    }
  };
  send({ type: 'ready' });
})(globalThis);
