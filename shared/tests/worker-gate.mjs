// Browser-test helper: holds a page's worker replies until the test releases them, so a
// test can edit the page while a run is in flight and then let the run finish, in that
// order every time. Call gateWorker() before the page loads, and hold() while no run is
// in flight. A worker created while holding starts held; a worker still loading when
// the gate changes asks the page for its state once it starts.
const CHANNEL = 'test-worker-gate';

/** @param {boolean} holding */
const prelude = (holding) => `{
  const deliver = self.postMessage.bind(self);
  const held = [];
  let holding = ${holding};
  const gate = new BroadcastChannel('${CHANNEL}');
  gate.onmessage = ({ data }) => {
    if (data !== 'hold' && data !== 'release') return;
    holding = data === 'hold';
    if (!holding) for (const args of held.splice(0)) deliver(...args);
    gate.postMessage('ack');
  };
  gate.postMessage('state?');
  self.postMessage = (...args) => { if (holding) held.push(args); else deliver(...args); };
}`;

/**
 * @param {any} page a Playwright page
 * @param {string} pattern the worker script's URL glob
 */
export async function gateWorker(page, pattern) {
  let holding = false;
  await page.route(pattern, async (/** @type {any} */ route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `${prelude(holding)}\n${await response.text()}` });
  });
  // The page keeps the gate's state and tells a worker that asks for it.
  await page.addInitScript((/** @type {string} */ name) => {
    const channel = new BroadcastChannel(name);
    let state = 'release';
    channel.onmessage = ({ data }) => { if (data === 'state?') channel.postMessage(state); };
    /** @type {any} */ (window).__workerGate = (/** @type {string} */ command) => { state = command; channel.postMessage(command); };
  }, CHANNEL);
  /** Tells every live worker, and resolves with how many acknowledged. @param {'hold' | 'release'} command */
  const tell = (command) => page.evaluate((/** @type {string[]} */ [name, message]) => new Promise((resolve) => {
    const acks = new BroadcastChannel(name);
    let count = 0;
    acks.onmessage = ({ data }) => { if (data === 'ack') count++; };
    /** @type {any} */ (window).__workerGate(message);
    setTimeout(() => { acks.close(); resolve(count); }, 250);
  }), [CHANNEL, command]);
  return {
    hold() { holding = true; return tell('hold'); },
    release() { holding = false; return tell('release'); },
  };
}
