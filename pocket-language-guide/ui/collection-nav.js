// The path at the top left of each app's header, and direct links to in-page explanations.

// **The path.** Each header starts with <nav class="site-path" aria-label="Breadcrumb">;
// this fills it with vetr.dev / group / app / page from ./site-map.js, found by the page's
// address or declared with data-app (and data-page). The page's own title, right after the
// path, is its last segment: the path draws the segments before it and a closing slash,
// and names the current page to assistive technology only. data-native="none" draws the
// current page too, for a header with no title of its own; data-native="app" stops before
// the app, for a header whose brand is the app. On phones, the segments between vetr.dev
// and the page fold into a button that lists them; data-fold="wide" folds them up to 1200 px
// for a dense header. A nav marked hidden is shown only where the map places its address,
// for pages that also run as standalone copies.
// Wrapped so that nothing here becomes a global beside the page's own scripts.
(() => {
  /** @param {string} tag @param {Record<string, string>} [attributes] @param {(Node | string)[]} [children] */
  function make(tag, attributes = {}, children = []) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  }
  const separator = () => make('span', { class: 'site-path-sep', 'aria-hidden': 'true' }, ['/']);

  /** @param {HTMLElement} nav */
  async function mountSitePath(nav) {
    // A page opened from disk (Sankey's command line renders one) has no site to lead to.
    if (location.protocol === 'file:') return;
    const { sitePath } = await import('./site-map.js');
    const trail = sitePath({ pathname: location.pathname, app: nav.dataset.app, page: nav.dataset.page });
    if (!trail) {
      if (nav.hidden) return;
      throw new Error(`${location.pathname} is not in shared/site-map.js; add it or declare data-app`);
    }
    const native = nav.dataset.native ?? 'title';
    if (!['title', 'app', 'none'].includes(native)) throw new Error(`Unknown data-native="${native}"`);
    const drawn = native === 'none' ? trail.length : native === 'app' ? 2 : trail.length - 1;
    const last = trail.length - 1;
    // A middle of three letters or so ("Art") is narrower than the button that would fold it.
    const middle = trail.slice(1, native === 'none' ? last : drawn);
    const folded = middle.map((segment) => segment.name).join('').length > 4 ? middle : [];

    const list = make('ol');
    trail.forEach((segment, index) => {
      // Segments the header shows natively are named here for assistive technology, not linked twice.
      const label = index === last ? make('span', { 'aria-current': 'page' }, [segment.name])
        : index >= drawn ? make('span', {}, [segment.name]) : make('a', { href: segment.href }, [segment.name]);
      const item = make('li', {}, index ? [separator(), label] : [label]);
      if (index >= drawn) item.className = 'site-path-native';
      else if (folded.includes(segment)) item.className = 'site-path-fold';
      list.append(item);
    });

    if (folded.length) {
      const menu = make('div', { class: 'site-path-menu', id: 'site-path-menu', popover: '' },
        [make('ol', {}, folded.map((segment) => make('li', {}, [make('a', { href: segment.href }, [segment.name])])))]);
      const button = make('button', {
        type: 'button', class: 'site-path-more', popovertarget: menu.id, 'aria-controls': menu.id,
        'aria-expanded': 'false', 'aria-label': 'Show the full path', title: 'Show the full path',
      }, [make('span', { class: 'site-path-more-face', 'aria-hidden': 'true' }, [
        make('span', { class: 'site-path-more-closed' }, ['…']), make('span', { class: 'site-path-more-open' }, ['×'])])]);
      list.children[0].after(make('li', { class: 'site-path-toggle' }, [separator(), button]));
      // Follows the button while open; when the window widens past the fold, the button and its list go.
      const place = () => {
        if (!button.offsetParent) { menu.hidePopover(); return; }
        const box = button.getBoundingClientRect();
        menu.style.top = `${box.bottom + 4}px`;
        menu.style.left = `${Math.max(8, Math.min(box.left, innerWidth - menu.offsetWidth - 8))}px`;
      };
      menu.addEventListener('toggle', (event) => {
        const open = /** @type {ToggleEvent} */ (event).newState === 'open';
        button.setAttribute('aria-expanded', String(open));
        if (open) {
          place();
          addEventListener('resize', place);
          addEventListener('scroll', place, { passive: true });
        } else {
          removeEventListener('resize', place);
          removeEventListener('scroll', place);
        }
      });
      nav.replaceChildren(list, menu);
    } else nav.replaceChildren(list);
    if (drawn <= last) nav.append(make('span', { class: 'site-path-sep site-path-end', 'aria-hidden': 'true' }, ['/']));
    nav.hidden = false;
  }

  const nav = document.querySelector('nav.site-path');
  if (nav instanceof HTMLElement) mountSitePath(nav);

  // **Explanations.** Direct links open their destination without adding header controls.
  /** @param {HTMLDetailsElement} target */
  function revealToolHelp(target) {
    if (target instanceof HTMLDetailsElement) target.open = true;
    const focus = target instanceof HTMLDetailsElement ? target.querySelector('summary') : target;
    if (focus instanceof HTMLElement) {
      if (!focus.hasAttribute('tabindex') && focus.tagName !== 'SUMMARY') focus.tabIndex = -1;
      focus.focus({ preventScroll: true });
    }
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  // A subpage's Help link lands on a closed <details>; open it on arrival too.
  function revealLinkedHelp() {
    const target = document.getElementById(location.hash.slice(1));
    if (target instanceof HTMLDetailsElement) revealToolHelp(target);
  }
  addEventListener('hashchange', revealLinkedHelp);
  revealLinkedHelp();
  // Native fragment navigation can reset focus after deferred scripts have run.
  addEventListener('load', () => requestAnimationFrame(revealLinkedHelp), { once: true });
})();
