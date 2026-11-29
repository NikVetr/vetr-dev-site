// node --test layout-gui/tests/generate.test.mjs
// Every output backend, for awkward panel names and for more panels than the alphabet has
// letters, produces code its language accepts: JSON and CSV are parsed here, YAML and Python
// with python3, R with Rscript and Julia with julia when they are installed, and the rest
// are checked for the structure their syntax needs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { submit } from '../api.js';
import { FEATURE_SUPPORT } from '../modules/generate.js';

const NAMES = ['Control group', 'Smith, Jane', `He said "hi" & 'bye' \\ $x 50% #1 {a_b}^~ *) (* \`x\``, 'Δ expression — naïve 日本\nsecond line', 'Control_group'];
const grid = (/** @type {number} */ rows, /** @type {number} */ cols) => Array.from({ length: rows * cols }, (_, i) => ({ r0: Math.floor(i / cols), c0: i % cols, r1: Math.floor(i / cols) + 1, c1: i % cols + 1 }));
const SCENARIOS = {
    // spans across rows and columns, an empty cell, and names that come out alike as identifiers
    awkward: { rows: 3, cols: 4, aliases: NAMES, rects: [{ r0: 0, c0: 0, r1: 1, c1: 2 }, { r0: 0, c0: 2, r1: 2, c1: 3 }, { r0: 1, c0: 0, r1: 2, c1: 1 }, { r0: 2, c0: 0, r1: 3, c1: 3 }, { r0: 0, c0: 3, r1: 3, c1: 4 }] },
    many: { rows: 7, cols: 10, rects: grid(7, 10) },
    manyNumbered: { rows: 7, cols: 10, rects: grid(7, 10), labelMode: 'num' },
    empty: { rows: 2, cols: 2, rects: [] },
};
const OPTIONS = [{}, { incSetup: false, incURL: false }, { incExample: true, incLabels: true }];
/** @type {Record<string, string>} */
const LANGUAGE = {
    layout: 'r', grid: 'r', gridExtra: 'r', cowplot: 'r', patchwork: 'r', parfig: 'r',
    mpl: 'python', mpl_mosaic: 'python', mpl_axes: 'python', plotly: 'python', bokeh: 'python',
    makie: 'julia', plots: 'julia', tiled: 'matlab', mma_grid: 'wolfram',
    textpos: 'latex', tikz: 'latex', tabularx: 'latex',
    csv_inds: 'csv', csv_dims: 'csv', csv_coords: 'csv', json: 'json', yaml: 'yaml',
};

/** @type {{ renderer: string, scenario: string, request: any, code: string }[]} */
const outputs = [];
for (const renderer of Object.keys(FEATURE_SUPPORT)) {
    for (const [scenario, base] of Object.entries(SCENARIOS)) {
        for (const options of OPTIONS) {
            const request = { ...base, ...options, renderer };
            outputs.push({ renderer, scenario, request, code: submit(request).code });
        }
    }
}
const of = (/** @type {string} */ language) => outputs.filter(o => LANGUAGE[o.renderer] === language);
const label = (/** @type {typeof outputs[number]} */ o) => `${o.renderer} / ${o.scenario} / ${JSON.stringify(o.request).slice(-60)}`;
const names = (/** @type {any} */ request) => request.rects.map((/** @type {any} */ _, /** @type {number} */ i) =>
    request.aliases?.[i] || (request.labelMode === 'num' ? String(i + 1) : alpha(i)));
const alpha = (/** @type {number} */ n) => { let s = ''; do { s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };
const installed = (/** @type {string} */ cmd) => spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0;
const UTF8 = { ...process.env, LC_ALL: 'C.UTF-8', LANG: 'C.UTF-8', PYTHONIOENCODING: 'utf-8' };

test('every renderer is covered', () => {
    assert.deepEqual(Object.keys(LANGUAGE).sort(), Object.keys(FEATURE_SUPPORT).sort());
});

test('JSON parses as it stands, with the link inside the object', () => {
    for (const o of of('json')) {
        const data = JSON.parse(o.code);
        assert.deepEqual(data.rects.map((/** @type {any} */ r) => r.name), names(o.request), label(o));
        assert.equal('url' in data, o.request.incURL !== false, label(o));
        assert.equal(new Set(data.ascii.replace(/[#\n]/g, '')).size, o.request.rects.length, label(o));
    }
});

/** RFC 4180 records. @param {string} text */
function parseCsv(text) {
    /** @type {string[][]} */
    const rows = [[]];
    let field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') quoted = false;
            else field += ch;
        } else if (ch === '"') {
            assert.equal(field, '', 'a quote may only open a field');
            quoted = true;
        } else if (ch === ',') { rows[rows.length - 1].push(field); field = ''; } else if (ch === '\n') { rows[rows.length - 1].push(field); field = ''; rows.push([]); } else field += ch;
    }
    assert.equal(quoted, false, 'every quoted field closes');
    rows[rows.length - 1].push(field);
    if (text.endsWith('\n')) rows.pop(); // a final line break ends the last record
    return rows;
}

test('CSV keeps every name in its own column', () => {
    for (const o of of('csv')) {
        const rows = parseCsv(o.code);
        if (o.renderer === 'csv_inds') {
            assert.equal(rows.length, o.request.rows, label(o));
            assert.ok(rows.every(r => r.length === o.request.cols && r.every(v => /^\d+$/.test(v))), label(o));
            continue;
        }
        const [header, ...body] = rows;
        assert.equal(header[1], 'name', label(o));
        assert.ok(body.every(r => r.length === header.length), label(o));
        assert.deepEqual(o.request.rects.length ? body.map(r => r[1]) : [], names(o.request), label(o));
    }
});

test('Python outputs parse, and YAML loads with the names intact', { skip: !installed('python3') }, () => {
    const python = of('python'), yaml = of('yaml');
    const script = `
import ast, json, sys
data = json.load(sys.stdin)
out = {'python': [], 'yaml': None}
for code in data['python']:
    try:
        tree = ast.parse(code)
        # plotly's specs must be literal values, with keys make_subplots knows
        for kw in (n for n in ast.walk(tree) if isinstance(n, ast.keyword) and n.arg == 'specs'):
            keys = {k for row in ast.literal_eval(kw.value) for cell in row if cell for k in cell}
            assert keys <= {'type', 'rowspan', 'colspan'}, keys
        out['python'].append(None)
    except (SyntaxError, ValueError, AssertionError) as e:
        out['python'].append(repr(e))
try:
    import yaml
    out['yaml'] = [yaml.safe_load(text) for text in data['yaml']]
except ImportError:
    pass
print(json.dumps(out))`;
    const run = spawnSync('python3', ['-I', '-c', script], { input: JSON.stringify({ python: python.map(o => o.code), yaml: yaml.map(o => o.code) }), encoding: 'utf8', env: UTF8 });
    assert.equal(run.status, 0, run.stderr);
    const result = JSON.parse(run.stdout);
    python.forEach((o, i) => assert.equal(result.python[i], null, `${label(o)}\n${o.code}`));
    if (result.yaml) yaml.forEach((o, i) => assert.deepEqual((result.yaml[i].rects ?? []).map((/** @type {any} */ r) => r.name), names(o.request), label(o)));
    for (const o of python.filter(o => ['mpl', 'mpl_axes', 'bokeh'].includes(o.renderer))) {
        const assigned = [...o.code.matchAll(/^(\w+) = /gm)].map(m => m[1]);
        assert.equal(new Set(assigned).size, assigned.length, `one variable per panel: ${label(o)}`);
    }
    for (const o of python.filter(o => o.renderer === 'mpl_mosaic')) {
        const mosaic = /"""\n([\s\S]*?)\n"""/.exec(o.code)?.[1] ?? '';
        assert.equal(new Set(mosaic.replace(/[#\n]/g, '')).size, o.request.rects.length, label(o));
    }
});

// Bokeh 3 removed figure(plot_width, plot_height), and gridplot cannot span cells.
const bokehCells = (/** @type {any} */ request) => request.rects.map((/** @type {any} */ r) =>
    [Math.min(r.r0, r.r1), Math.min(r.c0, r.c1), Math.abs(r.r1 - r.r0), Math.abs(r.c1 - r.c0)]);
test('Bokeh figures are sized with width and height and placed with their spans', () => {
    for (const o of outputs.filter(o => o.renderer === 'bokeh')) {
        assert.doesNotMatch(o.code, /plot_width|plot_height/, label(o));
        const cells = [...o.code.matchAll(/^ {4}\((\w+), (\d+), (\d+), (\d+), (\d+)\),$/gm)].map(m => m.slice(2).map(Number));
        assert.deepEqual(cells, bokehCells(o.request), label(o));
    }
});

// PYTHON may name an interpreter that has bokeh, when the default python3 does not.
const python = process.env.PYTHON ?? 'python3';
const hasBokeh = spawnSync(python, ['-c', 'import bokeh'], { encoding: 'utf8' }).status === 0;
test('Bokeh builds the grid the code describes', { skip: !hasBokeh && `${python} has no bokeh` }, () => {
    const bokeh = outputs.filter(o => o.renderer === 'bokeh' && o.request.incSetup !== false);
    const script = `
import json, sys
import bokeh.plotting
shown = []
bokeh.plotting.show = shown.append
out = []
for code in json.load(sys.stdin):
    shown.clear()
    exec(code, {})
    out.append([[r, c, rs, cs, f.width, f.height] for f, r, c, rs, cs in shown[0].children])
print(json.dumps(out))`;
    const run = spawnSync(python, ['-I', '-c', script], { input: JSON.stringify(bokeh.map(o => o.code)), encoding: 'utf8', env: UTF8 });
    assert.equal(run.status, 0, run.stderr);
    JSON.parse(run.stdout).forEach((/** @type {number[][]} */ grid, /** @type {number} */ i) => assert.deepEqual(grid,
        bokehCells(bokeh[i].request).map(([r, c, rs, cs]) => [r, c, rs, cs, cs * 250, rs * 250]), label(bokeh[i])));
});

test('R outputs parse, and patchwork names one area per panel', { skip: !installed('Rscript') }, () => {
    const r = of('r');
    const script = String.raw`x <- paste(readLines(file("stdin"), encoding = "UTF-8", warn = FALSE), collapse = "\n")
parts <- strsplit(x, "\x1e", fixed = TRUE)[[1]]
res <- vapply(parts, function(p) tryCatch({ parse(text = p, keep.source = FALSE); "" }, error = function(e) conditionMessage(e)), "")
cat(paste(res, collapse = "\x1e"))`;
    const run = spawnSync('Rscript', ['-e', script], { input: r.map(o => o.code).join('\x1e'), encoding: 'utf8', env: UTF8 });
    assert.equal(run.status, 0, run.stderr);
    run.stdout.split('\x1e').forEach((error, i) => assert.equal(error, '', `${label(r[i])}\n${r[i].code}`));
    assert.equal(run.stdout.split('\x1e').length, r.length);
    for (const o of r.filter(o => o.renderer === 'patchwork')) {
        const design = /design <- "\n([\s\S]*?)\n"/.exec(o.code)?.[1] ?? '';
        assert.equal(new Set(design.replace(/[#\n]/g, '')).size, o.request.rects.length, label(o));
    }
});

test('Julia outputs parse', { skip: !installed('julia') && 'julia is not installed' }, () => {
    const julia = of('julia');
    const script = `for p in split(read(stdin, String), '\\x1e')
    ex = Meta.parseall(p)
    print(any(a -> a isa Expr && a.head in (:error, :incomplete), ex.args) ? "error" : "", '\\x1e')
end`;
    const run = spawnSync('julia', ['--startup-file=no', '-e', script], { input: julia.map(o => o.code).join('\x1e'), encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    run.stdout.split('\x1e').slice(0, julia.length).forEach((error, i) => assert.equal(error, '', `${label(julia[i])}\n${julia[i].code}`));
});

test('Plots.jl blanks are _, and spans are declined in so many words', () => {
    for (const o of outputs.filter(o => o.renderer === 'plots')) {
        if (o.scenario === 'awkward') {
            assert.match(o.code, /^error\("this layout has panels spanning/m, label(o));
            continue;
        }
        const layout = /@layout \[(.*)\]$/m.exec(o.code)?.[1] ?? '';
        assert.equal(layout.split(/[ ;]+/).filter(t => t !== '_').length, o.request.rects.length, label(o));
        assert.doesNotMatch(layout, /#/, label(o));
        assert.match(o.code, /^plots = \[\n(    plot\(\),  # .*\n)*\]$/m, `the vector closes on its own line: ${label(o)}`);
    }
});

test('LaTeX braces and environments balance, and names are escaped', () => {
    for (const o of of('latex')) {
        const body = o.code.replace(/(^|[^\\])%.*$/gm, '$1').replace(/\\[\\{}#$%&_^~]/g, '');
        let depth = 0;
        for (const ch of body) {
            depth += ch === '{' ? 1 : ch === '}' ? -1 : 0;
            assert.ok(depth >= 0, label(o));
        }
        assert.equal(depth, 0, label(o));
        const envs = [...body.matchAll(/\\(begin|end)\{([^}]*)\}/g)];
        /** @type {string[]} */
        const open = [];
        for (const [, kind, env] of envs) kind === 'begin' ? open.push(env) : assert.equal(open.pop(), env, label(o));
        assert.deepEqual(open, [], label(o));
        if (o.renderer === 'tabularx') {
            for (const row of o.code.split('\n').filter(l => l.endsWith('\\\\'))) {
                const width = row.slice(0, -2).split(' & ').reduce((n, cell) => n + Number(/^\\multicolumn\{(\d+)\}/.exec(cell)?.[1] ?? 1), 0);
                assert.equal(width, o.request.cols, `${label(o)}: ${row}`);
            }
        }
        for (const m of o.code.matchAll(/\\(?:textbf|fbox)\{((?:\\.|\{\}|[^{}\\])*)\}/g)) {
            const text = m[1].replace(/\\(?:textbackslash|textasciicircum|textasciitilde)\{\}/g, '').replace(/\\[{}#$%&_]/g, '');
            assert.doesNotMatch(text, /[\\{}#$%&_^~]/, `${label(o)}: ${m[1]}`);
        }
    }
});

test('MATLAB lines are comments or statements, with valid variable names', () => {
    for (const o of of('matlab')) {
        for (const line of o.code.split('\n').filter(l => l.trim())) assert.match(line, /^(%.*|.*;)$/, `${label(o)}: ${line}`);
        for (const [, name] of o.code.matchAll(/^(\w+) = gca;$/gm)) assert.match(name, /^[A-Za-z]\w{0,62}$/, label(o));
    }
});

test('Wolfram strings close and brackets balance', () => {
    for (const o of of('wolfram')) {
        const code = o.code.replace(/\(\*[\s\S]*?\*\)/g, '');
        const pairs = { ')': '(', ']': '[', '}': '{' };
        /** @type {string[]} */
        const stack = [];
        for (let i = 0; i < code.length; i++) {
            const ch = code[i];
            if (ch === '"') {
                for (i++; i < code.length && code[i] !== '"'; i++) if (code[i] === '\\') i++;
                assert.ok(i < code.length, `string closes: ${label(o)}`);
            } else if ('([{'.includes(ch)) stack.push(ch);
            else if (ch in pairs) assert.equal(stack.pop(), pairs[/** @type {')' | ']' | '}'} */ (ch)], label(o));
        }
        assert.deepEqual(stack, [], label(o));
    }
});
