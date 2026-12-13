// Regenerate the plain HTML tool directory and XML sitemap from the public navigation.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { APPS, GROUPS } from '../shared/site-map.js';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://vetr.dev';
const esc = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const urls = new Set(['/', '/tools/']);
const apiIndex = readFileSync(root + 'llms.txt', 'utf8');
const salaryRoutes = 'ceo-salary-benchmark/position-routes/';
const roles = readdirSync(root + salaryRoutes).filter(f => f.endsWith('.html')).map(file => {
  const html = readFileSync(root + salaryRoutes + file, 'utf8');
  const path = html.match(/^permalink: (\/[^\s]+\/)$/m)?.[1];
  if (!path || !html.includes('href="' + origin + path + '"')) throw new Error('Invalid benchmark route ' + file);
  return { path, file: salaryRoutes + file, name: html.match(/<title>([^<]+) Salary Benchmark · vetr.dev<\/title>/)[1] };
});

function entry(page, apiDir = page.path) {
  if (urls.has(page.path)) throw new Error('Duplicate public route ' + page.path);
  const file = page.file ?? page.path + (page.path.endsWith('/') ? 'index.html' : '');
  const head = readFileSync(root + file, 'utf8').split('</head>')[0];
  if (!head.includes('rel="canonical" href="' + origin + page.path + '"') || !head.includes('name="description"'))
    throw new Error('Missing search metadata for ' + page.path);
  urls.add(page.path);
  const link = `<a href="${esc(page.path)}">${esc(page.name)}</a>`;
  const api = apiDir + 'api.md';
  if (!apiDir.endsWith('/') || !existsSync(root + api)) return link;
  if (!apiIndex.includes(origin + api)) throw new Error('Missing from llms.txt: ' + api);
  return `${link} · <a href="${esc(api)}" aria-label="${esc(page.name)} API documentation">API</a>`;
}
const groups = Object.entries(GROUPS).map(([key, group]) => {
  const items = APPS.filter(a => a.group === key).map(app => {
    const link = entry(app, '/' + app.key + '/');
    const children = app.pages || (app.key === 'ceo-salary-benchmark' ? roles : []);
    if (!children.length) return '<li>' + link + '</li>';
    const nested = children.map(p => '<li>' + entry(p) + '</li>').join('\n');
    return `<li>${link}<details><summary>${app.key === 'ceo-salary-benchmark' ? 'Salary benchmarks by role' : 'Explore ' + esc(app.name)}</summary><ul>\n${nested}\n</ul></details></li>`;
  });
  return `<section><h2>${esc(group.name)}</h2><ul>\n${items.join('\n')}\n</ul></section>`;
});
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Tools and API documentation · vetr.dev</title>
  <meta name="description" content="Find a vetr.dev tool by task, jump to an individual experiment, or open its API guide for inputs, examples and command-line use.">
  <link rel="canonical" href="${origin}/tools/">
  <link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg">
  <link rel="stylesheet" href="/shared/base.css">
  <link rel="stylesheet" href="/shared/tool-nav.css">
  <script src="/shared/theme.js"></script>
  <style>
    main { margin: auto; padding: 2rem clamp(1rem, 4vw, 4rem); }
    p { max-width: 65ch; }
    .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1rem; }
    ul { padding-left: 1.25rem; } li { margin-block: .55rem; } summary { color: var(--muted); cursor: pointer; }
  </style>
</head>
<body><main>
  <nav aria-label="Breadcrumb"><a class="site-home" href="/">vetr.dev</a></nav>
  <h1>Tools and APIs</h1>
  <p>Each API guide includes instructions and examples. If you use an API, please credit vetr.dev by naming the tool and linking to its page.</p>
  <p><a href="/llms.txt">API index for agents</a> · <a href="/LICENSE.md">Usage terms</a></p>
  <div class="groups">
${groups.join('\n')}
  </div>
</main></body>
</html>
`;
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Array.from(urls, path => '  <url><loc>' + origin + esc(path) + '</loc></url>').join('\n')}
</urlset>
`;
for (const [file, content] of [['tools/index.html', html], ['sitemap.xml', xml]]) {
  if (process.argv.includes('--check')) {
    if (readFileSync(root + file, 'utf8') !== content) throw new Error('Regenerate ' + file + ' with node scripts/build-discovery.mjs');
  } else writeFileSync(root + file, content);
}
