// Browser-test helper: holds a page's worker replies until the test releases them, so a
// test can edit the page while a run is in flight and then let the run finish, in that
// order every time. Call hold() and release() while the workers are idle; a worker
// created while holding starts held.
const CHANNEL = 'test-worker-gate';

/** @param {boolean} holding */
const prelude = (holding) => `{
  const deliver = self.postMessage.bind(self);
  const held = [];
  let holding = ${holding};
  const gate = new BroadcastChannel('${CHANNEL}');
  gate.onmessage = ({ data }) => {
    holding = data === 'hold';
    if (!holding) for (const args of held.splice(0)) deliver(...args);
    gate.postMessage('ack');
  };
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
  /** Tells every live worker, and resolves with how many acknowledged. @param {'hold' | 'release'} command */
  const tell = (command) => page.evaluate((/** @type {string[]} */ [name, message]) => new Promise((resolve) => {
    const channel = new BroadcastChannel(name);
    let acks = 0;
    channel.onmessage = () => { acks++; };
    channel.postMessage(message);
    setTimeout(() => { channel.close(); resolve(acks); }, 250);
  }), [CHANNEL, command]);
  return {
    hold() { holding = true; return tell('hold'); },
    release() { holding = false; return tell('release'); },
  };
}
