// Where each public page sits on vetr.dev: its landing-page group, its app and, for a page
// inside an app, that page. shared/tool-nav.js draws the path in each app's header from it,
// and shared/tests/tool-nav.browser.mjs checks it against the landing page and the files.
// Sankey and Wanderwart serve local copies of this file (see the README).

/** The landing page's groups, linked by the anchor on each group's first card. */
export const GROUPS = {
  everyday: { name: 'Everyday tools', href: '/#everyday' },
  academic: { name: 'Academic tools', href: '/#academic' },
  art: { name: 'Art', href: '/#art' },
};

/**
 * @typedef {{key: string, name: string, path: string}} SitePage
 * @typedef {{key: string, group: keyof typeof GROUPS, name: string, path: string,
 *   aliases?: string[], pages?: SitePage[]}} SiteApp
 */

/** Every app with a landing card, in landing order, keyed by its card's data-mosaic-key. @type {SiteApp[]} */
export const APPS = [
  { key: 'pocket-language-guide', group: 'everyday', name: 'Wanderwart', path: '/pocket-language-guide/', pages: [
    { key: 'conversation', name: 'Conversation', path: '/pocket-language-guide/conversation.html' },
    { key: 'card', name: 'Card', path: '/pocket-language-guide/customize.html' },
    { key: 'sheet', name: 'Pocket guide', path: '/pocket-language-guide/sheet.html' },
    { key: 'quiz', name: 'Quiz', path: '/pocket-language-guide/drill.html' },
    { key: 'signal', name: 'Signal in Morse', path: '/pocket-language-guide/signal.html' },
    { key: 'signs', name: 'ASL café', path: '/pocket-language-guide/signs.html' },
  ] },
  { key: 'travel-prompt', group: 'everyday', name: 'Travel Prompt', path: '/travel-prompt/' },
  { key: 'stretch-snack', group: 'everyday', name: 'Stretch Snack', path: '/stretch-snack/' },
  // The catalogs' modules live in media-ratings/, whose old address forwards here.
  { key: 'media-ratings', group: 'everyday', name: 'Rating Prediction', path: '/rating-prediction/', aliases: ['/media-ratings/'] },
  { key: 'sankey', group: 'everyday', name: 'Sankey Diagrams', path: '/sankey/' },
  { key: 'electronic-anthropology', group: 'everyday', name: 'Electronic Anthropology', path: '/electronic-anthropology/' },
  // Its role pages are served at /<role>-salary-benchmark/ and declare data-app.
  { key: 'ceo-salary-benchmark', group: 'everyday', name: 'Nonprofit Salary Benchmark', path: '/ceo-salary-benchmark/' },
  { key: 'agendamatic', group: 'everyday', name: 'autoCHAIR', path: '/agendamatic/' },
  { key: 'seating', group: 'everyday', name: 'Table Seating', path: '/seating/' },
  { key: 'b64', group: 'everyday', name: 'b64', path: '/b64/' },

  { key: 'intuitions', group: 'academic', name: 'Statistical Intuitions', path: '/intuitions/', pages: [
    { key: 'correlation-geometry', name: 'Correlation geometry', path: '/intuitions/correlation-geometry/' },
    { key: 'zscore-outliers', name: 'Outlier removal', path: '/intuitions/zscore-outliers/' },
    { key: 'threshold-model', name: 'Threshold model', path: '/intuitions/threshold-model/' },
    { key: 'typical-set', name: 'Probability mass', path: '/intuitions/typical-set/' },
    { key: 'dag-adjustment', name: 'Adjustment', path: '/intuitions/dag-adjustment/' },
    { key: 'null-pvalues', name: 'Null p-values', path: '/intuitions/null-pvalues/' },
    { key: 'marchenko-pastur', name: 'Marchenko–Pastur', path: '/intuitions/marchenko-pastur/' },
    { key: 'trait-evolution', name: 'Traits on a tree', path: '/intuitions/trait-evolution/' },
    { key: 'tree-covariance', name: 'A tree is a covariance matrix', path: '/intuitions/tree-covariance/' },
    { key: 'backpack-fallacy', name: 'The backpack fallacy', path: '/intuitions/backpack-fallacy/' },
    { key: 'samplers', name: 'Samplers', path: '/intuitions/samplers/' },
    { key: 'jacobian-adjustment', name: 'Jacobian adjustments', path: '/intuitions/jacobian-adjustment/' },
    { key: 'sum-to-zero', name: 'Sum-to-zero constraints', path: '/intuitions/sum-to-zero/' },
    { key: 'probability-puzzles', name: 'Probability puzzles', path: '/intuitions/probability-puzzles/' },
    // Gallery entries that are tools of their own, at their own addresses.
    { key: 'hypercube', name: 'Hypercube Rotation', path: '/hypercube/' },
    { key: 'forecast-calibration', name: 'Forecast Calibration', path: '/forecast-calibration/' },
  ] },
  { key: 'color-optimization', group: 'academic', name: 'Palette Town', path: '/color-optimization/', pages: [
    { key: 'scientific-summary', name: 'Scientific summary', path: '/color-optimization/scientific-summary.html' },
  ] },
  { key: 'layout-gui', group: 'academic', name: 'Multipanel Figure Editor', path: '/layout-gui/' },
  { key: 'stan2r', group: 'academic', name: 'Stan Studio', path: '/stan2r/' },
  { key: 'agent-bar', group: 'academic', name: 'Agent Bar', path: '/agent-bar/' },
  { key: 'rota', group: 'academic', name: 'ROTA', path: '/rota/' },

  { key: 'text-in-image', group: 'art', name: 'Text in Image', path: '/text-in-image/' },
  { key: 'crossword', group: 'art', name: 'Crossword Generator', path: '/crossword/' },
  { key: 'motrpac-alphabet', group: 'art', name: 'm*alphabet', path: '/motrpac-alphabet/', pages: [
    { key: 'mattlab', name: 'Mattlab', path: '/motrpac-alphabet/mattlab/' },
  ] },
  { key: 'lasercutter', group: 'art', name: 'Laser Cutter', path: '/lasercutter/', pages: [
    { key: 'name-tags', name: 'Name Tags', path: '/name-tags/' },
    { key: 'logo', name: 'Logo Sculpture Studio', path: '/lasercutter/logo/' },
    { key: 'helix', name: 'Helix and Braid', path: '/helix/' },
  ] },
  { key: 'signature', group: 'art', name: 'Signature Correction', path: '/signature/' },
  { key: 'message-collage', group: 'art', name: 'Message Collage', path: '/message-collage/' },
  { key: 'raster-to-vector', group: 'art', name: 'Raster to Vector', path: '/raster-to-vector/' },
  { key: 'matrix-rain', group: 'art', name: 'Matrix Rain', path: '/matrix-rain/' },
  { key: 'photomosaic', group: 'art', name: 'Photomosaic', path: '/photomosaic/' },
];

/** @typedef {{name: string, href: string}} PathSegment */

/**
 * The path from vetr.dev to a page, found by its URL path or declared by app and page key.
 * Returns null for an address outside the map, such as a standalone copy's.
 * @param {{pathname?: string, app?: string, page?: string}} where
 * @returns {PathSegment[] | null}
 */
export function sitePath({ pathname = '', app: appKey, page: pageKey }) {
  const path = pathname.replace(/index\.html$/, '');
  let app, page;
  if (appKey) {
    app = APPS.find((entry) => entry.key === appKey);
    if (!app) throw new Error(`No app "${appKey}" in shared/site-map.js`);
    if (pageKey) {
      page = app.pages?.find((entry) => entry.key === pageKey);
      if (!page) throw new Error(`No page "${pageKey}" in ${app.name}`);
    }
  } else {
    for (const entry of APPS) {
      page = entry.pages?.find((candidate) => candidate.path === path);
      if (page || entry.path === path || entry.aliases?.includes(path)) { app = entry; break; }
    }
    if (!app) return null;
  }
  const group = GROUPS[app.group];
  return [
    { name: 'vetr.dev', href: '/' },
    { name: group.name, href: group.href },
    { name: app.name, href: app.path },
    ...(page ? [{ name: page.name, href: page.path }] : []),
  ];
}
