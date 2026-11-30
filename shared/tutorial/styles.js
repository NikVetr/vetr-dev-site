// The tutorial stylesheets, linked on first use so that a page whose visitor never sees a tutorial loads none of it.
const SHEETS = [new URL('../tour-guide/tour-guide.css', import.meta.url), new URL('tutorial.css', import.meta.url)];
/** @type {Promise<unknown> | null} */
let loaded = null;

/** Links the sheets once; resolves when they apply. */
export function stylesheets() {
  loaded ??= Promise.all(SHEETS.map((url) => {
    const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find((l) => /** @type {HTMLLinkElement} */ (l).href === url.href);
    if (existing) return Promise.resolve();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url.href;
    const ready = new Promise((resolve, reject) => {
      link.onload = resolve;
      link.onerror = () => reject(new Error(`The tutorial's stylesheet could not load (${url.pathname})`));
    });
    document.head.append(link);
    return ready;
  }));
  return loaded;
}
