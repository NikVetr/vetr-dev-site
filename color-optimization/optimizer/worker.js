import { optimizePalette } from "./optimizePalette.js";

self.onmessage = async ({ data: { palette, config } }) => {
  let events = [];
  try {
    const best = await optimizePalette(palette, config, {
      // The UI can terminate this worker immediately; it need not wait for timers.
      yieldBudgetMs: Infinity,
      onVerbose: (event) => events.push(event),
      onProgress: (progress) => {
        // Deliver a completed restart atomically with its ranking and trajectory data.
        self.postMessage({ type: "progress", progress, events });
        events = [];
      },
    });
    self.postMessage({ type: "result", best, events });
  } catch (error) {
    self.postMessage({ type: "error", message: error.message || String(error) });
  }
};
