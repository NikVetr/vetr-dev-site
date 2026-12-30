/* Solid2D — small polygon CSG / extrusion helper. Units are millimeters.
   Regions are the union of positive loops minus the union of negative loops.
   Loops may be clockwise or anticlockwise. No external dependencies. */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const area2 = (a, b, c) => cross(sub(b, a), sub(c, a));

  function cleanLoop(input) {
    if (!Array.isArray(input)) throw new TypeError('Solid2D: a polygon must be an array of [x,y] points.');
    const loop = [];
    for (const p of input) {
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
        throw new TypeError('Solid2D: polygon coordinates must be finite numbers.');
      }
      const q = [Number(p[0]), Number(p[1])];
      const prev = loop[loop.length - 1];
      if (!prev || q[0] !== prev[0] || q[1] !== prev[1]) loop.push(q);
    }
    if (loop.length > 1 && loop[0][0] === loop[loop.length - 1][0] && loop[0][1] === loop[loop.length - 1][1])
      loop.pop();
    return loop.length >= 3 ? loop : null;
  }

  function prepare(loop) {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const p of loop) {
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    return { loop, minX, maxX, minY, maxY };
  }

  function insidePrepared(poly, x, y) {
    if (x < poly.minX || x > poly.maxX || y < poly.minY || y > poly.maxY) return false;
    let inside = false;
    const p = poly.loop;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i],
        b = p[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }

  function sortedUnique(values, eps) {
    values.sort((a, b) => a - b);
    const out = [];
    for (const value of values) if (!out.length || value - out[out.length - 1] > eps) out.push(value);
    return out;
  }

  function region(positive, negative = []) {
    const pos = positive.map(cleanLoop).filter(Boolean).map(prepare);
    const neg = negative.map(cleanLoop).filter(Boolean).map(prepare);
    if (!pos.length) return { triangles: [], edges: [], area: 0 };
    const all = pos.concat(neg);
    const minX = Math.min(...all.map((p) => p.minX)),
      maxX = Math.max(...all.map((p) => p.maxX));
    const minY = Math.min(...all.map((p) => p.minY)),
      maxY = Math.max(...all.map((p) => p.maxY));
    const eps = Math.max(1e-8, Math.max(maxX - minX, maxY - minY) * 1e-9);
    const pointInRegion = (x, y) =>
      pos.some((p) => insidePrepared(p, x, y)) && !neg.some((p) => insidePrepared(p, x, y));
    const segments = [],
      eventXs = [];
    for (const poly of all) {
      const loop = poly.loop;
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          b = loop[(i + 1) % loop.length];
        eventXs.push(a[0]);
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          length = Math.hypot(dx, dy);
        if (length <= eps) continue;
        segments.push({
          a,
          b,
          dx,
          dy,
          length,
          minX: Math.min(a[0], b[0]),
          maxX: Math.max(a[0], b[0]),
          minY: Math.min(a[1], b[1]),
          maxY: Math.max(a[1], b[1]),
          cuts: [0, 1],
        });
      }
    }

    const addCut = (s, t) => {
      if (t >= -eps / s.length && t <= 1 + eps / s.length) s.cuts.push(clamp(t, 0, 1));
    };
    // All intersection events are needed both for the x sweep and to remove
    // internal / duplicated walls. Collinear overlap endpoints also split edges.
    for (let i = 0; i < segments.length; i++) {
      const a = segments[i];
      for (let j = i + 1; j < segments.length; j++) {
        const b = segments[j];
        if (a.maxX + eps < b.minX || b.maxX + eps < a.minX || a.maxY + eps < b.minY || b.maxY + eps < a.minY) continue;
        const qx = b.a[0] - a.a[0],
          qy = b.a[1] - a.a[1];
        const denominator = a.dx * b.dy - a.dy * b.dx;
        if (Math.abs(denominator) > 1e-12 * a.length * b.length) {
          const t = (qx * b.dy - qy * b.dx) / denominator;
          const u = (qx * a.dy - qy * a.dx) / denominator;
          if (t >= -eps / a.length && t <= 1 + eps / a.length && u >= -eps / b.length && u <= 1 + eps / b.length) {
            addCut(a, t);
            addCut(b, u);
            eventXs.push(a.a[0] + clamp(t, 0, 1) * a.dx);
          }
        } else if (Math.abs(qx * a.dy - qy * a.dx) <= eps * a.length) {
          const aa = a.length * a.length,
            bb = b.length * b.length;
          addCut(a, (qx * a.dx + qy * a.dy) / aa);
          addCut(a, ((b.b[0] - a.a[0]) * a.dx + (b.b[1] - a.a[1]) * a.dy) / aa);
          addCut(b, (-qx * b.dx - qy * b.dy) / bb);
          addCut(b, ((a.b[0] - b.a[0]) * b.dx + (a.b[1] - b.a[1]) * b.dy) / bb);
        }
      }
    }

    const xs = sortedUnique(eventXs, eps),
      triangles = [];
    let area = 0;
    const addTriangle = (a, b, c) => {
      const twice = area2(a, b, c);
      if (Math.abs(twice) <= eps * eps) return;
      if (twice > 0) triangles.push([a, b, c]);
      else triangles.push([a, c, b]);
      area += Math.abs(twice) * 0.5;
    };
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i],
        x1 = xs[i + 1];
      if (x1 - x0 <= eps) continue;
      const xm = (x0 + x1) * 0.5;
      const crossings = [];
      for (const s of segments) {
        if (xm <= s.minX || xm >= s.maxX || Math.abs(s.dx) <= eps) continue;
        crossings.push({ y: s.a[1] + ((xm - s.a[0]) * s.dy) / s.dx, s });
      }
      crossings.sort((a, b) => a.y - b.y);
      const unique = [];
      for (const c of crossings) if (!unique.length || c.y - unique[unique.length - 1].y > eps) unique.push(c);
      for (let k = 0; k < unique.length - 1; k++) {
        const lower = unique[k],
          upper = unique[k + 1];
        if (upper.y - lower.y <= eps || !pointInRegion(xm, (lower.y + upper.y) * 0.5)) continue;
        const at = (s, x) => s.a[1] + ((x - s.a[0]) * s.dy) / s.dx;
        const a = [x0, at(lower.s, x0)],
          b = [x1, at(lower.s, x1)];
        const c = [x1, at(upper.s, x1)],
          d = [x0, at(upper.s, x0)];
        addTriangle(a, b, c);
        addTriangle(a, c, d);
      }
    }

    const edges = [],
      seen = new Set();
    const q = (p) => Math.round(p[0] / (eps * 4)) + ',' + Math.round(p[1] / (eps * 4));
    for (const s of segments) {
      const cuts = sortedUnique(s.cuts, eps / s.length);
      const nx = -s.dy / s.length,
        ny = s.dx / s.length;
      for (let i = 0; i < cuts.length - 1; i++) {
        const t0 = cuts[i],
          t1 = cuts[i + 1];
        if ((t1 - t0) * s.length <= eps) continue;
        const tm = (t0 + t1) * 0.5,
          x = s.a[0] + tm * s.dx,
          y = s.a[1] + tm * s.dy;
        // The offset is tiny relative to model features, while avoiding an
        // ambiguous point-on-boundary classification for overlapping polygons.
        const delta = eps * 8;
        const left = pointInRegion(x + nx * delta, y + ny * delta);
        const right = pointInRegion(x - nx * delta, y - ny * delta);
        if (left === right) continue;
        let a = [s.a[0] + t0 * s.dx, s.a[1] + t0 * s.dy];
        let b = [s.a[0] + t1 * s.dx, s.a[1] + t1 * s.dy];
        if (!left) {
          const temp = a;
          a = b;
          b = temp;
        }
        const qa = q(a),
          qb = q(b),
          key = qa < qb ? qa + '/' + qb : qb + '/' + qa;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push([a, b]);
      }
    }
    return { triangles, edges, area };
  }

  function extrude(shape, low, high, plane = 'xy') {
    if (!Number.isFinite(low) || !Number.isFinite(high))
      throw new TypeError('Solid2D: extrusion limits must be finite.');
    if (plane !== 'xy' && plane !== 'xz') throw new TypeError('Solid2D: plane must be xy or xz.');
    if (high < low) {
      const temp = low;
      low = high;
      high = temp;
    }
    const positions = [],
      normals = [];
    if (high === low) return { positions, normals };
    const map = (p, h) => (plane === 'xy' ? [p[0], p[1], h] : [p[0], h, p[1]]);
    const emit = (a, b, c) => {
      // Mapping XY into XZ reverses orientation (a Y/Z coordinate swap).
      if (plane === 'xz') {
        const temp = b;
        b = c;
        c = temp;
      }
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2];
      const vx = c[0] - a[0],
        vy = c[1] - a[1],
        vz = c[2] - a[2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const length = Math.hypot(nx, ny, nz);
      if (!(length > 1e-16)) return;
      nx /= length;
      ny /= length;
      nz /= length;
      positions.push(...a, ...b, ...c);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    };
    for (const t of shape.triangles) {
      emit(map(t[0], high), map(t[1], high), map(t[2], high));
      emit(map(t[2], low), map(t[1], low), map(t[0], low));
    }
    for (const e of shape.edges) {
      const a = map(e[0], low),
        b = map(e[1], low),
        c = map(e[1], high),
        d = map(e[0], high);
      emit(a, b, c);
      emit(a, c, d);
    }
    return { positions, normals };
  }

  function circle(center, r, n = 32) {
    if (!(r > 0)) return [];
    n = Math.max(8, Math.round(n));
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      return [center[0] + Math.cos(a) * r, center[1] + Math.sin(a) * r];
    });
  }

  function rect(x0, y0, x1, y1) {
    const a = Math.min(x0, x1),
      b = Math.max(x0, x1),
      c = Math.min(y0, y1),
      d = Math.max(y0, y1);
    return a === b || c === d
      ? []
      : [
          [a, c],
          [b, c],
          [b, d],
          [a, d],
        ];
  }

  function capsule(a, b, width, n = 16) {
    if (!(width > 0)) return [];
    const r = width * 0.5,
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    if (Math.hypot(dx, dy) < 1e-10) return circle(a, r, n * 2);
    const direction = Math.atan2(dy, dx),
      out = [];
    n = Math.max(4, Math.round(n));
    // n segments per semicircle, giving CCW orientation.
    for (let i = 0; i <= n; i++) {
      const angle = direction - Math.PI * 0.5 + (i * Math.PI) / n;
      out.push([b[0] + r * Math.cos(angle), b[1] + r * Math.sin(angle)]);
    }
    for (let i = 0; i <= n; i++) {
      const angle = direction + Math.PI * 0.5 + (i * Math.PI) / n;
      out.push([a[0] + r * Math.cos(angle), a[1] + r * Math.sin(angle)]);
    }
    return out;
  }

  function roundedRect(w, d, r) {
    if (!(w > 0 && d > 0)) return [];
    r = clamp(Number(r) || 0, 0, Math.min(w, d) * 0.5);
    if (r === 0) return rect(-w * 0.5, -d * 0.5, w * 0.5, d * 0.5);
    const out = [],
      n = 8;
    const corners = [
      [w * 0.5 - r, d * 0.5 - r, 0],
      [-w * 0.5 + r, d * 0.5 - r, 90],
      [-w * 0.5 + r, -d * 0.5 + r, 180],
      [w * 0.5 - r, -d * 0.5 + r, 270],
    ];
    for (const [x, y, degrees] of corners)
      for (let i = 0; i <= n; i++) {
        const angle = ((degrees + (i * 90) / n) * Math.PI) / 180;
        out.push([x + r * Math.cos(angle), y + r * Math.sin(angle)]);
      }
    return out;
  }

  root.Solid2D = { region, extrude, circle, rect, capsule, roundedRect };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Solid2D;
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  // Reference bulk densities, kg/m³. These are editable estimates, not measured boards.
  // USDA SG values use oven-dry mass: rho at 12% MC = SG12 * 1000 * 1.12.
  const usda = 'https://www.fpl.fs.usda.gov/documnts/fplgtr/fplgtr282/chapter_05_fpl_gtr282.pdf';
  const defaults = {
    walnut: {
      label: 'Black walnut',
      densityKgM3: 620,
      note: 'Juglans nigra; approximately 12% moisture content. Rounded bulk density derived from USDA specific gravity 0.55; individual boards vary.',
      source: usda,
    },
    beech: {
      label: 'American beech',
      densityKgM3: 720,
      note: 'Assumes Fagus grandifolia; approximately 12% moisture content. Rounded bulk density from USDA specific gravity 0.64. European beech and individual boards can differ.',
      source: usda,
    },
    limba: {
      label: 'White limba',
      densityKgM3: 540,
      note: 'Terminalia superba; published reference density at 12% moisture content. White and black limba describe appearance within this species; individual boards vary.',
      source: 'https://pallisco-cifm.com/download/Fiche_Frake_v1.pdf',
    },
    alder: {
      label: 'Red alder',
      densityKgM3: 460,
      note: 'Alnus rubra; approximately 12% moisture content. Rounded bulk density derived from USDA specific gravity 0.41; individual boards vary.',
      source: usda,
    },
    basswood: {
      label: 'American basswood',
      densityKgM3: 410,
      note: 'Tilia americana; approximately 12% moisture content. Rounded bulk density derived from USDA specific gravity 0.37; individual boards vary.',
      source: usda,
    },
    purpleheart: {
      label: 'Purpleheart',
      densityKgM3: 870,
      note: 'Peltogyne spp.; CIRAD/Tropix reference at 12% moisture content. The published standard deviation is about 80 kg/m³; species and individual boards vary.',
      source: 'https://www.lesserknowntimberspecies.com/es/especies/pau-roxo',
    },
    yellowheart: {
      label: 'Yellowheart',
      densityKgM3: 810,
      note: 'Euxylophora paraensis; IPT/IBAMA apparent density at 12% moisture content. This is not its lower basic density; individual boards vary.',
      source: 'https://madeiras.ipt.br/pau-amarelo/',
    },
    padauk: {
      label: 'African padauk',
      densityKgM3: 750,
      note: 'Assumes Pterocarpus soyauxii. Approximate air-dry reference within the USDA range of 42–51 lb/ft³ (about 673–817 kg/m³); actual moisture and board density vary.',
      source: 'https://www.fpl.fs.usda.gov/documnts/TechSheets/Chudnoff/African/new_pdf_files/Pteroc5new.pdf',
    },
    rosewood: {
      label: 'Bolivian rosewood / pau ferro',
      densityKgM3: 880,
      note: 'Assumes Machaerium scleroxylon (morado/pau ferro), not a Dalbergia species. INPA reference density at 12% moisture content; individual boards vary.',
      source: 'https://www.inpa.nl/en/maderos/descripcion-de-madera-morado/',
    },
    maple: {
      label: 'Hard / sugar maple',
      densityKgM3: 710,
      note: 'Assumes Acer saccharum; approximately 12% moisture content. Rounded bulk density derived from USDA specific gravity 0.63. Soft maple is a different assumption.',
      source: usda,
    },
    steel: {
      label: 'Steel',
      densityKgM3: 7850,
      note: 'Nominal carbon-steel density. Alloy and stock details vary slightly; a dark surface finish does not make a separate bulk material.',
      source: 'https://www.ssab.com/en/support/product-material-data/steel/20-questions',
    },
    aluminum: {
      label: 'Aluminum',
      densityKgM3: 2700,
      note: 'Nominal 6061 aluminum density from Aluminum Association alloy data. Other common aluminum sheet alloys differ slightly.',
      source: 'https://www.aluminum.org/sites/default/files/2026-01/Teal%20Sheets%20December%202025.pdf',
    },
    brass: {
      label: 'Brass',
      densityKgM3: 8500,
      note: 'Nominal C36000 brass. Threaded inserts are assumed to be brass unless their actual material is specified; other brass alloys differ.',
      source: 'https://alloys.copper.org/alloy/C36000',
    },
  };
  root.MaterialDensities = {
    defaults,
    units: 'kg/m³',
    referenceNote:
      'Editable bulk-density estimates. Wood references are generally at 12% moisture content; actual species, moisture and individual boards vary. They are not measured properties of your stock.',
    measurementNote:
      'For a rectangular offcut, density in kg/m³ = mass in grams × 1,000,000 ÷ volume in mm³. Use actual dimensions and the same conditioned stock.',
    uncertaintyNote:
      'Estimated mass and center of mass exclude finish, adhesive and unmodeled shims. Static balance is separate from joint looseness, bending stiffness and sliding.',
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* Volume moments and estimated assembled mass. Geometry uses mm, mm³ and
   first moments in mm⁴; density uses kg/m³ and reported mass uses grams.
   Display offsets, visibility, charcoal tint and engraving decals have no mass. */
(function (global) {
  'use strict';
  const EPS = 1e-9,
    zero = () => ({ volumeMM3: 0, firstMoment: [0, 0, 0], centroid: [0, 0, 0] });
  const finitePoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  function moments(volumeMM3, firstMoment) {
    return {
      volumeMM3,
      firstMoment,
      centroid: Math.abs(volumeMM3) > EPS ? firstMoment.map((v) => v / volumeMM3) : [0, 0, 0],
    };
  }
  function regionMoments(region) {
    let area = 0,
      mx = 0,
      my = 0;
    for (const t of region?.triangles || []) {
      const [a, b, c] = t,
        A = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      area += A;
      mx += (A * (a[0] + b[0] + c[0])) / 3;
      my += (A * (a[1] + b[1] + c[1])) / 3;
    }
    return { area, firstMoment: [mx, my], centroid: area > EPS ? [mx / area, my / area] : [0, 0] };
  }
  function extrusion(region, low, high, plane = 'xy') {
    if (!Number.isFinite(low) || !Number.isFinite(high) || high < low)
      throw new Error('Mass extrusion needs ordered finite depths.');
    const a = regionMoments(region),
      h = high - low,
      v = a.area * h,
      q = (a.area * (high * high - low * low)) / 2;
    return moments(
      v,
      plane === 'xz'
        ? [a.firstMoment[0] * h, q, a.firstMoment[1] * h]
        : [a.firstMoment[0] * h, a.firstMoment[1] * h, q],
    );
  }
  function combine(items) {
    let volume = 0;
    const first = [0, 0, 0];
    for (const item of items || []) {
      if (!item) continue;
      volume += item.volumeMM3;
      for (let j = 0; j < 3; j++) first[j] += item.firstMoment[j];
    }
    return moments(volume, first);
  }
  function scaled(item, factor) {
    return moments(
      item.volumeMM3 * factor,
      item.firstMoment.map((v) => v * factor),
    );
  }
  function subtract(a, b) {
    return combine([a, scaled(b, -1)]);
  }
  function recessed(full, remaining, low, high, depth, cutAtLow, plane = 'xy') {
    if (depth < 0 || depth > high - low + EPS) throw new Error('Mass pocket depth lies outside its slab.');
    return cutAtLow
      ? combine([extrusion(remaining, low, low + depth, plane), extrusion(full, low + depth, high, plane)])
      : combine([extrusion(full, low, high - depth, plane), extrusion(remaining, high - depth, high, plane)]);
  }
  // Exact moments of a regular n-sided circular frustum. Passing n=Infinity
  // gives a smooth circular frustum; n=40 matches the hardware display geometry.
  function frustum(cx, cz, y0, y1, r0, r1, n = Infinity) {
    const h = y1 - y0;
    if (h < 0 || r0 < 0 || r1 < 0 || ![cx, cz, y0, y1, r0, r1].every(Number.isFinite))
      throw new Error('Invalid mass frustum.');
    const k = Number.isFinite(n) ? (n * Math.sin((2 * Math.PI) / n)) / 2 : Math.PI,
      d = r1 - r0;
    const a = r0 * r0 + r0 * d + (d * d) / 3,
      b = (r0 * r0) / 2 + (2 * r0 * d) / 3 + (d * d) / 4,
      V = k * h * a;
    return moments(V, [cx * V, k * (y0 * h * a + h * h * b), cz * V]);
  }
  function translated(item, delta) {
    return moments(
      item.volumeMM3,
      item.firstMoment.map((v, i) => v + delta[i] * item.volumeMM3),
    );
  }
  function part(id, label, materialKey, measure) {
    return { id, label, materialKey, volumeMM3: measure.volumeMM3, centroid: measure.centroid.slice() };
  }
  function boundingCenter(outline) {
    if (!outline?.length) return [0, 0];
    return [0, 1].map((j) => (Math.min(...outline.map((p) => p[j])) + Math.max(...outline.map((p) => p[j]))) / 2);
  }
  function inside(p, loop) {
    let yes = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i],
        b = loop[j];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
    }
    return yes;
  }
  function supportMetrics(center, support) {
    const raw = support?.outline,
      outline =
        Array.isArray(raw) && raw.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
          ? raw
          : [],
      y = Number.isFinite(support?.y) ? support.y : 0,
      projection = [center[0], y, center[2]],
      p = [center[0], center[2]],
      reference = support?.center || boundingCenter(outline);
    let distance = Infinity,
      nearest = p.slice(),
      twiceArea = 0;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i],
        b = outline[(i + 1) % outline.length],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        den = dx * dx + dz * dz;
      const t = den > EPS ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / den)) : 0,
        q = [a[0] + t * dx, a[1] + t * dz],
        d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      twiceArea += a[0] * b[1] - b[0] * a[1];
      if (d < distance) {
        distance = d;
        nearest = q;
      }
    }
    const available = outline.length >= 3 && Math.abs(twiceArea) > EPS && Number.isFinite(distance),
      withinSupport = available && (distance < EPS || inside(p, outline));
    return {
      projection,
      heightMm: center[1] - y,
      minEdgeMm: available ? (withinSupport ? distance : -distance) : null,
      closestEdgePoint: [nearest[0], y, nearest[1]],
      offset: [p[0] - reference[0], p[1] - reference[1]],
      withinSupport,
      supportAvailable: available,
    };
  }
  function estimate(geometry, densityOverrides = {}) {
    const defaults = global.MaterialDensities?.defaults || {},
      parts = [],
      notes = [...(geometry?.notes || [])],
      weighted = [0, 0, 0];
    let massG = 0,
      valid = geometry?.valid !== false,
      complete = true;
    for (const source of geometry?.parts || []) {
      const entry = defaults[source.materialKey],
        defaultDensity = typeof entry === 'number' ? entry : entry?.densityKgM3;
      const rawOverride = densityOverrides?.[source.materialKey],
        override = typeof rawOverride === 'number' ? rawOverride : rawOverride?.densityKgM3;
      const density = Number.isFinite(override) && override > 0 ? override : defaultDensity,
        usable =
          Number.isFinite(source.volumeMM3) &&
          source.volumeMM3 > 0 &&
          finitePoint(source.centroid) &&
          Number.isFinite(density) &&
          density > 0;
      if (!usable) {
        complete = false;
        notes.push('A volume, centroid or density is unavailable for ' + (source.label || source.id) + '.');
        continue;
      }
      const m = (source.volumeMM3 / 1e6) * density,
        contribution = source.centroid.map((v) => m * v);
      if (!(m > 0) || !Number.isFinite(m) || !contribution.every(Number.isFinite)) {
        complete = false;
        notes.push(
          'The derived mass or mass moment exceeds the finite numeric range for ' +
            (source.label || source.id) +
            '. Check its volume, position and density.',
        );
        continue;
      }
      const record = { ...source, centroid: source.centroid.slice(), densityKgM3: density, massG: m };
      parts.push(record);
      const nextMass = massG + m,
        nextWeighted = weighted.map((v, j) => v + contribution[j]);
      if (!Number.isFinite(nextMass) || !nextWeighted.every(Number.isFinite)) {
        complete = false;
        notes.push('The combined mass or mass moment exceeds the finite numeric range. Reduce the supplied values.');
        continue;
      }
      massG = nextMass;
      for (let j = 0; j < 3; j++) weighted[j] = nextWeighted[j];
    }
    if (!(massG > 0)) {
      complete = false;
      notes.push('No positive assembled mass is available.');
    }
    let center = complete ? weighted.map((v) => v / massG) : null;
    if (center && !finitePoint(center)) {
      complete = false;
      center = null;
      notes.push('The derived center of mass exceeds the finite numeric range.');
    }
    if (!complete) {
      valid = false;
      notes.push('Assembled totals are unavailable because one or more parts could not be included.');
    }
    const massOnly = geometry?.analysisMode === 'mass-only';
    const support = geometry?.support || {
      outline: [],
      y: 0,
      assumption: massOnly
        ? 'Mass and center of mass only; no freestanding support is assumed.'
        : 'No support footprint is available.',
    };
    const metrics = massOnly
      ? {
          projection: null,
          heightMm: complete && geometry?.displayMode === 'flat' ? center[1] : null,
          minEdgeMm: null,
          closestEdgePoint: null,
          offset: null,
          withinSupport: null,
          supportAvailable: false,
        }
      : complete
        ? supportMetrics(center, support)
        : {
            projection: null,
            heightMm: null,
            minEdgeMm: null,
            closestEdgePoint: null,
            offset: null,
            withinSupport: null,
            supportAvailable: supportMetrics([0, 0, 0], support).supportAvailable,
          };
    if (!metrics.supportAvailable && !massOnly) {
      valid = false;
      notes.push('A support footprint is not available.');
    }
    if (complete && metrics.supportAvailable && !metrics.withinSupport)
      notes.push('The estimated center-of-mass projection is outside the assumed support footprint.');
    return {
      parts,
      massG: complete ? massG : null,
      center,
      support,
      ...metrics,
      valid,
      analysisMode: massOnly ? 'mass-only' : 'freestanding',
      displayMode: geometry?.displayMode || 'upright',
      topPoint: geometry?.topPoint?.slice() || null,
      assembledHeightMm: geometry?.assembledHeightMm ?? null,
      notes: [...new Set(notes)],
    };
  }
  // Static rigid-body tipping: horizontal force F at height H displaces the
  // vertical ground-reaction line by F*H/W in the push direction. The first
  // intersected support edge sets the threshold. Friction is separately optional.
  function stability(balance, options = {}) {
    const rawAngle = Number(options.angleDeg ?? 0),
      angleDeg = Number.isFinite(rawAngle) ? ((rawAngle % 360) + 360) % 360 : 0,
      pushHeightMm = Number(options.pushHeightMm),
      massG = balance?.massG;
    const rawOutline = balance?.support?.outline,
      outline =
        Array.isArray(rawOutline) &&
        rawOutline.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
          ? rawOutline
          : [],
      center = balance?.center || [],
      groundY = balance?.support?.y ?? 0,
      notes = [
        'Level surface, horizontal quasi-static load, rigid assembly and fixed support contact are assumed. Impact, elastic flex and joint slip are not modeled.',
      ];
    const validMass = Number.isFinite(massG) && massG > 0 && finitePoint(center) && balance?.valid !== false,
      weightN = validMass ? (massG / 1000) * 9.80665 : null;
    let twiceArea = 0;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i],
        b = outline[(i + 1) % outline.length];
      twiceArea += a[0] * b[1] - b[0] * a[1];
    }
    const orientation = twiceArea >= 0 ? 1 : -1,
      edges = [];
    if (
      outline.length >= 3 &&
      Math.abs(twiceArea) > EPS &&
      outline.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
    ) {
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i],
          b = outline[(i + 1) % outline.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          length = Math.hypot(dx, dz);
        if (length <= EPS) continue;
        const n = [(orientation * dz) / length, (-orientation * dx) / length];
        edges.push({
          edge: [a.slice(), b.slice()],
          edgeIndex: i,
          n,
          d: finitePoint(center) ? -((center[0] - a[0]) * n[0] + (center[2] - a[1]) * n[1]) : NaN,
        });
      }
    }
    const convex =
      edges.length >= 3 &&
      edges.every((e) => outline.every((p) => (p[0] - e.edge[0][0]) * e.n[0] + (p[1] - e.edge[0][1]) * e.n[1] <= 1e-7));
    const validHeight = Number.isFinite(pushHeightMm) && pushHeightMm > 0,
      valid = validMass && validHeight && convex,
      minimum = convex && validMass ? Math.min(...edges.map((e) => e.d)) : null,
      unstable = minimum !== null && minimum <= EPS;
    if (!validMass) notes.push('A valid complete mass estimate is needed before calculating force.');
    if (!convex) notes.push('A finite convex support footprint is needed before calculating force.');
    if (!validHeight) notes.push('Push height must be greater than zero above the support surface.');
    if (unstable)
      notes.push(
        'The center-of-mass projection is at or outside the support boundary; no positive static tipping margin is available.',
      );
    function directionAt(angle, label) {
      const radians = (angle * Math.PI) / 180,
        u = [Math.sin(radians), Math.cos(radians)],
        direction = [u[0], 0, u[1]];
      let hit = null,
        distance = Infinity;
      for (const e of edges) {
        const alignment = e.n[0] * u[0] + e.n[1] * u[1];
        if (alignment <= EPS) continue;
        const d = e.d / alignment;
        if (d < distance) {
          distance = d;
          hit = e;
        }
      }
      if (unstable) {
        distance = 0;
        hit = edges.reduce((a, b) => (a.d < b.d ? a : b));
      }
      const available = valid && hit && Number.isFinite(distance),
        ray = available ? Math.max(0, distance) : null;
      return {
        label,
        angleDeg: angle,
        direction,
        tipForceN: available ? (weightN * ray) / pushHeightMm : null,
        edgeDistanceMm: ray,
        edge: hit?.edge.map((p) => p.slice()) || null,
        edgeIndex: hit?.edgeIndex ?? null,
        limitingPoint: available ? [center[0] + u[0] * ray, groundY, center[2] + u[1] * ray] : null,
      };
    }
    const selected = directionAt(angleDeg, 'Selected direction'),
      cardinal = [
        ['Front', 0],
        ['Right', 90],
        ['Rear', 180],
        ['Left', 270],
      ].map(([name, a]) => directionAt(a, name));
    const minEdge = convex && validMass ? edges.reduce((a, b) => (a.d < b.d ? a : b)) : null,
      weakAngle = minEdge ? ((((Math.atan2(minEdge.n[0], minEdge.n[1]) * 180) / Math.PI) % 360) + 360) % 360 : 0,
      weakest = directionAt(weakAngle, 'Weakest direction');
    const height = Number.isFinite(balance?.heightMm)
        ? balance.heightMm
        : finitePoint(center)
          ? center[1] - groundY
          : null,
      idealTiltDeg =
        minimum !== null && Number.isFinite(height) && height > 0
          ? (Math.atan2(Math.max(0, minimum), height) * 180) / Math.PI
          : null;
    const rawFriction = options.friction,
      frictionCoefficient =
        typeof rawFriction === 'number' && Number.isFinite(rawFriction) && rawFriction >= 0 ? rawFriction : null,
      slidingForceN = frictionCoefficient !== null && validMass ? frictionCoefficient * weightN : null;
    let firstMotion = 'unknown';
    if (unstable && valid) firstMotion = 'unstable';
    else if (valid && slidingForceN !== null && selected.tipForceN !== null) {
      const diff = slidingForceN - selected.tipForceN;
      firstMotion = Math.abs(diff) < 1e-8 ? 'simultaneous' : diff < 0 ? 'slide' : 'tip';
    }
    if (frictionCoefficient === null)
      notes.push('Surface friction is unknown; sliding may occur before the tipping threshold.');
    if (balance?.support?.assumption) notes.push(balance.support.assumption);
    return {
      valid,
      weightN,
      pushHeightMm: Number.isFinite(pushHeightMm) ? pushHeightMm : null,
      ...selected,
      cardinal,
      weakest,
      idealTiltDeg,
      frictionCoefficient,
      slidingForceN,
      firstMotion,
      notes,
    };
  }
  global.MassProperties = {
    zero,
    regionMoments,
    extrusion,
    combine,
    scaled,
    subtract,
    recessed,
    frustum,
    translated,
    part,
    boundingCenter,
    supportMetrics,
    estimate,
    stability,
  };
})(typeof window === 'undefined' ? globalThis : window);

/* Recovered MoTrPAC V2 / CLR95 geometry from the user's Drive archive.
 * All parts use the source's assembled coordinate frame; this is not a nest.
 * Native outer size: 167.894204430184 × 133.949850220642 mm.
 * Original metal and middle-layer cross-sections are retained. The 3D app
 * reuses the middle islands as the remaining wood inside each recessed cap.
 * Source curves are polygonized for display within approximately 0.01 mm
 * at native size. Original SVG/JSON files remain authoritative for cutting.
 * Changing width scales EVERY in-plane dimension, including fit clearance.
 * Face thickness, pocket depth, and metal sheet thickness are separate.
 */
(function (root) {
  'use strict';
  // prettier-ignore
  const DATA = {"source":{"width":167.89420443018398,"height":133.9498502206415,"web":6.35,"hexSize":18.0975,"clearance":0.15,"woodStem":18.0975,"hexCornerRadius":1.4249999999999998,"metalThickness":6.35,"woodToSteelRatio":2.85,"sourceFile":"full_clearance_v2.json","sourceRevision":"CLEARANCE-V2-95pct","sourceUrl":"https://drive.google.com/file/d/1LLKvhpHqelNUhpqNSI4StXf7yOonllT-/view","originalLogoUrl":"https://github.com/NikVetr/vetr-dev-site/blob/main/motrpac-alphabet/assets/motrpac-M.svg","originalSvgSha":"b38fd32252db9436fcbf4d3349e63544807a15fb","displayTolerance":0.01,"geometryFrame":"Assembled XY; X centered on complete logo, Y upward from its lower bound."},"parts":[{"label":"M A","positive":[[[-52.46781,43.0225],[-51.72094,42.67623],[-50.98728,42.30277],[-49.91374,41.69272],[-49.21741,41.25359],[-48.53766,40.78919],[-47.87543,40.30015],[-47.23159,39.78713],[-46.60701,39.25082],[-46.00255,38.69195],[-45.419,38.11127],[-44.85717,37.50955],[-44.3178,36.88762],[-43.80163,36.24631],[-43.30934,35.58648],[-42.84161,34.90902],[-42.39906,34.21486],[-41.98229,33.50491],[-41.59186,32.78015],[-41.22831,32.04154],[-40.8921,31.29008],[-40.58371,30.52679],[-40.30355,29.75269],[-40.05199,28.96883],[-39.82938,28.17627],[-39.63601,27.37606],[-39.47214,26.5693],[-39.338,25.75707],[-39.23376,24.94046],[-39.15957,24.12057],[-39.11553,23.29851],[-39.10167,22.51015],[-39.11808,21.65232],[-39.19928,20.42023],[-39.34817,19.19447],[-39.48483,18.38265],[-39.6512,17.5764],[-39.95595,16.37983],[-40.3261,15.20186],[-40.76054,14.04604],[-41.25795,12.91589],[-41.81681,11.81483],[-42.43544,10.74621],[-42.88013,10.05342],[-43.34996,9.37742],[-44.10044,8.39688],[-44.90374,7.45915],[-45.75745,6.56706],[-46.35332,5.99903],[-47.28521,5.18894],[-48.26028,4.43138],[-49.27557,3.72865],[-49.97326,3.29167],[-51.04869,2.68496],[-52.15589,2.13837],[-52.91001,1.8082],[-53.67575,1.50593],[-54.84387,1.10573],[-56.03224,0.77045],[-57.23727,0.50108],[-58.4553,0.29846],[-59.27272,0.20077],[-60.50419,0.11065],[-61.52438,0.08743],[-62.56168,0.11144],[-63.79308,0.2025],[-65.01761,0.36121],[-65.8283,0.50436],[-66.63319,0.67718],[-67.82728,0.99151],[-69.00226,1.37109],[-70.15456,1.81478],[-71.28069,2.32122],[-72.01521,2.69296],[-73.09018,3.3005],[-74.13007,3.96628],[-74.80229,4.44151],[-75.77678,5.19982],[-76.4026,5.73466],[-77.30348,6.5791],[-77.87764,7.16905],[-78.69733,8.09251],[-79.46494,9.05969],[-80.17814,10.06765],[-80.83478,11.11335],[-81.24012,11.82988],[-81.79814,12.93136],[-82.29468,14.06189],[-82.72824,15.21804],[-83.0975,16.3963],[-83.40133,17.5931],[-83.56709,18.39948],[-83.70312,19.2114],[-83.85108,20.43727],[-83.93134,21.66942],[-83.9471,22.51015],[-83.93263,23.31562],[-83.88796,24.13764],[-83.81315,24.95747],[-83.70829,25.774],[-83.57353,26.58613],[-83.40904,27.39277],[-83.21506,28.19283],[-82.99184,28.98522],[-82.73968,29.76889],[-82.45893,30.54277],[-82.14996,31.30583],[-81.81318,32.05703],[-81.44906,32.79536],[-81.05808,33.51983],[-80.64077,34.22945],[-80.19769,34.92328],[-79.72944,35.60038],[-79.23665,36.25983],[-78.71999,36.90075],[-78.18015,37.52227],[-77.61785,38.12356],[-77.03387,38.70379],[-76.11894,39.53299],[-75.48423,40.05726],[-74.8307,40.55787],[-74.15923,41.03416],[-73.47073,41.48548],[-72.76613,41.91122],[-72.04637,42.3108],[-71.31244,42.6837],[-70.56531,43.02941],[-70.5504,81.86848],[-69.42626,81.40813],[-68.27883,81.00932],[-67.11149,80.67324],[-65.92766,80.40087],[-65.131,80.25509],[-63.92743,80.09059],[-62.71672,79.99151],[-61.50242,79.95814],[-60.69266,79.97246],[-59.4803,80.04873],[-58.27385,80.19055],[-57.07685,80.39749],[-55.89282,80.66896],[-54.72522,81.00415],[-53.57749,81.40208],[-52.45299,81.86158]]],"negative":[],"innerPositive":[[[-65.131,80.25509],[-65.92766,80.40087],[-66.71854,80.57533],[-67.89176,80.89027],[-69.0462,81.26829],[-69.80372,81.5548],[-70.5504,81.86848],[-70.56531,43.02941],[-71.31244,42.6837],[-72.04637,42.3108],[-72.76613,41.91122],[-73.47073,41.48548],[-74.15923,41.03416],[-74.8307,40.55787],[-75.48423,40.05726],[-76.11894,39.53299],[-77.03387,38.70379],[-77.61785,38.12356],[-78.18015,37.52227],[-78.71999,36.90075],[-79.23665,36.25983],[-79.72944,35.60038],[-80.19769,34.92328],[-80.64077,34.22945],[-81.05808,33.51983],[-81.44906,32.79536],[-81.81318,32.05703],[-82.14996,31.30583],[-82.45893,30.54277],[-82.73968,29.76889],[-82.99184,28.98522],[-83.21506,28.19283],[-83.40904,27.39277],[-83.57353,26.58613],[-83.70829,25.774],[-83.81315,24.95747],[-83.88796,24.13764],[-83.93263,23.31562],[-83.9471,22.51015],[-83.93134,21.66942],[-83.85108,20.43727],[-83.70312,19.2114],[-83.56709,18.39948],[-83.40133,17.5931],[-83.0975,16.3963],[-82.72824,15.21804],[-82.29468,14.06189],[-81.79814,12.93136],[-81.24012,11.82988],[-80.83478,11.11335],[-80.17814,10.06765],[-79.46494,9.05969],[-78.69733,8.09251],[-77.87764,7.16905],[-77.30348,6.5791],[-76.4026,5.73466],[-75.77678,5.19982],[-74.80229,4.44151],[-74.13007,3.96628],[-73.09018,3.3005],[-72.01521,2.69296],[-71.28069,2.32122],[-70.15456,1.81478],[-69.00226,1.37109],[-67.82728,0.99151],[-66.63319,0.67718],[-65.8283,0.50436],[-65.01761,0.36121],[-63.79308,0.2025],[-62.56168,0.11144],[-61.52438,0.08743],[-60.50419,0.11065],[-59.27272,0.20077],[-58.4553,0.29846],[-57.23727,0.50108],[-56.03224,0.77045],[-54.84387,1.10573],[-53.67575,1.50593],[-52.91001,1.8082],[-52.15589,2.13837],[-51.04869,2.68496],[-49.97326,3.29167],[-49.27557,3.72865],[-48.26028,4.43138],[-47.28521,5.18894],[-46.35332,5.99903],[-45.75745,6.56706],[-44.90374,7.45915],[-44.10044,8.39688],[-43.34996,9.37742],[-42.88013,10.05342],[-42.43544,10.74621],[-41.81681,11.81483],[-41.25795,12.91589],[-40.76054,14.04604],[-40.3261,15.20186],[-39.95595,16.37983],[-39.6512,17.5764],[-39.48483,18.38265],[-39.34817,19.19447],[-39.19928,20.42023],[-39.11808,21.65232],[-39.10167,22.51015],[-39.11553,23.29851],[-39.15957,24.12057],[-39.23376,24.94046],[-39.338,25.75707],[-39.47214,26.5693],[-39.63601,27.37606],[-39.82938,28.17627],[-40.05199,28.96883],[-40.30355,29.75269],[-40.58371,30.52679],[-40.8921,31.29008],[-41.22831,32.04154],[-41.59186,32.78015],[-41.98229,33.50491],[-42.39906,34.21486],[-42.84161,34.90902],[-43.30934,35.58648],[-43.80163,36.24631],[-44.3178,36.88762],[-44.85717,37.50955],[-45.419,38.11127],[-46.00255,38.69195],[-46.60701,39.25082],[-47.23159,39.78713],[-47.87543,40.30015],[-48.53766,40.78919],[-49.21741,41.25359],[-49.91374,41.69272],[-50.98728,42.30277],[-51.72094,42.67623],[-52.46781,43.0225],[-52.45299,81.86158],[-53.19991,81.54847],[-53.95765,81.26253],[-55.11238,80.8854],[-55.89282,80.66896],[-56.68056,80.48085],[-57.47458,80.32131],[-58.18681,80.20398],[-58.19738,31.7089],[-57.04795,31.70711],[-56.89168,31.69184],[-56.70416,31.65223],[-56.45264,31.55919],[-56.22056,31.42484],[-56.01723,31.25563],[-55.84295,31.0518],[-51.3197,23.22867],[-51.20711,22.94375],[-51.15181,22.64241],[-51.1559,22.33607],[-51.21921,22.03632],[-51.28638,21.86071],[-51.35725,21.72265],[-55.81893,14.00295],[-55.93589,13.85111],[-56.07043,13.71461],[-56.22056,13.59546],[-56.38404,13.49542],[-56.55847,13.41599],[-56.74125,13.35832],[-56.92969,13.32329],[-57.12098,13.31141],[-65.96249,13.31183],[-66.15709,13.32846],[-66.34461,13.36807],[-66.52594,13.43016],[-66.72843,13.53117],[-66.88711,13.63868],[-67.03154,13.76467],[-67.15961,13.90727],[-67.27131,14.06748],[-71.76239,21.86071],[-71.82956,22.03632],[-71.86927,22.18823],[-71.89665,22.37424],[-71.90238,22.53115],[-71.88866,22.71867],[-71.86014,22.87307],[-71.80597,23.05311],[-71.74456,23.19762],[-67.20794,31.04883],[-67.03414,31.25306],[-66.82821,31.42484],[-66.59613,31.55919],[-66.34461,31.65223],[-66.15709,31.69184],[-66.00082,31.70711],[-64.84738,31.7089],[-64.83681,80.20945]]],"innerNegative":[],"center":[-61.52438,22.51015]},{"label":"M B","positive":[[[-49.73703,92.41426],[-50.44559,91.99514],[-51.16906,91.60232],[-51.90646,91.23631],[-52.6568,90.89763],[-53.41907,90.58671],[-54.19223,90.30399],[-55.37014,89.93358],[-56.16596,89.72292],[-56.96898,89.54161],[-58.18464,89.32521],[-59.0009,89.21828],[-59.82054,89.14137],[-61.0539,89.08255],[-62.28864,89.09171],[-63.1107,89.13558],[-63.93061,89.2096],[-64.74724,89.31366],[-65.5595,89.44763],[-66.76731,89.70426],[-67.56387,89.91212],[-68.35227,90.14908],[-69.13143,90.41482],[-69.90032,90.70898],[-70.65789,91.03118],[-71.40312,91.38096],[-72.49564,91.95632],[-73.20567,92.37294],[-73.89993,92.81535],[-74.57749,93.28294],[-75.23742,93.77508],[-76.19234,94.55788],[-76.80438,95.10845],[-77.3958,95.68111],[-78.24252,96.57984],[-78.77896,97.2043],[-79.29212,97.84803],[-79.7813,98.51016],[-80.24584,99.18981],[-80.8951,100.2401],[-81.29539,100.95947],[-81.669,101.69304],[-82.17831,102.81788],[-82.48311,103.58261],[-82.75963,104.35801],[-83.12059,105.53885],[-83.416,106.73775],[-83.57607,107.54528],[-83.70639,108.35813],[-83.80679,109.17523],[-83.87712,109.99545],[-83.9173,110.81771],[-83.9277,111.50073],[-83.90701,112.46387],[-83.82003,113.69557],[-83.72442,114.51324],[-83.5249,115.73178],[-83.25861,116.93749],[-82.92635,118.12671],[-82.66868,118.90859],[-82.22881,120.06235],[-81.7261,121.19015],[-81.35679,121.9259],[-80.75282,123.00287],[-80.09048,124.04496],[-79.37178,125.04902],[-78.8624,125.69574],[-78.0547,126.62969],[-77.48818,127.227],[-76.59827,128.08298],[-75.66258,128.88868],[-74.68397,129.64164],[-74.00916,130.11319],[-73.31751,130.55966],[-72.25046,131.181],[-71.15083,131.74266],[-70.02195,132.24295],[-69.2548,132.54161],[-68.08482,132.93631],[-66.89488,133.26601],[-65.6886,133.5297],[-64.46963,133.7266],[-63.65176,133.82044],[-62.41988,133.90478],[-61.50499,133.92345],[-60.36242,133.89432],[-59.13146,133.79747],[-57.90769,133.63301],[-57.09768,133.48604],[-56.29361,133.30944],[-55.10101,132.9895],[-53.92783,132.6044],[-53.15826,132.31203],[-52.02532,131.82102],[-51.28579,131.45934],[-50.20262,130.86655],[-49.49936,130.4386],[-48.47509,129.74902],[-47.49034,129.0041],[-46.54808,128.20609],[-45.94494,127.64579],[-45.07979,126.76478],[-44.53055,126.15156],[-44.00418,125.51858],[-43.25908,124.53396],[-42.56931,123.50982],[-41.93696,122.44926],[-41.54824,121.72358],[-41.18643,120.98411],[-40.85201,120.23186],[-40.54542,119.46784],[-40.13864,118.30201],[-39.90338,117.5131],[-39.69723,116.71609],[-39.44321,115.50774],[-39.25608,114.28723],[-39.13643,113.05828],[-39.09433,112.23612],[-39.08227,111.50073],[-39.08783,111.00137],[-39.12127,110.17881],[-39.22798,108.94866],[-39.33667,108.13263],[-39.47525,107.32114],[-17.21175,91.99522],[-18.22811,91.32991],[-19.20696,90.61053],[-20.1454,89.83919],[-21.0407,89.01817],[-21.89022,88.14987],[-22.4299,87.54598],[-23.19766,86.60461],[-23.91331,85.62304],[-24.57475,84.60415],[-25.18004,83.55093],[-25.72741,82.46648],[-26.21524,81.35398],[-26.64211,80.2167],[-27.00677,79.05796],[-27.21477,78.27523],[-27.47344,77.08833]]],"negative":[],"innerPositive":[[[-21.61229,88.4444],[-20.74723,89.29722],[-20.1454,89.83919],[-19.5244,90.35908],[-18.55871,91.09602],[-17.89335,91.55779],[-17.21175,91.99522],[-39.47525,107.32114],[-39.33667,108.13263],[-39.22798,108.94866],[-39.12127,110.17881],[-39.08783,111.00137],[-39.08227,111.50073],[-39.09433,112.23612],[-39.13643,113.05828],[-39.25608,114.28723],[-39.44321,115.50774],[-39.69723,116.71609],[-39.90338,117.5131],[-40.13864,118.30201],[-40.54542,119.46784],[-40.85201,120.23186],[-41.18643,120.98411],[-41.54824,121.72358],[-41.93696,122.44926],[-42.56931,123.50982],[-43.25908,124.53396],[-44.00418,125.51858],[-44.53055,126.15156],[-45.07979,126.76478],[-45.94494,127.64579],[-46.54808,128.20609],[-47.49034,129.0041],[-48.47509,129.74902],[-49.49936,130.4386],[-50.20262,130.86655],[-51.28579,131.45934],[-52.02532,131.82102],[-53.15826,132.31203],[-53.92783,132.6044],[-55.10101,132.9895],[-56.29361,133.30944],[-57.09768,133.48604],[-57.90769,133.63301],[-59.13146,133.79747],[-60.36242,133.89432],[-61.50499,133.92345],[-62.41988,133.90478],[-63.65176,133.82044],[-64.46963,133.7266],[-65.6886,133.5297],[-66.89488,133.26601],[-68.08482,132.93631],[-69.2548,132.54161],[-70.02195,132.24295],[-71.15083,131.74266],[-72.25046,131.181],[-73.31751,130.55966],[-74.00916,130.11319],[-74.68397,129.64164],[-75.66258,128.88868],[-76.59827,128.08298],[-77.48818,127.227],[-78.0547,126.62969],[-78.8624,125.69574],[-79.37178,125.04902],[-80.09048,124.04496],[-80.75282,123.00287],[-81.35679,121.9259],[-81.7261,121.19015],[-82.22881,120.06235],[-82.66868,118.90859],[-82.92635,118.12671],[-83.25861,116.93749],[-83.5249,115.73178],[-83.72442,114.51324],[-83.82003,113.69557],[-83.90701,112.46387],[-83.9277,111.50073],[-83.90098,110.4064],[-83.84572,109.58502],[-83.76034,108.76622],[-83.57607,107.54528],[-83.416,106.73775],[-83.12059,105.53885],[-82.75963,104.35801],[-82.48311,103.58261],[-82.17831,102.81788],[-81.84565,102.06485],[-81.29539,100.95947],[-80.8951,100.2401],[-80.24584,99.18981],[-79.7813,98.51016],[-79.29212,97.84803],[-78.51361,96.8896],[-77.68353,95.97549],[-77.10272,95.39207],[-76.19234,94.55788],[-75.5605,94.03016],[-74.90971,93.52598],[-74.24086,93.04603],[-73.55483,92.59096],[-72.49564,91.95632],[-71.77079,91.56605],[-70.65789,91.03118],[-69.90032,90.70898],[-68.74307,90.27837],[-67.56387,89.91212],[-66.76731,89.70426],[-65.96365,89.52578],[-64.83482,89.32728],[-64.83199,102.30198],[-65.98142,102.30377],[-66.13769,102.31904],[-66.32521,102.35865],[-66.57673,102.45168],[-66.80882,102.58604],[-67.01474,102.75782],[-67.18642,102.95907],[-71.708,110.77895],[-71.82125,111.06362],[-71.87388,111.33029],[-71.87756,111.633],[-71.83145,111.90086],[-71.75838,112.11503],[-71.67213,112.28823],[-67.25191,119.9434],[-67.14248,120.10075],[-67.01215,120.24621],[-66.83998,120.39307],[-66.67898,120.49705],[-66.50654,120.58071],[-66.32169,120.64378],[-66.09968,120.68759],[-65.90839,120.69947],[-57.10159,120.69947],[-56.80029,120.67003],[-56.54248,120.5962],[-56.33099,120.49705],[-56.10933,120.34612],[-55.91649,120.15976],[-55.75996,119.94651],[-51.33785,112.28823],[-51.22466,112.04712],[-51.15338,111.7886],[-51.12699,111.52173],[-51.14683,111.25065],[-51.2118,110.99047],[-51.31996,110.74508],[-52.2412,109.14857],[-21.85757,88.18447]],[[-58.18464,89.32521],[-56.96898,89.54161],[-55.76708,89.8246],[-54.58258,90.17332],[-53.80435,90.4418],[-52.6568,90.89763],[-51.90646,91.23631],[-50.80552,91.79541],[-49.73703,92.41426],[-27.47344,77.08833],[-27.21477,78.27523],[-27.00677,79.05796],[-26.77063,79.83267],[-26.50668,80.59834],[-26.21524,81.35398],[-25.89671,82.09861],[-25.61567,82.69816],[-55.57697,103.37085],[-55.79953,102.99353],[-55.97084,102.78251],[-56.10933,102.65534],[-56.23286,102.56445],[-56.50681,102.41936],[-56.75918,102.34007],[-56.99027,102.30606],[-58.18199,102.30198],[-58.18482,89.32519]]],"innerNegative":[],"center":[-61.50499,111.50073]},{"label":"M C","positive":[[[24.19807,72.49194],[24.44298,71.28171],[24.62091,70.05982],[24.73131,68.83],[24.76721,68.00755],[24.77437,67.44093],[24.76442,66.77278],[24.72479,65.9505],[24.60882,64.72119],[24.42536,63.50013],[24.17496,62.29102],[23.85839,61.09752],[23.47659,59.92326],[23.03074,58.7718],[22.52218,57.64663],[21.95245,56.55115],[21.32328,55.4887],[20.63658,54.4625],[19.89444,53.47565],[19.09909,52.53115],[18.25297,51.63186],[17.35862,50.78051],[16.41876,49.97969],[15.43624,49.23182],[14.41405,48.53916],[13.35528,47.90382],[12.26314,47.32773],[11.14094,46.81263],[9.99209,46.36009],[8.82008,45.97147],[7.62844,45.64795],[6.42081,45.39053],[5.20083,45.19997],[3.97222,45.07685],[3.15018,45.03244],[2.35166,45.01821],[1.50399,45.03424],[0.27185,45.11488],[-0.95397,45.26321],[-1.76585,45.39951],[-2.97292,45.65958],[-4.16384,45.98571],[-5.335,46.3769],[-6.10304,46.67326],[-7.23342,47.17015],[-7.97106,47.53566],[-9.05113,48.13407],[-10.09662,48.79104],[-11.10437,49.50455],[-12.07131,50.27246],[-12.69181,50.81347],[-13.58429,51.66678],[-14.42844,52.56792],[-14.96309,53.19391],[-15.7211,54.16863],[-16.19612,54.841],[-16.86158,55.8811],[-17.46878,56.95625],[-17.8403,57.69089],[-18.34639,58.81718],[-18.78972,59.96962],[-19.04973,60.75071],[-19.38555,61.93894],[-19.65546,63.14384],[-19.79837,63.95458],[-19.9567,65.17915],[-20.04738,66.41059],[-20.07106,67.44093],[-20.0626,68.05671],[-20.02489,68.87909],[-19.9118,70.10866],[-19.79887,70.92412],[-19.65608,71.73487],[-19.38634,72.93982],[-19.05068,74.12809],[-18.79078,74.90922],[-18.50239,75.68029],[-18.18588,76.44025],[-17.84169,77.18808],[-17.27452,78.28489],[-16.64784,79.3488],[-16.19792,80.03821],[-15.72299,80.71065],[-15.2237,81.36519],[-14.70072,82.00097],[-13.87338,82.91757],[-12.99684,83.78724],[-12.38645,84.33964],[-11.7562,84.86926],[-10.77543,85.61943],[-9.75486,86.31447],[-9.05389,86.74616],[-8.33754,87.15182],[-7.60679,87.53092],[-6.86261,87.88294],[-6.10601,88.2074],[-5.33801,88.50387],[-4.1669,88.89522],[-3.37496,89.12005],[-2.5753,89.31565],[-1.769,89.48177],[-0.95714,89.61817],[-0.14082,89.72469],[0.67885,89.80116],[1.91225,89.85934],[2.73549,89.86036],[3.5582,89.83116],[4.3793,89.77178],[5.19766,89.6823],[6.41766,89.49191],[7.22437,89.3278],[8.02451,89.13418],[9.21006,88.78901],[9.98908,88.52286],[10.75782,88.2283],[11.51522,87.90572],[12.26027,87.55554],[13.35249,86.97961],[31.98407,100.92747],[32.28967,99.75177],[32.6585,98.59436],[33.08946,97.45861],[33.58129,96.34787],[34.13256,95.26539],[34.74164,94.21436],[35.17894,93.53267],[35.88032,92.54085],[36.63438,91.58847],[37.43892,90.67832],[38.29156,89.81308],[39.18981,88.99528],[40.13103,88.22733],[41.11246,87.51147],[42.13122,86.84982],[42.82965,86.4398]]],"negative":[],"innerPositive":[[[-17.84169,77.18808],[-18.34762,76.06173],[-18.79078,74.90922],[-19.16983,73.73408],[-19.48362,72.53984],[-19.73119,71.33015],[-19.9118,70.10866],[-20.02489,68.87909],[-20.0626,68.05671],[-20.07106,67.44093],[-20.04738,66.41059],[-19.9567,65.17915],[-19.79837,63.95458],[-19.65546,63.14384],[-19.38555,61.93894],[-19.04973,60.75071],[-18.78972,59.96962],[-18.34639,58.81718],[-17.8403,57.69089],[-17.46878,56.95625],[-16.86158,55.8811],[-16.19612,54.841],[-15.7211,54.16863],[-14.96309,53.19391],[-14.42844,52.56792],[-13.58429,51.66678],[-12.69181,50.81347],[-12.07131,50.27246],[-11.10437,49.50455],[-10.09662,48.79104],[-9.05113,48.13407],[-7.97106,47.53566],[-7.23342,47.17015],[-6.10304,46.67326],[-5.335,46.3769],[-4.16384,45.98571],[-2.97292,45.65958],[-1.76585,45.39951],[-0.95397,45.26321],[0.27185,45.11488],[1.50399,45.03424],[2.35166,45.01821],[3.5614,45.05087],[4.79207,45.15141],[5.60863,45.25602],[6.8249,45.46894],[8.02761,45.74849],[9.2131,46.09383],[10.37779,46.5039],[11.14094,46.81263],[11.89225,47.14917],[12.99478,47.70512],[14.06503,48.32091],[15.09977,48.99469],[16.09585,49.7244],[16.73693,50.24087],[17.35862,50.78051],[18.25297,51.63186],[18.82257,52.22622],[19.36997,52.8411],[20.14785,53.80004],[20.87175,54.80034],[21.53949,55.83898],[22.14905,56.9128],[22.52218,57.64663],[22.86811,58.39365],[23.33503,59.53673],[23.61104,60.31232],[23.85839,61.09752],[24.17496,62.29102],[24.3493,63.09558],[24.49398,63.906],[24.655,65.13023],[24.72479,65.9505],[24.76442,66.77278],[24.77384,67.59597],[24.75304,68.41894],[24.66523,69.65058],[24.50977,70.87552],[24.36876,71.68659],[24.19807,72.49194],[42.82965,86.4398],[42.13122,86.84982],[41.44804,87.2848],[40.45385,87.98281],[39.81269,88.47763],[39.18981,88.99528],[38.58604,89.53508],[38.14176,89.9597],[11.4526,70.07514],[12.5197,68.22684],[12.63198,67.98732],[12.70326,67.7288],[12.7297,67.45828],[12.70393,67.15665],[12.63198,66.89454],[12.5188,66.65343],[8.07824,58.96575],[7.88834,58.72534],[7.65549,58.52624],[7.38849,58.37599],[7.09746,58.28027],[6.94273,58.25363],[6.75323,58.24218],[-2.0901,58.2427],[-2.35304,58.27163],[-2.57828,58.33346],[-2.78868,58.4262],[-3.01106,58.56947],[-3.23443,58.77915],[-3.41298,59.0281],[-7.81548,66.65343],[-7.94153,66.93067],[-8.0065,67.19085],[-8.02639,67.45828],[-8.00061,67.72521],[-7.92993,67.9839],[-7.81638,68.22684],[-6.91213,69.79309],[-17.78783,77.2971]],[[33.9423,95.62288],[33.58129,96.34787],[33.24671,97.08542],[32.7953,98.2132],[32.52859,98.97792],[32.28967,99.75177],[31.98407,100.92747],[13.35249,86.97961],[12.62784,87.37026],[11.51522,87.90572],[10.75782,88.2283],[9.98908,88.52286],[9.21006,88.78901],[8.02451,89.13418],[7.22437,89.3278],[6.41766,89.49191],[5.60546,89.62631],[4.78889,89.7308],[3.5582,89.83116],[2.73549,89.86036],[1.91225,89.85934],[1.08961,89.8281],[0.26866,89.76669],[-0.95714,89.61817],[-2.17291,89.40241],[-2.97603,89.22152],[-3.77196,89.01127],[-4.55964,88.77194],[-5.33801,88.50387],[-6.4858,88.04864],[-7.23631,87.71034],[-7.9739,87.34472],[-8.69758,86.95228],[-9.40636,86.53353],[-10.43952,85.85734],[-11.10693,85.37539],[-11.7562,84.86926],[-12.69418,84.06624],[-13.29433,83.50273],[-14.01107,82.77055],[-3.57636,75.57081],[-3.39337,75.88671],[-3.28584,76.04095],[-3.1555,76.18641],[-2.98039,76.33543],[-2.75459,76.47323],[-2.542,76.56083],[-2.31891,76.61653],[-2.0901,76.63916],[6.87002,76.63533],[7.05635,76.61023],[7.24184,76.56196],[7.42009,76.49153],[7.58847,76.39996],[7.74448,76.28862],[7.8858,76.15915],[8.01036,76.01348],[8.10458,75.87349],[34.13254,95.26543]]],"innerNegative":[],"center":[2.35166,67.44093]},{"label":"M D","positive":[[[52.45493,91.02047],[51.70828,91.36722],[50.97486,91.74113],[50.25566,92.14172],[49.55165,92.56844],[48.86378,93.02072],[48.19298,93.49794],[47.54014,93.99946],[46.90616,94.52461],[45.99239,95.35508],[45.40921,95.93613],[44.84775,96.5382],[44.30878,97.16047],[43.79301,97.8021],[43.30114,98.46224],[42.83383,99.13999],[42.39172,99.83443],[41.97539,100.54464],[41.58542,101.26965],[41.22233,102.00849],[40.8866,102.76015],[40.57869,103.52364],[40.29901,104.29791],[40.04794,105.08193],[39.82582,105.87463],[39.63296,106.67496],[39.4696,107.48182],[39.33596,108.29414],[39.23224,109.11082],[39.15857,109.93075],[39.11504,110.75284],[39.10167,111.52713],[39.11863,112.39903],[39.20059,113.63107],[39.29287,114.44912],[39.48742,115.66846],[39.7488,116.87525],[40.07622,118.06582],[40.3307,118.84873],[40.76586,120.00428],[41.26398,121.13411],[41.63029,121.87136],[42.22987,122.95078],[42.88796,123.99557],[43.60256,125.00254],[44.37151,125.96864],[44.9132,126.58856],[45.76747,127.48012],[46.66952,128.3233],[47.29609,128.85727],[48.27163,129.61422],[49.28736,130.31632],[49.98533,130.75285],[51.06114,131.35889],[51.79618,131.72961],[52.92301,132.23449],[54.07592,132.67657],[54.8573,132.93574],[56.04589,133.27028],[57.25108,133.53888],[58.06198,133.68091],[59.28672,133.83792],[60.51825,133.92727],[61.52438,133.94985],[62.57573,133.92519],[63.80708,133.83336],[65.03151,133.67388],[65.84211,133.53021],[67.04676,133.25917],[68.23467,132.92223],[69.01552,132.66149],[70.16754,132.21708],[70.92121,131.88586],[72.02765,131.33773],[72.74778,130.93882],[73.79931,130.29158],[74.81362,129.58743],[75.78764,128.82852],[76.7184,128.01714],[77.31348,127.44828],[77.88727,126.85796],[78.70637,125.93399],[79.47337,124.96633],[80.18594,123.95792],[80.62968,123.26451],[81.24682,122.19503],[81.80415,121.0932],[82.29998,119.96235],[82.73281,118.80593],[82.98571,118.02251],[83.31072,116.83128],[83.56966,115.62397],[83.70519,114.81197],[83.85238,113.586],[83.93186,112.35379],[83.9471,111.52713],[83.93212,110.7076],[83.88693,109.8856],[83.81161,109.06582],[83.70623,108.24936],[83.57096,107.43731],[83.40597,106.63078],[83.21149,105.83084],[82.98777,105.03859],[82.73512,104.25508],[82.45389,103.48137],[82.14443,102.71851],[81.80719,101.96752],[81.4426,101.22942],[81.05117,100.5052],[80.63341,99.79583],[80.1899,99.10228],[79.72122,98.42548],[79.22802,97.76634],[78.71096,97.12574],[78.17072,96.50456],[77.60805,95.90363],[77.0237,95.32376],[76.41846,94.76573],[75.79314,94.23029],[75.14859,93.71816],[74.48567,93.23005],[73.80528,92.76659],[73.10834,92.32843],[72.39578,91.91614],[71.66857,91.53029],[70.55243,91.0022],[70.51335,52.32234],[69.76686,52.6365],[68.62709,53.05668],[67.46622,53.41452],[66.28769,53.70897],[65.09493,53.93916],[63.89146,54.10442],[62.68081,54.20426],[61.46653,54.23839],[60.25218,54.20671],[59.44433,54.14907],[58.23779,54.008],[57.04065,53.80181],[55.85644,53.53108],[54.68863,53.19662],[53.54064,52.79941],[52.41585,52.34061]]],"negative":[],"innerPositive":[[[65.09493,53.93916],[66.28769,53.70897],[67.07517,53.51976],[67.85531,53.30224],[68.62709,53.05668],[69.38949,52.78341],[70.51335,52.32234],[70.55243,91.0022],[71.66857,91.53029],[72.39578,91.91614],[73.10834,92.32843],[73.80528,92.76659],[74.48567,93.23005],[75.14859,93.71816],[75.79314,94.23029],[76.41846,94.76573],[77.0237,95.32376],[77.60805,95.90363],[78.17072,96.50456],[78.71096,97.12574],[79.22802,97.76634],[79.72122,98.42548],[80.1899,99.10228],[80.63341,99.79583],[81.05117,100.5052],[81.4426,101.22942],[81.80719,101.96752],[82.14443,102.71851],[82.45389,103.48137],[82.73512,104.25508],[82.98777,105.03859],[83.21149,105.83084],[83.40597,106.63078],[83.57096,107.43731],[83.70623,108.24936],[83.81161,109.06582],[83.88693,109.8856],[83.93212,110.7076],[83.9471,111.52713],[83.93186,112.35379],[83.85238,113.586],[83.70519,114.81197],[83.56966,115.62397],[83.31072,116.83128],[82.98571,118.02251],[82.73281,118.80593],[82.29998,119.96235],[81.80415,121.0932],[81.24682,122.19503],[80.62968,123.26451],[80.18594,123.95792],[79.47337,124.96633],[78.70637,125.93399],[77.88727,126.85796],[77.31348,127.44828],[76.7184,128.01714],[75.78764,128.82852],[74.81362,129.58743],[73.79931,130.29158],[72.74778,130.93882],[72.02765,131.33773],[70.92121,131.88586],[70.16754,132.21708],[69.01552,132.66149],[68.23467,132.92223],[67.04676,133.25917],[65.84211,133.53021],[65.03151,133.67388],[63.80708,133.83336],[62.57573,133.92519],[61.52438,133.94985],[60.51825,133.92727],[59.28672,133.83792],[58.06198,133.68091],[57.25108,133.53888],[56.04589,133.27028],[54.8573,132.93574],[54.07592,132.67657],[52.92301,132.23449],[51.79618,131.72961],[51.06114,131.35889],[49.98533,130.75285],[49.28736,130.31632],[48.27163,129.61422],[47.29609,128.85727],[46.66952,128.3233],[45.76747,127.48012],[44.9132,126.58856],[44.37151,125.96864],[43.60256,125.00254],[42.88796,123.99557],[42.22987,122.95078],[41.63029,121.87136],[41.26398,121.13411],[40.76586,120.00428],[40.3307,118.84873],[40.07622,118.06582],[39.7488,116.87525],[39.48742,115.66846],[39.29287,114.44912],[39.20059,113.63107],[39.11863,112.39903],[39.10167,111.52713],[39.11504,110.75284],[39.15857,109.93075],[39.28035,108.702],[39.39905,107.88737],[39.54757,107.07764],[39.82582,105.87463],[40.16988,104.68877],[40.57869,103.52364],[41.05101,102.38278],[41.40048,101.6374],[41.75607,100.94528],[52.42344,108.89293],[51.35634,110.74122],[51.24406,110.98074],[51.17278,111.23926],[51.14634,111.50978],[51.16623,111.77721],[51.23119,112.03739],[51.35725,112.31463],[55.77936,119.97292],[55.93829,120.18892],[56.12873,120.37252],[56.32034,120.50611],[56.56188,120.6226],[56.81969,120.69643],[57.12098,120.72587],[65.92779,120.72587],[66.15347,120.70935],[66.34109,120.67018],[66.52256,120.6085],[66.69519,120.52524],[66.85644,120.42163],[67.00656,120.2967],[67.15961,120.13001],[67.27131,119.9698],[71.76239,112.17657],[71.82956,112.00096],[71.86927,111.84905],[71.89665,111.66304],[71.90238,111.50613],[71.88866,111.31861],[71.86014,111.16421],[71.80597,110.98417],[71.74456,110.83966],[67.20794,102.98845],[67.03414,102.78422],[66.82821,102.61244],[66.59613,102.47809],[66.34461,102.38505],[66.15709,102.34544],[66.00082,102.33017],[64.84776,102.32838],[64.8392,53.97899]],[[45.99239,95.35508],[46.5965,94.79583],[47.54014,93.99946],[48.52619,93.25625],[49.20564,92.79142],[50.25566,92.14172],[50.97486,91.74113],[51.70828,91.36722],[52.45493,91.02047],[52.41585,52.34061],[53.16297,52.65326],[53.92089,52.93872],[55.07586,53.31513],[55.85644,53.53108],[56.64431,53.7187],[57.43843,53.87774],[58.18921,54.00054],[58.19776,102.32838],[57.0443,102.33035],[56.81969,102.35784],[56.6342,102.4061],[56.38404,102.51241],[56.13157,102.67944],[55.93589,102.8681],[55.77146,103.09458],[45.72912,95.61261]]],"innerNegative":[],"center":[61.52438,111.52713]},{"label":"M E","positive":[[[83.9313,22.46786],[83.93135,22.42272],[83.89966,21.23099],[83.79984,19.99776],[83.63214,18.7719],[83.48289,17.96061],[83.20331,16.75535],[82.85768,15.56733],[82.59107,14.7867],[82.13779,13.63545],[81.80061,12.8826],[81.2435,11.77786],[80.62631,10.70552],[79.9509,9.66886],[79.4693,8.99914],[78.70154,8.02889],[77.88142,7.10247],[77.30683,6.51061],[76.40509,5.66343],[75.77856,5.12684],[74.80283,4.36607],[74.12966,3.88929],[73.08817,3.22135],[72.37406,2.80842],[71.27563,2.23896],[70.14746,1.73096],[68.99299,1.28596],[68.21046,1.02497],[67.01999,0.68788],[65.81274,0.41697],[64.59239,0.21306],[63.77338,0.11467],[62.53946,0.02371],[61.50863,-0.0],[60.47781,0.02371],[59.24388,0.11467],[58.42487,0.21306],[57.20452,0.41697],[55.99727,0.68788],[54.8068,1.02497],[53.63674,1.4272],[52.8698,1.73096],[51.74163,2.23896],[51.00583,2.61188],[49.92909,3.22135],[48.8876,3.88929],[47.88454,4.61366],[47.2387,5.12684],[46.61217,5.66343],[45.71043,6.51061],[44.8568,7.40623],[44.31572,8.02889],[43.54796,8.99914],[42.83488,10.01025],[42.39095,10.70552],[41.77376,11.77786],[41.39557,12.51096],[40.87947,13.63545],[40.42619,14.7867],[40.03709,15.96119],[39.71337,17.15536],[39.53438,17.96061],[39.38512,18.7719],[39.21743,19.99776],[39.1176,21.23099],[39.08591,22.42272],[39.09947,23.29265],[39.17659,24.52752],[39.32171,25.75625],[39.45602,26.57014],[39.71337,27.78035],[40.03709,28.97452],[40.28929,29.75993],[40.72133,30.91932],[41.21665,32.05311],[41.58129,32.79305],[42.17866,33.87656],[42.83488,34.92546],[43.30408,35.60393],[44.05387,36.58814],[44.8568,37.52948],[45.71043,38.42511],[46.30641,38.99544],[47.2387,39.80887],[48.21443,40.56965],[48.8876,41.04642],[49.92909,41.71436],[51.00583,42.32384],[51.74163,42.69675],[52.8698,43.20476],[54.02427,43.64976],[54.8068,43.91075],[55.99727,44.24784],[57.20452,44.51875],[58.42487,44.72265],[59.24388,44.82105],[60.47781,44.91201],[61.50863,44.93572],[62.53946,44.91201],[63.77338,44.82105],[65.0004,44.66217],[65.81274,44.51875],[67.01999,44.24784],[67.81572,44.03041],[68.99299,43.64976],[70.14746,43.20476],[71.27563,42.69675],[72.01143,42.32384],[73.08817,41.71436],[74.12966,41.04642],[74.80283,40.56965],[75.77856,39.80887],[76.71085,38.99544],[77.30683,38.42511],[78.16046,37.52948],[78.70154,36.90682],[79.4693,35.93658],[79.9509,35.26686],[80.62631,34.2302],[81.2435,33.15786],[81.62169,32.42476],[82.13779,31.30027],[82.59107,30.14902],[82.98017,28.97452],[83.30389,27.78035],[83.48289,26.9751],[83.63214,26.16381],[83.79984,24.93796],[83.89966,23.70472]]],"negative":[],"innerPositive":[[[58.01686,44.66217],[56.80046,44.43585],[55.99727,44.24784],[54.8068,43.91075],[54.02427,43.64976],[53.25187,43.36016],[52.11455,42.873],[51.37202,42.51368],[50.6432,42.1273],[49.92909,41.71436],[48.8876,41.04642],[48.21443,40.56965],[47.55926,40.06844],[46.92297,39.54346],[46.0058,38.71301],[45.13584,37.83324],[44.5834,37.22064],[44.05387,36.58814],[43.30408,35.60393],[42.83488,34.92546],[42.39095,34.2302],[41.9729,33.51907],[41.39557,32.42476],[40.87947,31.30027],[40.57021,30.53553],[40.28929,29.75993],[39.92187,28.57847],[39.71337,27.78035],[39.45602,26.57014],[39.32171,25.75625],[39.17659,24.52752],[39.1176,23.70472],[39.08591,22.513],[39.09947,21.64306],[39.17659,20.4082],[39.2658,19.58813],[39.45602,18.36557],[39.71337,17.15536],[40.03709,15.96119],[40.28929,15.17579],[40.72133,14.0164],[41.21665,12.8826],[41.77376,11.77786],[42.39095,10.70552],[42.83488,10.01025],[43.54796,8.99914],[44.31572,8.02889],[44.8568,7.40623],[45.71043,6.51061],[46.61217,5.66343],[47.2387,5.12684],[47.88454,4.61366],[48.8876,3.88929],[49.92909,3.22135],[51.00583,2.61188],[51.74163,2.23896],[52.8698,1.73096],[53.63674,1.4272],[54.8068,1.02497],[55.99727,0.68788],[57.20452,0.41697],[58.42487,0.21306],[59.24388,0.11467],[60.47781,0.02371],[61.50863,-0.0],[62.53946,0.02371],[63.77338,0.11467],[64.59239,0.21306],[65.81274,0.41697],[67.01999,0.68788],[68.21046,1.02497],[68.99299,1.28596],[70.14746,1.73096],[71.27563,2.23896],[72.37406,2.80842],[73.08817,3.22135],[74.12966,3.88929],[74.80283,4.36607],[75.77856,5.12684],[76.40509,5.66343],[77.30683,6.51061],[77.88142,7.10247],[78.70154,8.02889],[79.4693,8.99914],[79.9509,9.66886],[80.62631,10.70552],[81.2435,11.77786],[81.80061,12.8826],[82.13779,13.63545],[82.59107,14.7867],[82.85768,15.56733],[83.20331,16.75535],[83.48289,17.96061],[83.63214,18.7719],[83.79984,19.99776],[83.89966,21.23099],[83.93135,22.42272],[83.91779,23.29265],[83.87395,24.11639],[83.79984,24.93796],[83.63214,26.16381],[83.39709,27.37855],[83.20331,28.18037],[82.98017,28.97452],[82.59107,30.14902],[82.29594,30.91932],[81.80061,32.05311],[81.2435,33.15786],[80.8386,33.87656],[80.18238,34.92546],[79.71318,35.60393],[78.96339,36.58814],[78.43386,37.22064],[77.59685,38.13182],[77.01146,38.71301],[76.40509,39.27229],[75.77856,39.80887],[74.80283,40.56965],[74.12966,41.04642],[73.43941,41.49812],[72.37406,42.1273],[71.27563,42.69675],[70.52661,43.04235],[69.38052,43.50851],[68.60292,43.78385],[67.41886,44.14278],[66.61926,44.34554],[65.81274,44.51875],[64.83756,44.68631],[64.83526,31.66661],[65.98506,31.66482],[66.14133,31.64955],[66.32886,31.60994],[66.57707,31.51845],[66.80946,31.38464],[67.01579,31.21334],[67.19006,31.00952],[71.71165,23.18963],[71.8249,22.90497],[71.87752,22.6383],[71.88089,22.33195],[71.82591,22.03426],[71.76203,21.85355],[71.67577,21.68036],[67.25556,14.02519],[67.14386,13.86498],[66.99081,13.69829],[66.84068,13.57336],[66.64897,13.45313],[66.47455,13.3737],[66.32534,13.32481],[66.13772,13.28564],[65.94673,13.26954],[57.07053,13.26954],[56.80393,13.29856],[56.54613,13.37239],[56.30144,13.49075],[56.08352,13.64704],[55.89761,13.83523],[55.74399,14.05503],[51.3236,21.71221],[51.22831,21.92146],[51.16449,22.14237],[51.13606,22.33559],[51.13352,22.56551],[51.15636,22.75214],[51.19236,22.90497],[51.25523,23.08216],[51.3236,23.22351],[55.74307,30.87911],[55.87114,31.06788],[56.02911,31.23993],[56.23955,31.40615],[56.47514,31.53427],[56.7255,31.61968],[56.87954,31.65008],[57.06688,31.66609],[58.18526,31.66661],[58.18756,44.68747]]],"innerNegative":[],"center":[61.50863,22.46786]}],"metal":[[[64.69778,102.47838],[65.96066,102.47881],[66.2358,102.51247],[66.46727,102.5852],[66.68306,102.69614],[66.87689,102.84208],[67.04315,103.01879],[67.16005,103.19088],[71.5786,110.8449],[71.65221,111.00191],[71.7062,111.1667],[71.73977,111.33683],[71.75243,111.50978],[71.73977,111.71743],[71.7062,111.88756],[71.65221,112.05236],[71.5786,112.20937],[67.12389,119.92262],[67.02128,120.06242],[66.90245,120.18871],[66.74093,120.31983],[66.59291,120.41017],[66.43501,120.48186],[66.26958,120.53383],[66.09905,120.56533],[65.92596,120.57588],[57.08811,120.57546],[56.84693,120.54892],[56.64632,120.49386],[56.45586,120.41017],[56.25189,120.27877],[56.05001,120.08882],[55.88872,119.86338],[51.48715,112.23963],[51.40974,112.08446],[51.36176,111.95426],[51.309,111.71743],[51.29719,111.47509],[51.32666,111.23425],[51.39656,111.00191],[51.48715,110.81463],[52.62007,108.85236],[8.05922,75.65264],[7.95116,75.83642],[7.84855,75.97621],[7.70416,76.12598],[7.56821,76.23363],[7.38932,76.33983],[7.22972,76.40765],[7.02911,76.46272],[6.85725,76.48588],[-2.08462,76.48926],[-2.32579,76.46272],[-2.52641,76.40765],[-2.74734,76.30735],[-2.92084,76.19256],[-3.07578,76.05374],[-3.20885,75.89383],[-3.52774,75.35502],[-52.44031,109.10371],[-51.46775,110.78823],[-51.36477,111.00792],[-51.30054,111.2419],[-51.27694,111.48338],[-51.29466,111.72536],[-51.35316,111.96083],[-51.46775,112.21323],[-55.86933,119.83698],[-55.94448,119.95363],[-56.05377,120.08826],[-56.17861,120.20862],[-56.28844,120.29343],[-56.46732,120.39963],[-56.65976,120.47866],[-56.86166,120.52882],[-57.10341,120.54948],[-65.94126,120.54906],[-66.14831,120.52882],[-66.35021,120.47866],[-66.54265,120.39963],[-66.72154,120.29343],[-66.93242,120.11354],[-67.04496,119.9816],[-67.12293,119.86682],[-71.54222,112.21323],[-71.61963,112.05805],[-71.6868,111.86116],[-71.72037,111.69103],[-71.73303,111.48338],[-71.72037,111.31043],[-71.6868,111.1403],[-71.63281,110.97551],[-71.55921,110.81849],[-67.14065,103.16448],[-67.02376,102.99239],[-66.85749,102.81568],[-66.66366,102.66974],[-66.44787,102.5588],[-66.2164,102.48607],[-65.94126,102.4524],[-64.68196,102.45198],[-64.69741,31.5589],[-65.96066,31.55848],[-66.2358,31.52481],[-66.46727,31.45208],[-66.68306,31.34114],[-66.87689,31.1952],[-67.04315,31.01849],[-67.16005,30.8464],[-71.5786,23.19239],[-71.65221,23.03537],[-71.7062,22.87058],[-71.73977,22.70045],[-71.75243,22.5275],[-71.74398,22.35429],[-71.71457,22.1834],[-71.65221,21.98492],[-71.5786,21.82791],[-67.12389,14.11466],[-67.02128,13.97486],[-66.90245,13.84857],[-66.76916,13.73764],[-66.59291,13.62711],[-66.43501,13.55542],[-66.26958,13.50345],[-66.09905,13.47195],[-65.92596,13.4614],[-57.08811,13.46182],[-56.91533,13.47658],[-56.74562,13.51222],[-56.5815,13.56822],[-56.39534,13.66108],[-56.25189,13.75852],[-56.09695,13.89734],[-55.98441,14.02927],[-55.88872,14.1739],[-51.48715,21.79765],[-51.37256,22.05004],[-51.31405,22.28551],[-51.29634,22.5275],[-51.31994,22.76898],[-51.37256,22.97025],[-51.47017,23.19239],[-55.88872,30.8464],[-55.98441,30.99102],[-56.14632,31.17173],[-56.33654,31.32234],[-56.54956,31.43851],[-56.77919,31.51685],[-56.91533,31.54371],[-57.08811,31.55848],[-58.34741,31.5589],[-58.33196,102.45198],[-57.03403,102.45367],[-56.79358,102.48607],[-56.5621,102.5588],[-56.40599,102.63431],[-56.28844,102.70803],[-56.15248,102.81568],[-56.05377,102.9132],[-55.90548,103.10524],[-55.62559,103.58664],[-6.71302,69.83795],[-7.68558,68.15343],[-7.78856,67.93374],[-7.85279,67.69976],[-7.87639,67.45828],[-7.85867,67.2163],[-7.80017,66.98083],[-7.68558,66.72843],[-3.26629,59.07484],[-3.16711,58.93259],[-3.07578,58.82812],[-2.97472,58.73304],[-2.83619,58.62873],[-2.65477,58.52692],[-2.46046,58.4526],[-2.2574,58.40737],[-2.08462,58.3926],[6.75323,58.39218],[6.92632,58.40273],[7.09685,58.43423],[7.26229,58.48621],[7.42018,58.5579],[7.56821,58.64823],[7.70416,58.75588],[7.82603,58.87924],[7.93202,59.0165],[12.38889,66.72843],[12.47948,66.91571],[12.5561,67.1821],[12.5797,67.42358],[12.56199,67.66556],[12.49188,67.93374],[12.38889,68.15343],[11.25597,70.1157],[55.81682,103.31543],[55.98441,103.04626],[56.17188,102.84208],[56.39534,102.67806],[56.51796,102.61312],[56.67916,102.5492],[56.84693,102.50534],[57.05343,102.48007],[58.34778,102.47838],[58.33523,31.51661],[57.07236,31.51619],[56.79722,31.48252],[56.56574,31.40979],[56.34996,31.29885],[56.15613,31.15291],[55.98986,30.9762],[55.87297,30.80411],[51.45441,23.1501],[51.38081,22.99308],[51.32682,22.82829],[51.29325,22.65816],[51.28059,22.45051],[51.29325,22.27756],[51.32682,22.10743],[51.38081,21.94264],[51.45441,21.78562],[55.90912,14.07237],[56.01173,13.93257],[56.13057,13.80628],[56.29208,13.67516],[56.4401,13.58482],[56.598,13.51314],[56.76344,13.46116],[56.93397,13.42966],[57.10706,13.41911],[65.9449,13.41953],[66.11769,13.43429],[66.32075,13.47953],[66.51506,13.55384],[66.6673,13.63687],[66.80833,13.73777],[66.93607,13.85505],[67.04861,13.98698],[67.14429,14.13161],[71.56285,21.78562],[71.62327,21.91053],[71.68126,22.07396],[71.73161,22.34654],[71.73414,22.55456],[71.70636,22.76074],[71.64885,22.96067],[71.56285,23.1501],[67.14429,30.80411],[67.04861,30.94873],[66.8867,31.12944],[66.69647,31.28006],[66.48346,31.39622],[66.25382,31.47456],[66.08329,31.50606],[65.9449,31.51619],[64.68523,31.51661]]]};
  const SOURCE_STATUS = 'SOURCE_GEOMETRY';
  const source = Object.freeze(DATA.source);
  const scaled = (polygons, scale) => polygons.map((poly) => poly.map((p) => [p[0] * scale, p[1] * scale]));
  function create(settings = {}) {
    const request = Number(settings.width);
    const width = Number.isFinite(request) && request > 0 ? request : source.width;
    const scale = width / source.width;
    const components = DATA.parts.map((p) => ({
      label: p.label,
      positive: scaled(p.positive, scale),
      negative: scaled(p.negative, scale),
      innerPositive: scaled(p.innerPositive, scale),
      innerNegative: scaled(p.innerNegative, scale),
      center: p.center.map((x) => x * scale),
    }));
    return {
      sourceStatus: SOURCE_STATUS,
      sourceLabel: 'Recovered V2 / CLR95 geometry · full_clearance_v2.json',
      source,
      components,
      metalPrimitives: scaled(DATA.metal, scale),
      // Recess geometry is provided directly as the matching remaining-wood
      // cross-section in components[].innerPositive/innerNegative. It is not
      // recomputed from the steel outline, which would lose the source fit.
      pocketPrimitives: [],
      width,
      height: source.height * scale,
      centers: components.map((p) => p.center.slice()),
      dimensions: {
        metalWeb: source.web * scale,
        woodWeb: source.woodStem * scale,
        hexAcrossFlats: source.hexSize * scale,
        hexCornerRadius: source.hexCornerRadius * scale,
        pocketWidth: (source.web + 2 * source.clearance) * scale,
        clearanceEachSide: source.clearance * scale,
        woodToSteelRatio: source.woodToSteelRatio,
        displayTolerance: source.displayTolerance * scale,
      },
      warnings: [],
      notes: [
        'The five outer wood profiles, continuous steel insert and eight matching inner wood islands are recovered from the original V2 / CLR95 source file.',
        'The two-face model uses the source middle-layer islands as recessed-cap cross-sections. Pocket depth is set by the current metal and depth-allowance controls.',
        'Width uniformly scales the original matched geometry, including the metal web, hex keys and nominal XY clearance.',
        'The source wooden stem-to-metal-web ratio is 2.85 after its earlier 5% outer reduction; it is not exactly 3.',
        'This interactive display approximates the source curves within about 0.01 mm at native size. Use the retained SVG/JSON source for fabrication planning.',
      ],
    };
  }
  root.MotrpacConcept = { create, source, sourceStatus: SOURCE_STATUS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MotrpacConcept;
})(typeof window !== 'undefined' ? window : globalThis);

/* Remaining wood beside resolved laser pockets. Inputs and results are in mm. */
(function (global) {
  'use strict';
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1],
    cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const add = (a, b, t = 1) => [a[0] + b[0] * t, a[1] + b[1] * t],
    length = (v) => Math.hypot(v[0], v[1]);
  function project(p, a, b) {
    const v = sub(b, a),
      t = Math.max(0, Math.min(1, dot(sub(p, a), v) / Math.max(1e-20, dot(v, v))));
    return add(a, v, t);
  }
  function distance(p, a, b) {
    return length(sub(p, project(p, a, b)));
  }
  function inside(p, edges) {
    let yes = false;
    for (const [a, b] of edges)
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
    return yes;
  }
  function mergedEdges(input, tol) {
    const edges = input
      .filter(([a, b]) => length(sub(b, a)) > tol)
      .map(([a, b]) => ({ a: a.slice(), b: b.slice(), live: true }));
    // CSG splits straight edges at unrelated intersection coordinates. Rejoin
    // those runs before checking adjacency so artificial tessellation vertices
    // cannot turn an intentional entry mouth into a false thin-strip warning.
    for (let changed = true; changed; ) {
      changed = false;
      for (const e of edges) {
        if (!e.live) continue;
        const u = sub(e.b, e.a),
          ul = length(u);
        const next = edges.filter((f) => f.live && f !== e && length(sub(e.b, f.a)) <= tol);
        if (next.length !== 1) continue;
        const f = next[0],
          v = sub(f.b, f.a),
          vl = length(v);
        if (dot(u, v) <= 0 || Math.abs(cross(u, v)) > tol * (ul + vl)) continue;
        e.b = f.b.slice();
        f.live = false;
        changed = true;
      }
    }
    return edges.filter((e) => e.live).map((e) => [e.a, e.b]);
  }
  function prepared(edge, index) {
    const [a, b] = edge,
      v = sub(b, a),
      len = length(v);
    return {
      a,
      b,
      v,
      len,
      index,
      n: [-v[1] / len, v[0] / len],
      minX: Math.min(a[0], b[0]),
      maxX: Math.max(a[0], b[0]),
      minY: Math.min(a[1], b[1]),
      maxY: Math.max(a[1], b[1]),
    };
  }
  function onBoundary(p, edges, tol) {
    return edges.some(([a, b]) => distance(p, a, b) <= tol);
  }
  function sameVertex(e, f, tol) {
    return [e.a, e.b].some((p) => [f.a, f.b].some((q) => length(sub(p, q)) <= tol));
  }
  function boxDistance(e, f) {
    return Math.hypot(Math.max(0, e.minX - f.maxX, f.minX - e.maxX), Math.max(0, e.minY - f.maxY, f.minY - e.maxY));
  }
  function materialBetween(a, b, edges, tol) {
    const v = sub(b, a),
      len = length(v);
    if (len <= tol) return false;
    const mid = add(a, v, 0.5);
    if (!inside(mid, edges)) return false;
    // A candidate must cross retained wood, not travel along a pocket wall or
    // jump across another opening. Check the entire segment against the boundary.
    for (const [c, d] of edges) {
      const u = sub(d, c),
        q = sub(c, a),
        den = cross(v, u),
        ul = length(u);
      if (Math.abs(den) > 1e-11 * len * ul) {
        const t = cross(q, u) / den,
          w = cross(q, v) / den;
        if (t > tol / len && t < 1 - tol / len && w >= -tol / ul && w <= 1 + tol / ul) return false;
      } else if (Math.abs(cross(q, v)) <= tol * len) {
        const lo = Math.min(dot(q, v), dot(sub(d, a), v)) / dot(v, v),
          hi = Math.max(dot(q, v), dot(sub(d, a), v)) / dot(v, v);
        if (Math.min(1 - tol / len, hi) > Math.max(tol / len, lo)) return false;
      }
    }
    return true;
  }
  function intervalOn(edge, span, tol) {
    const [a, b] = span;
    if (distance(a, edge.a, edge.b) > tol && distance(b, edge.a, edge.b) > tol) {
      // The supplied span may be longer than the edge, so test its supporting line.
      if (
        Math.abs(cross(sub(a, edge.a), edge.v)) > tol * edge.len ||
        Math.abs(cross(sub(b, edge.a), edge.v)) > tol * edge.len
      )
        return null;
    }
    if (
      Math.abs(cross(sub(a, edge.a), edge.v)) > tol * edge.len ||
      Math.abs(cross(sub(b, edge.a), edge.v)) > tol * edge.len
    )
      return null;
    const aa = dot(sub(a, edge.a), edge.v) / dot(edge.v, edge.v),
      bb = dot(sub(b, edge.a), edge.v) / dot(edge.v, edge.v),
      lo = Math.max(0, Math.min(aa, bb)),
      hi = Math.min(1, Math.max(aa, bb));
    return hi >= lo ? [lo, hi] : null;
  }
  function mergeIntervals(input, tol) {
    const out = [];
    for (const [lo, hi] of input.sort((a, b) => a[0] - b[0])) {
      const p = out[out.length - 1];
      if (p && lo <= p[1] + tol) p[1] = Math.max(p[1], hi);
      else out.push([lo, hi]);
    }
    return out;
  }
  function uncovered(interval, covers, tol) {
    let cursor = interval[0],
      out = [];
    for (const [a, b] of covers) {
      if (b <= cursor) continue;
      if (a >= interval[1]) break;
      if (a > cursor + tol) out.push([cursor, Math.min(a, interval[1])]);
      cursor = Math.max(cursor, b);
      if (cursor >= interval[1]) break;
    }
    if (cursor < interval[1] - tol) out.push([cursor, interval[1]]);
    return out;
  }
  function findBreakouts(full, outer, cuts, mouths, tol) {
    const out = [];
    for (const e of full.map(prepared)) {
      const retained = mergeIntervals(outer.map((o) => intervalOn(e, [o.a, o.b], tol)).filter(Boolean), tol / e.len);
      const expected = mergeIntervals(mouths.map((m) => intervalOn(e, [m.a, m.b], tol)).filter(Boolean), tol / e.len);
      for (const missing of uncovered([0, 1], retained, tol / e.len))
        for (const part of uncovered(missing, expected, tol / e.len)) {
          const a = add(e.a, e.v, part[0]),
            b = add(e.a, e.v, part[1]);
          out.push({ kind: 'opening', a, b, point: add(a, sub(b, a), 0.5), gap: 0 });
        }
    }
    // A new tangency can have zero removed perimeter length; it is still a
    // breakout unless it falls within a declared entry opening.
    for (const c of cuts)
      for (const p of [c.a, c.b])
        if (
          onBoundary(p, full, tol) &&
          !mouths.some((m) => distance(p, m.a, m.b) <= tol) &&
          !out.some((x) => distance(p, x.a, x.b) <= tol)
        )
          out.push({ kind: 'touch', a: p.slice(), b: p.slice(), point: p.slice(), gap: 0 });
    return out;
  }
  function mouthNeighbours(cut, outer, tol) {
    const excluded = new Set();
    // At a port on a faceted curved outline, the same smooth entrance face may
    // span many tiny polygon edges. Treat its local curve as the adjacent face,
    // just as a straight entry face is adjacent to the channel wall. Stop at a
    // genuine corner or after 45 degrees of accumulated curvature. A flare or
    // terminal cap inside the wood does not touch the mouth and is still checked.
    for (const mouth of [cut.a, cut.b])
      for (const first of outer.filter((e) => [e.a, e.b].some((p) => length(sub(p, mouth)) <= tol))) {
        let at = mouth,
          edge = first,
          previous = null,
          turn = 0;
        for (let steps = 0; steps < outer.length; steps++) {
          const end = length(sub(edge.a, at)) <= tol ? edge.b : edge.a,
            v = sub(end, at),
            n = length(v),
            direction = v.map((x) => x / n);
          if (previous) {
            const angle = Math.acos(Math.max(-1, Math.min(1, dot(previous, direction))));
            if (angle > Math.PI / 9 || turn + angle > Math.PI / 4) break;
            turn += angle;
          }
          if (excluded.has(edge.index)) break;
          excluded.add(edge.index);
          const next = outer.filter((e) => e !== edge && [e.a, e.b].some((p) => length(sub(p, end)) <= tol));
          if (next.length !== 1) break;
          previous = direction;
          at = end;
          edge = next[0];
        }
      }
    return excluded;
  }
  function analyze(fullRegion, remainingRegion, options = {}) {
    const rawFull = fullRegion?.edges || [],
      rawRemaining = remainingRegion?.edges || [];
    const coords = rawFull.flat(2),
      extent = coords.length ? Math.max(...coords.map(Math.abs), 1) : 1,
      tol = Math.max(1e-7, extent * 1e-8);
    const full = mergedEdges(rawFull, tol),
      remaining = mergedEdges(rawRemaining, tol),
      outer = [],
      cuts = [];
    for (const [i, edge] of remaining.entries()) {
      const e = prepared(edge, i),
        mid = add(e.a, e.v, 0.5);
      (onBoundary(mid, full, tol) ? outer : cuts).push(e);
    }
    const breakouts = Array.isArray(options.mouths) ? findBreakouts(full, outer, cuts, options.mouths, tol) : [];
    if (breakouts.length)
      return {
        minimum: 0,
        locations: breakouts
          .slice(0, 8)
          .map((b) => ({ gap: 0, outer: b.point.slice(), pocket: b.point.slice(), kind: 'breakout' })),
        checkedPairs: 0,
        breakouts,
        hasCuts: true,
      };
    let minimum = Infinity,
      locations = [],
      checkedPairs = 0;
    for (const cut of cuts) {
      const entryFace = mouthNeighbours(cut, outer, tol);
      for (const edge of outer) {
        if (entryFace.has(edge.index) || sameVertex(cut, edge, tol) || boxDistance(cut, edge) > minimum + tol) continue;
        checkedPairs++;
        const candidates = [];
        const inward = Math.min(0.25, Math.max(1e-6, (100 * tol) / Math.min(cut.len, edge.len)));
        for (const t of [0, inward, 0.5, 1 - inward, 1]) {
          const p = add(cut.a, cut.v, t),
            q = project(p, edge.a, edge.b);
          candidates.push({ p, q, gap: length(sub(p, q)) });
          const q2 = add(edge.a, edge.v, t),
            p2 = project(q2, cut.a, cut.b);
          candidates.push({ p: p2, q: q2, gap: length(sub(p2, q2)) });
        }
        candidates.sort((a, b) => a.gap - b.gap);
        for (const { p, q, gap } of candidates) {
          if (gap <= tol || gap > minimum + tol) continue;
          if (dot(sub(p, q), edge.n) < -tol || dot(sub(q, p), cut.n) < -tol) continue;
          if (!materialBetween(p, q, remaining, tol)) continue;
          const location = { gap, outer: q.slice(), pocket: p.slice() };
          if (gap < minimum - tol) {
            minimum = gap;
            locations = [location];
          } else if (
            locations.length < 8 &&
            !locations.some((x) => length(sub(x.outer, q)) + length(sub(x.pocket, p)) < tol * 4)
          )
            locations.push(location);
          break;
        }
      }
    }
    return {
      minimum: Number.isFinite(minimum) ? minimum : null,
      locations,
      checkedPairs,
      breakouts,
      hasCuts: cuts.length > 0,
    };
  }
  global.EdgeClearance = { analyze, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.EdgeClearance;
})(typeof window === 'undefined' ? globalThis : window);

/* Concealed base fasteners. Generic dimensions in mm, not a supplier drill chart.
   The lower slab has through bores and true conical countersinks; the upper
   slab has blind insert bores opened only from its mating face. */
(function (global) {
  'use strict';
  const S = global.Solid2D,
    EPS = 1e-7;
  const defaults = {
    baseScrews: true,
    screwDiameter: 3,
    screwClearance: 3.4,
    screwHeadDiameter: 6,
    screwHeadAngle: 90,
    screwLength: 18,
    insertOuterDiameter: 5,
    insertBoreDiameter: 5,
    insertLength: 6,
    screwPairs: 3,
    hardwareEndInset: 12,
    hardwareSideInset: 12,
    matchHardwareInsets: true,
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
    cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const empty = () => ({ positions: [], normals: [] });
  function join(items) {
    return { positions: items.flatMap((g) => g.positions), normals: items.flatMap((g) => g.normals) };
  }
  // Upgrade the former four-corner inset before merging newer defaults. New
  // studies start with three matched pairs; explicit V14 saves retain two pairs.
  function normalizePattern(input = {}) {
    const finite = (k) => typeof input[k] === 'number' && Number.isFinite(input[k]);
    const legacy = finite('hardwareInset'),
      end = finite('hardwareEndInset')
        ? input.hardwareEndInset
        : legacy
          ? input.hardwareInset
          : defaults.hardwareEndInset;
    const linked = typeof input.matchHardwareInsets === 'boolean' ? input.matchHardwareInsets : true;
    const side = linked
      ? end
      : finite('hardwareSideInset')
        ? input.hardwareSideInset
        : legacy
          ? input.hardwareInset
          : defaults.hardwareSideInset;
    return {
      screwPairs: Math.max(1, Math.round(finite('screwPairs') ? input.screwPairs : legacy ? 2 : defaults.screwPairs)),
      hardwareEndInset: end,
      hardwareSideInset: side,
      matchHardwareInsets: linked,
    };
  }
  function state(input) {
    const out = { ...defaults, ...input, ...normalizePattern(input) };
    for (const key of Object.keys(defaults))
      if (typeof defaults[key] === 'number' && !Number.isFinite(out[key])) out[key] = defaults[key];
    return out;
  }
  const PATTERN_SKIN = 1.5,
    RAIL_SKIN = 2;
  function layout(input) {
    const s = state(input),
      n = s.screwPairs,
      half = s.baseWidth / 2 - s.hardwareEndInset,
      z = s.baseDepth / 2 - s.hardwareSideInset;
    if (z <= EPS || (n > 1 && half <= EPS))
      throw new Error(
        'The screw rows need room on either side of the pocket. Reduce the edge offsets or the pair count.',
      );
    const xs = n === 1 ? [0] : Array.from({ length: n }, (_, i) => -half + (2 * half * i) / (n - 1));
    const centers = [-z, z].flatMap((row) => xs.map((x) => [x, row]));
    return {
      centers,
      pairs: n,
      perSide: n,
      count: 2 * n,
      endInset: s.hardwareEndInset,
      sideInset: s.hardwareSideInset,
      rowSpacing: 2 * z,
      pairSpacing: n > 1 ? (2 * half) / (n - 1) : null,
      linked: s.matchHardwareInsets,
    };
  }
  function pointDistance(p, a, b) {
    const d = sub(b, a),
      t = Math.max(0, Math.min(1, dot(sub(p, a), d) / Math.max(EPS, dot(d, d))));
    return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
  }
  function inLoop(p, loop) {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i],
        b = loop[j];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
        inside = !inside;
    }
    return inside;
  }
  function boundaryDistance(p, loop) {
    return Math.min(...loop.map((a, i) => pointDistance(p, a, loop[(i + 1) % loop.length])));
  }
  function cap(region, y, up) {
    const positions = [],
      normals = [];
    for (const t of region.triangles) {
      const tri = up ? [t[0], t[2], t[1]] : t;
      for (const p of tri) {
        positions.push(p[0], y, p[1]);
        normals.push(0, up ? 1 : -1, 0);
      }
    }
    return { positions, normals };
  }
  function onBoundary(edge, shape) {
    const p = [(edge[0][0] + edge[1][0]) / 2, (edge[0][1] + edge[1][1]) / 2];
    return shape.edges.some((e) => pointDistance(p, e[0], e[1]) < 1e-5);
  }
  function circleEdge(edge, centers, r) {
    return centers.some((c) => edge.every((p) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - r) < 1e-5));
  }
  // Difference caps from already resolved regions, avoiding coincident hidden caps.
  function difference(full, remaining) {
    const edges = full.edges.concat(remaining.edges),
      xs = [...new Set(edges.flatMap((e) => [e[0][0], e[1][0]]))].sort((a, b) => a - b),
      triangles = [];
    const inside = (shape, x, y) => {
      let yes = false;
      for (const [a, b] of shape.edges)
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
      return yes;
    };
    let area = 0;
    const emit = (a, b, c) => {
      const twice = cross(sub(b, a), sub(c, a));
      if (Math.abs(twice) < 1e-12) return;
      triangles.push(twice > 0 ? [a, b, c] : [a, c, b]);
      area += Math.abs(twice) / 2;
    };
    for (let i = 1; i < xs.length; i++) {
      const lo = xs[i - 1],
        hi = xs[i];
      if (hi - lo < 1e-8) continue;
      const x = (lo + hi) / 2,
        yy = [];
      for (const [a, b] of edges) {
        if (x <= Math.min(a[0], b[0]) || x >= Math.max(a[0], b[0])) continue;
        const at = (q) => a[1] + ((q - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
        yy.push({ y: at(x), at });
      }
      yy.sort((a, b) => a.y - b.y);
      const u = [];
      for (const q of yy) if (!u.length || q.y - u[u.length - 1].y > 1e-8) u.push(q);
      for (let j = 1; j < u.length; j++) {
        const low = u[j - 1],
          high = u[j],
          y = (low.y + high.y) / 2;
        if (!inside(full, x, y) || inside(remaining, x, y)) continue;
        const a = [lo, low.at(lo)],
          b = [hi, low.at(hi)],
          c = [hi, high.at(hi)],
          d = [lo, high.at(lo)];
        emit(a, b, c);
        emit(a, c, d);
      }
    }
    return { triangles, edges: [], area };
  }
  function frustum(cx, cz, y0, y1, r0, r1, inward = false, n = 40) {
    const positions = [],
      normals = [],
      slope = (r0 - r1) / Math.max(EPS, y1 - y0),
      scale = 1 / Math.hypot(1, slope);
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n,
        b = ((i + 1) * 2 * Math.PI) / n,
        point = (angle, y, r) => [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r];
      const a0 = point(a, y0, r0),
        b0 = point(b, y0, r0),
        b1 = point(b, y1, r1),
        a1 = point(a, y1, r1),
        tris = inward
          ? [
              [a0, b0, b1],
              [a0, b1, a1],
            ]
          : [
              [a0, b1, b0],
              [a0, a1, b1],
            ];
      const normal = (angle) => {
        const sign = inward ? -1 : 1;
        return [sign * Math.cos(angle) * scale, sign * slope * scale, sign * Math.sin(angle) * scale];
      };
      const ns = inward
        ? [
            [normal(a), normal(b), normal(b)],
            [normal(a), normal(b), normal(a)],
          ]
        : [
            [normal(a), normal(b), normal(b)],
            [normal(a), normal(a), normal(b)],
          ];
      for (let j = 0; j < 2; j++)
        for (let k = 0; k < 3; k++) {
          positions.push(...tris[j][k]);
          normals.push(...ns[j][k]);
        }
    }
    return { positions, normals };
  }
  function geometry(s, ctx) {
    const outer = ctx.outer,
      outerReg = S.region([outer]),
      b = s.baseWood,
      u = s.matchBase ? s.baseWood : s.upperWood,
      total = b + u;
    const footDepth = (s.railHeight + s.depthAllowance) / 2,
      headDepth = (s.screwHeadDiameter - s.screwClearance) / 2 / Math.tan((s.screwHeadAngle * Math.PI) / 360);
    const pattern = layout(s),
      centers = pattern.centers;
    const holes = centers.map((c) => S.circle(c, s.screwClearance / 2, 40)),
      heads = centers.map((c) => S.circle(c, s.screwHeadDiameter / 2, 40)),
      bores = centers.map((c) => S.circle(c, s.insertBoreDiameter / 2, 40));
    const through = ctx.stemSlots || [],
      railTop = ctx.upperPocketRects || [],
      railBottom = ctx.footRects || [],
      wood = [],
      char = [];
    function makeSlab(
      low,
      high,
      events,
      regionAt,
      bottom,
      top,
      drillRadius,
      skipCylinderBelow = -Infinity,
      hideBottom = false,
    ) {
      const levels = [low, ...events.filter((y) => y > low + EPS && y < high - EPS), high]
          .sort((a, b) => a - b)
          .filter((y, i, a) => i === 0 || y - a[i - 1] > EPS),
        layers = [];
      const w = [],
        c = [];
      for (let i = 1; i < levels.length; i++) {
        const lo = levels[i - 1],
          hi = levels[i],
          reg = regionAt((lo + hi) / 2);
        layers.push(reg);
        const natural = [],
          cut = [];
        for (const edge of reg.edges) {
          const drill = circleEdge(edge, centers, drillRadius);
          if (drill && hi <= skipCylinderBelow + EPS) continue;
          (onBoundary(edge, outerReg) || drill ? natural : cut).push(edge);
        }
        w.push(S.extrude({ triangles: [], edges: natural }, lo, hi, 'xz'));
        c.push(S.extrude({ triangles: [], edges: cut }, lo, hi, 'xz'));
      }
      if (!hideBottom) w.push(cap(bottom || layers[0], low, false));
      w.push(cap(top || layers[layers.length - 1], high, true));
      for (let i = 1; i < layers.length; i++) {
        const above = layers[i],
          below = layers[i - 1],
          y = levels[i];
        c.push(cap(difference(below, above), y, true), cap(difference(above, below), y, false));
      }
      const mass = global.MassProperties,
        measure = mass
          ? mass.combine(layers.map((reg, i) => mass.extrusion(reg, levels[i], levels[i + 1], 'xz')))
          : null;
      return { wood: join(w), char: join(c), layers, levels, measure };
    }
    const lower = makeSlab(
      0,
      b,
      [headDepth, b - footDepth],
      (y) => S.region([outer], [...holes, ...(y > b - footDepth ? railBottom : [])]),
      S.region([outer], heads),
      null,
      s.screwClearance / 2,
      headDepth,
    );
    const lowerCone = centers.map((c) =>
      frustum(c[0], c[1], 0, headDepth, s.screwHeadDiameter / 2, s.screwClearance / 2, true),
    );
    lower.wood = join([lower.wood, ...lowerCone]);
    // Layer regions contain the cylindrical clearance bore. Remove only the
    // additional countersink volume, using the same 40-sided cone as the mesh.
    if (global.MassProperties && lower.measure) {
      const m = global.MassProperties,
        extra = centers.map((c) =>
          m.subtract(
            m.frustum(c[0], c[1], 0, headDepth, s.screwHeadDiameter / 2, s.screwClearance / 2, 40),
            m.frustum(c[0], c[1], 0, headDepth, s.screwClearance / 2, s.screwClearance / 2, 40),
          ),
        );
      lower.measure = m.subtract(lower.measure, m.combine(extra));
    }
    const upper = makeSlab(
      b,
      total,
      [b + footDepth, b + s.insertLength],
      (y) =>
        S.region(
          [outer],
          [...through, ...(y < b + footDepth ? railTop : []), ...(y < b + s.insertLength ? bores : [])],
        ),
      null,
      null,
      s.insertBoreDiameter / 2,
      -Infinity,
      s.view === 'assembled' && !(s.explode > 0),
    );
    return {
      upper,
      lower,
      centers,
      pattern,
      headDepth,
      footDepth,
      upperRemaining: S.region([outer], [...through, ...railTop, ...bores]),
      lowerRemaining: S.region([outer], [...railBottom, ...holes]),
      outerRegion: outerReg,
      totalHeight: total,
      upperThickness: u,
    };
  }
  function hardware(s, centers) {
    const meshes = [],
      steel = { kind: 'metal', color: [0.53, 0.56, 0.59], roughness: 0.35 },
      brass = { kind: 'metal', color: [0.65, 0.48, 0.24], roughness: 0.45 },
      mass = global.MassProperties;
    centers.forEach(([cx, cz], i) => {
      const r = s.screwDiameter / 2,
        headR = s.screwHeadDiameter / 2 - 0.025,
        coneH = (headR - r) / Math.tan((s.screwHeadAngle * Math.PI) / 360),
        tipH = Math.min(0.45, s.screwLength * 0.1),
        socketR = Math.min(r * 0.78, headR * 0.45),
        socketD = Math.min(0.65, Math.max(0.15, coneH * 0.65)),
        head = S.circle([cx, cz], headR, 40),
        socket = Array.from({ length: 6 }, (_, j) => [
          cx + Math.cos((j * Math.PI) / 3) * socketR,
          cz + Math.sin((j * Math.PI) / 3) * socketR,
        ]);
      const screw = join([
        frustum(cx, cz, 0, coneH, headR, r),
        frustum(cx, cz, coneH, s.screwLength - tipH, r, r),
        frustum(cx, cz, s.screwLength - tipH, s.screwLength, r, r * 0.7),
        cap(S.region([S.circle([cx, cz], r * 0.7, 40)]), s.screwLength, true),
        cap(S.region([head], [socket]), 0, false),
        S.extrude(
          { triangles: [], edges: S.region([head], [socket]).edges.filter((e) => !onBoundary(e, S.region([head]))) },
          0,
          socketD,
          'xz',
        ),
        cap(S.region([socket]), socketD, false),
      ]);
      const screwMesh = {
        massGeometry: undefined,
        id: 'screw-' + i,
        label: 'Base screw ' + (i + 1),
        layoutGroup: 'screw-' + i,
        layoutFace: 'hardware-side',
        ...screw,
        material: steel,
        offset: [0, 0, 0],
        visible: true,
        hardware: 'screw',
        headFlushY: 0,
      };
      if (mass) {
        const shape = mass.combine([
          mass.frustum(cx, cz, 0, coneH, headR, r, 40),
          mass.frustum(cx, cz, coneH, s.screwLength - tipH, r, r, 40),
          mass.frustum(cx, cz, s.screwLength - tipH, s.screwLength, r, r * 0.7, 40),
          mass.scaled(mass.extrusion(S.region([socket]), 0, socketD, 'xz'), -1),
        ]);
        screwMesh.massGeometry = mass.part(screwMesh.id, screwMesh.label, 'steel', shape);
      }
      meshes.push(screwMesh);
      const low = s.baseWood,
        high = low + s.insertLength,
        R = s.insertOuterDiameter / 2,
        inside = Math.min(r, R - 0.3),
        outerLoop = S.circle([cx, cz], R, 40),
        innerLoop = S.circle([cx, cz], inside, 40),
        ring = S.region([outerLoop], [innerLoop]),
        segments = [];
      // Shallow annular grooves distinguish an insert from the smooth screw shaft;
      // they are only a visual cue, not a modeled thread standard.
      const grooveCount = Math.max(3, Math.round(s.insertLength / 1.1)),
        pitch = s.insertLength / grooveCount,
        massSegments = [];
      for (let j = 0; j < grooveCount; j++) {
        const a = low + j * pitch,
          b = a + pitch;
        segments.push(
          frustum(cx, cz, a, a + pitch * 0.2, R, R - 0.12),
          frustum(cx, cz, a + pitch * 0.2, a + pitch * 0.5, R - 0.12, R - 0.12),
          frustum(cx, cz, a + pitch * 0.5, a + pitch * 0.7, R - 0.12, R),
          frustum(cx, cz, a + pitch * 0.7, b, R, R),
        );
        if (mass)
          massSegments.push(
            mass.frustum(cx, cz, a, a + pitch * 0.2, R, R - 0.12, 40),
            mass.frustum(cx, cz, a + pitch * 0.2, a + pitch * 0.5, R - 0.12, R - 0.12, 40),
            mass.frustum(cx, cz, a + pitch * 0.5, a + pitch * 0.7, R - 0.12, R, 40),
            mass.frustum(cx, cz, a + pitch * 0.7, b, R, R, 40),
          );
      }
      const insert = join([
        ...segments,
        frustum(cx, cz, low, high, inside, inside, true),
        cap(ring, low, false),
        cap(ring, high, true),
      ]);
      const insertMesh = {
        massGeometry: undefined,
        id: 'insert-' + i,
        label: 'Blind threaded insert ' + (i + 1),
        layoutGroup: 'insert-' + i,
        layoutFace: 'hardware-side',
        ...insert,
        material: brass,
        offset: [0, 0, 0],
        visible: true,
        hardware: 'insert',
      };
      if (mass)
        insertMesh.massGeometry = mass.part(
          insertMesh.id,
          insertMesh.label,
          'brass',
          mass.subtract(mass.combine(massSegments), mass.frustum(cx, cz, low, high, inside, inside, 40)),
        );
      meshes.push(insertMesh);
    });
    return meshes;
  }
  function controlLimits(input) {
    const s = state(input),
      upper = s.matchBase ? s.baseWood : s.upperWood,
      r = Math.max(s.screwHeadDiameter, s.insertOuterDiameter, s.insertBoreDiameter) / 2;
    const pitch = 2 * r + PATTERN_SKIN,
      span = Math.max(0, s.baseWidth - 2 * s.hardwareEndInset),
      maxPairs = Math.max(1, Math.floor((span + EPS) / pitch) + 1);
    const minimumInset = r + PATTERN_SKIN,
      sideMax = s.baseDepth / 2 - s.metal / 2 - s.clearance - r - RAIL_SKIN;
    const endMax = s.screwPairs > 1 ? (s.baseWidth - (s.screwPairs - 1) * pitch) / 2 : s.baseWidth / 2 - minimumInset;
    const commonMax = Math.min(endMax, sideMax),
      endLimit = Math.max(minimumInset, s.matchHardwareInsets ? commonMax : endMax),
      sideLimit = Math.max(minimumInset, s.matchHardwareInsets ? commonMax : sideMax);
    // Bound the current size by all of its neighbors, both board edges, and
    // the central rail. Counts remain integers and exact entry can exceed the
    // comfortable UI span whenever the actual board has room.
    const along = s.screwPairs > 1 ? span / (s.screwPairs - 1) / 2 - PATTERN_SKIN / 2 : Infinity;
    const availableRadius = Math.min(
      (s.screwPairs > 1 ? s.hardwareEndInset : s.baseWidth / 2) - PATTERN_SKIN,
      s.hardwareSideInset - PATTERN_SKIN,
      s.baseDepth / 2 - s.hardwareSideInset - s.metal / 2 - s.clearance - RAIL_SKIN,
      along,
    );
    const diameterMax = 2 * availableRadius;
    const baseFit =
      s.baseScrews !== false && s.logo !== 'motrpac'
        ? {
            baseWidth: {
              min: s.screwPairs > 1 ? 2 * s.hardwareEndInset + (s.screwPairs - 1) * pitch : 2 * minimumInset,
              max: Infinity,
            },
            baseDepth: { min: 2 * (s.hardwareSideInset + s.metal / 2 + s.clearance + r + RAIL_SKIN), max: Infinity },
          }
        : {};
    return {
      ...baseFit,
      screwPairs: { min: 1, max: maxPairs },
      hardwareEndInset: { min: minimumInset, max: endLimit },
      hardwareSideInset: { min: minimumInset, max: sideLimit },
      screwDiameter: { min: 1, max: Math.max(1, Math.min(s.screwClearance - 0.1, s.insertOuterDiameter - 1)) },
      screwClearance: { min: s.screwDiameter + 0.1, max: Math.max(s.screwDiameter + 0.1, s.screwHeadDiameter - 0.3) },
      screwHeadDiameter: { min: s.screwClearance + 0.3, max: Math.max(s.screwClearance + 0.3, diameterMax) },
      screwHeadAngle: { min: 60, max: 120 },
      screwLength: {
        min: Math.max(1, s.baseWood + Math.min(2, s.insertLength * 0.45)),
        max: Math.max(s.baseWood + Math.min(2, s.insertLength * 0.45), s.baseWood + s.insertLength - 0.3),
      },
      insertOuterDiameter: { min: s.screwDiameter + 1, max: Math.max(s.screwDiameter + 1, diameterMax) },
      insertBoreDiameter: { min: s.screwDiameter + 0.5, max: Math.max(s.screwDiameter + 0.5, diameterMax) },
      insertLength: { min: 2, max: Math.max(2, upper - 1.5) },
    };
  }
  // Clearance and depth checks shared by rendering and fix previews. This path
  // evaluates the real outline/openings without generating meshes or changing input.
  function inspect(input, ctx) {
    const s = state(input);
    if (s.baseScrews === false || s.logo === 'motrpac') return null;
    const pattern = layout(s),
      g = {
        pattern,
        centers: pattern.centers,
        upperThickness: s.matchBase ? s.baseWood : s.upperWood,
        footDepth: (s.railHeight + s.depthAllowance) / 2,
        headDepth: (s.screwHeadDiameter - s.screwClearance) / 2 / Math.tan((s.screwHeadAngle * Math.PI) / 360),
      };
    const warnings = [],
      warningRecords = [],
      warn = (code, message) => {
        warnings.push(message);
        warningRecords.push({ code, message });
      };
    const cover = g.upperThickness - s.insertLength,
      engagement = s.screwLength - s.baseWood,
      bottomGap = s.insertLength - engagement,
      rad = Math.max(s.screwHeadDiameter, s.insertOuterDiameter, s.insertBoreDiameter) / 2;
    // Check the actual base outline and each opening at its own depth. In
    // particular, the countersink is in the lower slab: using its larger radius
    // for an upper entry slot would report false insert/slot intersections.
    const upperRadius = Math.max(s.insertOuterDiameter, s.insertBoreDiameter) / 2;
    const lowerPocketStart = Math.max(0, s.baseWood - g.footDepth);
    const lowerPocketRadius = Math.max(
      s.screwClearance / 2,
      s.screwHeadDiameter / 2 - lowerPocketStart * Math.tan((s.screwHeadAngle * Math.PI) / 360),
    );
    const status = (margin) => (margin < -EPS ? 'intersection' : margin < 2 - EPS ? 'low-margin' : 'clear');
    const checks = { outer: [], slot: [], rail: [], neighbor: [] };
    const outsideDistance = (c, loop) => (inLoop(c, loop) ? -1 : 1) * boundaryDistance(c, loop);
    const addCheck = (kind, index, margin, extra = {}) => {
      if (Number.isFinite(margin))
        checks[kind].push({
          kind,
          fastener: index + 1,
          pair: (index % g.pattern.pairs) + 1,
          center: g.centers[index].slice(),
          margin,
          status: status(margin),
          ...extra,
        });
    };
    let minEdge = Infinity,
      minSlot = Infinity,
      minRailPocket = Infinity,
      minFastenerGap = Infinity;
    for (let i = 0; i < g.centers.length; i++) {
      const c = g.centers[i],
        edge = -outsideDistance(c, ctx.outer) - rad;
      minEdge = Math.min(minEdge, edge);
      addCheck('outer', i, edge);
      const slot = Math.min(...(ctx.stemSlots || []).map((loop) => outsideDistance(c, loop) - upperRadius));
      minSlot = Math.min(minSlot, slot);
      addCheck('slot', i, slot);
      const rail = Math.min(
        ...(ctx.upperPocketRects || []).map((loop) => outsideDistance(c, loop) - upperRadius),
        ...(ctx.footRects || []).map((loop) => outsideDistance(c, loop) - lowerPocketRadius),
      );
      minRailPocket = Math.min(minRailPocket, rail);
      addCheck('rail', i, rail);
      for (let j = 0; j < i; j++) {
        const gap = Math.hypot(...sub(c, g.centers[j])) - 2 * rad;
        minFastenerGap = Math.min(minFastenerGap, gap);
        addCheck('neighbor', i, gap, { otherFastener: j + 1, otherPair: (j % g.pattern.pairs) + 1 });
      }
    }
    const minRail = Math.min(minSlot, minRailPocket),
      clearanceIssues = Object.values(checks)
        .flat()
        .filter((c) => c.status !== 'clear');
    const clearanceStatus = clearanceIssues.some((c) => c.status === 'intersection')
      ? 'intersection'
      : clearanceIssues.length
        ? 'low-margin'
        : 'clear';
    const affected = (kind, classification) => {
      const pairs = [
        ...new Set(
          checks[kind]
            .filter((c) => c.status === classification)
            .flatMap((c) => (c.otherPair ? [c.pair, c.otherPair] : [c.pair])),
        ),
      ].sort((a, b) => a - b);
      return 'Fasteners at screw pair' + (pairs.length === 1 ? ' ' : 's ') + pairs.join(', ');
    };
    if (cover < 1.5 - EPS)
      warn(
        'insert-cover',
        'Less than 1.5 mm of solid wood covers a threaded-insert bore. Increase the upper base thickness or shorten the insert.',
      );
    if (engagement < Math.min(3, s.insertLength * 0.5) - EPS)
      warn('screw-engagement', 'The screw has little engagement in its threaded insert. Increase screw length.');
    if (bottomGap < 0.3 - EPS)
      warn(
        'screw-end-clearance',
        'A screw reaches the blind end of its insert bore. Shorten it to leave end clearance.',
      );
    if (minEdge < -EPS)
      warn(
        'outer-intersection',
        affected('outer', 'intersection') +
          ' extend beyond the actual base outline, including any curved edge. Move the affected mirrored pairs inward using the end/side offsets, reduce hardware diameter, or enlarge/change the base.',
      );
    else if (minEdge < 2 - EPS)
      warn(
        'outer-margin',
        affected('outer', 'low-margin') +
          ' leave less than 2 mm of wood to the actual outside edge. Increase the appropriate end/side offset, reduce hardware diameter, or enlarge/change the base.',
      );
    const slotAdvice =
      s.baseJoint === 'slots'
        ? 'Change the end offset or pair count to move them along the base, or move the post.'
        : 'Move the mirrored rows away from the center slot by reducing the side offset, reduce hardware diameter, or increase base depth.';
    if (minSlot < -EPS)
      warn(
        'slot-intersection',
        affected('slot', 'intersection') +
          ' have an insert or bore intersecting an upper entry slot. ' +
          slotAdvice +
          (s.baseJoint === 'slots' ? ' Moving a row toward the rear edge does not clear a rear-entry slot.' : ''),
      );
    else if (minSlot < 2 - EPS)
      warn(
        'slot-margin',
        affected('slot', 'low-margin') +
          ' leave less than 2 mm of wood between an insert/bore and an upper entry slot. ' +
          slotAdvice,
      );
    if (minRailPocket < -EPS)
      warn(
        'rail-intersection',
        affected('rail', 'intersection') +
          ' have a bore or insert intersecting the concealed rail pocket. Move the mirrored rows away from the center pocket by reducing the side offset, reduce hardware diameter, or increase base depth.',
      );
    else if (minRailPocket < 2 - EPS)
      warn(
        'rail-margin',
        affected('rail', 'low-margin') +
          ' leave less than 2 mm of wood beside the concealed rail pocket. Reduce the side offset, reduce hardware diameter, or increase base depth.',
      );
    if (minFastenerGap < -EPS)
      warn(
        'neighbor-intersection',
        affected('neighbor', 'intersection') +
          ' have overlapping fastener holes or insert envelopes. Use fewer pairs, reduce the end offset to spread them out, or reduce hardware diameter.',
      );
    else if (minFastenerGap < 2 - EPS)
      warn(
        'neighbor-margin',
        affected('neighbor', 'low-margin') +
          ' leave less than 2 mm of wood between neighboring fasteners. Use fewer pairs, reduce the end offset to spread them out, or reduce hardware diameter.',
      );
    if (g.headDepth < 0 || g.headDepth > s.baseWood - 0.6 + EPS)
      warn(
        'countersink-fit',
        'The countersink does not fit within the lower slab thickness. Adjust head diameter or slab thickness.',
      );
    const massGeometryValid =
      g.headDepth >= 0 &&
      g.headDepth <= s.baseWood + EPS &&
      s.insertLength <= g.upperThickness + EPS &&
      s.screwLength <= s.baseWood + s.insertLength + EPS &&
      s.screwDiameter <= s.screwClearance + EPS;
    return {
      warnings,
      warningRecords,
      info: {
        massGeometryValid,
        screws: g.centers.length,
        threadedInserts: g.centers.length,
        screwPairs: g.pattern.pairs,
        perSide: g.pattern.perSide,
        endInset: g.pattern.endInset,
        sideInset: g.pattern.sideInset,
        rowSpacing: g.pattern.rowSpacing,
        pairSpacing: g.pattern.pairSpacing,
        minimumFastenerGap: minFastenerGap,
        centers: g.centers.map((p) => p.slice()),
        countersinkDepth: g.headDepth,
        insertCover: cover,
        screwEngagement: engagement,
        screwEndClearance: bottomGap,
        minimumOuterMargin: minEdge,
        minimumRailMargin: minRail,
        minimumEntrySlotMargin: Number.isFinite(minSlot) ? minSlot : null,
        minimumRailPocketMargin: Number.isFinite(minRailPocket) ? minRailPocket : null,
        clearanceStatus,
        clearanceIssues,
        nominalHardware: true,
        warningRecords,
        geometryContext: {
          outer: ctx.outer.map((p) => p.slice()),
          footRects: (ctx.footRects || []).map((p) => p.map((v) => v.slice())),
          upperPocketRects: (ctx.upperPocketRects || []).map((p) => p.map((v) => v.slice())),
          stemSlots: (ctx.stemSlots || []).map((p) => p.map((v) => v.slice())),
        },
      },
    };
  }
  let cachedGeometry = null,
    cachedHardware = null;
  function build(input, ctx) {
    const s = state(input);
    if (s.baseScrews === false || s.logo === 'motrpac') return null;
    const geometryKey = JSON.stringify([
      !!global.MassProperties,
      s.baseWidth,
      s.baseDepth,
      s.baseWood,
      s.upperWood,
      s.matchBase,
      s.railHeight,
      s.depthAllowance,
      s.screwClearance,
      s.screwHeadDiameter,
      s.screwHeadAngle,
      s.insertBoreDiameter,
      s.insertLength,
      s.screwPairs,
      s.hardwareEndInset,
      s.hardwareSideInset,
      s.view === 'assembled' && !(s.explode > 0),
      ctx.outer,
      ctx.footRects,
      ctx.upperPocketRects,
      ctx.stemSlots,
    ]);
    if (!cachedGeometry || cachedGeometry.key !== geometryKey)
      cachedGeometry = { key: geometryKey, data: geometry(s, ctx) };
    const g = cachedGeometry.data,
      warnings = [],
      notes = [
        g.centers.length +
          ' screws enter from below in ' +
          g.pattern.perSide +
          ' mirrored pairs across the pocket. Their flat heads sit flush in countersinks; threaded inserts occupy blind holes in the upper slab. Hardware sizes are editable nominal study dimensions.',
      ],
      meshes = [];
    const wood = ctx.baseMaterial || { kind: 'wood', color: [0.7, 0.53, 0.33], roughness: 0.7 },
      char = ctx.charMaterial || { kind: 'char', color: [0.043, 0.038, 0.033], roughness: 1 },
      upperOff = ctx.upperOffset || [0, 0, 0],
      lowerOff = ctx.lowerOffset || [0, 0, 0],
      visible = s.showBase !== false && s.view !== 'metal';
    for (const [top, part, mat, offset] of [
      [true, g.upper, wood, upperOff],
      [false, g.lower, { ...wood, color: wood.color.map((v) => v * 0.94) }, lowerOff],
    ]) {
      const id = top ? 'base-top' : 'base-bottom',
        label = 'Base · ' + (top ? 'one-piece upper slab' : 'lower slab');
      meshes.push({ id, label, ...part.wood, material: mat, offset, visible });
      if (part.char.positions.length)
        meshes.push({
          id: id + '-pocket',
          parentId: id,
          label: label + ' · recess',
          ...part.char,
          material: char,
          offset: offset.slice(),
          visible,
        });
    }
    const hardwareKey = JSON.stringify([
      !!global.MassProperties,
      s.screwDiameter,
      s.screwHeadDiameter,
      s.screwHeadAngle,
      s.screwLength,
      s.insertOuterDiameter,
      s.insertLength,
      s.baseWood,
      g.centers,
    ]);
    if (!cachedHardware || cachedHardware.key !== hardwareKey)
      cachedHardware = { key: hardwareKey, data: hardware(s, g.centers) };
    const pieces = cachedHardware.data.map((m) => ({ ...m, offset: m.offset.slice() })),
      explode = (s.explode || 0) / 100;
    for (const m of pieces) {
      m.visible = s.showBase !== false && s.view !== 'metal';
      m.offset =
        m.hardware === 'insert'
          ? [upperOff[0], upperOff[1] - 10 * explode, upperOff[2]]
          : [lowerOff[0], lowerOff[1] - 22 * explode, lowerOff[2]];
      meshes.push(m);
    }
    const assessment = inspect(s, ctx);
    warnings.push(...assessment.warnings);
    const massParts = pieces.map((m) => m.massGeometry).filter(Boolean);
    if (global.MassProperties) {
      const mass = global.MassProperties;
      if (g.upper.measure) massParts.push(mass.part('base-top', 'Upper base', 'wood', g.upper.measure));
      if (g.lower.measure) massParts.push(mass.part('base-bottom', 'Lower base', 'wood', g.lower.measure));
    }
    return { meshes, notes, warnings, ...g, massParts, info: assessment.info };
  }
  global.BaseHardware = { defaults, normalizePattern, layout, controlLimits, build, geometry, inspect };
})(typeof window === 'undefined' ? globalThis : window);

/* Parametric logo sculpture study. Millimetres; source outlines are preserved. */
(function (global) {
  'use strict';
  const S = global.Solid2D,
    EPS = 1e-7,
    SKIN = 0.601,
    KEY_SHOULDER = 0.75;
  const colors = {
    walnut: { label: 'Black walnut', color: [0.43, 0.285, 0.18], variation: 1.1, grainScale: 1 },
    beech: { label: 'Beech', color: [0.81, 0.65, 0.46], variation: 0.55, grainScale: 1.3 },
    limba: { label: 'White limba', color: [0.79, 0.69, 0.43], variation: 0.8, grainScale: 0.85 },
    alder: { label: 'Red alder', color: [0.7, 0.44, 0.29], variation: 0.55, grainScale: 1.1 },
    basswood: { label: 'Basswood', color: [0.84, 0.77, 0.6], variation: 0.35, grainScale: 1.3 },
    purpleheart: { label: 'Purpleheart', color: [0.38, 0.18, 0.29], variation: 0.6, grainScale: 1.1 },
    yellowheart: { label: 'Yellowheart', color: [0.82, 0.64, 0.16], variation: 0.55, grainScale: 1.1 },
    padauk: { label: 'Padauk', color: [0.63, 0.22, 0.09], variation: 0.8, grainScale: 1.2 },
    rosewood: { label: 'Bolivian rosewood', color: [0.39, 0.22, 0.14], variation: 1.6, grainScale: 0.8 },
    maple: { label: 'Maple', color: [0.86, 0.77, 0.59], variation: 0.55, grainScale: 1 },
  };
  const defaults = {
    logo: 'rp',
    concept: 'plinth',
    width: 140,
    stem: 24,
    wood: 9.525,
    backWood: 9.525,
    matchFaces: true,
    baseWood: 12.7,
    upperWood: 12.7,
    matchBase: true,
    railHeight: 12.7,
    railInset: 8,
    postWidth: 6.35,
    matchPost: true,
    slotFill: true,
    baseJoint: 'end',
    leftBridge: 'lower',
    connectorStyle: 'perpendicular',
    leftConnectorStyle: 'perpendicular',
    smallUpperConnectorStyle: 'perpendicular',
    smallLowerConnectorStyle: 'perpendicular',
    keyWidth: 12.7,
    leftCoreLength: 100,
    mainCoreLength: 200,
    smallCoreLength: 40,
    leftCoreWidth: 12.7,
    mainCoreWidth: 12.7,
    smallCoreWidth: 12.7,
    leftCoreAngle: 60,
    mainCoreAngle: 60,
    smallCoreAngle: 60,
    leftWebWidth: 6.35,
    mainWebWidth: 6.35,
    smallWebWidth: 6.35,
    leftWebLength: 100,
    mainWebLength: 200,
    smallWebLength: 40,
    edgeWarn: 2,
    leftEntry: 50,
    smallUpperEntry: 50,
    smallLowerEntry: 50,
    metal: 6.35,
    web: 6.35,
    clearance: 0.15,
    depthAllowance: 0.15,
    baseWidth: 164,
    baseDepth: 57.15,
    baseShape: 'rounded',
    support: 'left',
    bridge: 'upper',
    woodType: 'walnut',
    baseType: 'beech',
    metalType: 'steel',
    pocketTone: 'charcoal',
    grain: 0,
    mixedWoods: false,
    partWoods: {},
    linkPartWoods: true,
    hexSize: 18.1,
    explode: 0,
    view: 'assembled',
    wordmark: true,
    textHeight: 3.2,
    textLayout: 'single',
    textCorner: 'right',
    textInset: 7,
    showMetal: true,
    showFront: true,
    showBack: true,
    showBase: true,
  };
  const presets = {
    plinth: {
      name: 'Floating arch',
      description: 'One centered post, a rounded plinth, and a flush near-end strip.',
      bridge: 'upper',
      leftBridge: 'lower',
      support: 'left',
      baseJoint: 'end',
      stem: 24,
      baseWidth: 164,
      baseDepth: 66,
      baseShape: 'rounded',
      woodType: 'walnut',
      baseType: 'beech',
      textHeight: 3.2,
      textLayout: 'single',
    },
    beam: {
      name: 'Low beam',
      description: 'Short twin posts and a chamfered base, with one upper slab and two rear access slots.',
      bridge: 'lower',
      leftBridge: 'lower',
      support: 'twin',
      baseJoint: 'slots',
      stem: 9,
      baseWidth: 178,
      baseDepth: 58,
      baseShape: 'chamfered',
      woodType: 'limba',
      baseType: 'walnut',
      textHeight: 3,
      textLayout: 'single',
    },
    cantilever: {
      name: 'Asymmetric perch',
      description: 'One post, a deeper curved base, and connections at both short ends of the small ribbon.',
      bridge: 'both',
      leftBridge: 'lower',
      support: 'left',
      baseJoint: 'end',
      stem: 30,
      baseWidth: 172,
      baseDepth: 78,
      baseShape: 'oval',
      woodType: 'purpleheart',
      baseType: 'beech',
      textHeight: 3.6,
      textLayout: 'stacked',
    },
  };
  const sourcePolys = [
    [
      [159.5, 19.2044],
      [109.5, 19.7077],
      [0.373288, 204.5],
      [50.5, 204.818],
    ],
    [
      [275.007, 208.5],
      [167.5, 28.2537],
      [57.5, 215],
      [2.10078, 215.5],
      [27.5, 256.018],
      [79.5, 255.933],
      [165.5, 106.015],
      [225.944, 209.5],
      [199.698, 255.5],
      [247.5, 255.992],
    ],
    [
      [213.549, 209.5],
      [165.5, 127.261],
      [141.039, 170.5],
      [189.5, 250.918],
    ],
  ];
  const routes = {
    left: [
      [126, 36],
      [31, 193],
    ],
    main: [
      [43, 236],
      [68, 236],
      [166, 68],
      [250, 209],
      [233, 242],
    ],
    small: [
      [161, 162],
      [195, 220],
    ],
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1],
    cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const partLabels = {
    rp: ['Left ribbon', 'Main ribbon', 'Small ribbon'],
    motrpac: [
      'Lower-left circle + stem',
      'Upper-left circle + arm',
      'Center circle + arm',
      'Upper-right circle + stem',
      'Lower-right circle',
    ],
  };
  const legacyMixedWoods = {
    rp: ['walnut', 'limba', 'purpleheart'],
    motrpac: ['walnut', 'padauk', 'limba', 'purpleheart', 'beech'],
  };
  function woodParts(logo = 'rp') {
    const isM = logo === 'motrpac',
      parts = partLabels[isM ? 'motrpac' : 'rp'].flatMap((label, i) =>
        ['front', 'back'].map((side) => ({
          key: side + '-' + i,
          label: label + ' · ' + side,
          pairKey: 'front-' + i,
          pairLabel: label,
          side,
          group: 'logo',
        })),
      );
    if (!isM)
      for (const [key, label, side] of [
        ['base-top', 'Upper base', 'upper'],
        ['base-bottom', 'Lower base', 'lower'],
      ])
        parts.push({ key, label, pairKey: key, pairLabel: label, side, group: 'base' });
    return parts;
  }
  const woodPartKeys = new Set([...woodParts('rp'), ...woodParts('motrpac')].map((part) => part.key));
  function sanitizePartWoods(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [key, value] of Object.entries(raw))
      if (woodPartKeys.has(key) && typeof value === 'string' && Object.hasOwn(colors, value)) out[key] = value;
    return out;
  }
  function resolveWood(state, meshId) {
    const s = state || {},
      isM = s.logo === 'motrpac',
      base = meshId === 'base-top' || meshId === 'base-bottom',
      fallback = base
        ? Object.hasOwn(colors, s.baseType)
          ? s.baseType
          : defaults.baseType
        : Object.hasOwn(colors, s.woodType)
          ? s.woodType
          : defaults.woodType,
      overrides = sanitizePartWoods(s.partWoods);
    if (base) return overrides[meshId] || fallback;
    const match = typeof meshId === 'string' && meshId.match(/^(front|back)-(\d+)$/);
    if (!match || Number(match[2]) >= (isM ? 5 : 3)) return fallback;
    const index = Number(match[2]),
      key = s.linkPartWoods !== false ? 'front-' + index : meshId;
    return overrides[key] || (s.mixedWoods === true ? legacyMixedWoods[isM ? 'motrpac' : 'rp'][index] : fallback);
  }
  function woodMat(type, grain) {
    const key = Object.hasOwn(colors, type) ? type : 'walnut';
    return {
      ...colors[key],
      kind: 'wood',
      woodType: key,
      grainAxis: [Math.cos((grain * Math.PI) / 180), Math.sin((grain * Math.PI) / 180), 0],
      roughness: 0.72,
    };
  }
  function charMat(tone) {
    return {
      kind: 'char',
      color: { brown: [0.095, 0.052, 0.025], charcoal: [0.043, 0.038, 0.033], black: [0.018, 0.018, 0.019] }[tone] || [
        0.043, 0.038, 0.033,
      ],
      roughness: 1,
      variation: 0.4,
    };
  }
  function materialMetal(type) {
    return {
      kind: 'metal',
      color: type === 'aluminum' ? [0.67, 0.7, 0.72] : type === 'dark' ? [0.22, 0.245, 0.26] : [0.45, 0.49, 0.51],
      roughness: type === 'dark' ? 0.8 : 0.46,
    };
  }
  function joinGeometry(items) {
    return { positions: items.flatMap((g) => g.positions), normals: items.flatMap((g) => g.normals) };
  }
  function linePolys(line, width) {
    let out = [];
    for (let i = 1; i < line.length; i++) out.push(S.capsule(line[i - 1], line[i], width, 16));
    return out;
  }
  function rectBevel(w, d, c) {
    return [
      [-w / 2 + c, -d / 2],
      [w / 2 - c, -d / 2],
      [w / 2, -d / 2 + c],
      [w / 2, d / 2 - c],
      [w / 2 - c, d / 2],
      [-w / 2 + c, d / 2],
      [-w / 2, d / 2 - c],
      [-w / 2, -d / 2 + c],
    ];
  }
  function baseOutline(s) {
    if (s.baseShape === 'chamfered')
      return rectBevel(s.baseWidth, s.baseDepth, Math.min(9, s.baseDepth / 5, s.baseWidth / 5));
    if (s.baseShape === 'oval') {
      const w = s.baseWidth,
        d = s.baseDepth,
        r = Math.min(8, w / 5, d / 5),
        out = [
          [-w / 2 + r, -d / 2],
          [w / 2 - r, -d / 2],
          [w / 2, -d / 2 + r],
          [w / 2, 0],
        ];
      for (let i = 1; i <= 48; i++) {
        const a = (i * Math.PI) / 48;
        out.push([(Math.cos(a) * w) / 2, (Math.sin(a) * d) / 2]);
      }
      out.push([-w / 2, -d / 2 + r]);
      return out;
    }
    return S.roundedRect(s.baseWidth, s.baseDepth, 7);
  }
  function pointSegmentDistance(p, a, b) {
    const d = sub(b, a),
      q = sub(p, a),
      t = Math.max(0, Math.min(1, dot(q, d) / Math.max(1e-16, dot(d, d))));
    return Math.hypot(...sub(p, add(a, d, t)));
  }
  function edgeOnBoundary(edge, outline) {
    const mid = [(edge[0][0] + edge[1][0]) / 2, (edge[0][1] + edge[1][1]) / 2];
    return outline.edges.some((e) => pointSegmentDistance(mid, e[0], e[1]) < 1e-5);
  }
  // MoTrPAC's outer profiles and matching remaining-wood profiles were simplified
  // independently for display. Shared circular arcs can therefore differ by up to
  // the source's declared display tolerance. Reconcile those shared runs with the
  // canonical outer polygon before extrusion: every retained boundary vertex is
  // included, so adjacent layers share the same geometry, not just the same color.
  // Hex pockets and channels farther inside the outline are left unchanged.
  function shareOuterBoundary(outerLoops, innerLoops, tolerance) {
    const prepared = outerLoops.map((loop) => {
      const cumulative = [0];
      for (let i = 0; i < loop.length; i++)
        cumulative.push(cumulative[i] + Math.hypot(...sub(loop[(i + 1) % loop.length], loop[i])));
      return { loop, cumulative, length: cumulative[cumulative.length - 1] };
    });
    const nearest = (p) => {
      let best = { distance: Infinity };
      for (let k = 0; k < prepared.length; k++) {
        const outer = prepared[k];
        for (let i = 0; i < outer.loop.length; i++) {
          const a = outer.loop[i],
            b = outer.loop[(i + 1) % outer.loop.length],
            v = sub(b, a),
            den = dot(v, v);
          const t = Math.max(0, Math.min(1, dot(sub(p, a), v) / Math.max(den, 1e-20))),
            q = add(a, v, t),
            distance = Math.hypot(...sub(p, q));
          if (distance < best.distance)
            best = { distance, q, outer: k, edge: i, t, along: outer.cumulative[i] + t * Math.sqrt(den) };
        }
      }
      return best;
    };
    const shortArc = (a, b, total) => {
      let d = b - a;
      if (d > total / 2) d -= total;
      if (d < -total / 2) d += total;
      return d;
    };
    return innerLoops.map((loop) => {
      const near = loop.map(nearest),
        shared = loop.map((a, i) => {
          const j = (i + 1) % loop.length,
            b = loop[j],
            u = near[i],
            v = near[j];
          if (u.outer !== v.outer || Math.max(u.distance, v.distance) > tolerance) return false;
          const outer = prepared[u.outer],
            distance = Math.abs(shortArc(u.along, v.along, outer.length));
          if (distance > Math.hypot(...sub(b, a)) * 1.1 + 2 * tolerance) return false;
          return [0.25, 0.5, 0.75].every((t) => {
            const q = nearest(add(a, sub(b, a), t));
            return q.outer === u.outer && q.distance <= tolerance;
          });
        });
      const points = [];
      const push = (p) => {
        if (!points.length || Math.hypot(...sub(points[points.length - 1], p)) > 1e-9) points.push(p.slice());
      };
      for (let i = 0; i < loop.length; i++) {
        const next = (i + 1) % loop.length,
          previous = (i + loop.length - 1) % loop.length;
        if (!shared[i]) {
          push(shared[previous] ? near[i].q : loop[i]);
          continue;
        }
        const a = near[i],
          b = near[next],
          outer = prepared[a.outer],
          distance = shortArc(a.along, b.along, outer.length),
          sign = distance >= 0 ? 1 : -1;
        push(a.q);
        const between = [];
        for (let j = 0; j < outer.loop.length; j++) {
          let d = sign * (outer.cumulative[j] - a.along);
          d = ((d % outer.length) + outer.length) % outer.length;
          if (d > 1e-9 && d < Math.abs(distance) - 1e-9) between.push({ d, p: outer.loop[j] });
        }
        between.sort((u, v) => u.d - v.d);
        for (const q of between) push(q.p);
        push(b.q);
      }
      if (points.length > 1 && Math.hypot(...sub(points[0], points[points.length - 1])) < 1e-9) points.pop();
      return points;
    });
  }
  let sharedMProfileCache = null;
  function matchedMProfiles(plan) {
    if (!sharedMProfileCache || sharedMProfileCache.width !== plan.width) {
      const tolerance =
        plan.dimensions?.displayTolerance || (plan.source.displayTolerance * plan.width) / plan.source.width;
      sharedMProfileCache = {
        width: plan.width,
        loops: plan.components.map((c) => shareOuterBoundary(c.positive, c.innerPositive, tolerance)),
      };
    }
    return sharedMProfileCache.loops;
  }
  // Floor caps are a difference of already-resolved boundaries. Their crossings
  // have been split by Solid2D, so a second all-pairs CSG of triangles is unnecessary.
  function floorDifference(full, remaining) {
    const edges = full.edges.concat(remaining.edges),
      xs = [...new Set(edges.flatMap((e) => [e[0][0], e[1][0]]))].sort((a, b) => a - b),
      triangles = [];
    const inside = (shape, x, y) => {
      let yes = false;
      for (const [a, b] of shape.edges)
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
      return yes;
    };
    let area = 0;
    const emit = (a, b, c) => {
      const twice = cross(sub(b, a), sub(c, a));
      if (Math.abs(twice) < 1e-12) return;
      triangles.push(twice > 0 ? [a, b, c] : [a, c, b]);
      area += Math.abs(twice) / 2;
    };
    for (let i = 1; i < xs.length; i++) {
      const lo = xs[i - 1],
        hi = xs[i];
      if (hi - lo < 1e-8) continue;
      const x = (lo + hi) / 2;
      const yy = [];
      for (const e of edges) {
        const [a, b] = e;
        if (x <= Math.min(a[0], b[0]) || x >= Math.max(a[0], b[0])) continue;
        const at = (q) => a[1] + ((q - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
        yy.push({ y: at(x), at });
      }
      yy.sort((a, b) => a.y - b.y);
      const u = [];
      for (const q of yy) if (!u.length || q.y - u[u.length - 1].y > 1e-8) u.push(q);
      for (let k = 1; k < u.length; k++) {
        const down = u[k - 1],
          up = u[k],
          y = (down.y + up.y) / 2;
        if (!inside(full, x, y) || inside(remaining, x, y)) continue;
        const a = [lo, down.at(lo)],
          b = [hi, down.at(hi)],
          c = [hi, up.at(hi)],
          d = [lo, up.at(lo)];
        emit(a, b, c);
        emit(a, c, d);
      }
    }
    return { triangles, edges: [], area };
  }
  function cap(region, level, plane, positive) {
    const positions = [],
      normals = [],
      n = plane === 'xy' ? [0, 0, positive ? 1 : -1] : [0, positive ? 1 : -1, 0];
    for (const tri of region.triangles) {
      let t = tri;
      if ((plane === 'xy') !== positive) t = [tri[0], tri[2], tri[1]];
      for (const p of t) {
        positions.push(...(plane === 'xy' ? [p[0], p[1], level] : [p[0], level, p[1]]));
        normals.push(...n);
      }
    }
    return { positions, normals };
  }
  function walls(region, lo, hi, plane, outline, cut) {
    const edges = region.edges.filter((e) => edgeOnBoundary(e, outline) !== cut);
    return S.extrude({ triangles: [], edges }, lo, hi, plane);
  }
  // A recessed half is assembled from separate exposed surfaces. The laser floor
  // and cavity walls have their own material; untouched contact lands stay wood.
  function recessed(full, remaining, floor, low, high, depth, cutAtLow, plane, natural, hideContact = false) {
    const interfaceLevel = cutAtLow ? low + depth : high - depth;
    const wood = [],
      char = [];
    wood.push(cap(full, cutAtLow ? high : low, plane, cutAtLow));
    if (!hideContact) wood.push(cap(remaining, cutAtLow ? low : high, plane, !cutAtLow));
    char.push(cap(floor, interfaceLevel, plane, !cutAtLow));
    const skinLo = cutAtLow ? interfaceLevel : low,
      skinHi = cutAtLow ? high : interfaceLevel;
    const cutLo = cutAtLow ? low : interfaceLevel,
      cutHi = cutAtLow ? interfaceLevel : high;
    wood.push(
      walls(full, skinLo, skinHi, plane, natural, false),
      walls(remaining, cutLo, cutHi, plane, natural, false),
    );
    char.push(walls(full, skinLo, skinHi, plane, natural, true), walls(remaining, cutLo, cutHi, plane, natural, true));
    return { wood: joinGeometry(wood), char: joinGeometry(char) };
  }
  // A segment axis joins the midpoints of its two short end faces. The source
  // polygons are slightly irregular, so this is more faithful than a slope
  // inferred from one edge or the old concealed spine routing.
  function sourceSegmentAxis(poly, first, second) {
    const a = first.map((i) => poly[i]).reduce((q, p) => add(q, p, 0.5), [0, 0]);
    const b = second.map((i) => poly[i]).reduce((q, p) => add(q, p, 0.5), [0, 0]);
    const v = sub(b, a),
      length = Math.hypot(...v);
    return v.map((x) => x / length);
  }
  const leftSegmentAxis = sourceSegmentAxis(sourcePolys[0], [0, 1], [2, 3]);
  const smallSegmentAxis = sourceSegmentAxis(sourcePolys[2], [1, 2], [3, 0]);
  // At either pointed receiving foot, the most room for a concealed bend lies
  // on the bisector of its two limiting edges. Intersect that bisector with the
  // continuation ray; this maximizes clearance without moving the entry point.
  function sourceFootBend(entry, direction, edgeIndices, reference) {
    const poly = sourcePolys[1],
      lines = edgeIndices.map((i) => {
        const a = poly[i],
          b = poly[(i + 1) % poly.length],
          v = sub(b, a),
          length = Math.hypot(...v);
        let n = [-v[1] / length, v[0] / length];
        if (dot(sub(reference, a), n) < 0) n = n.map((x) => -x);
        return { start: dot(sub(entry, a), n), slope: dot(direction, n) };
      });
    const distance = (lines[1].start - lines[0].start) / (lines[0].slope - lines[1].slope);
    const anchor = add(entry, direction, distance);
    const radius = Math.min(...poly.map((a, i) => pointSegmentDistance(anchor, a, poly[(i + 1) % poly.length])));
    return { anchor, radius };
  }
  const leftEndMidpoint = add(sourcePolys[0][2], sourcePolys[0][3]).map((x) => x / 2);
  const smallLowerMidpoint = add(sourcePolys[2][3], sourcePolys[2][0]).map((x) => x / 2);
  const leftSegmentBend = sourceFootBend(leftEndMidpoint, leftSegmentAxis, [2, 3], routes.main[0]);
  const smallSegmentBend = sourceFootBend(
    smallLowerMidpoint,
    smallSegmentAxis,
    [7, 8],
    routes.main[routes.main.length - 1],
  );
  function sourceConnector(end, webSource, style = 'perpendicular', bendRadius = webSource / 2, entryPercent = 50) {
    const poly = sourcePolys[2],
      a = end === 'upper' ? poly[2] : poly[3],
      b = end === 'upper' ? poly[1] : poly[0];
    const midpoint =
        entryPercent === 50 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : add(a, sub(b, a), entryPercent / 100),
      t = sub(b, a),
      length = Math.hypot(...t),
      normal = [-t[1] / length, t[0] / length];
    const center = poly.reduce((acc, p) => add(acc, p, 0.25), [0, 0]);
    if (dot(sub(center, midpoint), normal) > 0) {
      normal[0] *= -1;
      normal[1] *= -1;
    }
    const direction = style === 'segment' ? smallSegmentAxis.map((x) => x * (end === 'upper' ? -1 : 1)) : normal;
    const insideDepth = Math.max(webSource * 0.8, 8, bendRadius / Math.abs(dot(direction, normal)) + 0.001);
    const inside = add(midpoint, direction, -insideDepth);
    let anchor, join;
    if (end === 'upper') {
      const c = routes.main[1],
        d = routes.main[2],
        seg = sub(d, c),
        q = sub(c, midpoint),
        distance = cross(q, seg) / cross(direction, seg);
      anchor = add(midpoint, direction, distance);
      join = anchor;
    } else {
      // The normal reaches the broad foot of the main ribbon, then turns inside it.
      // This keeps the short-face approach normal without extending the outer contour.
      anchor =
        style === 'segment'
          ? sourceFootBend(midpoint, direction, [7, 8], routes.main[routes.main.length - 1]).anchor
          : add(midpoint, normal, 29);
      join = routes.main[routes.main.length - 1];
    }
    const internal = end === 'upper' ? routes.small[0] : routes.small[1];
    return {
      end,
      style,
      entryPercent,
      face: [a, b],
      entry: midpoint,
      faceNormal: normal,
      outward: direction,
      insideAnchor: inside,
      mainAnchor: anchor,
      route: [internal, inside, midpoint, anchor, join],
    };
  }
  function sourceLeftConnector(
    end,
    webSource,
    requestedStyle = 'perpendicular',
    bendRadius = webSource / 2,
    entryPercent = 50,
    spine = routes.left,
  ) {
    const poly = sourcePolys[0];
    // The lower choice exits the short bottom face. The upper/side choice exits
    // the long face which faces the main ribbon; the top short face faces away.
    const a = end === 'lower' ? poly[2] : poly[3],
      b = end === 'lower' ? poly[3] : poly[0];
    if (end !== 'lower') entryPercent = 50;
    const midpoint =
        entryPercent === 50 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : add(a, sub(b, a), entryPercent / 100),
      t = sub(b, a),
      length = Math.hypot(...t),
      normal = [-t[1] / length, t[0] / length];
    const center = poly.reduce((acc, p) => add(acc, p, 0.25), [0, 0]);
    if (dot(sub(center, midpoint), normal) > 0) {
      normal[0] *= -1;
      normal[1] *= -1;
    }
    // A side attachment must cross its face; a parallel longitudinal ray could
    // never leave that face to bridge the gap. Only end connectors follow an axis.
    const style = end === 'lower' ? requestedStyle : 'perpendicular',
      direction = style === 'segment' ? leftSegmentAxis : normal;
    const insideDepth = Math.max(webSource * 0.8, 8, bendRadius / Math.abs(dot(direction, normal)) + 0.001);
    const inside = add(midpoint, direction, -insideDepth);
    const v = sub(spine[1], spine[0]),
      u = Math.max(0, Math.min(1, dot(sub(inside, spine[0]), v) / dot(v, v))),
      internal = add(spine[0], v, u);
    let anchor, join;
    if (end === 'lower') {
      // Continue normally through the narrow gap, then turn within the broad foot.
      // Both the bend and the tie-in to the main spine remain enclosed by wood.
      anchor =
        style === 'segment'
          ? sourceFootBend(midpoint, direction, [2, 3], routes.main[0]).anchor
          : add(midpoint, normal, (228 - midpoint[1]) / normal[1]);
      join = routes.main[0];
    } else {
      const c = routes.main[1],
        d = routes.main[2],
        seg = sub(d, c),
        distance = cross(sub(c, midpoint), seg) / cross(normal, seg);
      anchor = add(midpoint, normal, distance);
      join = anchor;
    }
    return {
      end,
      style,
      entryPercent,
      face: [a, b],
      entry: midpoint,
      faceNormal: normal,
      outward: direction,
      insideAnchor: inside,
      mainAnchor: anchor,
      route: [internal, inside, midpoint, anchor, join],
    };
  }
  const entryKeys = ['leftEntry', 'smallUpperEntry', 'smallLowerEntry'];
  const connectorStyleKeys = {
    leftEntry: 'leftConnectorStyle',
    smallUpperEntry: 'smallUpperConnectorStyle',
    smallLowerEntry: 'smallLowerConnectorStyle',
  };
  function endStyle(s, key) {
    const value = s[connectorStyleKeys[key]] ?? s.connectorStyle;
    return value === 'segment' ? 'segment' : 'perpendicular';
  }
  function straightLeftRise(s) {
    return (s.leftBridge ?? defaults.leftBridge) !== 'upper' && endStyle(s, 'leftEntry') === 'perpendicular';
  }
  // A perpendicular lower entry rises to a single bend, then follows one straight
  // diagonal to the upper anchor. Previously a nearest-point projection inserted
  // a short sideways link here, producing two close bends and a visible wiggle.
  // Reuse the same centerline for narrow metal, widened metal and their pockets.
  function sourceLeftSpine(s) {
    if (!straightLeftRise(s)) return routes.left;
    const scale = s.width / (275.007 - 0.373288),
      c = sourceLeftConnector(
        'lower',
        s.web / scale,
        'perpendicular',
        (s.web / 2 + s.clearance + SKIN) / scale,
        s.leftEntry ?? 50,
      );
    return [routes.left[0], c.insideAnchor];
  }
  function modelState(input) {
    const s = {
      ...defaults,
      ...input,
      ...(global.BaseHardware?.normalizePattern ? global.BaseHardware.normalizePattern(input || {}) : {}),
    };
    s.partWoods = sanitizePartWoods(s.partWoods);
    s.linkPartWoods = s.linkPartWoods !== false;
    // V11 and earlier saves contain one shared style; expand it only where a new
    // per-end choice is absent, so mixed choices remain independent.
    for (const key of entryKeys) s[connectorStyleKeys[key]] = endStyle(input || {}, key);
    const missing = coreNames.some((n) => !Number.isFinite(input?.[n + 'CoreLength']));
    const initial = missing ? coreDefaults(s.width) : null;
    for (const n of coreNames) {
      if (!Number.isFinite(input?.[n + 'CoreLength'])) s[n + 'CoreLength'] = initial[n + 'CoreLength'];
      if (!Number.isFinite(input?.[n + 'CoreWidth']))
        s[n + 'CoreWidth'] = Number.isFinite(input?.keyWidth) ? input.keyWidth : 12.7;
      if (!Number.isFinite(input?.[n + 'CoreAngle'])) s[n + 'CoreAngle'] = 60;
    }
    const initialWeb = webDefaults(s.width, s.web);
    for (const n of coreNames)
      for (const suffix of ['Length', 'Width'])
        if (!Number.isFinite(input?.[n + 'Web' + suffix])) s[n + 'Web' + suffix] = initialWeb[n + 'Web' + suffix];
    return s;
  }
  const coreNames = ['left', 'main', 'small'];
  const coreLabels = ['Left ribbon', 'Main ribbon', 'Small ribbon'];
  const coreSourcePaths = [routes.left, routes.main, routes.small];
  const CORE_NECK = 4.5,
    CORE_MIN_WOOD = 0.601;
  const norm = (v) => {
    const n = Math.hypot(...v);
    return v.map((x) => x / Math.max(n, 1e-12));
  };
  function pathMeasure(path) {
    const cumulative = [0];
    for (let i = 1; i < path.length; i++) cumulative.push(cumulative[i - 1] + Math.hypot(...sub(path[i], path[i - 1])));
    return { path, cumulative, length: cumulative[cumulative.length - 1] };
  }
  function pathPoint(m, d) {
    d = Math.max(0, Math.min(m.length, d));
    let i = 1;
    while (i < m.path.length - 1 && d > m.cumulative[i]) i++;
    const v = sub(m.path[i], m.path[i - 1]),
      n = m.cumulative[i] - m.cumulative[i - 1];
    return { point: add(m.path[i - 1], v, (d - m.cumulative[i - 1]) / Math.max(n, 1e-12)), axis: norm(v) };
  }
  function naturalCorePaths(s) {
    const scale = s.width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2,
      cv = (p) => [(p[0] - xc) * scale, (256.018 - p[1]) * scale];
    return coreSourcePaths.map((source, i) => {
      if (i === 0) source = sourceLeftSpine(s);
      const path = source.map(cv);
      if (i === 1) return pathMeasure(path);
      const poly = sourcePolys[i].map(cv),
        axis = norm(sub(path[1], path[0])),
        origin = path[0],
        hits = [];
      for (let j = 0; j < poly.length; j++) {
        const a = poly[j],
          v = sub(poly[(j + 1) % poly.length], a),
          den = cross(axis, v);
        if (Math.abs(den) < 1e-10) continue;
        const q = sub(a, origin),
          t = cross(q, v) / den,
          u = cross(q, axis) / den;
        if (u >= -1e-8 && u <= 1 + 1e-8) hits.push(t);
      }
      hits.sort((a, b) => a - b);
      if (hits.length >= 2) {
        const inset = Math.min(CORE_NECK + s.clearance, (hits[hits.length - 1] - hits[0]) * 0.18),
          end =
            i === 0 && straightLeftRise(s)
              ? Math.min(hits[hits.length - 1] - inset, Math.hypot(...sub(path[1], path[0])))
              : hits[hits.length - 1] - inset;
        return pathMeasure([add(origin, axis, hits[0] + inset), add(origin, axis, end)]);
      }
      return pathMeasure(path);
    });
  }
  function polygonArea(poly) {
    return poly.reduce((n, p, i) => n + cross(p, poly[(i + 1) % poly.length]), 0) / 2;
  }
  function offsetConvex(poly, amount) {
    if (amount <= 0) return poly.map((p) => p.slice());
    const ccw = polygonArea(poly) > 0;
    const lines = poly.map((a, i) => {
      const d = norm(sub(poly[(i + 1) % poly.length], a)),
        n = ccw ? [d[1], -d[0]] : [-d[1], d[0]];
      return { a: add(a, n, amount), d };
    });
    return lines.map((b, i) => {
      const a = lines[(i + lines.length - 1) % lines.length],
        den = cross(a.d, b.d);
      if (Math.abs(den) < 1e-9) return b.a;
      return add(a.a, a.d, cross(sub(b.a, a.a), b.d) / den);
    });
  }
  function wideCore(m, length, width, angle, web, clearance) {
    const L = Math.max(0.001, Math.min(m.length, length)),
      start = (m.length - L) / 2,
      end = start + L,
      half = width / 2,
      neck = web / 2;
    const flare = Math.max(0, (half - neck) / Math.tan((angle * Math.PI) / 180)),
      events = [start, end];
    for (const d of m.cumulative) if (d > start + 1e-8 && d < end - 1e-8) events.push(d);
    if (flare > 1e-8 && flare < L / 2) {
      events.push(start + flare, end - flare);
    }
    events.sort((a, b) => a - b);
    const cuts = events.filter((x, i) => i === 0 || x - events[i - 1] > 1e-8),
      polygons = [];
    const radiusAt = (d) =>
      Math.min(half, neck + Math.max(0, Math.min(d - start, end - d)) * Math.tan((angle * Math.PI) / 180));
    for (let i = 1; i < cuts.length; i++) {
      const a = pathPoint(m, cuts[i - 1]).point,
        b = pathPoint(m, cuts[i]).point,
        v = norm(sub(b, a)),
        normal = [-v[1], v[0]],
        r0 = radiusAt(cuts[i - 1]),
        r1 = radiusAt(cuts[i]);
      polygons.push([add(a, normal, r0), add(b, normal, r1), add(b, normal, -r1), add(a, normal, -r0)]);
    }
    // Round the inside of a change in direction while preserving full band width.
    // Straight shoulder points need no disk: it would bulge beyond the hex taper.
    for (let i = 1; i < m.path.length - 1; i++) {
      const d = m.cumulative[i];
      if (d > start + 1e-7 && d < end - 1e-7) polygons.push(S.circle(m.path[i], radiusAt(d), 24));
    }
    const pocketPolygons = polygons.map((poly) => offsetConvex(poly, clearance));
    const center = pathPoint(m, m.length / 2),
      a = pathPoint(m, start),
      b = pathPoint(m, end),
      shoulder = pathPoint(m, start + Math.min(flare, L / 2)),
      normal = [-center.axis[1], center.axis[0]],
      flareNormal = [-shoulder.axis[1], shoulder.axis[0]];
    const derivative = (-(half - neck) * Math.PI) / 180 / Math.pow(Math.sin((angle * Math.PI) / 180), 2);
    return {
      polygons,
      pocketPolygons,
      center: center.point,
      axis: center.axis,
      normal,
      length: L,
      width,
      angle,
      ends: [a.point, b.point],
      lengthAxes: [a.axis.map((v) => -v / 2), b.axis.map((v) => v / 2)],
      flarePoint: add(shoulder.point, flareNormal, half),
      flareAxis: shoulder.axis.map((v) => v * derivative),
      flareLength: flare,
      fullWidthLength: Math.max(0, L - 2 * flare),
    };
  }
  function profileWoodMargin(profile, poly) {
    let margin = Infinity;
    for (const shape of profile.pocketPolygons)
      for (let i = 0; i < shape.length; i++) {
        const a = shape[i],
          b = shape[(i + 1) % shape.length];
        if (!insidePolygon(a, poly) || !insidePolygon(add(a, sub(b, a), 0.5), poly)) return -Infinity;
        for (let j = 0; j < poly.length; j++)
          margin = Math.min(margin, segmentDistance(a, b, poly[j], poly[(j + 1) % poly.length]));
      }
    return margin;
  }
  function coreDefaults(width = 140) {
    const base = { width, web: 6.35, clearance: 0.15 },
      paths = naturalCorePaths(base),
      k = width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2,
      polys = sourcePolys.map((p) => p.map((q) => [(q[0] - xc) * k, (256.018 - q[1]) * k])),
      out = {};
    for (let i = 0; i < 3; i++) {
      const part = coreNames[i],
        W = 12.7,
        A = 60,
        min = (2 * ((W - base.web) / 2)) / Math.tan((A * Math.PI) / 180) + 1;
      let lo = Math.min(min, paths[i].length),
        hi = paths[i].length;
      if (profileWoodMargin(wideCore(paths[i], hi, W, A, base.web, base.clearance), polys[i]) < CORE_MIN_WOOD) {
        for (let n = 0; n < 28; n++) {
          const m = (lo + hi) / 2;
          if (profileWoodMargin(wideCore(paths[i], m, W, A, base.web, base.clearance), polys[i]) >= CORE_MIN_WOOD)
            lo = m;
          else hi = m;
        }
        hi = lo;
      }
      out[part + 'CoreLength'] = hi;
      out[part + 'CoreWidth'] = W;
      out[part + 'CoreAngle'] = A;
    }
    return out;
  }
  let coreLimitCache = null;
  function coreControlLimits(s) {
    const key = [
      s.width,
      s.web,
      s.clearance,
      s.leftBridge,
      endStyle(s, 'leftEntry'),
      s.leftEntry,
      ...coreNames.flatMap((n) => [s[n + 'CoreLength'], s[n + 'CoreWidth'], s[n + 'CoreAngle'], s[n + 'WebWidth']]),
    ].join('|');
    if (coreLimitCache?.key === key) return coreLimitCache.value;
    const paths = naturalCorePaths(s),
      scale = s.width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2,
      polys = sourcePolys.map((p) => p.map((q) => [(q[0] - xc) * scale, (256.018 - q[1]) * scale])),
      out = {};
    const maxFeasible = (lo, hi, fn) => {
      if (!(hi > lo)) return lo;
      if (fn(hi)) return hi;
      if (!fn(lo)) return lo;
      for (let n = 0; n < 28; n++) {
        const mid = (lo + hi) / 2;
        if (fn(mid)) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    for (let i = 0; i < 3; i++) {
      const name = coreNames[i],
        L = s[name + 'CoreLength'],
        W = s[name + 'CoreWidth'],
        A = s[name + 'CoreAngle'],
        neck = s[name + 'WebWidth'],
        m = paths[i],
        poly = polys[i];
      const minW = Math.max(s.web, neck) + 2 * (s.clearance + KEY_SHOULDER),
        minL = Math.min(m.length, (2 * (W - neck)) / 2 / Math.tan((A * Math.PI) / 180) + 1);
      const fits = (length, width, angle) =>
        profileWoodMargin(wideCore(m, length, width, angle, neck, s.clearance), poly) >= CORE_MIN_WOOD - 1e-7;
      out[name + 'CoreLength'] = {
        min: Math.max(1, minL),
        max: maxFeasible(Math.max(1, minL), m.length, (l) => fits(l, W, A)),
      };
      out[name + 'CoreWidth'] = {
        min: minW,
        max: maxFeasible(
          minW,
          Math.max(minW, s.width * 0.25),
          (w) => fits(L, w, A) && L >= (2 * (w - neck)) / 2 / Math.tan((A * Math.PI) / 180) + 1 - 1e-7,
        ),
      };
      const minAngle = Math.max(15, (Math.atan((W - neck) / Math.max(0.1, L - 1)) * 180) / Math.PI);
      out[name + 'CoreAngle'] = {
        min: Math.min(85, minAngle),
        max: maxFeasible(Math.min(85, minAngle), 85, (a) => fits(L, W, a)),
      };
    }
    coreLimitCache = { key, value: out };
    return out;
  }
  let coreProfileCache = null;
  function continuousCores(s) {
    const key = [
      s.width,
      s.web,
      s.clearance,
      s.leftBridge,
      endStyle(s, 'leftEntry'),
      s.leftEntry,
      ...coreNames.flatMap((n) => [s[n + 'CoreLength'], s[n + 'CoreWidth'], s[n + 'CoreAngle'], s[n + 'WebWidth']]),
    ].join('|');
    if (coreProfileCache?.key === key) return coreProfileCache.value;
    const paths = naturalCorePaths(s),
      scale = s.width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2,
      polys = sourcePolys.map((p) => p.map((q) => [(q[0] - xc) * scale, (256.018 - q[1]) * scale]));
    const value = coreNames.map((name, i) => {
      const neck = s[name + 'WebWidth'],
        p = wideCore(paths[i], s[name + 'CoreLength'], s[name + 'CoreWidth'], s[name + 'CoreAngle'], neck, s.clearance);
      return {
        ...p,
        componentIndex: i,
        part: name,
        label: coreLabels[i],
        lengthKey: name + 'CoreLength',
        widthKey: name + 'CoreWidth',
        angleKey: name + 'CoreAngle',
        metalPolygons: p.polygons,
        minWood: profileWoodMargin(p, polys[i]),
        neckWidth: neck,
        shoulder: (p.width - Math.max(s.web, neck)) / 2,
        retainingShoulder: (p.width - Math.max(s.web, neck)) / 2 - s.clearance,
      };
    });
    coreProfileCache = { key, value };
    return value;
  }
  function insidePolygon(p, poly) {
    let yes = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j],
        b = poly[i];
      if (pointSegmentDistance(p, a, b) < 1e-8) return true;
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
    }
    return yes;
  }
  function segmentDistance(a, b, c, d) {
    const u = sub(b, a),
      v = sub(d, c),
      q = sub(c, a),
      den = cross(u, v);
    if (Math.abs(den) > 1e-12) {
      const t = cross(q, v) / den,
        w = cross(q, u) / den;
      if (t >= 0 && t <= 1 && w >= 0 && w <= 1) return 0;
    }
    return Math.min(
      pointSegmentDistance(a, c, d),
      pointSegmentDistance(b, c, d),
      pointSegmentDistance(c, a, b),
      pointSegmentDistance(d, a, b),
    );
  }
  function routeClearance(a, b, poly, except = -1) {
    if (!insidePolygon(a, poly) || !insidePolygon(b, poly) || !insidePolygon(add(a, sub(b, a), 0.5), poly))
      return -Infinity;
    let clearance = Infinity;
    for (let i = 0; i < poly.length; i++)
      if (i !== except) clearance = Math.min(clearance, segmentDistance(a, b, poly[i], poly[(i + 1) % poly.length]));
    return clearance;
  }
  function receivingFace(c) {
    const poly = sourcePolys[1],
      distance = dot(sub(c.mainAnchor, c.entry), c.outward),
      hits = [];
    if (distance <= 0) return null;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        v = sub(poly[(i + 1) % poly.length], a),
        den = cross(c.outward, v);
      if (Math.abs(den) < 1e-10) continue;
      const q = sub(a, c.entry),
        t = cross(q, v) / den,
        u = cross(q, c.outward) / den;
      if (t > 1e-8 && t < distance + 1e-8 && u >= -1e-8 && u <= 1 + 1e-8) {
        const entry = add(c.entry, c.outward, t);
        if (insidePolygon(add(entry, c.outward, 1e-5), poly)) hits.push({ edge: i, entry, distance: t });
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    return hits[0] || null;
  }
  function sourceEntryRoute(key, s, percent) {
    const scale = s.width / (275.007 - 0.373288),
      web = s.web / scale,
      radius = (s.web / 2 + s.clearance + SKIN) / scale;
    const c =
      key === 'leftEntry'
        ? sourceLeftConnector(
            'lower',
            web,
            endStyle(s, key),
            radius,
            percent,
            sourceLeftSpine({ ...s, leftEntry: percent }),
          )
        : sourceConnector(key === 'smallUpperEntry' ? 'upper' : 'lower', web, endStyle(s, key), radius, percent);
    return { c, scale, radius };
  }
  // Check complete approach corridors, not just the center at the selected face.
  // The expanded radius includes both pocket allowance and a retained wood skin.
  function sourceEntryClearance(key, s, percent) {
    const { c, scale, radius } = sourceEntryRoute(key, s, percent),
      poly = sourcePolys[key === 'leftEntry' ? 0 : 2];
    const sourceEdge = key === 'leftEntry' ? 2 : key === 'smallUpperEntry' ? 1 : 3;
    const receiver = receivingFace(c);
    if (!receiver) return { margin: -Infinity, clearance: -Infinity, c, scale, radius };
    const clearance = Math.min(
      routeClearance(c.route[0], c.insideAnchor, poly),
      key === 'leftEntry' && straightLeftRise(s)
        ? routeClearance(...sourceLeftSpine({ ...s, leftEntry: percent }), poly)
        : Infinity,
      routeClearance(c.insideAnchor, c.entry, poly, sourceEdge),
      routeClearance(receiver.entry, c.mainAnchor, sourcePolys[1], receiver.edge),
      routeClearance(c.mainAnchor, c.route[c.route.length - 1], sourcePolys[1]),
    );
    return { margin: clearance - radius, clearance, c, scale, radius };
  }
  let entryLimitCache = null;
  function entryPositionLimits(s) {
    const cacheKey = [
      s.width,
      s.web,
      s.clearance,
      s.leftBridge,
      s.leftCoreLength,
      s.leftCoreWidth,
      s.leftCoreAngle,
      s.leftWebLength,
      s.leftWebWidth,
      ...entryKeys.map((key) => endStyle(s, key)),
    ].join('|');
    if (entryLimitCache?.key === cacheKey) return entryLimitCache.limits;
    const result = {};
    for (const key of entryKeys) {
      const valid = (p) => {
        if (sourceEntryClearance(key, s, p).margin < -1e-8) return false;
        if (key !== 'leftEntry' || !straightLeftRise(s)) return true;
        const shifted = { ...s, leftEntry: p },
          m = naturalCorePaths(shifted)[0],
          scale = s.width / (275.007 - 0.373288),
          xc = (275.007 + 0.373288) / 2,
          poly = sourcePolys[0].map((q) => [(q[0] - xc) * scale, (256.018 - q[1]) * scale]);
        const length = pathMeasure(sourceLeftSpine(shifted)).length * scale;
        if (s.leftWebLength > length + 1e-7) return false;
        return (
          profileWoodMargin(
            wideCore(m, s.leftCoreLength, s.leftCoreWidth, s.leftCoreAngle, s.leftWebWidth, s.clearance),
            poly,
          ) >=
          CORE_MIN_WOOD - 1e-7
        );
      };
      // V8 dimensions guarantee the centered route. During sanitization an
      // invalid temporary width/web combination can have no feasible positions;
      // hold at center until the dimensional limits repair that combination.
      if (!valid(50)) {
        result[key] = { min: 50, max: 50 };
        continue;
      }
      const boundary = (direction) => {
        let good = 50,
          bad = 50;
        for (let p = 50 + direction * 0.5; p >= 0 && p <= 100; p += direction * 0.5) {
          if (valid(p)) {
            good = p;
            continue;
          }
          bad = p;
          break;
        }
        if (good === 0 || good === 100) return good;
        for (let n = 0; n < 32; n++) {
          const mid = (good + bad) / 2;
          if (valid(mid)) good = mid;
          else bad = mid;
        }
        // Return the feasible side of the boundary; leave numerical breathing room.
        return good - direction * 1e-6;
      };
      result[key] = { min: Math.min(50, boundary(-1)), max: Math.max(50, boundary(1)) };
    }
    entryLimitCache = { key: cacheKey, limits: result };
    return result;
  }
  function selectedEntrySideWood(s) {
    // Report the actual chosen route, while dimensional controls separately keep
    // their conservative centered-route limits for stable backward compatibility.
    let side = (5.49 * s.width) / 140 - s.web / 2 - s.clearance;
    const active = [];
    if (s.leftBridge === 'lower' || s.leftBridge === 'both') active.push('leftEntry');
    if (s.bridge === 'upper' || s.bridge === 'both') active.push('smallUpperEntry');
    if (s.bridge === 'lower' || s.bridge === 'both') active.push('smallLowerEntry');
    for (const key of active) {
      const check = sourceEntryClearance(key, s, s[key] ?? 50);
      side = Math.min(side, (check.clearance - check.radius) * check.scale + SKIN);
    }
    return side;
  }
  function rpStems(s) {
    const scale = s.width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2;
    return (s.support === 'twin' ? [55, 233] : [s.support === 'right' ? 233 : 55]).map((x) => ({
      x: (x - xc) * scale,
      attach: (256.018 - (x === 55 ? 236 : 242)) * scale,
      label: x === 55 ? 'Left post' : 'Right post',
    }));
  }
  // The concealed narrow spines have independent widths and adjustable reaches.
  // Entry corridors stay connected to the spine along the original centerline;
  // trimming a run never creates a diagonal shortcut through empty logo space.
  function webDefaults(width = 140, web = 6.35) {
    const scale = width / (275.007 - 0.373288),
      out = {};
    for (const name of coreNames) {
      out[name + 'WebWidth'] = web;
      out[name + 'WebLength'] = pathMeasure(routes[name]).length * scale;
    }
    return out;
  }
  function extendedPathPoint(m, d) {
    if (d < 0) {
      const axis = norm(sub(m.path[1], m.path[0]));
      return { point: add(m.path[0], axis, d), axis };
    }
    if (d > m.length) {
      const axis = norm(sub(m.path.at(-1), m.path.at(-2)));
      return { point: add(m.path.at(-1), axis, d - m.length), axis };
    }
    return pathPoint(m, d);
  }
  function pathBetween(m, a, b) {
    if (Math.abs(a - b) < 1e-8) return [];
    const reverse = b < a,
      lo = Math.min(a, b),
      hi = Math.max(a, b),
      path = [extendedPathPoint(m, lo).point];
    for (let i = 0; i < m.path.length; i++)
      if (m.cumulative[i] > lo + 1e-8 && m.cumulative[i] < hi - 1e-8) path.push(m.path[i]);
    path.push(extendedPathPoint(m, hi).point);
    return reverse ? path.reverse() : path;
  }
  function closestPathDistance(m, p) {
    let best = { distance: Infinity, along: 0 };
    for (let i = 1; i < m.path.length; i++) {
      const a = m.path[i - 1],
        v = sub(m.path[i], a),
        length = Math.hypot(...v),
        u = Math.max(0, Math.min(1, dot(sub(p, a), v) / Math.max(1e-16, dot(v, v)))),
        q = add(a, v, u),
        distance = Math.hypot(...sub(p, q));
      if (distance < best.distance) best = { distance, along: m.cumulative[i - 1] + u * length };
    }
    return best.along;
  }
  let webPlanCache = null;
  function narrowSpines(s, geometry = true) {
    const cacheKey = [
      s.width,
      s.web,
      s.clearance,
      s.leftBridge,
      s.bridge,
      s.support,
      ...entryKeys.map((k) => s[k]),
      ...entryKeys.map((k) => endStyle(s, k)),
      ...coreNames.flatMap((n) => [s[n + 'WebLength'], s[n + 'WebWidth']]),
    ].join('|');
    if (geometry && webPlanCache?.key === cacheKey) return webPlanCache.value;
    const scale = s.width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2,
      cv = (p) => [(p[0] - xc) * scale, (256.018 - p[1]) * scale],
      polygons = sourcePolys.map((p) => p.map(cv));
    const pieces = coreNames.map((part, i) => {
      const m = pathMeasure((i === 0 ? sourceLeftSpine(s) : routes[part]).map(cv)),
        length = Math.max(0.1, s[part + 'WebLength']),
        a = (m.length - length) / 2,
        b = a + length,
        c = pathPoint(m, m.length / 2),
        u = extendedPathPoint(m, a),
        v = extendedPathPoint(m, b);
      return {
        part,
        label: coreLabels[i],
        componentIndex: i,
        centerlineMargin: Infinity,
        minWood: Infinity,
        polygons: [],
        metalPolygons: [],
        pocketPolygons: [],
        m,
        a,
        b,
        paths: [pathBetween(m, a, b)],
        center: c.point,
        axis: c.axis,
        normal: [-c.axis[1], c.axis[0]],
        ends: [u.point, v.point],
        lengthAxes: [u.axis.map((x) => -x / 2), v.axis.map((x) => x / 2)],
        length,
        width: s[part + 'WebWidth'],
        naturalLength: m.length,
        lengthKey: part + 'WebLength',
        widthKey: part + 'WebWidth',
      };
    });
    const frame = [],
      pockets = [],
      connectorDetails = [],
      leftConnectorDetails = [];
    const addPath = (piece, path) => {
      const clean = path.filter((p, i) => i === 0 || Math.hypot(...sub(p, path[i - 1])) > 1e-8);
      if (clean.length > 1) piece.paths.push(clean);
    };
    const tie = (piece, anchor) => {
      const at = closestPathDistance(piece.m, anchor),
        to = Math.max(piece.a, Math.min(piece.b, at)),
        end = extendedPathPoint(piece.m, at).point;
      addPath(piece, pathBetween(piece.m, to, at));
      if (Math.hypot(...sub(end, anchor)) > 1e-8) addPath(piece, [end, anchor]);
    };
    const shared = (line) => {
      if (geometry) {
        frame.push(...linePolys(line, s.web));
        pockets.push(...linePolys(line, s.web + 2 * s.clearance));
      }
    };
    const describe = (c) => ({
      end: c.end,
      style: c.style,
      entryPercent: c.entryPercent,
      face: c.face.map(cv),
      entry: cv(c.entry),
      faceNormal: [c.faceNormal[0], -c.faceNormal[1]],
      outward: [c.outward[0], -c.outward[1]],
      insideAnchor: cv(c.insideAnchor),
      mainAnchor: cv(c.mainAnchor),
      route: c.route.map(cv),
    });
    const connect = (c, source) => {
      const route = c.route.map(cv);
      tie(source, route[0]);
      addPath(source, route.slice(0, 2));
      shared(route.slice(1, 4));
      addPath(pieces[1], route.slice(3));
      tie(pieces[1], route.at(-1));
    };
    for (const end of ['upper', 'lower'])
      if (s.leftBridge === end || s.leftBridge === 'both') {
        const c = sourceLeftConnector(
          end,
          s.web / scale,
          endStyle(s, 'leftEntry'),
          (s.web / 2 + s.clearance + SKIN) / scale,
          s.leftEntry ?? 50,
          sourceLeftSpine(s),
        );
        connect(c, pieces[0]);
        leftConnectorDetails.push(describe(c));
      }
    for (const end of ['upper', 'lower'])
      if (s.bridge === end || s.bridge === 'both') {
        const c = sourceConnector(
          end,
          s.web / scale,
          endStyle(s, end === 'upper' ? 'smallUpperEntry' : 'smallLowerEntry'),
          (s.web / 2 + s.clearance + SKIN) / scale,
          (end === 'upper' ? s.smallUpperEntry : s.smallLowerEntry) ?? 50,
        );
        connect(c, pieces[2]);
        connectorDetails.push(describe(c));
      }
    for (const stem of rpStems(s)) tie(pieces[1], [stem.x, stem.attach]);
    for (const p of pieces) {
      for (const path of p.paths)
        for (let i = 1; i < path.length; i++)
          p.centerlineMargin = Math.min(
            p.centerlineMargin,
            routeClearance(path[i - 1], path[i], polygons[p.componentIndex]),
          );
      p.minWood = p.centerlineMargin - p.width / 2 - s.clearance;
      if (geometry) {
        p.polygons = p.paths.flatMap((path) => linePolys(path, p.width));
        p.metalPolygons = p.polygons;
        p.pocketPolygons = p.paths.flatMap((path) => linePolys(path, p.width + 2 * s.clearance));
        frame.push(...p.polygons);
        pockets.push(...p.pocketPolygons);
      }
    }
    const value = { frame, pockets, webDetails: pieces, connectorDetails, leftConnectorDetails };
    if (geometry) webPlanCache = { key: cacheKey, value };
    return value;
  }
  let webLimitCache = null;
  function webControlLimits(s) {
    const cacheKey = [
      s.width,
      s.web,
      s.clearance,
      s.leftBridge,
      s.bridge,
      s.support,
      ...entryKeys.map((k) => s[k]),
      ...entryKeys.map((k) => endStyle(s, k)),
      ...coreNames.flatMap((n) => [s[n + 'WebLength'], s[n + 'WebWidth'], s[n + 'CoreWidth']]),
    ].join('|');
    if (webLimitCache?.key === cacheKey) return webLimitCache.value;
    const out = {},
      initial = webDefaults(s.width, s.web);
    const maxFeasible = (lo, hi, fn) => {
      if (hi <= lo) return lo;
      if (fn(hi)) return hi;
      if (!fn(lo)) return lo;
      for (let n = 0; n < 28; n++) {
        const mid = (lo + hi) / 2;
        if (fn(mid)) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    for (let i = 0; i < 3; i++) {
      const part = coreNames[i],
        lengthKey = part + 'WebLength',
        widthKey = part + 'WebWidth';
      const natural = (pathMeasure(sourceLeftSpine(s)).length * s.width) / (275.007 - 0.373288),
        singleBend = i === 0 && straightLeftRise(s);
      const fits = (length, width) =>
        (!singleBend || length <= natural + 1e-7) &&
        narrowSpines({ ...s, [lengthKey]: length, [widthKey]: width }, false).webDetails[i].minWood >=
          CORE_MIN_WOOD - 1e-7;
      out[lengthKey] = {
        min: 0.5,
        max: maxFeasible(0.5, Math.min(initial[lengthKey] + s.width * 0.3, singleBend ? natural : Infinity), (L) =>
          fits(L, s[widthKey]),
        ),
      };
      out[widthKey] = {
        min: 0.3,
        max: Math.max(
          0.3,
          Math.min(
            s[part + 'CoreWidth'] - 2 * (s.clearance + KEY_SHOULDER),
            2 * (narrowSpines(s, false).webDetails[i].centerlineMargin - s.clearance - CORE_MIN_WOOD),
          ),
        ),
      };
    }
    webLimitCache = { key: cacheKey, value: out };
    return out;
  }
  function rpPlan(input) {
    const s = modelState(input),
      scale = s.width / (275.007 - 0.373288),
      xc = (275.007 + 0.373288) / 2,
      cv = (p) => [(p[0] - xc) * scale, (256.018 - p[1]) * scale];
    const polygons = sourcePolys.map((p) => p.map(cv)),
      narrow = narrowSpines(s),
      frame = narrow.frame.slice(),
      pockets = narrow.pockets.slice();
    const coreDetails = continuousCores(s),
      keyDetails = coreDetails;
    for (const core of coreDetails) {
      frame.push(...core.polygons);
      pockets.push(...core.pocketPolygons);
    }
    return {
      components: polygons.map((p, i) => ({ positive: [p], negative: [], label: coreLabels[i] })),
      frame,
      pockets,
      stems: rpStems(s),
      connectorDetails: narrow.connectorDetails,
      leftConnectorDetails: narrow.leftConnectorDetails,
      keyDetails,
      coreDetails,
      webDetails: narrow.webDetails,
      height: (256.018 - 19.2044) * scale,
      width: s.width,
    };
  }
  function railGeometry(s) {
    const right = s.support === 'right',
      p = s.matchPost ? s.web : s.postWidth,
      stems = rpStems(s);
    return {
      right,
      postWidth: p,
      stems,
      left: -s.baseWidth / 2 + (right ? s.railInset : 8),
      rightEdge: s.baseWidth / 2 - (right ? 8 : s.railInset),
    };
  }
  // Shared planar openings for both the rendered base and fast fit suggestions.
  // Keeping these in the model avoids reconstructing a second slot layout in UI.
  function baseHardwareContext(input) {
    const s = modelState(input),
      r = railGeometry(s),
      t = s.metal,
      p = r.postWidth,
      entryX = r.right ? s.baseWidth / 2 : -s.baseWidth / 2;
    const footRects = [
      S.rect(r.left - s.clearance, -t / 2 - s.clearance, r.rightEdge + s.clearance, t / 2 + s.clearance),
    ];
    const upperPocketRects =
      s.baseJoint === 'end'
        ? [
            S.rect(
              r.right ? r.left - s.clearance : entryX - 1,
              -t / 2 - s.clearance,
              r.right ? entryX + 1 : r.rightEdge + s.clearance,
              t / 2 + s.clearance,
            ),
          ]
        : footRects.slice();
    const stemSlots = r.stems.map((post) => {
      const x = post.x,
        farFace = x + ((r.right ? -1 : 1) * p) / 2;
      if (s.baseJoint === 'end')
        return S.rect(
          r.right ? farFace - s.clearance : entryX - 1,
          -t / 2 - s.clearance,
          r.right ? entryX + 1 : farFace + s.clearance,
          t / 2 + s.clearance,
        );
      if (s.baseJoint === 'slots')
        return S.rect(x - p / 2 - s.clearance, -s.baseDepth / 2 - 1, x + p / 2 + s.clearance, t / 2 + s.clearance);
      return S.rect(x - p / 2 - s.clearance, -t / 2 - s.clearance, x + p / 2 + s.clearance, t / 2 + s.clearance);
    });
    return { outer: baseOutline(s), footRects, upperPocketRects, stemSlots };
  }
  function planarRadiusPerWidth(s) {
    let radius = 5.49 / 140;
    const sourceWidth = 275.007 - 0.373288;
    if (endStyle(s, 'leftEntry') === 'segment' && (s.leftBridge === 'lower' || s.leftBridge === 'both'))
      radius = Math.min(radius, leftSegmentBend.radius / sourceWidth);
    if (endStyle(s, 'smallLowerEntry') === 'segment' && (s.bridge === 'lower' || s.bridge === 'both'))
      radius = Math.min(radius, smallSegmentBend.radius / sourceWidth);
    return radius;
  }
  function controlLimits(input) {
    const s = modelState(input),
      isM = s.logo === 'motrpac',
      back = s.matchFaces ? s.wood : s.backWood,
      upper = s.matchBase ? s.baseWood : s.upperWood;
    const faceMin = (s.metal + s.depthAllowance) / 2 + SKIN,
      baseMin = (s.railHeight + s.depthAllowance) / 2 + SKIN;
    const limit = {
      wood: { min: faceMin, max: Infinity },
      backWood: { min: faceMin, max: Infinity },
      baseWood: { min: baseMin, max: Infinity },
      upperWood: { min: baseMin, max: Infinity },
      railHeight: { min: 0.1, max: Math.max(0.1, 2 * (Math.min(s.baseWood, upper) - SKIN) - s.depthAllowance) },
      metal: { min: 0.1, max: Math.max(0.1, 2 * (Math.min(s.wood, back) - SKIN) - s.depthAllowance) },
      depthAllowance: {
        min: 0,
        max: Math.max(
          0,
          Math.min(
            2 * (Math.min(s.wood, back) - SKIN) - s.metal,
            isM ? Infinity : 2 * (Math.min(s.baseWood, upper) - SKIN) - s.railHeight,
          ),
        ),
      },
      baseDepth: { min: s.metal + 2 * s.clearance + 2 * SKIN, max: Infinity },
      clearance: { min: 0, max: Math.max(0, (s.baseDepth - s.metal - 2 * SKIN) / 2) },
      stem: { min: 0, max: Infinity },
      explode: { min: 0, max: 100 },
      grain: { min: -180, max: 180 },
      textHeight: { min: 0.1, max: Infinity },
      textInset: { min: 0, max: Math.max(0, s.baseDepth - 1) },
    };
    if (isM) {
      limit.width = { min: 1, max: Infinity };
      return limit;
    }
    const entryLimits = entryPositionLimits(s);
    for (const key of entryKeys) {
      const active =
        key === 'leftEntry'
          ? s.leftBridge !== 'upper'
          : key === 'smallUpperEntry'
            ? s.bridge !== 'lower'
            : s.bridge !== 'upper';
      limit[key] = active ? entryLimits[key] : { min: 0, max: 100 };
    }
    const r = railGeometry(s),
      positions = r.stems.map((p) => p.x),
      minX = Math.min(...positions),
      maxX = Math.max(...positions),
      p = r.postWidth;
    const leftInset = r.right ? s.railInset : 8,
      rightInset = r.right ? 8 : s.railInset;
    limit.baseWidth = {
      min: Math.max(
        2 * (leftInset - minX + p / 2),
        2 * (rightInset + maxX + p / 2),
        2 * SKIN + s.metal + 2 * s.clearance,
      ),
      max: Infinity,
    };
    limit.railInset = {
      min: SKIN + s.clearance,
      max: Math.max(SKIN + s.clearance, r.right ? s.baseWidth / 2 + minX - p / 2 : s.baseWidth / 2 - maxX - p / 2),
    };
    const maxPost = Math.max(0.1, 2 * Math.min(minX - r.left, r.rightEdge - maxX));
    limit.postWidth = { min: 0.1, max: maxPost };
    // Limit the web by the narrowest concealed route, including the angled
    // end connector bends. Width and clearance use the same physical margin.
    const planarFactor = planarRadiusPerWidth(s),
      planarRadius = planarFactor * s.width;
    const planarMax = Math.max(0.1, 2 * (planarRadius - SKIN - s.clearance));
    Object.assign(limit, coreControlLimits(s), webControlLimits(s));
    limit.keyWidth = { min: 0.1, max: Infinity };
    limit.web = {
      min: 0.1,
      max: Math.max(
        0.1,
        Math.min(
          planarMax,
          s.matchPost ? maxPost : Infinity,
          Math.min(...coreNames.map((n) => s[n + 'CoreWidth'])) - 2 * (s.clearance + KEY_SHOULDER),
        ),
      ),
    };
    limit.clearance.max = Math.max(
      0,
      Math.min(
        limit.clearance.max,
        planarRadius - SKIN - s.web / 2,
        8 - SKIN,
        s.railInset - SKIN,
        (Math.min(...coreNames.map((n) => s[n + 'CoreWidth'])) - s.web) / 2 - KEY_SHOULDER,
      ),
    );
    let minWidth = (s.web / 2 + s.clearance + SKIN) / planarFactor,
      maxWidth = Infinity;
    for (const pos of positions) {
      const k = pos / s.width;
      if (k > 0) maxWidth = Math.min(maxWidth, (s.baseWidth / 2 - rightInset - p / 2) / k);
      else if (k < 0) maxWidth = Math.min(maxWidth, (s.baseWidth / 2 - leftInset - p / 2) / -k);
    }
    limit.width = { min: Math.max(1, minWidth), max: Math.max(minWidth, maxWidth) };
    limit.metal.max = Math.min(limit.metal.max, s.baseDepth - 2 * s.clearance - 2 * SKIN);
    return limit;
  }
  function bounds(meshes) {
    let min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let pass = 0; pass < 2; pass++) {
      for (const m of meshes) {
        if ((pass === 0 && m.visible === false) || m.material.kind === 'floor') continue;
        const off = m.offset || [0, 0, 0];
        for (let i = 0; i < m.positions.length; i += 3)
          for (let j = 0; j < 3; j++) {
            min[j] = Math.min(min[j], m.positions[i + j] + off[j]);
            max[j] = Math.max(max[j], m.positions[i + j] + off[j]);
          }
      }
      if (Number.isFinite(min[0])) return { min, max };
    }
    return { min: [-80, 0, -40], max: [80, 170, 40] };
  }
  function build(input) {
    const s = modelState(input),
      start = typeof performance === 'undefined' ? Date.now() : performance.now();
    // Older saved studies split the upper slab into front/back halves. The
    // one-sided end slot leaves a single connected top for one post; two posts
    // use rear access slots so the same one-piece upper slab can be fitted.
    if (s.baseJoint === 'split') s.baseJoint = s.support === 'twin' ? 'slots' : 'end';
    if (s.baseJoint === 'end' && s.support === 'twin') s.baseJoint = 'slots';
    let meshes = [],
      notes = [],
      warnings = [],
      edgeClearance = [];
    const fabrication = input?.captureFabrication ? { state: s, logoParts: [] } : null;
    const mass = global.MassProperties,
      massParts = [],
      massNotes = ['Estimated mass assumes uniform material density. Adhesive, finish and fitted shims are excluded.'];
    let massSupport = null,
      massValid = true;
    let hardwareInfo = null;
    const recordEdge = (part, label, full, remaining, plane) => {
      if (global.EdgeClearance) {
        const check = global.EdgeClearance.analyze(full, remaining);
        edgeClearance.push({ part, label, plane, ...check });
      }
    };
    const isM = s.logo === 'motrpac',
      top = s.wood,
      back = s.matchFaces ? s.wood : s.backWood,
      b = s.baseWood,
      upperB = s.matchBase ? s.baseWood : s.upperWood,
      baseH = b + upperB,
      t = s.metal;
    const postW = s.matchPost ? s.web : s.postWidth,
      d = (t + s.depthAllowance) / 2;
    if (d > Math.min(top, back) - 0.6 + EPS) throw new Error('Upright faces are too thin for these recesses.');
    if (Math.min(top, back) - d < 2) warnings.push('Less than 2 mm of wood remains above the upright pockets.');
    let plan;
    if (isM) {
      const m = global.MotrpacConcept.create(s);
      plan = { ...m, frame: m.metalPrimitives, pockets: m.pocketPrimitives || [], stems: [] };
      warnings.push(...(m.warnings || []));
      notes.push(...(m.notes || []));
    } else plan = rpPlan(s);
    if (!isM) {
      for (const core of plan.coreDetails) {
        if (core.retainingShoulder < KEY_SHOULDER - EPS)
          throw new Error(core.label + ' internal frame needs retaining shoulders beyond its narrow entry.');
        if (core.minWood < CORE_MIN_WOOD - 1e-5)
          throw new Error(core.label + ' internal frame is too close to the wood boundary.');
      }
      notes.push(
        'Narrow entries expand through angled shoulders into continuous wide internal runs. The bodies stay wide toward the closed ends, with matching recessed pockets and constant sheet thickness.',
      );
    }
    const matchedInner = isM ? matchedMProfiles(plan) : null;
    const logoY = isM ? 0 : baseH + s.stem,
      e = s.explode / 100,
      woodShift = 38 * e;
    let frame = plan.frame.map((p) => p.map(([x, y]) => [x, y + logoY])),
      pockets = plan.pockets.map((p) => p.map(([x, y]) => [x, y + logoY]));
    const footHeight = s.railHeight,
      footWidth = s.baseWidth - 8 - s.railInset,
      footPocketDepth = (footHeight + s.depthAllowance) / 2;
    const hardwareContext = isM ? null : baseHardwareContext(s);
    const { footRects = [], upperPocketRects = [], stemSlots = [] } = hardwareContext || {};
    if (!isM) {
      if (footPocketDepth > Math.min(b, upperB) - 0.6 + EPS)
        throw new Error('Base slabs are too thin for the rail pockets.');
      const r = railGeometry(s),
        entryX = r.right ? s.baseWidth / 2 : -s.baseWidth / 2;
      frame.push(S.rect(r.left, b - footHeight / 2, r.rightEdge, b + footHeight / 2));
      for (const post of plan.stems) {
        const x = post.x,
          stemTop = logoY + post.attach,
          nearFace = x + ((r.right ? 1 : -1) * postW) / 2;
        if (x - postW / 2 < r.left - EPS || x + postW / 2 > r.rightEdge + EPS)
          throw new Error('The concealed rail must reach under the whole post.');
        frame.push(S.rect(x - postW / 2, b, x + postW / 2, stemTop));
        pockets.push(
          S.rect(x - postW / 2 - s.clearance, b - s.clearance, x + postW / 2 + s.clearance, stemTop + s.clearance),
        );
        if (s.baseJoint === 'end') {
          frame.push(S.rect(entryX, b, nearFace, s.slotFill ? baseH : b + footHeight / 2));
        }
      }
    }
    const metalRegion = S.region(frame),
      mg = S.extrude(metalRegion, -t / 2, t / 2, 'xy');
    if (fabrication)
      Object.assign(fabrication, {
        metalRegion,
        metalPrimitives: frame,
        baseContext: hardwareContext,
        source: plan.source || null,
        dimensions: plan.dimensions || null,
        logoY,
      });
    meshes.push({
      id: 'metal',
      label: 'Continuous metal insert',
      ...mg,
      material: materialMetal(s.metalType),
      offset: [0, 0, 0],
      visible: s.showMetal !== false,
    });
    if (mass)
      massParts.push(
        mass.part(
          'metal',
          'Continuous metal insert',
          s.metalType === 'aluminum' ? 'aluminum' : 'steel',
          mass.extrusion(metalRegion, -t / 2, t / 2, 'xy'),
        ),
      );
    const pieces = [],
      addPart = (id, label, g, material, offset, visible) => {
        meshes.push({ id, label, ...g.wood, material, offset, visible });
        if (g.char.positions.length)
          meshes.push({
            id: id + '-pocket',
            parentId: id,
            label: label + ' · laser-cut recess',
            ...g.char,
            material: charMat(s.pocketTone),
            offset: offset.slice(),
            visible,
          });
      };
    for (let i = 0; i < plan.components.length; i++) {
      const comp = plan.components[i],
        pos = comp.positive.map((p) => p.map(([x, y]) => [x, y + logoY])),
        neg = (comp.negative || []).map((p) => p.map(([x, y]) => [x, y + logoY]));
      const full = S.region(pos, neg),
        innerPos = (matchedInner?.[i] || comp.innerPositive)?.map((p) => p.map(([x, y]) => [x, y + logoY]));
      const pocketed = innerPos
        ? S.region(
            innerPos,
            (comp.innerNegative || []).map((p) => p.map(([x, y]) => [x, y + logoY])),
          )
        : S.region(pos, [...neg, ...pockets]);
      const floor = floorDifference(full, pocketed);
      recordEdge(isM ? 'm-' + i : coreNames[i], comp.label, full, pocketed, 'xy');
      for (const front of [true, false]) {
        const id = (front ? 'front-' : 'back-') + i,
          offset = [0, 0, front ? woodShift : -woodShift],
          visible = s.view === 'metal' ? false : front ? s.showFront && s.view !== 'pockets' : s.showBack;
        const g = recessed(
          full,
          pocketed,
          floor,
          front ? 0 : -back,
          front ? top : 0,
          d,
          front,
          'xy',
          full,
          !front && e === 0 && s.view === 'assembled' && s.showFront && s.showBack,
        );
        const woodType = resolveWood(s, id),
          mat = woodMat(woodType, s.grain);
        mat.color = mat.color.map((v) => v * (front ? 1 : 0.97));
        if (mass)
          massParts.push(
            mass.part(
              id,
              partLabels[isM ? 'motrpac' : 'rp'][i] + (front ? ' · front' : ' · back'),
              woodType,
              mass.recessed(full, pocketed, front ? 0 : -back, front ? top : 0, d, front, 'xy'),
            ),
          );
        addPart(id, comp.label + (front ? ' · front' : ' · back'), g, mat, offset, visible);
        pieces.push({
          id,
          component: comp.label,
          side: front ? 'Front' : 'Back',
          wood: colors[woodType].label,
          woodType,
          thickness: front ? top : back,
          pocketDepth: d,
        });
        if (fabrication)
          fabrication.logoParts.push({
            id,
            label: comp.label,
            front,
            woodType,
            thickness: front ? top : back,
            pocketDepth: d,
            full,
            remaining: pocketed,
            floorArea: floor.area,
            fullInput: { positive: pos, negative: neg },
            remainingInput: {
              positive: innerPos || pos,
              negative: innerPos
                ? (comp.innerNegative || []).map((p) => p.map(([x, y]) => [x, y + logoY]))
                : [...neg, ...pockets],
            },
          });
      }
    }
    let baseArea = 0,
      upperOffset = [0, 5 * e, 55 * e],
      lowerOffset = [0, -26 * e, 0],
      baseParts = 0;
    if (!isM) {
      const outer = hardwareContext.outer,
        outerReg = S.region([outer]);
      baseArea = outerReg.area;
      if (mass)
        massSupport = {
          outline: outer.map((p) => p.slice()),
          y: 0,
          center: mass.boundingCenter(outer),
          assumption: 'The complete lower base rests on a flat surface; no added feet or rocking are modeled.',
        };
      const baseMaterial = (id) => {
        const mat = {
          ...woodMat(resolveWood(s, id), 0),
          grainAxis: [Math.cos((s.grain * Math.PI) / 180), 0, Math.sin((s.grain * Math.PI) / 180)],
        };
        if (id === 'base-bottom') mat.color = mat.color.map((v) => v * 0.94);
        return mat;
      };
      const baseMat = baseMaterial('base-top'),
        lowerMat = baseMaterial('base-bottom');
      const hardware = global.BaseHardware?.build(s, {
        outer,
        footRects,
        upperPocketRects,
        stemSlots,
        upperOffset,
        lowerOffset,
        baseMaterial: baseMat,
        charMaterial: charMat(s.pocketTone),
      });
      if (hardware) {
        for (const mesh of hardware.meshes)
          if (mesh.material.kind === 'wood' && (mesh.id === 'base-top' || mesh.id === 'base-bottom'))
            mesh.material = mesh.id === 'base-top' ? baseMat : lowerMat;
        meshes.push(...hardware.meshes);
        warnings.push(...hardware.warnings);
        notes.push(...hardware.notes);
        hardwareInfo = hardware.info;
        if (mass) {
          for (const p of hardware.massParts || [])
            massParts.push({
              ...p,
              materialKey: p.id === 'base-top' || p.id === 'base-bottom' ? resolveWood(s, p.id) : p.materialKey,
            });
          massNotes.push('Screws and brass inserts use nominal geometric volumes; threads are approximated.');
          if (s.insertOuterDiameter > s.insertBoreDiameter)
            massNotes.push(
              'Thread engagement is represented by nominal pre-drilled wood plus insert mass; displaced or removed wood at individual threads is not resolved.',
            );
          if (hardware.info.massGeometryValid === false) {
            massValid = false;
            massNotes.push(
              'A countersink, blind bore or screw extends beyond its available depth. Resolve the hardware-depth warnings before relying on this estimate.',
            );
          }
          if (hardware.info.clearanceStatus === 'intersection') {
            massValid = false;
            massNotes.push(
              'Fasteners intersect another opening or the base outline. Resolve those geometry warnings before relying on this estimate.',
            );
          }
        }
        recordEdge('base-top', 'Upper base', hardware.outerRegion, hardware.upperRemaining, 'xz');
        recordEdge('base-bottom', 'Lower base', hardware.outerRegion, hardware.lowerRemaining, 'xz');
        baseParts += 2;
      } else {
        const upperFull = S.region([outer], stemSlots),
          upperRemaining = S.region([outer], [...stemSlots, ...upperPocketRects]);
        recordEdge('base-top', 'Upper base', outerReg, upperRemaining, 'xz');
        const upperFloor = floorDifference(upperFull, upperRemaining),
          upper = recessed(
            upperFull,
            upperRemaining,
            upperFloor,
            b,
            baseH,
            footPocketDepth,
            true,
            'xz',
            outerReg,
            e === 0 && s.view === 'assembled',
          );
        if (mass)
          massParts.push(
            mass.part(
              'base-top',
              'Upper base',
              resolveWood(s, 'base-top'),
              mass.recessed(upperFull, upperRemaining, b, baseH, footPocketDepth, true, 'xz'),
            ),
          );
        addPart(
          'base-top',
          'Base · one-piece upper slab',
          upper,
          baseMat,
          upperOffset,
          s.showBase && s.view !== 'metal' && s.view !== 'pockets',
        );
        baseParts++;
        const lowerRemaining = S.region([outer], footRects),
          lowerFloor = floorDifference(outerReg, lowerRemaining),
          lower = recessed(outerReg, lowerRemaining, lowerFloor, 0, b, footPocketDepth, false, 'xz', outerReg);
        if (mass)
          massParts.push(
            mass.part(
              'base-bottom',
              'Lower base',
              resolveWood(s, 'base-bottom'),
              mass.recessed(outerReg, lowerRemaining, 0, b, footPocketDepth, false, 'xz'),
            ),
          );
        recordEdge('base-bottom', 'Lower base', outerReg, lowerRemaining, 'xz');
        addPart('base-bottom', 'Base · lower slab', lower, lowerMat, lowerOffset, s.showBase && s.view !== 'metal');
        baseParts++;
      }
      for (const [id, label, side, thickness] of [
        ['base-top', 'Upper base', 'Upper', upperB],
        ['base-bottom', 'Lower base', 'Lower', b],
      ]) {
        const woodType = resolveWood(s, id);
        pieces.push({
          id,
          component: label,
          side,
          wood: colors[woodType].label,
          woodType,
          thickness,
          pocketDepth: footPocketDepth,
        });
      }
      if (s.support !== 'twin')
        warnings.push('Single-post concept: validate stiffness and balance with a physical prototype.');
      notes.push(
        s.baseJoint === 'end'
          ? 'One connected upper slab has an end-entry slot. The steel lies on the base depth midline, with its flush strip only between the post and the nearby short edge; wood covers the rail beyond the post.'
          : 'One connected upper slab has rear access slots for the posts. The steel remains on the base depth midline, with its rail concealed between the slabs; the rear access channels are open slots, not metal strips.',
      );
    }
    if (mass && isM) {
      massSupport = {
        outline: [],
        y: 0,
        kind: 'not-applicable',
        assumption: 'MoTrPAC is intended to lie flat or hang on a wall; no upright freestanding footprint is assumed.',
      };
    }
    const highest = plan.components
      .flatMap((c) => c.positive.flat().map((p) => [p[0], p[1] + logoY]))
      .concat(frame.flat())
      .reduce((a, p) => (p[1] > a[1] ? p : a), [0, isM ? 0 : baseH]);
    const massGeometry = mass
      ? {
          parts: massParts,
          support: massSupport,
          analysisMode: isM ? 'mass-only' : 'freestanding',
          valid: massValid,
          notes: massNotes,
          topPoint: [highest[0], highest[1], 0],
          assembledHeightMm: highest[1] - (massSupport?.y || 0),
        }
      : null;
    const bound = bounds(meshes),
      duration = (typeof performance === 'undefined' ? Date.now() : performance.now()) - start;
    return {
      meshes,
      bounds: bound,
      pieces,
      massGeometry,
      fabrication,
      connectorDetails: plan.connectorDetails || [],
      leftConnectorDetails: plan.leftConnectorDetails || [],
      keyDetails: plan.keyDetails || [],
      coreDetails: plan.coreDetails || [],
      webDetails: plan.webDetails || [],
      edgeClearance,
      info: {
        baseHardware: hardwareInfo,
        hardwarePieces: hardwareInfo ? hardwareInfo.screws + hardwareInfo.threadedInserts : 0,
        logo: s.logo,
        width: s.width,
        logoHeight: plan.height,
        assembledHeight: plan.height + logoY,
        assembledDepth: isM ? top + back : s.baseDepth,
        woodPieces: plan.components.length * 2 + baseParts,
        metalPieces: 1,
        uprightPocket: d,
        remainingFace: Math.min(top, back) - d,
        basePocket: isM ? 0 : footPocketDepth,
        baseRemaining: isM ? 0 : Math.min(b, upperB) - footPocketDepth,
        footHeight,
        footWidth,
        minMainBlankWidth: isM ? null : (107.422748038657 * s.width) / 140,
        minConnectorSideWood: isM ? null : selectedEntrySideWood(s),
        keyWidth: isM ? null : s.keyWidth,
        keyShoulder: isM ? null : Math.min(...plan.keyDetails.map((k) => k.retainingShoulder)),
        minKeySideWood: isM ? null : Math.min(...plan.keyDetails.map((k) => k.minWood)),
        minEdgeWood: edgeClearance.some((r) => Number.isFinite(r.minimum))
          ? Math.min(...edgeClearance.map((r) => r.minimum).filter(Number.isFinite))
          : null,
        metalArea: metalRegion.area,
        baseArea,
        triangleCount: meshes.reduce((a, m) => a + m.positions.length / 9, 0),
        buildMs: duration,
        source: isM ? plan.sourceLabel || 'Source geometry' : 'Exact outline from uploaded SVG',
      },
      notes,
      warnings: [...new Set(warnings)],
      engraving: isM
        ? null
        : {
            y: baseH + 0.035,
            offset: upperOffset,
            visible: s.wordmark && s.showBase && s.view !== 'metal' && s.view !== 'pockets',
          },
    };
  }
  Object.assign(
    defaults,
    coreDefaults(defaults.width),
    webDefaults(defaults.width, defaults.web),
    global.BaseHardware?.defaults || {},
  );
  global.LogoModel = {
    defaults,
    presets,
    coreDefaults,
    webDefaults,
    woods: colors,
    woodParts,
    sanitizePartWoods,
    resolveWood,
    build,
    bounds,
    rpPlan,
    sourcePolys,
    baseOutline,
    baseHardwareContext,
    controlLimits,
  };
})(typeof window === 'undefined' ? globalThis : window);
