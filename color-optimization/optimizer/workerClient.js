export function optimizePaletteInWorker(palette, config, { onProgress, onVerbose, signal } = {}) {
  return new Promise((resolve, reject) => {
    let completed = { value: Infinity, par: null, newHex: [], newRaw: [], evaluations: 0 };
    let worker;
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      signal?.removeEventListener("abort", stop);
      if (error) reject(error);
      else resolve(result);
    };
    const stop = () => finish(null, { ...completed, cancelled: true,
      meta: { ...(completed.meta || {}), reason: "cancelled" } });
    if (signal?.aborted) { stop(); return; }
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      signal?.addEventListener("abort", stop, { once: true });
      worker.onerror = (event) => {
        event.preventDefault();
        finish(new Error(event.message || "The optimization worker failed to load."));
      };
      worker.onmessageerror = () => finish(new Error("Unable to read the optimization worker's result."));
      worker.onmessage = ({ data }) => {
        if (settled) return;
        try {
          if (data.type === "error") { finish(new Error(data.message)); return; }
          if (data.type !== "progress" && data.type !== "result") throw new Error("Invalid optimizer worker message.");
          if (data.type === "progress") completed = data.progress.checkpoint;
          for (const event of data.events) {
            if (settled) return;
            onVerbose?.(event);
          }
          if (settled) return;
          if (data.type === "progress") onProgress?.(data.progress);
          else finish(null, data.best);
        } catch (error) { finish(error); }
      };
      worker.postMessage({ palette, config });
    } catch (error) { finish(error); }
  });
}
