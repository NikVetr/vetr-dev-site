// Runs the page's analyses off its main thread: the same submit() as the CLI and
// window.ForecastCalibration, so the same request gives the same result. The page sends
// only requests it has already validated.
import { submit } from './core/index.js';

self.onmessage = ({ data: request }) => self.postMessage(submit(request));
