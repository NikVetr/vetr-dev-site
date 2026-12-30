/* Optional cut-to-fit pads for the removable RP base rail.
 * This is a stock/clearance planning aid, not a prediction of machining error.
 * All dimensions are mm; inches are converted exactly before this API is used.
 * The logo faces are bonded and are deliberately outside this shim plan.
 */
(function (global) {
  'use strict';
  const defaults = { shimThicknessMm: 0.05, shimPadLengthMm: 10, shimEnabled: true };
  const stockPresets = [
    ...[0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 1].map((thicknessMm) => ({
      id: 'mm-' + thicknessMm,
      label: thicknessMm.toFixed(2) + ' mm',
      thicknessMm,
      unit: 'mm',
    })),
    ...[0.001, 0.002, 0.003, 0.005, 0.01, 0.02].map((inches) => ({
      id: 'in-' + inches,
      label: inches.toFixed(3) + ' in',
      thicknessMm: inches * 25.4,
      unit: 'in',
    })),
  ];
  const source = 'https://www.precisionbrand.com/product-category/stainless-steel-shim/';
  const sourceTitle = 'Precision Brand — stainless steel shim stock thicknesses';
  const basis =
    'Optional, balanced pad stacks at two covered-rail stations. Quantities use nominal design gaps; measure the dry-fit parts before cutting or installing shims. A snug, centered joint can need no shims.';
  const finite = (n) => typeof n === 'number' && Number.isFinite(n);
  const extent = (loop) => ({
    minX: Math.min(...loop.map((p) => p[0])),
    maxX: Math.max(...loop.map((p) => p[0])),
    minZ: Math.min(...loop.map((p) => p[1])),
    maxZ: Math.max(...loop.map((p) => p[1])),
  });
  function subtractInterval(intervals, lo, hi) {
    const out = [];
    for (const [a, b] of intervals) {
      if (hi <= a || lo >= b) {
        out.push([a, b]);
        continue;
      }
      if (lo > a) out.push([a, Math.min(b, lo)]);
      if (hi < b) out.push([Math.max(a, hi), b]);
    }
    return out.filter(([a, b]) => b - a > 1e-8);
  }
  // Every modeled base outline is convex. Intersecting the x-spans at both z
  // limits keeps the complete rectangular pads inside curved/chamfered bases.
  function spanAtZ(loop, z) {
    const xs = [];
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i],
        b = loop[(i + 1) % loop.length];
      if (Math.abs(a[1] - b[1]) < 1e-10) {
        if (Math.abs(z - a[1]) < 1e-8) xs.push(a[0], b[0]);
        continue;
      }
      const u = (z - a[1]) / (b[1] - a[1]);
      if (u >= -1e-9 && u <= 1 + 1e-9) xs.push(a[0] + u * (b[0] - a[0]));
    }
    return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
  }
  function stackFor(gap, thickness) {
    // The tiny relative tolerance only removes binary roundoff (e.g. .15/.05).
    const eps = Number.EPSILON * 16 * Math.max(gap, thickness),
      count = Math.floor((gap + eps) / thickness),
      filled = Math.min(gap, count * thickness);
    return { gapMm: gap, layers: count, filledMm: filled, residualMm: Math.max(0, gap - filled) };
  }
  function plan(input = {}, settings = {}) {
    const model = global.LogoModel,
      s = { ...(model?.defaults || {}), ...input };
    const thickness = Number(settings.shimThicknessMm ?? defaults.shimThicknessMm),
      requestedLength = Number(settings.shimPadLengthMm ?? defaults.shimPadLengthMm);
    const result = {
      supported: s.logo === 'rp',
      valid: false,
      nominal: true,
      basis,
      stockThicknessMm: thickness,
      stationCount: 0,
      stations: [],
      groups: [],
      stacks: [],
      totalPieces: 0,
      totalAreaMm2: 0,
      totalVolumeMm3: 0,
      notes: [],
      status: 'unavailable',
    };
    if (s.logo !== 'rp') {
      result.status = 'not-applicable';
      result.notes.push('No removable base rail is modeled for this logo. No logo-face shims are planned.');
      return result;
    }
    if (settings.shimEnabled === false) {
      result.valid = true;
      result.status = 'disabled';
      result.notes.push(
        'No shims planned. Confirm that the actual dry fit is snug and centered, with the wood seam closed and the exposed rail flush.',
      );
      return result;
    }
    if (!finite(thickness) || thickness < 0.001 || thickness > 5) {
      result.status = 'invalid-stock';
      result.notes.push('Enter a shim-stock thickness from 0.001 to 5 mm.');
      return result;
    }
    if (!model?.baseHardwareContext) {
      result.notes.push('The base rail geometry is unavailable.');
      return result;
    }
    if (
      ![s.clearance, s.depthAllowance, s.metal, s.railHeight, s.baseWood].every(finite) ||
      s.clearance < 0 ||
      s.depthAllowance < 0 ||
      s.metal <= 0 ||
      s.railHeight <= 0 ||
      s.baseWood <= 0
    ) {
      result.status = 'invalid-geometry';
      result.notes.push('The rail dimensions and fit allowances must be finite and nonnegative.');
      return result;
    }
    // Match the base builder's migration of earlier split-top configurations.
    if (s.baseJoint === 'split') s.baseJoint = s.support === 'twin' ? 'slots' : 'end';
    if (s.baseJoint === 'end' && s.support === 'twin') s.baseJoint = 'slots';
    result.baseJoint = s.baseJoint;
    let ctx;
    try {
      ctx = model.baseHardwareContext(s);
    } catch (error) {
      result.status = 'invalid-geometry';
      result.notes.push('Base geometry: ' + error.message);
      return result;
    }
    if (!ctx?.footRects?.[0] || !ctx.outer?.length) {
      result.status = 'invalid-geometry';
      result.notes.push('No rail pocket is available.');
      return result;
    }
    const rail = extent(ctx.footRects[0]),
      railMin = rail.minX + s.clearance,
      railMax = rail.maxX - s.clearance,
      pocketHalf = s.metal / 2 + s.clearance;
    const upper = s.matchBase ? s.baseWood : s.upperWood,
      pocketDepth = (s.railHeight + s.depthAllowance) / 2;
    if (!finite(upper) || pocketDepth > s.baseWood || pocketDepth > upper) {
      result.status = 'invalid-geometry';
      result.notes.push('The rail pocket does not fit inside both base slabs.');
      return result;
    }
    result.sideGapMm = s.clearance;
    result.verticalGapEachMm = s.depthAllowance / 2;
    result.nominalGaps = {
      front: s.clearance,
      back: s.clearance,
      top: s.depthAllowance / 2,
      bottom: s.depthAllowance / 2,
    };
    result.rail = {
      xMinMm: railMin,
      xMaxMm: railMax,
      centerYMm: s.baseWood,
      heightMm: s.railHeight,
      thicknessMm: s.metal,
    };
    const endMargin = 2,
      spans = [spanAtZ(ctx.outer, -pocketHalf), spanAtZ(ctx.outer, pocketHalf)];
    let allowed = spans.every(Boolean)
      ? [
          [
            Math.max(railMin, ...spans.map((p) => p[0])) + endMargin,
            Math.min(railMax, ...spans.map((p) => p[1])) - endMargin,
          ],
        ]
      : [];
    allowed = allowed.filter(([a, b]) => b > a);
    // Exclude the entire post/access-slot footprint, including the exposed end
    // strip; shims belong in the covered rail pocket, away from entry openings.
    for (const loop of ctx.stemSlots || []) {
      const box = extent(loop);
      allowed = subtractInterval(allowed, box.minX - endMargin, box.maxX + endMargin);
    }
    // Normally the model keeps fasteners well clear of the pocket. If a manually
    // edited layout intrudes, do not propose a pad at a bore or insert location.
    if (s.baseScrews !== false && global.BaseHardware?.layout) {
      try {
        const radius =
          Math.max(s.insertOuterDiameter || 0, s.insertBoreDiameter || 0, s.screwHeadDiameter || 0) / 2 + 0.5;
        for (const [x, z] of global.BaseHardware.layout(s).centers) {
          const dz = Math.max(0, Math.abs(z) - pocketHalf);
          if (dz < radius) {
            const dx = Math.sqrt(radius * radius - dz * dz);
            allowed = subtractInterval(allowed, x - dx, x + dx);
          }
        }
      } catch (error) {
        result.notes.push('Check the fastener layout before using these pad positions.');
      }
    }
    result.availableIntervalsMm = allowed.map((p) => p.slice());
    const maxSpan = Math.max(0, ...allowed.map(([a, b]) => b - a));
    const desired = finite(requestedLength) && requestedLength >= 2 ? requestedLength : defaults.shimPadLengthMm;
    let length = Math.min(desired, maxSpan);
    if (length < 2 - 1e-7) {
      result.status = 'no-covered-rail';
      result.notes.push(
        'There is too little covered rail for practical pad stations. Review the pocket or fit this joint directly.',
      );
      return result;
    }
    const stationsFor = (L) => {
      const intervals = allowed.filter(([a, b]) => b - a >= L - 1e-7);
      if (!intervals.length) return [];
      const first = intervals[0][0] + L / 2,
        last = intervals[intervals.length - 1][1] - L / 2;
      const longest = intervals.reduce((best, v) => (v[1] - v[0] > best[1] - best[0] ? v : best));
      return last - first >= L + 2 - 1e-7 ? [first, last] : [(longest[0] + longest[1]) / 2];
    };
    let xs = stationsFor(length);
    // Use shorter, still practical pads if that makes a second station possible.
    if (xs.length < 2 && maxSpan >= 6) {
      const shorter = Math.min(length, (maxSpan - 2) / 2);
      const alternative = stationsFor(shorter);
      if (shorter >= 2 && alternative.length === 2) {
        length = shorter;
        xs = alternative;
      }
    }
    result.stationCount = xs.length;
    result.padLengthMm = length;
    result.stations = xs.map((x, i) => ({
      id: String(i + 1),
      label: 'Station ' + (i + 1),
      xMm: x,
      lengthMm: length,
      rangeMm: [x - length / 2, x + length / 2],
    }));
    const sideWidth = s.railHeight,
      capWidth = s.metal;
    const descriptions = [
      ['front', 'Front side', s.clearance, sideWidth, 'xy', 1],
      ['back', 'Back side', s.clearance, sideWidth, 'xy', -1],
      ['top', 'Above rail', s.depthAllowance / 2, capWidth, 'xz', 1],
      ['bottom', 'Below rail', s.depthAllowance / 2, capWidth, 'xz', -1],
    ];
    for (const [id, label, gap, breadth, plane, sign] of descriptions) {
      const stack = stackFor(gap, thickness),
        group = {
          id,
          label,
          ...stack,
          layersPerStation: stack.layers,
          quantity: stack.layers * xs.length,
          cutLengthMm: length,
          cutWidthMm: breadth,
          plane,
          sign,
        };
      result.groups.push(group);
      result.totalPieces += group.quantity;
      result.totalAreaMm2 += group.quantity * length * breadth;
      if (stack.layers)
        for (const station of result.stations)
          result.stacks.push({
            ...group,
            id: id + '-' + station.id,
            location: id,
            stationId: station.id,
            xMm: station.xMm,
            label: label + ' · ' + station.label,
          });
    }
    result.totalVolumeMm3 = result.totalAreaMm2 * thickness;
    result.maxLayersPerStack = Math.max(...result.groups.map((g) => g.layers));
    result.hasResidual = result.groups.some((g) => g.residualMm > 1e-7);
    result.valid = true;
    result.status =
      result.totalPieces === 0
        ? result.groups.some((g) => g.gapMm > 1e-8)
          ? 'stock-too-thick'
          : 'no-shims'
        : 'planned';
    result.notes.push(
      'Stock thickness and pad dimensions are actual size; exploded spacing is enlarged only to reveal the stacks.',
    );
    result.notes.push(
      'No shim quantity is assigned to the glued logo faces. Use an adhesive and bond-line allowance suitable for the actual wood-to-metal joint.',
    );
    if (result.hasResidual)
      result.notes.push(
        'The selected stock leaves clearance. Use thinner or mixed stock after measuring; do not round the layer count up and force the seam closed.',
      );
    if (result.maxLayersPerStack > 4)
      result.notes.push(
        'Several thin layers are predicted at a location. Fewer layers of suitable thicker or mixed stock will be easier to fit and retain.',
      );
    if (xs.length < 2)
      result.notes.push('Only one covered-rail station fits. This layout needs a manual joint-fit review.');
    if (length < desired - 1e-7) result.notes.push('Pad length was shortened to fit the available covered rail.');
    if (s.baseScrews === false)
      result.notes.push('Base fasteners are off. Shims take up clearance; they do not provide a fastening method.');
    return result;
  }
  function meshes(input, settings = {}, providedPlan) {
    const p = providedPlan || plan(input, settings),
      S = global.Solid2D,
      s = { ...(global.LogoModel?.defaults || {}), ...input };
    if (
      !p.valid ||
      !p.totalPieces ||
      !S ||
      settings.showShims === false ||
      s.showBase === false ||
      ['metal', 'pockets'].includes(s.view)
    )
      return [];
    const out = [],
      explode = s.view === 'exploded' ? Math.max(0, Math.min(1, (Number(s.explode) || 0) / 100)) : 0;
    const bottom = s.baseWood,
      rail = s.railHeight,
      metal = s.metal,
      stock = p.stockThicknessMm;
    for (const stack of p.stacks) {
      // Very thin custom stock can imply hundreds of layers. Keep such a stack as
      // one accurately sized block, labeled with its full layer count.
      const separate = stack.layers <= 12,
        shown = separate ? stack.layers : 1;
      for (let i = 0; i < shown; i++) {
        const layerThickness = separate ? stock : stack.filledMm,
          start = separate ? i * stock : 0;
        const x0 = stack.xMm - stack.cutLengthMm / 2,
          x1 = stack.xMm + stack.cutLengthMm / 2,
          half = stack.cutWidthMm / 2;
        let geo, normal;
        if (stack.plane === 'xy') {
          const a = stack.sign * (metal / 2 + start),
            b = stack.sign * (metal / 2 + start + layerThickness);
          geo = S.extrude(
            S.region([S.rect(x0, bottom - half, x1, bottom + half)]),
            Math.min(a, b),
            Math.max(a, b),
            'xy',
          );
          normal = [0, 0, stack.sign];
        } else {
          const a = bottom + stack.sign * (rail / 2 + start),
            b = bottom + stack.sign * (rail / 2 + start + layerThickness);
          geo = S.extrude(S.region([S.rect(x0, -half, x1, half)]), Math.min(a, b), Math.max(a, b), 'xz');
          normal = [0, stack.sign, 0];
        }
        const spread = shown > 1 ? ((stack.location === 'bottom' ? 3 : 6) * i) / (shown - 1) : 0;
        const sideDrop = Math.max(0, rail / 2 - 4);
        // At full separation, full-height side pads finish below the shifted upper
        // slab even when its depth is increased. Very tall rails also move the pads
        // beyond the lower slab's depth, since they cannot fit in the vertical gap.
        const sideLift = rail / 2 + sideDrop > 24 ? Math.max(14, s.baseDepth / 2 - metal / 2 + 4) : 14;
        const lift =
          stack.location === 'bottom' ? Math.max(2, (26 - rail / 2) / 2) : stack.plane === 'xy' ? sideLift : 12;
        const distance = explode * (lift + spread),
          offset = normal.map((v) => v * distance);
        if (stack.plane === 'xy') offset[1] = -sideDrop * explode;
        out.push({
          id: 'shim-' + stack.id + '-' + (i + 1),
          label:
            stack.label + ' · ' + (separate ? 'layer ' + (i + 1) + ' of ' + stack.layers : stack.layers + ' layers'),
          ...geo,
          offset,
          visible: true,
          shim: true,
          shimLocation: stack.location,
          shimStation: stack.stationId,
          shimLayers: separate ? 1 : stack.layers,
          layoutGroup: 'shim-' + stack.id,
          layoutFace: stack.plane === 'xy' ? 'back' : 'base-bottom',
          material: { kind: 'metal', color: [0.16, 0.55, 0.66], roughness: 0.6 },
        });
      }
    }
    return out;
  }
  function attach(scene, state, settings = {}) {
    const p = plan(state, settings),
      parts = meshes(state, settings, p);
    scene.meshes = scene.meshes.filter((m) => !m.shim).concat(parts);
    scene.info = scene.info || {};
    scene.info.shims = p;
    if (global.LogoModel?.bounds) scene.bounds = global.LogoModel.bounds(scene.meshes);
    scene.info.triangleCount = scene.meshes.reduce((n, m) => n + m.positions.length / 9, 0);
    return p;
  }
  global.BaseShims = { defaults, stockPresets, basis, source, sourceTitle, plan, meshes, attach, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.BaseShims;
})(typeof window === 'undefined' ? globalThis : window);

/* FabricationGeometry — source planar contours, in mm and SVG y-down.
 * This uses LogoModel's source-region capture, never the rendered 3D hulls.
 * Every loop is implicitly closed; SVG paths terminate in Z. */
(function (global) {
  'use strict';
  const EPS = 1e-6;
  const copy = (v) =>
    Array.isArray(v)
      ? v.map(copy)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]))
        : v;
  const area = (loop) =>
    loop.reduce((sum, p, i) => {
      const q = loop[(i + 1) % loop.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2;
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const bounds = (loops) => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const loop of loops)
      for (const [x, y] of loop) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    return { minX, minY, maxX, maxY, widthMm: maxX - minX, heightMm: maxY - minY };
  };
  function cleanLoop(loop, eps = EPS) {
    const out = [];
    for (const p of loop) {
      if (!p || !p.every(Number.isFinite)) throw new Error('Non-finite fabrication coordinate.');
      if (!out.length || length(out.at(-1), p) > eps) out.push(p.slice());
    }
    if (out.length > 1 && length(out[0], out.at(-1)) <= eps) out.pop();
    let changed = true;
    while (changed && out.length > 3) {
      changed = false;
      for (let i = 0; i < out.length; i++) {
        const a = out[(i + out.length - 1) % out.length],
          p = out[i],
          b = out[(i + 1) % out.length],
          ab = [b[0] - a[0], b[1] - a[1]],
          ap = [p[0] - a[0], p[1] - a[1]],
          len = Math.hypot(...ab);
        if (
          len > eps &&
          Math.abs(cross(ab, ap)) / len <= eps &&
          ap[0] * ab[0] + ap[1] * ab[1] >= -eps &&
          ap[0] * ab[0] + ap[1] * ab[1] <= len * len + eps
        ) {
          out.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    if (out.length < 3 || Math.abs(area(out)) <= eps * eps) throw new Error('Degenerate fabrication boundary.');
    return out;
  }
  function registry(eps = EPS) {
    const buckets = new Map(),
      points = [];
    return {
      points,
      id(p) {
        const ix = Math.floor(p[0] / eps),
          iy = Math.floor(p[1] / eps);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (const i of buckets.get(ix + dx + ',' + (iy + dy)) || []) if (length(points[i], p) <= eps) return i;
        const id = points.length,
          key = ix + ',' + iy;
        points.push(p.slice());
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(id);
        return id;
      },
    };
  }
  function contoursFromEdges(edges, eps = EPS) {
    if (!edges?.length) return [];
    const reg = registry(eps),
      segments = [],
      seen = new Set(),
      outgoing = new Map();
    for (const [a, b] of edges) {
      const from = reg.id(a),
        to = reg.id(b);
      if (from === to) continue;
      const key = from < to ? from + ',' + to : to + ',' + from;
      if (seen.has(key)) continue;
      seen.add(key);
      const id = segments.length;
      segments.push({ from, to });
      if (!outgoing.has(from)) outgoing.set(from, []);
      outgoing.get(from).push(id);
    }
    const used = new Set(),
      loops = [];
    for (let start = 0; start < segments.length; start++) {
      if (used.has(start)) continue;
      const first = segments[start].from,
        loop = [];
      let id = start,
        guard = 0;
      while (guard++ <= segments.length) {
        if (used.has(id)) throw new Error('A fabrication contour reused an edge before closing.');
        used.add(id);
        const edge = segments[id];
        loop.push(reg.points[edge.from]);
        if (edge.to === first) break;
        const next = (outgoing.get(edge.to) || []).filter((i) => !used.has(i));
        if (!next.length) throw new Error('An original planar boundary is open; export stopped.');
        if (next.length === 1) id = next[0];
        else {
          // Follow the outgoing edge which keeps this face's material on the left.
          const p = reg.points[edge.from],
            q = reg.points[edge.to],
            back = Math.atan2(p[1] - q[1], p[0] - q[0]);
          const turn = (i) => {
            const r = reg.points[segments[i].to];
            return (back - Math.atan2(r[1] - q[1], r[0] - q[0]) + 2 * Math.PI) % (2 * Math.PI);
          };
          id = next.sort((a, b) => turn(a) - turn(b))[0];
        }
      }
      if (guard > segments.length + 1) throw new Error('An original planar boundary failed to close.');
      loops.push(cleanLoop(loop, eps));
    }
    return loops;
  }
  function insideEdges(edges, x, y) {
    let inside = false;
    for (const [a, b] of edges)
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    return inside;
  }
  function sourceBoundary(positive, negative = []) {
    const all = [...positive, ...negative],
      box = bounds(all),
      tol = Math.max(1e-10, Math.max(box.widthMm, box.heightMm) * 1e-12),
      delta = tol * 8;
    const insideLoop = (loop, x, y) => {
      let inside = false;
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i],
          b = loop[j];
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      return inside;
    };
    const contains = (x, y) => positive.some((p) => insideLoop(p, x, y)) && !negative.some((p) => insideLoop(p, x, y));
    const segments = [];
    for (const loop of all)
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          b = loop[(i + 1) % loop.length],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          len = Math.hypot(dx, dy);
        if (len > tol)
          segments.push({
            a,
            b,
            dx,
            dy,
            len,
            minX: Math.min(a[0], b[0]),
            maxX: Math.max(a[0], b[0]),
            minY: Math.min(a[1], b[1]),
            maxY: Math.max(a[1], b[1]),
            cuts: [0, 1],
          });
      }
    const add = (s, t) => {
      if (t >= -tol / s.len && t <= 1 + tol / s.len) s.cuts.push(Math.max(0, Math.min(1, t)));
    };
    for (let i = 0; i < segments.length; i++)
      for (let j = i + 1; j < segments.length; j++) {
        const a = segments[i],
          b = segments[j];
        if (a.maxX + tol < b.minX || b.maxX + tol < a.minX || a.maxY + tol < b.minY || b.maxY + tol < a.minY) continue;
        const qx = b.a[0] - a.a[0],
          qy = b.a[1] - a.a[1],
          den = a.dx * b.dy - a.dy * b.dx;
        if (Math.abs(den) > 1e-13 * a.len * b.len) {
          const t = (qx * b.dy - qy * b.dx) / den,
            u = (qx * a.dy - qy * a.dx) / den;
          if (t >= -tol / a.len && t <= 1 + tol / a.len && u >= -tol / b.len && u <= 1 + tol / b.len) {
            add(a, t);
            add(b, u);
          }
        } else if (Math.abs(qx * a.dy - qy * a.dx) <= tol * a.len) {
          add(a, (qx * a.dx + qy * a.dy) / (a.len * a.len));
          add(a, ((b.b[0] - a.a[0]) * a.dx + (b.b[1] - a.a[1]) * a.dy) / (a.len * a.len));
          add(b, (-qx * b.dx - qy * b.dy) / (b.len * b.len));
          add(b, ((a.b[0] - b.a[0]) * b.dx + (a.b[1] - b.a[1]) * b.dy) / (b.len * b.len));
        }
      }
    const edges = [],
      reg = registry(EPS),
      seen = new Set();
    for (const s of segments) {
      s.cuts.sort((a, b) => a - b);
      const cuts = s.cuts.filter((t, i) => !i || (t - s.cuts[i - 1]) * s.len > tol),
        nx = -s.dy / s.len,
        ny = s.dx / s.len;
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i],
          b = cuts[i + 1];
        if ((b - a) * s.len <= EPS) continue;
        const mid = (a + b) / 2,
          x = s.a[0] + mid * s.dx,
          y = s.a[1] + mid * s.dy,
          left = contains(x + nx * delta, y + ny * delta),
          right = contains(x - nx * delta, y - ny * delta);
        if (left === right) continue;
        let p = [s.a[0] + a * s.dx, s.a[1] + a * s.dy],
          q = [s.a[0] + b * s.dx, s.a[1] + b * s.dy];
        if (!left) [p, q] = [q, p];
        const ip = reg.id(p),
          iq = reg.id(q),
          key = ip < iq ? ip + ',' + iq : iq + ',' + ip;
        if (ip === iq || seen.has(key)) continue;
        seen.add(key);
        edges.push([p, q]);
      }
    }
    return edges;
  }
  function stableRegion(region, source) {
    if (!source) return region;
    try {
      const loops = contoursFromEdges(region.edges),
        a = loops.reduce((n, p) => n + area(p), 0);
      if (Math.abs(a - region.area) <= Math.max(0.002, region.area * 2e-7)) return region;
    } catch (error) {
      /* Reclassify the original planar inputs below. */
    }
    const edges = sourceBoundary(source.positive, source.negative),
      loops = contoursFromEdges(edges),
      a = loops.reduce((n, p) => n + area(p), 0);
    if (Math.abs(a - region.area) > Math.max(0.002, region.area * 2e-7))
      throw new Error('Source boundary repair does not match original region area.');
    return { ...region, edges };
  }
  /* Boundary of A minus its remaining material B. The original CSG has already
   * resolved intersections. Split shared collinear edges at every endpoint and
   * classify both sides, removing internal walls and duplicates. */
  function differenceContours(full, remaining, eps = EPS) {
    if (!(full?.area > 0)) return [];
    if (!remaining?.edges?.length) return contoursFromEdges(full.edges, eps);
    const expected = full.area - remaining.area;
    if (Math.abs(expected) <= Math.max(1e-7, full.area * 1e-10)) return [];
    const originals = [...full.edges, ...remaining.edges],
      points = originals.flat(),
      edges = [],
      reg = registry(eps),
      seen = new Set();
    const interior = (x, y) => insideEdges(full.edges, x, y) && !insideEdges(remaining.edges, x, y);
    for (const [a, b] of originals) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy),
        len2 = len * len;
      if (len <= eps) continue;
      const cuts = [0, 1];
      for (const p of points) {
        const px = p[0] - a[0],
          py = p[1] - a[1],
          t = (px * dx + py * dy) / len2;
        if (t > eps / len && t < 1 - eps / len && Math.abs(px * dy - py * dx) / len <= eps) cuts.push(t);
      }
      cuts.sort((x, y) => x - y);
      const unique = cuts.filter((t, i) => !i || (t - cuts[i - 1]) * len > eps);
      for (let i = 0; i < unique.length - 1; i++) {
        const lo = unique[i],
          hi = unique[i + 1];
        if ((hi - lo) * len <= eps) continue;
        const mid = (lo + hi) / 2,
          x = a[0] + mid * dx,
          y = a[1] + mid * dy,
          nx = -dy / len,
          ny = dx / len;
        const delta = eps * 0.01,
          left = interior(x + nx * delta, y + ny * delta),
          right = interior(x - nx * delta, y - ny * delta);
        if (left === right) continue;
        let p = [a[0] + lo * dx, a[1] + lo * dy],
          q = [a[0] + hi * dx, a[1] + hi * dy];
        if (!left) [p, q] = [q, p];
        const ip = reg.id(p),
          iq = reg.id(q),
          key = ip < iq ? ip + ',' + iq : iq + ',' + ip;
        if (ip === iq || seen.has(key)) continue;
        seen.add(key);
        edges.push([p, q]);
      }
    }
    const loops = contoursFromEdges(edges, eps),
      actual = loops.reduce((n, p) => n + area(p), 0);
    if (Math.abs(actual - expected) > Math.max(0.002, full.area * 2e-7))
      throw new Error('Pocket contours do not match the original planar pocket area.');
    return loops;
  }
  function transformedPoint(p, m) {
    return [m[0] * p[0] + m[1] * p[1], m[2] * p[0] + m[3] * p[1]];
  }
  function makePart(spec) {
    spec = {
      ...spec,
      full: stableRegion(spec.full, spec.fullInput),
      remaining: spec.remaining ? stableRegion(spec.remaining, spec.remainingInput) : null,
    };
    const sourceLoops = contoursFromEdges(spec.full.edges),
      occupancy = sourceLoops.filter((loop) => area(loop) > 0);
    if (!sourceLoops.length || !occupancy.length) throw new Error(spec.label + ' has no closed exterior.');
    const sourceArea = sourceLoops.reduce((n, p) => n + area(p), 0);
    if (Math.abs(sourceArea - spec.full.area) > Math.max(0.002, spec.full.area * 2e-7))
      throw new Error(spec.label + ' contour area does not match its model region.');
    const box = bounds(sourceLoops.map((loop) => loop.map((p) => transformedPoint(p, spec.matrix))));
    const map = (p) => {
      const q = transformedPoint(p, spec.matrix);
      return [q[0] - box.minX, q[1] - box.minY];
    };
    const loops = sourceLoops.map((loop) => loop.map(map));
    const grain =
      spec.grainAngleDeg == null
        ? null
        : transformedPoint(
            [Math.cos((spec.grainAngleDeg * Math.PI) / 180), Math.sin((spec.grainAngleDeg * Math.PI) / 180)],
            spec.matrix,
          );
    const part = {
      id: spec.id,
      label: spec.label,
      materialKey: spec.materialKey,
      materialKind: spec.materialKind,
      thicknessMm: spec.thicknessMm,
      quantity: 1,
      widthMm: box.widthMm,
      heightMm: box.heightMm,
      areaMm2: spec.full.area,
      outlineLoops: loops,
      nestingLoops: occupancy.map((loop) => loop.map(map)),
      fillRule: 'evenodd',
      closed: true,
      grainAngleDeg: grain ? ((((Math.atan2(grain[1], grain[0]) * 180) / Math.PI) % 180) + 180) % 180 : null,
      grainConstrained: !!grain,
      assemblyGrainAngleDeg: spec.grainAngleDeg ?? null,
      primaryFace: spec.primaryFace,
      sourcePlane: spec.sourcePlane,
      sourceToPrimary: { matrix: spec.matrix.slice(), translationMm: [-box.minX, -box.minY] },
      secondarySetup: { coordinateSystem: 'primary-face-reference', requiresRegisteredBoardFlip: true },
      operations: /** @type {Array<Record<string,unknown>>} */ ([
        {
          id: spec.id + '-cut',
          kind: 'cut',
          side: 'primary',
          depthMm: spec.thicknessMm,
          through: true,
          loops,
          fillRule: 'evenodd',
          closed: true,
          method: spec.materialKind === 'wood' ? 'vector-cut' : 'separate-metal-fabrication',
        },
      ]),
      sourcePrecision: spec.sourcePrecision,
      notes: [],
    };
    if (spec.remaining) {
      const pockets = differenceContours(spec.full, spec.remaining);
      if (pockets.length)
        part.operations.push({
          id: spec.id + '-pocket',
          kind: 'pocket',
          side: 'primary',
          depthMm: spec.pocketDepthMm,
          through: false,
          loops: pockets.map((loop) => loop.map(map)),
          fillRule: 'evenodd',
          closed: true,
          areaMm2: spec.full.area - spec.remaining.area,
          method: 'calibrated-depth-removal',
          requiresCalibration: true,
        });
    }
    Object.defineProperty(part, '_mapPoint', { value: map, enumerable: false });
    return part;
  }
  function manualBores(part, centers, kind, diameterMm, depthMm, side, extra = {}) {
    const mapped = centers.map(part._mapPoint),
      op = {
        id: part.id + '-' + kind,
        kind,
        side,
        depthMm,
        diameterMm,
        centers: mapped,
        circles: mapped.map(([cx, cy]) => ({ cx, cy, r: diameterMm / 2 })),
        loops: [],
        manual: true,
        method: 'manual-depth-controlled',
        coordinateSystem: 'primary-face-reference',
        ...extra,
      };
    part.operations.push(op);
    return op;
  }
  function extract(input, options = {}) {
    const model = global.LogoModel,
      S = global.Solid2D;
    if (!model?.build || !S) throw new Error('The original logo model is unavailable.');
    const scene = model.build({
        ...input,
        view: 'assembled',
        explode: 0,
        showFront: true,
        showBack: true,
        showBase: true,
        showMetal: true,
        captureFabrication: true,
      }),
      data = scene.fabrication;
    if (!data) throw new Error('The original planar fabrication hook is not installed.');
    const s = data.state,
      isM = s.logo === 'motrpac',
      parts = [],
      warnings = [...(scene.warnings || [])],
      errors = [],
      manualOperations = [];
    // A batch snapshot must carry the same fabrication warnings as its model.
    // Otherwise a later design edit can hide thin skins or marginal fasteners
    // belonging to an earlier snapshot that is still queued for manufacture.
    const edgeThreshold = Number.isFinite(s.edgeWarn) && s.edgeWarn >= 0 ? s.edgeWarn : 2;
    const thinEdges = (scene.edgeClearance || [])
      .filter((p) => Number.isFinite(p.minimum) && p.minimum < edgeThreshold - 1e-7)
      .sort((a, b) => a.minimum - b.minimum);
    if (thinEdges.length)
      warnings.push(
        'Thin wood beside a pocket: ' +
          thinEdges
            .map((p) => (p.label || p.part || 'Wood part') + ' — ' + Number(p.minimum.toFixed(3)) + ' mm remaining')
            .join('; ') +
          '. Warning threshold: ' +
          edgeThreshold +
          ' mm. Thin strips may char or burn during laser machining.',
      );
    const sourcePrecision = isM
      ? {
          kind: 'embedded-polygonized-source',
          toleranceMm: data.dimensions?.displayTolerance ?? (0.01 * s.width) / 167.894204430184,
          sourceRevision: data.source?.sourceRevision || 'CLEARANCE-V2-95pct',
          note: 'Embedded MoTrPAC curves were polygonized for display; the original SVG/JSON remains authoritative. Compare a calibration piece before production.',
        }
      : {
          kind: 'original-model-planar-regions',
          toleranceMm: null,
          note: 'Boundaries of the current source planar model. Curved contours retain the model sampling; no display-mesh or bounding-box approximation is used.',
        };
    for (const face of data.logoParts)
      parts.push(
        makePart({
          id: face.id,
          label: face.label + ' · ' + (face.front ? 'front' : 'back'),
          materialKey: face.woodType,
          materialKind: 'wood',
          thicknessMm: face.thickness,
          full: face.full,
          remaining: face.remaining,
          fullInput: face.fullInput,
          remainingInput: face.remainingInput,
          pocketDepthMm: face.pocketDepth,
          matrix: face.front ? [-1, 0, 0, -1] : [1, 0, 0, -1],
          grainAngleDeg: s.grain,
          primaryFace: 'inner pocket face',
          sourcePlane: 'xy',
          sourcePrecision,
        }),
      );
    if (!isM) {
      const ctx = data.baseContext,
        b = s.baseWood,
        u = s.matchBase ? b : s.upperWood,
        depth = (s.railHeight + s.depthAllowance) / 2;
      const upperFull = S.region([ctx.outer], ctx.stemSlots),
        upperRemaining = S.region([ctx.outer], [...ctx.stemSlots, ...ctx.upperPocketRects]),
        lowerFull = S.region([ctx.outer]),
        lowerRemaining = S.region([ctx.outer], ctx.footRects);
      const upper = makePart({
        id: 'base-top',
        label: 'Upper base',
        materialKey: model.resolveWood(s, 'base-top'),
        materialKind: 'wood',
        thicknessMm: u,
        full: upperFull,
        remaining: upperRemaining,
        fullInput: { positive: [ctx.outer], negative: ctx.stemSlots },
        remainingInput: { positive: [ctx.outer], negative: [...ctx.stemSlots, ...ctx.upperPocketRects] },
        pocketDepthMm: depth,
        matrix: [1, 0, 0, -1],
        grainAngleDeg: s.grain,
        primaryFace: 'mating underside',
        sourcePlane: 'xz',
        sourcePrecision,
      });
      const lower = makePart({
        id: 'base-bottom',
        label: 'Lower base',
        materialKey: model.resolveWood(s, 'base-bottom'),
        materialKind: 'wood',
        thicknessMm: b,
        full: lowerFull,
        remaining: lowerRemaining,
        fullInput: { positive: [ctx.outer], negative: [] },
        remainingInput: { positive: [ctx.outer], negative: ctx.footRects },
        pocketDepthMm: depth,
        matrix: [1, 0, 0, 1],
        grainAngleDeg: s.grain,
        primaryFace: 'mating top face',
        sourcePlane: 'xz',
        sourcePrecision,
      });
      if (s.baseScrews !== false && global.BaseHardware) {
        const centers = global.BaseHardware.layout(s).centers,
          headDepth = (s.screwHeadDiameter - s.screwClearance) / 2 / Math.tan((s.screwHeadAngle * Math.PI) / 360);
        manualBores(lower, centers, 'drill', s.screwClearance, b, 'primary', {
          through: true,
          purpose: 'Screw clearance holes; drill after cutting the wood blank.',
        });
        manualBores(lower, centers, 'countersink', s.screwHeadDiameter, headDepth, 'secondary', {
          through: false,
          angleDeg: s.screwHeadAngle,
          innerDiameterMm: s.screwClearance,
          purpose: 'Countersink from the exterior bottom face.',
        });
        manualBores(upper, centers, 'drill', s.insertBoreDiameter, s.insertLength, 'primary', {
          through: false,
          purpose: 'Blind threaded-insert bores from the mating underside; stop at the specified depth.',
        });
      }
      if (s.wordmark) {
        const common = {
          id: 'base-top-wordmark',
          side: 'secondary',
          coordinateSystem: 'primary-face-reference',
          loops: [],
          text: s.textLayout === 'stacked' ? 'RETHINK\nPRIORITIES' : 'RETHINK PRIORITIES',
          targetCapitalHeightMm: s.textHeight,
          layout: s.textLayout,
          corner: s.textCorner,
          insetMm: s.textInset,
          depthMm: null,
          purpose:
            'Wordmark on the exterior top face after a registered flip. Do not engrave this on the mating pocket face.',
        };
        const wm = options.wordmark;
        if (
          wm?.dataUrl &&
          [wm.xMinMm, wm.zMinMm, wm.xMaxMm, wm.zMaxMm].every(Number.isFinite) &&
          wm.xMaxMm > wm.xMinMm &&
          wm.zMaxMm > wm.zMinMm
        ) {
          const footprint = [
            [wm.xMinMm, wm.zMinMm],
            [wm.xMaxMm, wm.zMinMm],
            [wm.xMaxMm, wm.zMaxMm],
            [wm.xMinMm, wm.zMaxMm],
          ];
          const outsideArea = S.region([footprint], [ctx.outer]).area;
          const slotOverlapArea = S.region([footprint]).area - S.region([footprint], ctx.stemSlots).area;
          if (outsideArea > 1e-5)
            errors.push(
              'The captured wordmark footprint extends outside the upper base. Adjust its size or placement and add a new snapshot before fabrication.',
            );
          if (slotOverlapArea > 1e-5)
            errors.push(
              'The captured wordmark footprint overlaps an upper-base through-slot. Move it onto solid wood and add a new snapshot before fabrication.',
            );
          // Raster top-left is assembly (xMin,zMin), matching textTexture's UVs.
          // Only the exporter applies the registered whole-board secondary flip.
          const corners = [
            [wm.xMinMm, wm.zMinMm],
            [wm.xMaxMm, wm.zMinMm],
            [wm.xMaxMm, wm.zMaxMm],
            [wm.xMinMm, wm.zMaxMm],
          ].map(upper._mapPoint);
          upper.operations.push({
            ...common,
            kind: 'engrave-image',
            manual: false,
            method: 'registered-secondary-raster',
            image: { dataUrl: wm.dataUrl, corners, widthMm: wm.xMaxMm - wm.xMinMm, heightMm: wm.zMaxMm - wm.zMinMm },
            exactVectorPathsAvailable: false,
          });
        } else {
          upper.operations.push({
            ...common,
            kind: 'engrave',
            manual: true,
            method: 'secondary-face-template',
            fontFamily: 'Arial, Helvetica, sans-serif',
            fontWeight: 600,
            exactVectorPathsAvailable: false,
            displayMetrics: options.engraving ? copy(options.engraving) : null,
          });
          warnings.push(
            'The upper-base wordmark requires a separate outer-face template. Raster capture was unavailable; the operation is recorded explicitly for manual preparation.',
          );
        }
      }
      parts.push(upper, lower);
    }
    if (options.includeMetal !== false)
      parts.push(
        makePart({
          id: 'metal',
          label: 'Continuous metal insert',
          materialKey: s.metalType === 'aluminum' ? 'aluminum' : 'steel',
          materialKind: 'metal',
          thicknessMm: s.metal,
          full: data.metalRegion,
          fullInput: { positive: data.metalPrimitives, negative: [] },
          matrix: [1, 0, 0, -1],
          grainAngleDeg: null,
          primaryFace: 'insert profile',
          sourcePlane: 'xy',
          sourcePrecision,
        }),
      );
    let shimPlan = null;
    if (options.includeShims && global.BaseShims) {
      shimPlan = global.BaseShims.plan(s, options.shimSettings || {});
      if (!shimPlan.valid && shimPlan.supported) errors.push('Shim plan: ' + shimPlan.notes.join(' '));
      if (shimPlan.valid) {
        if (shimPlan.status === 'stock-too-thick')
          warnings.push(
            'The selected shim stock is too thick for the nominal gaps. Zero exported pads does not mean the joint has zero clearance.',
          );
        warnings.push(...shimPlan.notes.map((note) => 'Shim plan: ' + note));
      }
      if (shimPlan.valid)
        for (const stack of shimPlan.stacks)
          for (let layer = 0; layer < stack.layers; layer++) {
            const full = S.region([S.rect(0, 0, stack.cutLengthMm, stack.cutWidthMm)]),
              part = makePart({
                id: 'shim-' + stack.id + '-' + (layer + 1),
                label: 'Base rail · ' + stack.label + ' · shim ' + (layer + 1) + '/' + stack.layers,
                materialKey: options.shimMaterialKey || 'shim-stock',
                materialKind: 'shim',
                thicknessMm: shimPlan.stockThicknessMm,
                full,
                matrix: [1, 0, 0, 1],
                grainAngleDeg: null,
                primaryFace: 'flat shim stock',
                sourcePlane: stack.plane,
                sourcePrecision: { kind: 'nominal-fit-pad', toleranceMm: null },
              });
            part.optional = true;
            part.shimStation = stack.stationId;
            part.shimLocation = stack.location;
            part.notes.push(
              'Nominal dry-fit estimate; measure the joint before cutting or installing. No shims are planned for the glued logo faces.',
            );
            parts.push(part);
          }
    }
    for (const part of parts)
      for (const op of part.operations)
        if (op.manual) manualOperations.push({ partId: part.id, partLabel: part.label, ...copy(op) });
    const hw = scene.info?.baseHardware;
    if (hw?.massGeometryValid === false) errors.push('Resolve hardware depth conflicts before fabrication.');
    if (hw?.clearanceStatus === 'intersection') errors.push('Resolve hardware intersections before fabrication.');
    if (isM) warnings.push(sourcePrecision.note);
    warnings.push(
      'Pocket depths require a material-specific test and measured removal. SVG fill and nominal depth do not determine laser power, speed, passes, or achieved depth.',
    );
    return {
      version: '1.0.0',
      units: 'mm',
      valid: !errors.length,
      parts,
      manualOperations,
      warnings: [...new Set(warnings)],
      errors,
      sourcePrecision,
      shimPlan,
      state: copy(s),
      summary: {
        woodParts: parts.filter((p) => p.materialKind === 'wood').length,
        metalParts: parts.filter((p) => p.materialKind === 'metal').length,
        shimParts: parts.filter((p) => p.materialKind === 'shim').length,
        manualOperationGroups: manualOperations.length,
      },
    };
  }
  function svgPath(loops, precision = 6) {
    const f = (n) => {
      if (!Number.isFinite(n)) throw new Error('Non-finite SVG coordinate.');
      return String(Number(n.toFixed(precision)));
    };
    return loops
      .map((loop) => {
        if (loop.length < 3) throw new Error('An SVG boundary is not closed.');
        return 'M ' + loop.map((p) => f(p[0]) + ' ' + f(p[1])).join(' L ') + ' Z';
      })
      .join(' ');
  }
  global.FabricationGeometry = {
    extract,
    contoursFromEdges,
    differenceContours,
    svgPath,
    area,
    bounds,
    version: '1.0.0',
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.FabricationGeometry;
})(typeof window === 'undefined' ? globalThis : window);

/* Polygon-aware, finite-inventory nesting for the standalone workshop.
 * Best-of-several deterministic heuristics; no global-optimum claim.
 * All lengths are mm. SVG transforms act on original machining-face points.
 * Holes are conservatively unavailable for nesting another physical part.
 *
 * pack(parts, stock, options) is async and does not mutate its inputs or deduct
 * stock. Expand quantity into uniquely identified parts before calling it;
 * assemblyId groups all parts belonging to one physical assembly. A stock row
 * describes physical boards with x=lengthMm and y=widthMm, not machine beds.
 * nestingLoops is an array of occupied exterior polygons; polygon winding may
 * differ. grainAngleDeg describes the assembled grain in that face's SVG axes.
 *
 * Placements retain the original full part (including machining operations)
 * and an SVG transform [a,b,c,d,e,f]. Apply that matrix to every operation; x/y
 * are e/f, not the transformed bounding-box origin. No scale or reflection is
 * introduced. Invalid requested geometry blocks the entire result. Ordinary
 * finite-stock shortages retain valid boards with status='partial'. Always
 * require validate(result).valid before writing machine files.
 */
(function (global) {
  'use strict';
  const EPS = 1e-7,
    TAU = 360,
    now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const mod = (v, n = 360) => ((v % n) + n) % n;
  const clonePoint = (p) => [Number(p[0]), Number(p[1])];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const pointEqual = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < EPS;
  function area(loop) {
    let sum = 0;
    const o = loop[0];
    for (let i = 1; i + 1 < loop.length; i++) sum += cross(o, loop[i], loop[i + 1]);
    return sum / 2;
  }
  function bounds(loops) {
    const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const loop of loops)
      for (const p of loop) {
        b.minX = Math.min(b.minX, p[0]);
        b.minY = Math.min(b.minY, p[1]);
        b.maxX = Math.max(b.maxX, p[0]);
        b.maxY = Math.max(b.maxY, p[1]);
      }
    b.width = b.maxX - b.minX;
    b.height = b.maxY - b.minY;
    return b;
  }
  function cleanLoop(input) {
    if (!Array.isArray(input)) throw new Error('A nesting outline must be an array of points.');
    let p = [];
    for (const q of input) {
      if (!Array.isArray(q) || q.length < 2 || !Number.isFinite(q[0]) || !Number.isFinite(q[1]))
        throw new Error('Nesting coordinates must be finite.');
      if (!p.length || !pointEqual(p[p.length - 1], q)) p.push(clonePoint(q));
    }
    if (p.length > 1 && pointEqual(p[0], p[p.length - 1])) p.pop();
    let changed = true;
    while (changed && p.length > 3) {
      changed = false;
      const out = [];
      for (let i = 0; i < p.length; i++) {
        const a = p[(i + p.length - 1) % p.length],
          b = p[i],
          c = p[(i + 1) % p.length];
        if (
          Math.abs(cross(a, b, c)) <= 1e-9 * Math.max(1, Math.hypot(c[0] - a[0], c[1] - a[1])) &&
          (b[0] - a[0]) * (b[0] - c[0]) + (b[1] - a[1]) * (b[1] - c[1]) <= EPS
        ) {
          changed = true;
          continue;
        }
        out.push(b);
      }
      p = out;
    }
    if (p.length < 3 || Math.abs(area(p)) < 1e-8) throw new Error('A nesting outline needs a nonzero closed area.');
    return p;
  }
  function assertSimple(loop) {
    for (let i = 0; i < loop.length; i++)
      for (let j = i + 1; j < loop.length; j++) {
        if (j === i + 1 || (i === 0 && j === loop.length - 1)) continue;
        const a = loop[i],
          b = loop[(i + 1) % loop.length],
          c = loop[j],
          d = loop[(j + 1) % loop.length];
        if (
          Math.max(a[0], b[0]) < Math.min(c[0], d[0]) - EPS ||
          Math.max(c[0], d[0]) < Math.min(a[0], b[0]) - EPS ||
          Math.max(a[1], b[1]) < Math.min(c[1], d[1]) - EPS ||
          Math.max(c[1], d[1]) < Math.min(a[1], b[1]) - EPS
        )
          continue;
        if (segmentsIntersect(a, b, c, d)) throw new Error('A nesting contour crosses or touches itself.');
      }
  }
  function shape(loops) {
    return {
      loops,
      bounds: bounds(loops),
      polys: loops.map((loop) => {
        const orientation = area(loop) >= 0 ? 1 : -1,
          edges = loop.map((a, i) => {
            const b = loop[(i + 1) % loop.length],
              dx = b[0] - a[0],
              dy = b[1] - a[1],
              length = Math.hypot(dx, dy);
            return {
              a,
              b,
              minX: Math.min(a[0], b[0]),
              maxX: Math.max(a[0], b[0]),
              minY: Math.min(a[1], b[1]),
              maxY: Math.max(a[1], b[1]),
              normal: [(orientation * dy) / length, (-orientation * dx) / length],
              length,
            };
          });
        return { loop, edges, bounds: bounds([loop]) };
      }),
    };
  }
  function pointInside(p, loop) {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i],
        b = loop[j];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
        inside = !inside;
    }
    return inside;
  }
  function pointSegmentDistance2(p, a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      d = dx * dx + dy * dy,
      u = d ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / d)) : 0,
      x = a[0] + u * dx - p[0],
      y = a[1] + u * dy - p[1];
    return x * x + y * y;
  }
  function segmentsIntersect(a, b, c, d) {
    const ab1 = cross(a, b, c),
      ab2 = cross(a, b, d),
      cd1 = cross(c, d, a),
      cd2 = cross(c, d, b);
    if (
      ((ab1 > EPS && ab2 < -EPS) || (ab1 < -EPS && ab2 > EPS)) &&
      ((cd1 > EPS && cd2 < -EPS) || (cd1 < -EPS && cd2 > EPS))
    )
      return true;
    const on = (p, x, y) =>
      Math.abs(cross(x, y, p)) < EPS &&
      p[0] >= Math.min(x[0], y[0]) - EPS &&
      p[0] <= Math.max(x[0], y[0]) + EPS &&
      p[1] >= Math.min(x[1], y[1]) - EPS &&
      p[1] <= Math.max(x[1], y[1]) + EPS;
    return on(c, a, b) || on(d, a, b) || on(a, c, d) || on(b, c, d);
  }
  function segmentDistance2(a, b, c, d) {
    if (segmentsIntersect(a, b, c, d)) return 0;
    return Math.min(
      pointSegmentDistance2(a, c, d),
      pointSegmentDistance2(b, c, d),
      pointSegmentDistance2(c, a, b),
      pointSegmentDistance2(d, a, b),
    );
  }
  function boxesApart(a, b, gap) {
    return (
      a.maxX + gap <= b.minX + EPS ||
      b.maxX + gap <= a.minX + EPS ||
      a.maxY + gap <= b.minY + EPS ||
      b.maxY + gap <= a.minY + EPS
    );
  }
  function translatedBounds(b, x, y) {
    return { minX: b.minX + x, minY: b.minY + y, maxX: b.maxX + x, maxY: b.maxY + y, width: b.width, height: b.height };
  }
  function shapesOverlap(a, ax, ay, b, bx, by, gap) {
    const ab = translatedBounds(a.bounds, ax, ay),
      bb = translatedBounds(b.bounds, bx, by);
    if (boxesApart(ab, bb, gap)) return false;
    const threshold = gap > EPS ? Math.max(0, gap * gap - 1e-8) : 1e-12;
    for (const pa of a.polys)
      for (const pb of b.polys) {
        if (boxesApart(translatedBounds(pa.bounds, ax, ay), translatedBounds(pb.bounds, bx, by), gap)) continue;
        for (const ea of pa.edges)
          for (const eb of pb.edges) {
            if (
              ea.maxX + ax + gap < eb.minX + bx - EPS ||
              eb.maxX + bx + gap < ea.minX + ax - EPS ||
              ea.maxY + ay + gap < eb.minY + by - EPS ||
              eb.maxY + by + gap < ea.minY + ay - EPS
            )
              continue;
            if (
              segmentDistance2(
                [ea.a[0] + ax, ea.a[1] + ay],
                [ea.b[0] + ax, ea.b[1] + ay],
                [eb.a[0] + bx, eb.a[1] + by],
                [eb.b[0] + bx, eb.b[1] + by],
              ) < threshold
            )
              return true;
          }
        if (
          pointInside([pa.loop[0][0] + ax - bx, pa.loop[0][1] + ay - by], pb.loop) ||
          pointInside([pb.loop[0][0] + bx - ax, pb.loop[0][1] + by - ay], pa.loop)
        )
          return true;
      }
    return false;
  }
  function contactVertices(s) {
    const out = [];
    for (const p of s.polys) {
      let indices = p.loop.map((_, i) => i);
      if (indices.length > 24) {
        const chosen = new Set();
        for (let i = 0; i < 16; i++) chosen.add(Math.floor((i * p.loop.length) / 16));
        for (const axis of [0, 1])
          for (const sign of [-1, 1])
            chosen.add(indices.reduce((a, b) => (sign * p.loop[a][axis] > sign * p.loop[b][axis] ? a : b)));
        const corners = indices
          .map((i) => ({
            i,
            turn:
              Math.abs(
                cross(p.loop[(i + p.loop.length - 1) % p.loop.length], p.loop[i], p.loop[(i + 1) % p.loop.length]),
              ) /
              (p.edges[(i + p.loop.length - 1) % p.loop.length].length * p.edges[i].length),
          }))
          .sort((a, b) => b.turn - a.turn);
        for (const c of corners.slice(0, 8)) if (c.turn > 0.12) chosen.add(c.i);
        indices = [...chosen];
      }
      for (const i of indices)
        out.push({
          p: p.loop[i],
          normals: [p.edges[(i + p.loop.length - 1) % p.loop.length].normal, p.edges[i].normal],
        });
    }
    return out;
  }
  function freeAngles(loops) {
    const result = [],
      seen = new Set(),
      add = (a) => {
        a = mod(a);
        const key = Math.round(a * 1e6);
        if (!seen.has(key)) {
          seen.add(key);
          result.push(a);
        }
      };
    for (let a = 0; a < 360; a += 15) add(a);
    const edges = [];
    for (const p of loops)
      for (let i = 0; i < p.length; i++) {
        const a = p[i],
          b = p[(i + 1) % p.length];
        edges.push({
          angle: (-Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
          length: Math.hypot(b[0] - a[0], b[1] - a[1]),
        });
      }
    // Short tessellation segments on rounded corners do not represent useful
    // grain-free orientations. Keep every 15-degree sample and align substantial
    // straight edges, so a rounded rectangle does not create dozens of near ties.
    edges.sort((a, b) => b.length - a.length);
    const substantial = (edges[0]?.length || 0) * 0.08;
    for (const e of edges) {
      if (e.length < substantial) break;
      for (const r of [0, 90, 180, 270]) add(e.angle + r);
      if (result.length >= 64) break;
    }
    return result;
  }
  function makeVariant(template, angle) {
    const r = (angle * Math.PI) / 180,
      c = Math.cos(r),
      s = Math.sin(r),
      rotated = template.loops.map((loop) => loop.map(([x, y]) => [c * x - s * y, s * x + c * y])),
      b = bounds(rotated);
    const loops = rotated.map((loop) => loop.map(([x, y]) => [x - b.minX, y - b.minY])),
      q = shape(loops);
    return {
      angle,
      c,
      s,
      minX: b.minX,
      minY: b.minY,
      width: b.width,
      height: b.height,
      shape: q,
      contacts: contactVertices(q),
    };
  }
  function prepareParts(parts) {
    const cache = new Map(),
      out = [],
      invalid = [],
      ids = new Set();
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i],
        id = String(part?.id ?? 'part-' + (i + 1));
      try {
        if (!part || typeof part !== 'object') throw new Error('A part must be a geometry object.');
        if (ids.has(id)) throw new Error('Every expanded part must have a unique ID.');
        ids.add(id);
        if (!Number.isFinite(part.thicknessMm) || part.thicknessMm <= 0 || !part.materialKey)
          throw new Error('Material and positive thickness are required.');
        const loops = (part.nestingLoops || part.outlineLoops || []).map(cleanLoop);
        if (!loops.length) throw new Error('No nesting outline is available.');
        const key = JSON.stringify(loops);
        let template = cache.get(key);
        if (!template) {
          loops.forEach(assertSimple);
          template = {
            key,
            loops,
            areaMm2: loops.reduce((n, p) => n + Math.abs(area(p)), 0),
            bounds: bounds(loops),
            angles: freeAngles(loops),
            variants: new Map(),
          };
          cache.set(key, template);
        }
        out.push({
          id,
          part,
          index: i,
          template,
          grain: Number.isFinite(part.grainAngleDeg) && part.grainConstrained !== false ? part.grainAngleDeg : null,
          materialKey: part.materialKey,
          thicknessMm: part.thicknessMm,
          areaMm2: Number.isFinite(part.areaMm2) && part.areaMm2 > 0 ? part.areaMm2 : template.areaMm2,
        });
      } catch (error) {
        invalid.push({ partId: id, part, reason: 'invalid-geometry', message: error.message });
      }
    }
    return { parts: out, invalid, templateCount: cache.size };
  }
  function prepareStock(stock, warnings, parts, config) {
    const result = [];
    for (let i = 0; i < stock.length; i++) {
      const r = stock[i];
      if (!r || typeof r !== 'object') {
        warnings.push('Ignored invalid stock row ' + (i + 1) + '.');
        continue;
      }
      if (r.enabled === false || r.quantity === 0) continue;
      if (
        !r.materialKey ||
        ![r.lengthMm, r.widthMm, r.thicknessMm, r.quantity].every(Number.isFinite) ||
        r.lengthMm <= 0 ||
        r.widthMm <= 0 ||
        r.thicknessMm <= 0 ||
        r.quantity < 0 ||
        !Number.isInteger(r.quantity)
      ) {
        warnings.push(
          'Ignored invalid stock row ' + (r.id || i + 1) + ': use finite positive dimensions and a whole board count.',
        );
        continue;
      }
      const matchingPart = parts.find(
        (p) => p.materialKey === r.materialKey && Math.abs(p.thicknessMm - r.thicknessMm) <= 1e-6,
      );
      const kind = matchingPart?.part.materialKind || r.materialKind;
      const wood = kind
        ? kind === 'wood'
        : !/steel|alumini?um|brass|copper|titanium|metal|shim/i.test(String(r.materialKey));
      result.push({
        ...r,
        id: String(r.id ?? 'stock-' + (i + 1)),
        rowIndex: i,
        key: 'row-' + i,
        grainAxis: r.grainAxis === 'width' ? 'width' : 'length',
        areaMm2: r.lengthMm * r.widthMm,
        spacingProfile: wood ? 'wood' : 'metal',
        partGapMm: wood ? config.woodGapMm : config.metalGapMm,
        edgeMarginMm: wood ? config.woodMarginMm : config.metalMarginMm,
      });
    }
    const ids = new Map();
    for (const r of result) ids.set(r.id, (ids.get(r.id) || 0) + 1);
    for (const r of result) r.boardIdBase = ids.get(r.id) > 1 ? r.id + '-row' + (r.rowIndex + 1) : r.id;
    return result;
  }
  const matching = (p, s) => p.materialKey === s.materialKey && Math.abs(p.thicknessMm - s.thicknessMm) <= 1e-6;
  function variantsFor(p, board, config, trial = 0) {
    const grainLocked = config.grainAligned && p.grain !== null,
      target = board.grainAxis === 'width' ? 90 : 0,
      angles = grainLocked ? [mod(target - p.grain), mod(target - p.grain + 180)] : p.template.angles;
    const variants = [];
    const margin = board.edgeMarginMm ?? config.marginMm;
    for (const angle of angles) {
      const key = Math.round(angle * 1e7);
      let v = p.template.variants.get(key);
      if (!v) {
        v = makeVariant(p.template, angle);
        p.template.variants.set(key, v);
      }
      if (v.width <= board.lengthMm - 2 * margin + EPS && v.height <= board.widthMm - 2 * margin + EPS)
        variants.push(v);
    }
    variants.sort(
      (a, b) =>
        a.width - b.width ||
        a.height - b.height ||
        mod(a.angle + (trial % 2 ? 180 : 0)) - mod(b.angle + (trial % 2 ? 180 : 0)),
    );
    return variants;
  }
  function candidateScore(v, x, y, board, trial = 0) {
    const length = Math.max(board.usedMaxX || 0, x + v.width),
      width = Math.max(board.usedMaxY || 0, y + v.height);
    return trial % 3 === 1
      ? [length * width, length, width, x + y * 0.02]
      : trial % 3 === 2
        ? [width, length, x + y * 0.02, y]
        : [length, width, x + y * 0.02, y];
  }
  function lexLess(a, b) {
    if (!b) return true;
    for (let i = 0; i < a.length; i++) {
      if (a[i] < b[i] - 1e-6) return true;
      if (a[i] > b[i] + 1e-6) return false;
    }
    return false;
  }
  function candidates(v, board, config, polygon, trial) {
    const margin = board.edgeMarginMm ?? config.marginMm,
      gap = (board.partGapMm ?? config.gapMm) + 2e-6,
      maxX = board.lengthMm - margin - v.width,
      maxY = board.widthMm - margin - v.height,
      seen = new Set(),
      out = [];
    let generated = 0;
    const generationLimit = 65536;
    function add(x, y) {
      if (
        ++generated > generationLimit ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < margin - EPS ||
        y < margin - EPS ||
        x > maxX + EPS ||
        y > maxY + EPS
      )
        return;
      x = Math.max(margin, Math.min(maxX, x));
      y = Math.max(margin, Math.min(maxY, y));
      const key = Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ x, y, score: candidateScore(v, x, y, board, trial) });
    }
    add(margin, margin);
    add(margin, maxY);
    add(maxX, margin);
    add(maxX, maxY);
    const xs = [margin],
      ys = [margin];
    for (const p of board.placements) {
      const b = p.bounds;
      for (const x of [b.maxX + gap, b.minX - v.width - gap, b.minX, b.maxX - v.width])
        if (x >= margin - EPS && x <= maxX + EPS) xs.push(x);
      for (const y of [b.maxY + gap, b.minY - v.height - gap, b.minY, b.maxY - v.height])
        if (y >= margin - EPS && y <= maxY + EPS) ys.push(y);
    }
    if (!polygon) {
      rectSearch: for (const x of [...new Set(xs)])
        for (const y of [...new Set(ys)]) {
          if (generated >= generationLimit) break rectSearch;
          add(x, y);
        }
    } else
      contactSearch: for (const p of board.placements) {
        const px = p._x,
          py = p._y;
        for (const a of p._variant.contacts)
          for (const b of v.contacts) {
            const x = px + a.p[0] - b.p[0],
              y = py + a.p[1] - b.p[1];
            for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1], ...a.normals, ...b.normals.map((n) => [-n[0], -n[1]])]) {
              if (generated >= generationLimit) break contactSearch;
              add(x + n[0] * gap, y + n[1] * gap);
            }
          }
      }
    out.sort((a, b) => a.score[0] - b.score[0] || a.score[1] - b.score[1] || a.score[2] - b.score[2]);
    return out.slice(0, polygon ? config.polygonCandidates : config.rectCandidates);
  }
  function canPlace(v, x, y, board, gap, stats) {
    for (const p of board.placements) {
      stats.collisionChecks++;
      if (shapesOverlap(v.shape, x, y, p._variant.shape, p._x, p._y, gap)) return false;
    }
    return true;
  }
  function publicPlacement(p, slot, board, config) {
    const { variant: v, x, y } = slot,
      e = x - v.minX,
      f = y - v.minY;
    return {
      partId: p.id,
      part: p.part,
      rotationDeg: v.angle,
      x: e,
      y: f,
      transform: [v.c, v.s, -v.s, v.c, e, f],
      bounds: { minX: x, minY: y, maxX: x + v.width, maxY: y + v.height, width: v.width, height: v.height },
      areaMm2: p.areaMm2,
      grainAligned: config.grainAligned && p.grain !== null,
      grainAxis: board.grainAxis,
      _variant: v,
      _x: x,
      _y: y,
    };
  }
  // Rectangular remnants use expanded part bounds, deliberately giving up concave
  // pockets rather than claiming material that is difficult to separate intact.
  // They are estimates in this board's exported coordinate system, never cut paths.
  const rectArea = (r) => (r.maxX - r.minX) * (r.maxY - r.minY);
  const rectIntersects = (a, b) =>
    a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minY < b.maxY - EPS && a.maxY > b.minY + EPS;
  const rectContains = (a, b) =>
    a.minX <= b.minX + EPS && a.minY <= b.minY + EPS && a.maxX >= b.maxX - EPS && a.maxY >= b.maxY - EPS;
  function usefulRect(r, c) {
    const w = r.maxX - r.minX,
      h = r.maxY - r.minY;
    return Math.min(w, h) >= c.offcutMinWidthMm - EPS && Math.max(w, h) >= c.offcutMinLengthMm - EPS;
  }
  function rectangleUtility(r, c) {
    const short = Math.min(r.maxX - r.minX, r.maxY - r.minY);
    return (rectArea(r) * short) / (short + 2 * c.offcutMinWidthMm);
  }
  function rectOrder(a, b, c) {
    return (
      rectangleUtility(b, c) - rectangleUtility(a, c) ||
      rectArea(b) - rectArea(a) ||
      a.minX - b.minX ||
      a.minY - b.minY ||
      b.maxX - a.maxX
    );
  }
  function pruneRectangles(rects, c) {
    const result = [];
    for (const r of rects.filter((r) => usefulRect(r, c)).sort((a, b) => rectOrder(a, b, c))) {
      if (result.some((old) => rectContains(old, r))) continue;
      // Bounded search: omitted candidates only reduce estimated reusable stock.
      result.push(r);
      if (result.length >= 128) break;
    }
    return result;
  }
  function subtractRectangle(rects, obstacle, c) {
    const result = [];
    for (const r of rects) {
      if (!rectIntersects(r, obstacle)) {
        result.push(r);
        continue;
      }
      if (obstacle.minX > r.minX + EPS) result.push({ ...r, maxX: Math.min(r.maxX, obstacle.minX) });
      if (obstacle.maxX < r.maxX - EPS) result.push({ ...r, minX: Math.max(r.minX, obstacle.maxX) });
      if (obstacle.minY > r.minY + EPS) result.push({ ...r, maxY: Math.min(r.maxY, obstacle.minY) });
      if (obstacle.maxY < r.maxY - EPS) result.push({ ...r, minY: Math.max(r.minY, obstacle.maxY) });
    }
    return pruneRectangles(result, c);
  }
  function actualPlacementBounds(p) {
    if (!p?.part || !Array.isArray(p.transform) || p.transform.length !== 6 || !p.transform.every(Number.isFinite))
      throw new Error('Offcuts require a placed part with a finite transform.');
    const loops = p.part.nestingLoops || p.part.outlineLoops;
    if (!Array.isArray(loops) || !loops.length) throw new Error('Offcuts require occupied part contours.');
    const b = bounds(transformLoops(loops, p.transform));
    if (![b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite)) throw new Error('Offcut source geometry is invalid.');
    return b;
  }
  function offcutSummary(board, c, trustInternal = false) {
    const reserve = Math.max(board.edgeMarginMm ?? c.marginMm, c.offcutTrimMm),
      boxes = board.placements.map((p) => (trustInternal ? p.bounds : actualPlacementBounds(p)));
    let free = pruneRectangles([{ minX: 0, minY: 0, maxX: board.lengthMm, maxY: board.widthMm }], c);
    for (const b of boxes) {
      free = subtractRectangle(
        free,
        { minX: b.minX - reserve, minY: b.minY - reserve, maxX: b.maxX + reserve, maxY: b.maxY + reserve },
        c,
      );
      if (!free.length) break;
    }
    const chosen = [];
    while (free.length && chosen.length < c.maxOffcutsPerBoard) {
      free.sort((a, b) => rectOrder(a, b, c));
      const r = free[0];
      chosen.push(r);
      free = subtractRectangle(
        free,
        {
          minX: r.minX - c.offcutTrimMm,
          minY: r.minY - c.offcutTrimMm,
          maxX: r.maxX + c.offcutTrimMm,
          maxY: r.maxY + c.offcutTrimMm,
        },
        c,
      );
    }
    const reusableOffcuts = chosen.map((r, i) => ({
      id: String(board.id) + '-offcut-' + (i + 1),
      xMm: r.minX,
      yMm: r.minY,
      lengthMm: r.maxX - r.minX,
      widthMm: r.maxY - r.minY,
      areaMm2: rectArea(r),
      grainAxis: board.grainAxis,
      materialKey: board.materialKey,
      thicknessMm: board.thicknessMm,
      trimReserveMm: reserve,
      separationReserveMm: c.offcutTrimMm,
      estimated: true,
      sourceBoardId: board.id,
      sourceStockId: board.stockId ?? board.id,
    }));
    return {
      reusableOffcuts,
      reusableOffcutAreaMm2: chosen.reduce((n, r) => n + rectArea(r), 0),
      largestOffcutAreaMm2: chosen.reduce((n, r) => Math.max(n, rectArea(r)), 0),
      largestOffcutUtility: chosen.reduce((n, r) => Math.max(n, rectangleUtility(r, c)), 0),
      offcutUtility: chosen.reduce((n, r) => n + rectangleUtility(r, c), 0),
      offcutLengthMm: boxes.length
        ? Math.max(0, board.lengthMm - Math.max(...boxes.map((b) => b.maxX)) - reserve)
        : board.lengthMm,
    };
  }
  function estimateOffcuts(board, options = {}) {
    const c = normalizeOptions(options);
    if (
      !board ||
      ![board.lengthMm, board.widthMm, board.thicknessMm].every((x) => Number.isFinite(x) && x > 0) ||
      !Array.isArray(board.placements)
    )
      throw new Error('A valid board and placements are required to estimate offcuts.');
    return offcutSummary(board, c);
  }
  function refreshExtents(b) {
    b.usedMaxX = b.placements.reduce((n, p) => Math.max(n, p.bounds.maxX), 0);
    b.usedMaxY = b.placements.reduce((n, p) => Math.max(n, p.bounds.maxY), 0);
  }
  function translatePlacement(p, x, y) {
    const dx = x - p._x,
      dy = y - p._y;
    p._x = x;
    p._y = y;
    p.x += dx;
    p.y += dy;
    p.transform[4] += dx;
    p.transform[5] += dy;
    p.bounds.minX += dx;
    p.bounds.maxX += dx;
    p.bounds.minY += dy;
    p.bounds.maxY += dy;
  }
  function compactionScore(b, c) {
    const o = offcutSummary(b, c, true);
    return [
      -o.largestOffcutUtility,
      -o.offcutUtility,
      -o.reusableOffcutAreaMm2,
      o.reusableOffcuts.length,
      b.usedMaxX,
      b.usedMaxY,
      b.placements.reduce((n, p) => n + p._x + 0.02 * p._y, 0),
    ];
  }
  async function compactBoard(b, c, stats, checkpoint, deadline) {
    let score = compactionScore(b, c);
    const gap = b.partGapMm ?? c.gapMm,
      margin = b.edgeMarginMm ?? c.marginMm;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const p of [...b.placements].sort((a, b) => a._x - b._x || a._y - b._y)) {
        if (now() > deadline || (await checkpoint())) return;
        const others = { ...b, placements: b.placements.filter((q) => q !== p) };
        refreshExtents(others);
        const v = p._variant,
          originalX = p._x,
          originalY = p._y;
        // Contact positions and a bounded scan find useful translations without an
        // unbounded millimetre-by-millimetre loop on large custom boards.
        const list = candidates(v, others, c, false, 0).concat(candidates(v, others, c, true, 0));
        for (let step = 0; step <= 24; step++)
          list.push({ x: margin + ((originalX - margin) * step) / 24, y: originalY });
        list.push({ x: originalX, y: margin });
        const seen = new Set();
        list.sort((a, d) => a.x - d.x || a.y - d.y);
        let evaluated = 0;
        for (const candidate of list) {
          if (now() > deadline || (await checkpoint())) return;
          if (candidate.x > originalX + EPS || candidate.y > originalY + EPS) continue;
          if (Math.abs(candidate.x - p._x) + Math.abs(candidate.y - p._y) < 1e-5) continue;
          const key = Math.round(candidate.x * 1e5) + ',' + Math.round(candidate.y * 1e5);
          if (seen.has(key)) continue;
          seen.add(key);
          stats.compactionCandidates++;
          if (!canPlace(v, candidate.x, candidate.y, others, gap, stats)) continue;
          if (++evaluated > 16) break;
          const oldX = p._x,
            oldY = p._y;
          translatePlacement(p, candidate.x, candidate.y);
          refreshExtents(b);
          const next = compactionScore(b, c);
          if (lexLess(next, score)) {
            score = next;
            moved = true;
            stats.compactionMoves++;
          } else {
            translatePlacement(p, oldX, oldY);
            refreshExtents(b);
          }
        }
      }
      if (!moved) break;
    }
  }
  function publicBoard(b, margin, config) {
    margin = b.edgeMarginMm ?? margin;
    const placements = b.placements.map(({ _variant, _x, _y, ...p }) => p),
      areaMm2 = b.lengthMm * b.widthMm,
      usedAreaMm2 = placements.reduce((n, p) => n + p.areaMm2, 0),
      usableAreaMm2 = Math.max(0, b.lengthMm - 2 * margin) * Math.max(0, b.widthMm - 2 * margin);
    const offcuts = offcutSummary(b, config, true);
    delete offcuts.largestOffcutUtility;
    delete offcuts.offcutUtility;
    return {
      id: b.id,
      stockId: b.stockId,
      stockRowIndex: b.stockRowIndex,
      stockOrdinal: b.stockOrdinal,
      materialKey: b.materialKey,
      thicknessMm: b.thicknessMm,
      lengthMm: b.lengthMm,
      widthMm: b.widthMm,
      grainAxis: b.grainAxis,
      stockRotationDeg: b.stockRotationDeg || 0,
      originalLengthMm: b.originalLengthMm ?? b.lengthMm,
      originalWidthMm: b.originalWidthMm ?? b.widthMm,
      originalGrainAxis: b.originalGrainAxis ?? b.grainAxis,
      spacingProfile: b.spacingProfile,
      partGapMm: b.partGapMm,
      edgeMarginMm: margin,
      placements,
      areaMm2,
      usableAreaMm2,
      usedAreaMm2,
      utilization: areaMm2 ? usedAreaMm2 / areaMm2 : 0,
      usableUtilization: usableAreaMm2 ? usedAreaMm2 / usableAreaMm2 : 0,
      usedLengthMm: b.usedMaxX ? b.usedMaxX + margin : 0,
      usedWidthMm: b.usedMaxY ? b.usedMaxY + margin : 0,
      ...offcuts,
    };
  }
  function normalizeOptions(options) {
    const finite = (x, d) => (Number.isFinite(x) ? x : d);
    const gapMm = Math.max(0, finite(options.gapMm, 2)),
      marginMm = Math.max(0, finite(options.marginMm, 3));
    const offcutMinWidthMm = Math.max(1, finite(options.offcutMinWidthMm, 25.4));
    return {
      preserveOffcuts: options.preserveOffcuts !== false,
      offcutMinWidthMm,
      offcutMinLengthMm: Math.max(offcutMinWidthMm, finite(options.offcutMinLengthMm, 50.8)),
      offcutTrimMm: Math.max(0, finite(options.offcutTrimMm, 3)),
      maxOffcutsPerBoard: Math.max(1, Math.min(16, Math.floor(finite(options.maxOffcutsPerBoard, 8)))),
      grainAligned: options.grainAligned !== false,
      gapMm,
      marginMm,
      woodGapMm: Math.max(0, finite(options.woodGapMm, gapMm)),
      woodMarginMm: Math.max(0, finite(options.woodMarginMm, marginMm)),
      metalGapMm: Math.max(0, finite(options.metalGapMm, gapMm)),
      metalMarginMm: Math.max(0, finite(options.metalMarginMm, marginMm)),
      maxTrials: Math.max(1, Math.min(8, Math.floor(finite(options.maxTrials, 3)))),
      maxTimeMs: Math.max(100, Math.min(180000, finite(options.maxTimeMs, 15000))),
      polygonCandidates: Math.max(80, Math.min(4000, Math.floor(finite(options.polygonCandidates, 900)))),
      rectCandidates: Math.max(80, Math.min(4000, Math.floor(finite(options.rectCandidates, 900)))),
      onProgress: options.onProgress,
      isCancelled: options.isCancelled,
    };
  }
  function countAssemblies(parts, placements) {
    const groups = new Map();
    for (const p of parts) {
      const k = p.part.assemblyId;
      if (k !== undefined && k !== null) {
        if (!groups.has(k)) groups.set(k, new Set());
        groups.get(k).add(p.id);
      }
    }
    const placed = new Set(placements.map((p) => p.partId));
    return {
      requested: groups.size,
      complete: [...groups.values()].filter((ids) => [...ids].every((id) => placed.has(id))).length,
    };
  }
  function resultScore(r, prepared, config) {
    const placed = r.boards.flatMap((b) => b.placements),
      sets = countAssemblies(prepared, placed);
    const score = [
      -sets.complete,
      r.unplaced.length,
      r.boards.reduce((n, b) => n + b.lengthMm * b.widthMm, 0),
      r.boards.length,
    ];
    if (config.preserveOffcuts) {
      const summaries = r.boards.map((b) => offcutSummary(b, config, true));
      score.push(
        -summaries.reduce((n, o) => Math.max(n, o.largestOffcutUtility), 0),
        -summaries.reduce((n, o) => n + o.offcutUtility, 0),
        -summaries.reduce((n, o) => n + o.reusableOffcutAreaMm2, 0),
        summaries.reduce((n, o) => n + o.reusableOffcuts.length, 0),
      );
    }
    return score.concat(r.boards.reduce((n, b) => n + (b.usedMaxX || 0), 0));
  }
  async function pack(rawParts, rawStock, options = {}) {
    if (!Array.isArray(rawParts) || !Array.isArray(rawStock))
      throw new TypeError('Nesting needs part and stock arrays.');
    const start = now(),
      config = normalizeOptions(options || {}),
      warnings = [],
      prepared = prepareParts(rawParts),
      inventory = prepareStock(rawStock, warnings, prepared.parts, config),
      assemblyParts = rawParts.map((part, i) => ({ part: part || {}, id: String(part?.id ?? 'part-' + (i + 1)) })),
      stats = {
        requestedParts: rawParts.length,
        templateCount: prepared.templateCount,
        trialsCompleted: 0,
        candidatesTested: 0,
        collisionChecks: 0,
        compactionMoves: 0,
        compactionCandidates: 0,
        elapsedMs: 0,
      };
    let cancelled = false,
      timedOut = false,
      lastYield = now(),
      best = null,
      bestScore = null;
    const stopped = () => {
      if (typeof config.isCancelled === 'function' && config.isCancelled()) cancelled = true;
      if (now() - start >= config.maxTimeMs) timedOut = true;
      return cancelled || timedOut;
    };
    const checkpoint = async (force = false) => {
      if (force || now() - lastYield > 22) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = now();
      }
      return stopped();
    };
    const progress = (trial, placed, total) => {
      if (typeof config.onProgress === 'function')
        config.onProgress({
          phase: 'packing',
          trial: trial + 1,
          maxTrials: config.maxTrials,
          placedParts: placed,
          totalParts: total,
          bestPlacedParts: best ? rawParts.length - best.unplaced.length : 0,
          elapsedMs: now() - start,
          candidatesTested: stats.candidatesTested,
        });
    };
    const preflight = [],
      packable = [];
    for (const p of prepared.parts) {
      const matchingStock = inventory.filter((s) => matching(p, s));
      if (!matchingStock.length) {
        preflight.push({
          partId: p.id,
          part: p.part,
          reason: 'no-matching-stock',
          message: 'No available stock matches ' + p.materialKey + ' at ' + p.thicknessMm + ' mm.',
        });
        continue;
      }
      const fit = matchingStock.filter((s) => variantsFor(p, s, config).length);
      if (!fit.length) {
        preflight.push({
          partId: p.id,
          part: p.part,
          reason: config.grainAligned && p.grain !== null ? 'grain-fit' : 'too-large-for-stock',
          message:
            'No matching board fits this outline with the selected ' +
            (config.grainAligned && p.grain !== null ? 'grain direction, ' : '') +
            'edge margin and allowed rotations.',
        });
        continue;
      }
      packable.push({
        ...p,
        fitCount: fit.reduce((n, s) => n + s.quantity, 0),
        maxSpan: Math.max(p.template.bounds.width, p.template.bounds.height),
      });
    }
    async function findSlot(p, board, trial) {
      const failKey = p.template.key + '|' + p.grain + '|' + config.grainAligned;
      if (board._failed.get(failKey) === board.placements.length) return null;
      const variants = variantsFor(p, board, config, trial);
      let bestSlot = null;
      for (const v of variants) {
        // Placing at both margins is a lower bound for every monotone objective.
        const margin = board.edgeMarginMm ?? config.marginMm;
        if (bestSlot && !lexLess(candidateScore(v, margin, margin, board, trial), bestSlot.score)) continue;
        for (const poly of [false, true]) {
          if (poly && !board.placements.length) continue;
          const list = candidates(v, board, config, poly, trial);
          for (let i = 0; i < list.length; i++) {
            const candidate = list[i];
            if (bestSlot && !lexLess(candidate.score, bestSlot.score)) continue;
            stats.candidatesTested++;
            if (canPlace(v, candidate.x, candidate.y, board, board.partGapMm ?? config.gapMm, stats)) {
              bestSlot = { variant: v, ...candidate };
              break;
            }
            if ((i & 31) === 0 && (await checkpoint())) return bestSlot;
          }
        }
        if (await checkpoint()) return bestSlot;
      }
      if (!bestSlot) board._failed.set(failKey, board.placements.length);
      return bestSlot;
    }
    for (let trial = 0; trial < config.maxTrials; trial++) {
      if (stopped() && best) break;
      const boards = [],
        usedStock = new Map(),
        unplaced = [...prepared.invalid, ...preflight];
      const order = packable.slice().sort((a, b) => {
        const scarcity = a.fitCount - b.fitCount;
        if (scarcity) return scarcity;
        const size =
          trial % 3 === 0
            ? b.areaMm2 - a.areaMm2
            : trial % 3 === 1
              ? b.maxSpan - a.maxSpan
              : Math.max(b.template.bounds.width, b.template.bounds.height) /
                  Math.min(b.template.bounds.width, b.template.bounds.height) -
                Math.max(a.template.bounds.width, a.template.bounds.height) /
                  Math.min(a.template.bounds.width, a.template.bounds.height);
        return size || a.index - b.index;
      });
      let placedCount = 0;
      for (let i = 0; i < order.length; i++) {
        const p = order[i];
        if (stopped()) {
          for (const q of order.slice(i))
            unplaced.push({
              partId: q.id,
              part: q.part,
              reason: cancelled ? 'cancelled' : 'time-budget',
              message: cancelled
                ? 'Packing was cancelled before this part was placed.'
                : 'The search time budget ended before this part was placed.',
            });
          break;
        }
        let selected = null;
        for (const b of boards.filter((b) => matching(p, b))) {
          const slot = await findSlot(p, b, trial);
          if (slot) {
            const length = Math.max(b.usedMaxX || 0, slot.x + slot.variant.width),
              score = [0, length - (b.usedMaxX || 0), length, b.areaMm2 || b.lengthMm * b.widthMm];
            if (!selected || lexLess(score, selected.score)) selected = { board: b, slot, score };
          }
          if (stopped()) break;
        }
        if (!selected && !stopped()) {
          const available = inventory
            .filter((s) => matching(p, s) && (usedStock.get(s.key) || 0) < s.quantity)
            .sort((a, b) => a.areaMm2 - b.areaMm2 || a.widthMm - b.widthMm || a.rowIndex - b.rowIndex);
          for (const stock of available) {
            const ordinal = (usedStock.get(stock.key) || 0) + 1,
              b = {
                ...stock,
                id: stock.boardIdBase + '--' + ordinal,
                stockId: stock.id,
                stockRowIndex: stock.rowIndex,
                stockOrdinal: ordinal,
                placements: [],
                usedMaxX: 0,
                usedMaxY: 0,
                _failed: new Map(),
              };
            const slot = await findSlot(p, b, trial);
            if (slot) {
              selected = { board: b, slot, score: [1, stock.areaMm2, slot.score[0]], newStock: stock };
              break;
            }
            if (stopped()) break;
          }
        }
        if (selected) {
          const b = selected.board;
          if (selected.newStock) {
            boards.push(b);
            usedStock.set(selected.newStock.key, b.stockOrdinal);
          }
          const placement = publicPlacement(p, selected.slot, b, config);
          b.placements.push(placement);
          b.usedMaxX = Math.max(b.usedMaxX, placement.bounds.maxX);
          b.usedMaxY = Math.max(b.usedMaxY, placement.bounds.maxY);
          placedCount++;
        } else
          unplaced.push({
            partId: p.id,
            part: p.part,
            reason: cancelled ? 'cancelled' : timedOut ? 'time-budget' : 'not-placed',
            message: cancelled
              ? 'Packing was cancelled.'
              : timedOut
                ? 'The packing time budget ended.'
                : 'No placement was found in the remaining matching stock under the chosen spacing and rotation constraints.',
          });
        progress(trial, placedCount, order.length);
        if (await checkpoint()) continue;
      }
      if (config.preserveOffcuts && !cancelled && !timedOut) {
        const deadline = Math.min(
          start + config.maxTimeMs,
          now() + Math.min(900, (config.maxTimeMs / config.maxTrials) * 0.2),
        );
        if (typeof config.onProgress === 'function')
          config.onProgress({
            phase: 'compacting',
            trial: trial + 1,
            maxTrials: config.maxTrials,
            placedParts: placedCount,
            totalParts: order.length,
          });
        for (const b of boards) {
          if (now() > deadline || (await checkpoint())) break;
          await compactBoard(b, config, stats, checkpoint, deadline);
        }
      }
      const attempt = { boards, unplaced },
        score = resultScore(attempt, assemblyParts, config);
      if (!best || lexLess(score, bestScore)) {
        best = attempt;
        bestScore = score;
      }
      if (!cancelled && !timedOut) stats.trialsCompleted++;
      if (cancelled || timedOut) break;
      await checkpoint(true);
    }
    best = best || {
      boards: [],
      unplaced: [
        ...prepared.invalid,
        ...preflight,
        ...packable.map((p) => ({
          partId: p.id,
          part: p.part,
          reason: cancelled ? 'cancelled' : 'time-budget',
          message: 'Packing did not complete.',
        })),
      ],
    };
    const boards = best.boards.map((b) => publicBoard(b, config.marginMm, config)),
      placements = boards.flatMap((b) => b.placements),
      assemblies = countAssemblies(assemblyParts, placements);
    Object.assign(stats, {
      placedParts: placements.length,
      unplacedParts: best.unplaced.length,
      boardsUsed: boards.length,
      elapsedMs: now() - start,
      boardAreaMm2: boards.reduce((n, b) => n + b.areaMm2, 0),
      partAreaMm2: boards.reduce((n, b) => n + b.usedAreaMm2, 0),
      reusableOffcutAreaMm2: boards.reduce((n, b) => n + b.reusableOffcutAreaMm2, 0),
      largestOffcutAreaMm2: boards.reduce((n, b) => Math.max(n, b.largestOffcutAreaMm2), 0),
      reusableOffcuts: boards.reduce((n, b) => n + b.reusableOffcuts.length, 0),
      assembliesRequested: assemblies.requested,
      assembliesComplete: assemblies.complete,
      cancelled,
      timedOut,
    });
    if (timedOut)
      warnings.push('The time budget ended. The best valid layout found is retained; further search may improve it.');
    if (cancelled) warnings.push('Packing was cancelled. The best layout found before cancellation is retained.');
    const result = {
      status: cancelled ? 'cancelled' : best.unplaced.length ? 'partial' : 'complete',
      boards,
      unplaced: best.unplaced,
      stats,
      warnings,
      settings: {
        preserveOffcuts: config.preserveOffcuts,
        offcutMinWidthMm: config.offcutMinWidthMm,
        offcutMinLengthMm: config.offcutMinLengthMm,
        offcutTrimMm: config.offcutTrimMm,
        maxOffcutsPerBoard: config.maxOffcutsPerBoard,
        grainAligned: config.grainAligned,
        gapMm: config.gapMm,
        marginMm: config.marginMm,
        woodGapMm: config.woodGapMm,
        woodMarginMm: config.woodMarginMm,
        metalGapMm: config.metalGapMm,
        metalMarginMm: config.metalMarginMm,
        maxTrials: config.maxTrials,
        maxTimeMs: config.maxTimeMs,
      },
      method:
        'Bounded polygon nesting with rectangle-aware remnant scoring and cooperative compaction; best heuristic found, not a guaranteed optimum.',
      notes: [
        'Material species and thickness are matched exactly; stock is finite.',
        'Holes are conservatively unavailable for nesting additional parts.',
        'Grain alignment preserves direction in assembly; it does not guarantee continuous grain figure or bookmatching.',
        'No common-line cutting or automatic kerf compensation is applied.',
        'Reusable rectangles are conservative estimates outside expanded part bounds; physically separate and measure them before adding to inventory.',
        'Trim reserves are nominal clear material, not measured saw or laser kerf. Remnant rectangles are preview guides only and do not add machine cut paths.',
      ],
    };
    result.validation = validate(result);
    if (!result.validation.valid) {
      result.status = 'invalid';
      warnings.push('Final nesting validation failed. Do not export this layout.');
    }
    if (typeof config.onProgress === 'function')
      config.onProgress({ phase: 'complete', ...stats, status: result.status });
    return result;
  }
  function transformLoops(loops, m) {
    return loops.map((loop) => loop.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]));
  }
  function validate(result, options = {}) {
    if (!result || typeof result !== 'object')
      return { valid: false, issues: ['No nesting result is available.'], checkedParts: 0 };
    const fallbackGap = result.settings?.gapMm ?? 2,
      fallbackMargin = result.settings?.marginMm ?? 3,
      issues = [],
      seen = new Set(),
      boardIds = new Set();
    if (!Array.isArray(result.boards)) issues.push('No board array is available.');
    for (const board of Array.isArray(result.boards) ? result.boards : []) {
      if (!board || typeof board !== 'object') {
        issues.push('Invalid board record.');
        continue;
      }
      const gap = Number.isFinite(options.gapMm) ? options.gapMm : (board.partGapMm ?? fallbackGap),
        margin = Number.isFinite(options.marginMm) ? options.marginMm : (board.edgeMarginMm ?? fallbackMargin);
      if (!Number.isFinite(gap) || gap < 0 || !Number.isFinite(margin) || margin < 0) {
        issues.push('Part gap and board margin must be finite and nonnegative: ' + board.id);
        continue;
      }
      if (boardIds.has(board.id)) issues.push('Board ID is not unique: ' + board.id);
      boardIds.add(board.id);
      if (
        ![board.lengthMm, board.widthMm, board.thicknessMm].every((x) => Number.isFinite(x) && x > 0) ||
        !board.materialKey
      )
        issues.push('Invalid board dimensions or material: ' + board.id);
      if (!Array.isArray(board.placements)) {
        issues.push('Invalid placement array: ' + board.id);
        continue;
      }
      const prepared = [];
      for (const p of board.placements) {
        if (!p || !p.part || typeof p.part !== 'object') {
          issues.push('A placed part is missing its source geometry.');
          continue;
        }
        if (seen.has(p.partId)) issues.push('Part placed more than once: ' + p.partId);
        seen.add(p.partId);
        if (
          p.part.materialKey !== board.materialKey ||
          !Number.isFinite(p.part.thicknessMm) ||
          Math.abs(p.part.thicknessMm - board.thicknessMm) > 1e-6
        )
          issues.push('Material/thickness mismatch: ' + p.partId);
        if (!Array.isArray(p.transform) || p.transform.length !== 6 || !p.transform.every(Number.isFinite)) {
          issues.push('Invalid transform: ' + p.partId);
          continue;
        }
        const m = p.transform,
          det = m[0] * m[3] - m[1] * m[2];
        if (
          Math.abs(det - 1) > 1e-6 ||
          Math.abs(Math.hypot(m[0], m[1]) - 1) > 1e-6 ||
          Math.abs(Math.hypot(m[2], m[3]) - 1) > 1e-6
        )
          issues.push('Transform changes scale or handedness: ' + p.partId);
        const actualAngle = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
        if (Number.isFinite(p.rotationDeg)) {
          const d = mod(actualAngle - p.rotationDeg);
          if (Math.min(d, 360 - d) > 1e-5)
            issues.push('Rotation metadata disagrees with the SVG transform: ' + p.partId);
        }
        const grainLocked =
          result.settings?.grainAligned !== false &&
          p.part.grainConstrained !== false &&
          Number.isFinite(p.part.grainAngleDeg);
        if (grainLocked) {
          const desired = board.grainAxis === 'width' ? 90 : 0,
            d = mod(p.part.grainAngleDeg + actualAngle - desired, 180);
          if (Math.min(d, 180 - d) > 1e-5) issues.push('Grain direction mismatch: ' + p.partId);
        }
        try {
          const source = p.part.nestingLoops || p.part.outlineLoops;
          if (!Array.isArray(source) || !source.length) throw new Error('No occupied contour is available.');
          const clean = source.map(cleanLoop);
          clean.forEach(assertSimple);
          const loops = transformLoops(clean, m),
            s = shape(loops),
            b = s.bounds;
          if (
            b.minX < margin - 1e-5 ||
            b.minY < margin - 1e-5 ||
            b.maxX > board.lengthMm - margin + 1e-5 ||
            b.maxY > board.widthMm - margin + 1e-5
          )
            issues.push('Part crosses the usable board boundary: ' + p.partId);
          for (const old of prepared)
            if (shapesOverlap(s, 0, 0, old.shape, 0, 0, gap))
              issues.push('Parts overlap or violate the part gap: ' + old.id + ' / ' + p.partId);
          prepared.push({ id: p.partId, shape: s, bounds: b });
        } catch (error) {
          issues.push('Invalid geometry for ' + p.partId + ': ' + error.message);
        }
      }
      const offcuts = board.reusableOffcuts,
        offcutIds = new Set(),
        offcutBounds = [];
      if (offcuts !== undefined && !Array.isArray(offcuts)) issues.push('Invalid reusable-offcut list: ' + board.id);
      for (const r of Array.isArray(offcuts) ? offcuts : []) {
        if (
          !r ||
          ![
            r.xMm,
            r.yMm,
            r.lengthMm,
            r.widthMm,
            r.thicknessMm,
            r.trimReserveMm,
            r.separationReserveMm,
            r.areaMm2,
          ].every(Number.isFinite) ||
          r.lengthMm <= 0 ||
          r.widthMm <= 0 ||
          r.trimReserveMm < margin - EPS ||
          r.separationReserveMm < 0
        ) {
          issues.push('Invalid reusable-offcut rectangle: ' + board.id);
          continue;
        }
        if (!r.id || offcutIds.has(r.id)) {
          issues.push('Reusable-offcut ID is missing or duplicated: ' + board.id);
          continue;
        }
        offcutIds.add(r.id);
        const rb = { minX: r.xMm, minY: r.yMm, maxX: r.xMm + r.lengthMm, maxY: r.yMm + r.widthMm };
        if (rb.minX < -EPS || rb.minY < -EPS || rb.maxX > board.lengthMm + EPS || rb.maxY > board.widthMm + EPS)
          issues.push('Reusable offcut crosses the board edge: ' + r.id);
        if (!usefulRect(rb, normalizeOptions(result.settings || {})))
          issues.push('Reusable offcut is below the selected minimum dimensions: ' + r.id);
        if (
          r.materialKey !== board.materialKey ||
          Math.abs(r.thicknessMm - board.thicknessMm) > EPS ||
          r.grainAxis !== board.grainAxis ||
          r.sourceBoardId !== board.id ||
          r.sourceStockId !== (board.stockId ?? board.id) ||
          r.estimated !== true
        )
          issues.push('Reusable-offcut source metadata mismatch: ' + r.id);
        if (Math.abs(r.areaMm2 - r.lengthMm * r.widthMm) > 1e-4)
          issues.push('Reusable-offcut area metadata mismatch: ' + r.id);
        for (const p of prepared) {
          const b = p.bounds,
            reserve = r.trimReserveMm;
          if (
            rectIntersects(rb, {
              minX: b.minX - reserve,
              minY: b.minY - reserve,
              maxX: b.maxX + reserve,
              maxY: b.maxY + reserve,
            })
          )
            issues.push('Reusable offcut conflicts with occupied part bounds or trim reserve: ' + r.id + ' / ' + p.id);
        }
        for (const old of offcutBounds) {
          const reserve = Math.max(r.separationReserveMm, old.reserve);
          if (
            rectIntersects(rb, {
              minX: old.b.minX - reserve,
              minY: old.b.minY - reserve,
              maxX: old.b.maxX + reserve,
              maxY: old.b.maxY + reserve,
            })
          )
            issues.push('Reusable offcuts overlap or share a separation strip: ' + old.id + ' / ' + r.id);
        }
        offcutBounds.push({ id: r.id, b: rb, reserve: r.separationReserveMm });
      }
      if (Array.isArray(offcuts)) {
        const sum = offcuts.reduce((n, r) => n + (Number.isFinite(r?.areaMm2) ? r.areaMm2 : 0), 0),
          largest = offcuts.reduce((n, r) => Math.max(n, Number.isFinite(r?.areaMm2) ? r.areaMm2 : 0), 0);
        if (
          board.reusableOffcutAreaMm2 !== undefined &&
          (!Number.isFinite(board.reusableOffcutAreaMm2) || Math.abs(board.reusableOffcutAreaMm2 - sum) > 1e-4)
        )
          issues.push('Reusable-offcut total area mismatch: ' + board.id);
        if (
          board.largestOffcutAreaMm2 !== undefined &&
          (!Number.isFinite(board.largestOffcutAreaMm2) || Math.abs(board.largestOffcutAreaMm2 - largest) > 1e-4)
        )
          issues.push('Largest reusable-offcut area mismatch: ' + board.id);
      }
    }
    const allIds = new Set(seen);
    for (const p of result.unplaced || []) {
      if (p.reason === 'invalid-geometry') issues.push('Invalid requested geometry for ' + p.partId + ': ' + p.message);
      if (allIds.has(p.partId)) issues.push('Part ID appears more than once in the requested layout: ' + p.partId);
      allIds.add(p.partId);
    }
    if (Number.isFinite(result.stats?.requestedParts) && allIds.size !== result.stats.requestedParts)
      issues.push('Requested part count does not match the placed and unplaced parts.');
    return { valid: issues.length === 0, issues, checkedParts: seen.size };
  }
  global.FabricationNesting = { pack, validate, estimateOffcuts, transformLoops, area, bounds, version: '2.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.FabricationNesting;
})(typeof window === 'undefined' ? globalThis : window);

/* Logo Sculpture Studio: board-based fabrication files, independent of renderer. */
(function (root) {
  'use strict';

  const VERSION = '27.0';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PALETTE = [
    '#000000',
    '#0000ff',
    '#336699',
    '#00ffff',
    '#00ff00',
    '#009933',
    '#006633',
    '#999933',
    '#996633',
    '#663300',
    '#660066',
    '#9900cc',
    '#ff00ff',
    '#ff6600',
    '#ffff00',
  ];
  const PREVIEW_COLORS = ['#0284c7', '#d97706', '#7c3aed', '#059669', '#dc2626', '#0891b2', '#c026d3', '#65a30d'];
  const SOURCES = {
    equipment: 'https://lab64.stanford.edu/tools-equipment',
    wood: 'https://lab64.stanford.edu/tools-equipment/trotec-sp500-laser-cutter',
    metal: 'https://lab64.stanford.edu/tools-equipment/fablight-fl4500-laser-cutter',
    fabcreator: 'https://maker-hub.georgefox.edu/w/images/d/d2/FabCreator_Manual_v3.0.pdf',
    jobcontrol: 'https://www.troteclaser.com/en/laser-machines/jobcontrol',
    hairline: 'https://wiki.inkscape.org/wiki/InkscapeSVG',
    trotec:
      'https://www.troteclaser.com/static/images/Landingpage/TLI/2021-03-02-starting-a-laser-business/Starting_a_Laser_Business_eBook_TLI_2021.pdf',
  };

  function finite(value, label) {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error('Export: ' + label + ' must be a finite number.');
    return n;
  }
  function fmt(value) {
    const n = finite(value, 'coordinate');
    return String(Math.abs(n) < 0.0000005 ? 0 : Math.round(n * 1e6) / 1e6);
  }
  function xml(value) {
    return String(value == null ? '' : value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
    );
  }
  function slug(value) {
    return (
      String(value == null ? 'unnamed' : value)
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/^[-.]+|[-.]+$/g, '')
        .slice(0, 100) || 'unnamed'
    );
  }
  function pad(value) {
    return String(value).padStart(3, '0');
  }
  function point(p) {
    return Array.isArray(p)
      ? [finite(p[0], 'point x'), finite(p[1], 'point y')]
      : [finite(p.x, 'point x'), finite(p.y, 'point y')];
  }
  function matrix(m) {
    if (!Array.isArray(m) || m.length !== 6)
      throw new Error('Export: every placed part needs its exact six-value nesting transform.');
    const a = m.map((n, i) => finite(n, 'transform[' + i + ']'));
    const u = Math.hypot(a[0], a[1]),
      v = Math.hypot(a[2], a[3]);
    if (Math.abs(u - 1) > 1e-6 || Math.abs(v - 1) > 1e-6 || Math.abs(a[0] * a[2] + a[1] * a[3]) > 1e-6) {
      throw new Error('Export: part transforms must preserve physical size; scaling or shear is not allowed.');
    }
    return a;
  }
  function apply(m, p) {
    const q = point(p);
    return [m[0] * q[0] + m[2] * q[1] + m[4], m[1] * q[0] + m[3] * q[1] + m[5]];
  }
  function multiply(a, b) {
    return [
      a[0] * b[0] + a[2] * b[1],
      a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3],
      a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4],
      a[1] * b[4] + a[3] * b[5] + a[5],
    ];
  }
  function flipMatrix(board, axis) {
    return axis === 'y' ? [1, 0, 0, -1, 0, board.widthMm] : [-1, 0, 0, 1, board.lengthMm, 0];
  }
  function transformedLoops(op, m) {
    return (op.loops || []).map((raw) => {
      const source = Array.isArray(raw) ? raw : raw.points;
      if (!Array.isArray(source) || source.length < 3)
        throw new Error('Export: a closed operation contour requires at least three vertices.');
      const loop = source.map((p) => apply(m, p));
      if (
        loop.length > 3 &&
        Math.hypot(loop[0][0] - loop[loop.length - 1][0], loop[0][1] - loop[loop.length - 1][1]) < 1e-9
      )
        loop.pop();
      return loop;
    });
  }
  function sourceCircles(op) {
    if (Array.isArray(op.circles)) return op.circles;
    if (Array.isArray(op.centers) && Number.isFinite(Number(op.diameterMm)))
      return op.centers.map((p) => ({ cx: point(p)[0], cy: point(p)[1], r: Number(op.diameterMm) / 2 }));
    return [];
  }
  function transformedCircles(op, m) {
    return sourceCircles(op).map((c) => {
      const p = apply(m, [c.cx == null ? c.x : c.cx, c.cy == null ? c.y : c.cy]);
      const r = finite(c.r == null ? c.radiusMm : c.r, 'circle radius');
      if (r <= 0) throw new Error('Export: circle radius must be positive.');
      return { cx: p[0], cy: p[1], r };
    });
  }
  function loopPath(loop) {
    return 'M' + loop.map((p) => fmt(p[0]) + ',' + fmt(p[1])).join('L') + 'Z';
  }
  function circlePath(c) {
    return (
      'M' +
      fmt(c.cx - c.r) +
      ',' +
      fmt(c.cy) +
      'a' +
      fmt(c.r) +
      ',' +
      fmt(c.r) +
      ' 0 1 0 ' +
      fmt(2 * c.r) +
      ',0a' +
      fmt(c.r) +
      ',' +
      fmt(c.r) +
      ' 0 1 0 ' +
      fmt(-2 * c.r) +
      ',0Z'
    );
  }
  function geometryPath(op, m) {
    return transformedLoops(op, m).map(loopPath).concat(transformedCircles(op, m).map(circlePath)).join(' ');
  }
  function loopKey(loop) {
    const pts = loop.map((p) => fmt(p[0]) + ',' + fmt(p[1]));
    return pts
      .map((p, i) => [p, pts[(i + 1) % pts.length]].sort().join('~'))
      .sort()
      .join('|');
  }
  function cutGeometry(records) {
    const loops = [],
      circles = [],
      seen = new Set();
    let duplicateContoursRemoved = 0;
    for (const rec of records.filter((r) => r.op.kind === 'cut' && !r.op.manual)) {
      for (const loop of transformedLoops(rec.op, rec.matrix)) {
        const key = 'L' + loopKey(loop);
        if (seen.has(key)) {
          duplicateContoursRemoved++;
          continue;
        }
        seen.add(key);
        loops.push({ points: loop, partId: rec.partId });
      }
      for (const c of transformedCircles(rec.op, rec.matrix)) {
        const key = 'C' + [c.cx, c.cy, c.r].map(fmt).join(',');
        if (seen.has(key)) {
          duplicateContoursRemoved++;
          continue;
        }
        seen.add(key);
        circles.push(Object.assign({ partId: rec.partId }, c));
      }
    }
    return { loops, circles, duplicateContoursRemoved };
  }
  function cutMarkup(geometry) {
    const style = 'fill="none" stroke="#ff0000" stroke-width="0.001" opacity="1" style="-inkscape-stroke:hairline"';
    return geometry.loops
      .map((l) => '<path data-part-id="' + xml(l.partId) + '" ' + style + ' d="' + loopPath(l.points) + '"/>')
      .concat(
        geometry.circles.map(
          (c) =>
            '<circle data-part-id="' +
            xml(c.partId) +
            '" ' +
            style +
            ' cx="' +
            fmt(c.cx) +
            '" cy="' +
            fmt(c.cy) +
            '" r="' +
            fmt(c.r) +
            '"/>',
        ),
      )
      .join('\n');
  }
  function svg(board, title, contents, desc) {
    return (
      '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="' +
      SVG_NS +
      '" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
      fmt(board.lengthMm) +
      'mm" height="' +
      fmt(board.widthMm) +
      'mm" viewBox="0 0 ' +
      fmt(board.lengthMm) +
      ' ' +
      fmt(board.widthMm) +
      '">\n<title>' +
      xml(title) +
      '</title>\n<desc>' +
      xml(desc || 'Full physical scale. One SVG user unit equals one millimeter.') +
      '</desc>\n' +
      contents +
      '\n</svg>\n'
    );
  }
  function recordsFor(board, side, axis) {
    const records = [];
    for (const placement of board.placements) {
      const m = matrix(placement.transform),
        part = placement.part;
      for (const op of part.operations || []) {
        if ((op.side || 'primary') !== side) continue;
        const kind = String(op.kind || '');
        if (
          !['cut', 'pocket', 'drill', 'countersink', 'engrave-image', 'engrave', 'manual'].includes(kind) &&
          !op.manual
        )
          throw new Error('Export: unsupported operation ' + kind + ' on ' + (part.label || placement.partId) + '.');
        records.push({
          op,
          part,
          partId: placement.partId || part.id,
          matrix: side === 'secondary' ? multiply(flipMatrix(board, axis), m) : m,
          placement,
        });
      }
    }
    return records;
  }
  function depthOf(rec) {
    const d = finite(rec.op.depthMm, 'pocket depth');
    if (d < 0 || d > Number(rec.part.thicknessMm) + 1e-5)
      throw new Error('Export: pocket depth is outside the part thickness.');
    return Number(fmt(d));
  }
  function imageMarkup(rec) {
    const img = rec.op.image;
    if (!img || !img.dataUrl) throw new Error('Export: an image engraving is missing its captured PNG.');
    const data = String(img.dataUrl).replace(/[\r\n]/g, '');
    if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data))
      throw new Error('Export: wordmark engraving must be an embedded PNG, never an external image URL.');
    const corners = img.corners;
    if (!Array.isArray(corners) || corners.length !== 4)
      throw new Error('Export: image engraving needs four exact primary-face corners.');
    const p = corners.map((c) => apply(rec.matrix, c));
    if (Math.hypot(p[1][0] + p[3][0] - p[0][0] - p[2][0], p[1][1] + p[3][1] - p[0][1] - p[2][1]) > 1e-4)
      throw new Error('Export: raster image corners must form a parallelogram.');
    const w = finite(img.widthMm, 'image width'),
      h = finite(img.heightMm, 'image height');
    if (w <= 0 || h <= 0) throw new Error('Export: raster image dimensions must be positive.');
    const m = [
      (p[1][0] - p[0][0]) / w,
      (p[1][1] - p[0][1]) / w,
      (p[3][0] - p[0][0]) / h,
      (p[3][1] - p[0][1]) / h,
      p[0][0],
      p[0][1],
    ];
    return (
      '<image data-part-id="' +
      xml(rec.partId) +
      '" x="0" y="0" width="' +
      fmt(w) +
      '" height="' +
      fmt(h) +
      '" preserveAspectRatio="none" opacity="1" transform="matrix(' +
      m.map(fmt).join(' ') +
      ')" xlink:href="' +
      data +
      '"/>'
    );
  }
  function machineJobs(board, prefix, side, axis, files) {
    const records = recordsFor(board, side, axis);
    const cuts = cutGeometry(records);
    const pockets = records.filter((r) => r.op.kind === 'pocket' && !r.op.manual);
    const images = records.filter((r) => r.op.kind === 'engrave-image' && !r.op.manual);
    const depths = Array.from(new Set(pockets.map(depthOf))).sort((a, b) => a - b);
    const colors = images.length ? PALETTE.filter((c) => c !== '#000000') : PALETTE;
    const hasCuts = cuts.loops.length + cuts.circles.length > 0;
    const jobs = [];
    function addJob(suffix, chosenDepths, includeImages, includeCuts) {
      const depthColors = chosenDepths.map((depth, i) => ({
        color: colors[i],
        process: 'Engrave',
        targetDepthMm: depth,
      }));
      const depthMap = new Map(depthColors.map((v) => [v.targetDepthMm, v.color]));
      const mapping = depthColors.slice();
      const body = [];
      if (includeImages) {
        body.push(...images.map(imageMarkup));
        if (images.length)
          mapping.push({
            color: '#000000',
            process: 'Engrave',
            targetDepthMm: null,
            purpose: 'Surface wordmark; calibrate separately',
          });
      }
      for (const rec of pockets)
        if (depthMap.has(depthOf(rec))) {
          const d = geometryPath(rec.op, rec.matrix);
          if (!d) throw new Error('Export: a pocket operation has no closed engraving region.');
          body.push(
            '<path data-part-id="' +
              xml(rec.partId) +
              '" data-target-depth-mm="' +
              fmt(depthOf(rec)) +
              '" fill="' +
              depthMap.get(depthOf(rec)) +
              '" fill-rule="evenodd" stroke="none" opacity="1" d="' +
              d +
              '"/>',
          );
        }
      if (includeCuts && hasCuts) {
        body.push(cutMarkup(cuts));
        mapping.push({ color: '#ff0000', process: 'Cut', purpose: 'Through-cut contours; inner geometry first' });
      }
      if (!body.length) return;
      const name = prefix + '_' + side + suffix + '.svg';
      files.push({
        name,
        mime: 'image/svg+xml',
        text: svg(
          board,
          side + ' face: ' + board.id,
          body.join('\n'),
          'Machine geometry only; no board outline, labels, drill marks, or registration cuts. Set JobControl processes from manifest. Pocket depths are targets requiring measured calibration.',
        ),
      });
      jobs.push({
        name,
        side,
        colorProcesses: mapping,
        includesThroughCuts: includeCuts && hasCuts,
        duplicateContoursRemoved: includeCuts ? cuts.duplicateContoursRemoved : 0,
      });
    }
    if (depths.length <= colors.length) addJob('', depths, true, true);
    else {
      // Keep all engraving before the final cut file if more colors are needed.
      let n = 1;
      for (let i = 0; i < depths.length; i += colors.length)
        addJob('_' + pad(n++) + '_engrave', depths.slice(i, i + colors.length), i === 0, false);
      if (hasCuts) addJob('_' + pad(n) + '_cut', [], false, true);
    }
    return jobs;
  }
  function dxf(board, geometry) {
    const out = [];
    function code(c, v) {
      out.push(String(c), String(v));
    }
    code(0, 'SECTION');
    code(2, 'HEADER');
    code(9, '$ACADVER');
    code(1, 'AC1009');
    code(9, '$INSUNITS');
    code(70, 4);
    code(9, '$MEASUREMENT');
    code(70, 1);
    code(0, 'ENDSEC');
    code(0, 'SECTION');
    code(2, 'TABLES');
    code(0, 'TABLE');
    code(2, 'LAYER');
    code(70, 1);
    code(0, 'LAYER');
    code(2, 'CUT');
    code(70, 0);
    code(62, 1);
    code(6, 'CONTINUOUS');
    code(0, 'ENDTAB');
    code(0, 'ENDSEC');
    code(0, 'SECTION');
    code(2, 'ENTITIES');
    for (const loop of geometry.loops) {
      code(0, 'POLYLINE');
      code(8, 'CUT');
      code(66, 1);
      code(10, 0);
      code(20, 0);
      code(30, 0);
      code(70, 1);
      for (const p of loop.points) {
        code(0, 'VERTEX');
        code(8, 'CUT');
        code(10, fmt(p[0]));
        code(20, fmt(board.widthMm - p[1]));
        code(30, 0);
        code(70, 0);
      }
      code(0, 'SEQEND');
      code(8, 'CUT');
    }
    for (const c of geometry.circles) {
      code(0, 'CIRCLE');
      code(8, 'CUT');
      code(10, fmt(c.cx));
      code(20, fmt(board.widthMm - c.cy));
      code(30, 0);
      code(40, fmt(c.r));
    }
    code(0, 'ENDSEC');
    code(0, 'EOF');
    return out.join('\r\n') + '\r\n';
  }
  function metalJobs(board, prefix, files) {
    const records = recordsFor(board, 'primary', 'x');
    const geometry = cutGeometry(records);
    if (!geometry.loops.length && !geometry.circles.length) return [];
    const materialUnselected = board.placements.some((p) => unselectedShim(p.part));
    const svgName = prefix + '_cut.svg',
      dxfName = prefix + '_cut_mm_R12.dxf';
    files.push({
      name: svgName,
      mime: 'image/svg+xml',
      text: svg(
        board,
        (materialUnselected ? 'Unselected shim material — dimensional template: ' : 'Metal cut geometry: ') + board.id,
        cutMarkup(geometry),
        materialUnselected
          ? 'Dimensional template only. Shim material/alloy and fabrication process have not been selected. This is not an approved Fablight job or a laser recipe.'
          : 'Metal contour source in mm. Lab64 Fablight workflow uses the companion DXF in FabCreator, not direct SVG import.',
      ),
    });
    files.push({ name: dxfName, mime: 'application/dxf', text: dxf(board, geometry) });
    return [
      {
        name: svgName,
        side: 'primary',
        purpose: materialUnselected
          ? 'Dimensional shim template; select material and fabrication method'
          : 'Metal source contours',
        companion: dxfName,
        requiresMaterialSelection: materialUnselected,
        templateOnly: materialUnselected,
        duplicateContoursRemoved: geometry.duplicateContoursRemoved,
      },
      {
        name: dxfName,
        side: 'primary',
        purpose: materialUnselected
          ? 'Generic DXF R12 dimensional template; no material or machine process selected'
          : 'Import DXF R12 to FabCreator 2.2; explicitly select millimeters',
        requiresMaterialSelection: materialUnselected,
        templateOnly: materialUnselected,
        includesThroughCuts: !materialUnselected,
      },
    ];
  }
  function partId(p, fallback) {
    return String(p.id || p.partId || fallback || 'part');
  }
  function placementBounds(placement) {
    const loops =
      placement.part.outlineLoops ||
      placement.part.nestingLoops ||
      (placement.part.operations || []).filter((o) => o.kind === 'cut').flatMap((o) => o.loops || []);
    const pts = transformedLoops({ loops }, matrix(placement.transform)).flat();
    if (!pts.length) throw new Error('Export: placed part has no visible closed outline.');
    return {
      minX: Math.min(...pts.map((p) => p[0])),
      minY: Math.min(...pts.map((p) => p[1])),
      maxX: Math.max(...pts.map((p) => p[0])),
      maxY: Math.max(...pts.map((p) => p[1])),
    };
  }
  function preview(board, axis, manualOnly, side) {
    const extraHeight = 18 + Math.ceil(board.placements.length / 2) * 5;
    const page = { lengthMm: board.lengthMm, widthMm: board.widthMm + extraHeight };
    const body = [
      '<rect x="0" y="0" width="' +
        fmt(board.lengthMm) +
        '" height="' +
        fmt(board.widthMm) +
        '" fill="#f8fafc" stroke="#64748b" stroke-width="0.3"/>',
    ];
    if (!manualOnly && side !== 'secondary')
      for (const [index, r] of (board.reusableOffcuts || []).entries()) {
        body.push(
          '<g data-guide="reusable-offcut"><rect x="' +
            fmt(r.xMm) +
            '" y="' +
            fmt(r.yMm) +
            '" width="' +
            fmt(r.lengthMm) +
            '" height="' +
            fmt(r.widthMm) +
            '" fill="#86efac" fill-opacity="0.25" stroke="#15803d" stroke-dasharray="2 2" stroke-width="0.3"/><text x="' +
            fmt(r.xMm + r.lengthMm / 2) +
            '" y="' +
            fmt(r.yMm + r.widthMm / 2) +
            '" text-anchor="middle" font-size="3" fill="#166534">Offcut ' +
            (index + 1) +
            '</text></g>',
        );
      }
    const records = recordsFor(board, side || 'primary', axis);
    for (let i = 0; i < board.placements.length; i++) {
      const pl = board.placements[i],
        m = side === 'secondary' ? multiply(flipMatrix(board, axis), matrix(pl.transform)) : matrix(pl.transform);
      const loops =
        pl.part.outlineLoops ||
        pl.part.nestingLoops ||
        (pl.part.operations || []).filter((o) => o.kind === 'cut').flatMap((o) => o.loops || []);
      const d = geometryPath({ loops }, m);
      body.push(
        '<path d="' +
          d +
          '" fill="' +
          (manualOnly ? '#e2e8f0' : PREVIEW_COLORS[i % PREVIEW_COLORS.length]) +
          '" fill-opacity="0.24" fill-rule="evenodd" stroke="' +
          (manualOnly ? '#94a3b8' : PREVIEW_COLORS[i % PREVIEW_COLORS.length]) +
          '" stroke-width="0.3"/>',
      );
      const b = placementBounds(pl),
        mid =
          side === 'secondary'
            ? apply(flipMatrix(board, axis), [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2])
            : [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
      body.push(
        '<text x="' +
          fmt(mid[0]) +
          '" y="' +
          fmt(mid[1]) +
          '" font-size="3.4" text-anchor="middle" dominant-baseline="middle" fill="#0f172a">' +
          (i + 1) +
          '</text>',
      );
    }
    const manual = [];
    for (const rec of records) {
      if (rec.op.kind === 'pocket' && !manualOnly)
        body.push(
          '<path d="' +
            geometryPath(rec.op, rec.matrix) +
            '" fill="#f59e0b" fill-opacity="0.45" fill-rule="evenodd" stroke="#92400e" stroke-width="0.2"/>',
        );
      if (rec.op.manual || ['drill', 'countersink', 'manual', 'engrave'].includes(rec.op.kind)) {
        const cs = transformedCircles(rec.op, rec.matrix);
        for (const c of cs) {
          const t = Math.max(1, c.r + 0.8);
          body.push(
            '<circle cx="' +
              fmt(c.cx) +
              '" cy="' +
              fmt(c.cy) +
              '" r="' +
              fmt(c.r) +
              '" fill="none" stroke="#166534" stroke-width="0.25"/><path d="M' +
              fmt(c.cx - t) +
              ',' +
              fmt(c.cy) +
              'H' +
              fmt(c.cx + t) +
              'M' +
              fmt(c.cx) +
              ',' +
              fmt(c.cy - t) +
              'V' +
              fmt(c.cy + t) +
              '" fill="none" stroke="#166534" stroke-width="0.18"/>',
          );
        }
        manual.push(
          Object.assign(operationSummary(rec.op), {
            partId: rec.partId,
            centers: cs.map((c) => [c.cx, c.cy]),
            referenceCoordinateSystem: 'Assigned board, after the declared side reflection',
            placementTransform: rec.matrix.slice(),
            sourceToPrimary: safeSnapshot(rec.part.sourceToPrimary || null, 0),
            sourcePlane: rec.part.sourcePlane || null,
            primaryFace: rec.part.primaryFace || null,
            note: rec.op.note || rec.op.purpose || rec.op.description || rec.op.label || null,
          }),
        );
      }
    }
    const title =
      (manualOnly ? 'MANUAL OPERATIONS — PREVIEW ONLY' : 'PART MAP — PREVIEW ONLY') +
      ' · ' +
      board.id +
      (side === 'secondary' ? ' · SECONDARY / FLIPPED' : '');
    body.push(
      '<text x="2" y="' + fmt(board.widthMm + 5) + '" font-size="3.1" fill="#0f172a">' + xml(title) + '</text>',
    );
    board.placements.forEach((pl, i) =>
      body.push(
        '<text x="' +
          fmt(i % 2 === 0 ? 2 : board.lengthMm / 2) +
          '" y="' +
          fmt(board.widthMm + 11 + Math.floor(i / 2) * 5) +
          '" font-size="2.7" fill="#334155">' +
          xml(i + 1 + '. ' + (pl.part.label || pl.partId) + ' · ' + pl.partId) +
          '</text>',
      ),
    );
    const hasGrain = board.grainAxis && board.placements.some((p) => p.part.materialKind === 'wood');
    if (hasGrain) {
      const vertical = board.grainAxis === 'width' || board.grainAxis === 'y';
      body.push(
        '<path d="' +
          (vertical ? 'M4,5V20M2,17L4,20L6,17' : 'M5,4H25M22,2L25,4L22,6') +
          '" fill="none" stroke="#475569" stroke-width="0.35"/><text x="' +
          (vertical ? '7' : '28') +
          '" y="' +
          (vertical ? '10' : '5') +
          '" font-size="2.7" fill="#475569">Stock grain</text>',
      );
    }
    if (manualOnly && manual.length) {
      const lines = [];
      const maxChars = Math.max(20, Math.floor((board.lengthMm - 4) / 1.32));
      function appendLine(text) {
        let remaining = String(text);
        while (remaining.length > maxChars) {
          let at = remaining.lastIndexOf(' ', maxChars);
          if (at < maxChars / 3) at = maxChars;
          lines.push(remaining.slice(0, at));
          remaining = remaining.slice(at).trimStart();
        }
        if (remaining) lines.push(remaining);
      }
      for (const op of manual) {
        appendLine(
          op.partId + ' / ' + (op.id || op.kind) + ' / ' + op.side + ': ' + (op.purpose || op.note || op.kind),
        );
        if (op.diameterMm != null)
          appendLine(
            'Diameter ' +
              fmt(op.diameterMm) +
              ' mm; ' +
              (op.through === true ? 'THROUGH' : op.through === false ? 'BLIND / RECESSED' : 'depth-controlled') +
              (op.depthMm != null ? '; target depth ' + fmt(op.depthMm) + ' mm' : '') +
              (op.angleDeg != null ? '; countersink angle ' + fmt(op.angleDeg) + ' degrees' : '') +
              '.',
          );
        if (op.text != null) {
          appendLine('MANUAL WORDMARK: ' + String(op.text).replace(/\n/g, ' / '));
          appendLine(
            'Typeface ' +
              (op.fontFamily || 'see operation record') +
              (op.fontWeight != null ? ', weight ' + op.fontWeight : '') +
              (op.targetCapitalHeightMm != null
                ? '; requested capital height ' + fmt(op.targetCapitalHeightMm) + ' mm'
                : '') +
              '.',
          );
          appendLine(
            'Layout ' +
              (op.layout || 'see record') +
              '; front placement ' +
              (op.corner || 'see record') +
              (op.insetMm != null ? '; front-edge inset ' + fmt(op.insetMm) + ' mm' : '') +
              '.',
          );
          appendLine(
            'No captured artwork is included for this operation. Prepare and verify the outer-face artwork manually; font size is not capital height. Preserve the registered side setup.',
          );
        }
        appendLine(
          'Exact values and available display metrics: manifest.json > manualOperations; match partId and operation id above.',
        );
      }
      const start = board.widthMm + 18 + Math.ceil(board.placements.length / 2) * 5;
      lines.forEach((line, i) =>
        body.push(
          '<text x="2" y="' + fmt(start + i * 4.2) + '" font-size="2.4" fill="#166534">' + xml(line) + '</text>',
        ),
      );
      page.widthMm = start + lines.length * 4.2 + 4;
    }
    return {
      text: svg(
        page,
        title,
        body.join('\n'),
        'REFERENCE ONLY. This file includes labels, board boundary, and manual-operation markings. Never send it to the cutter.',
      ),
      manual,
    };
  }
  function operationSummary(op) {
    return {
      id: op.id || null,
      kind: op.kind,
      side: op.side || 'primary',
      purpose: op.purpose || null,
      through: op.through == null ? null : !!op.through,
      depthMm: op.depthMm == null ? null : Number(op.depthMm),
      diameterMm: op.diameterMm == null ? null : Number(op.diameterMm),
      innerDiameterMm: op.innerDiameterMm == null ? null : Number(op.innerDiameterMm),
      angleDeg: op.angleDeg == null ? null : Number(op.angleDeg),
      manual: !!op.manual || ['drill', 'countersink', 'manual', 'engrave'].includes(op.kind),
      contourCount: (op.loops || []).length,
      circleCount: sourceCircles(op).length,
      imageEmbedded: !!(op.image && op.image.dataUrl),
      method: op.method || null,
      label: op.label || op.description || op.purpose || null,
      coordinateSystem: op.coordinateSystem || null,
      text: op.text == null ? null : String(op.text),
      fontFamily: op.fontFamily || null,
      fontWeight: op.fontWeight == null ? null : op.fontWeight,
      targetCapitalHeightMm: op.targetCapitalHeightMm == null ? null : Number(op.targetCapitalHeightMm),
      layout: op.layout || null,
      corner: op.corner || null,
      insetMm: op.insetMm == null ? null : Number(op.insetMm),
      displayMetrics: safeSnapshot(op.displayMetrics || null, 0),
      exactVectorPathsAvailable: op.exactVectorPathsAvailable == null ? null : !!op.exactVectorPathsAvailable,
    };
  }
  function partSummary(p, id) {
    return {
      partId: id || partId(p),
      label: p.label || p.name || null,
      designId: p.designId || p.batchDesignId || null,
      designLabel: p.designLabel || null,
      assemblyId: p.assemblyId || null,
      copyId: p.copyId == null ? (p.copyIndex == null ? null : p.copyIndex) : p.copyId,
      templateId: p.templateId || p.sourcePartId || null,
      materialKey: p.materialKey,
      materialKind: p.materialKind,
      requiresMaterialSelection: unselectedShim(p),
      thicknessMm: p.thicknessMm,
      quantity: Number(p.quantity) || 1,
      grainAngleDeg: p.grainAngleDeg == null ? null : p.grainAngleDeg,
      primaryFace: p.primaryFace || null,
      sourcePrecision: safeSnapshot(p.sourcePrecision || null, 0),
      notes: safeSnapshot(p.notes || [], 0),
      operations: (p.operations || []).map(operationSummary),
    };
  }
  function safeSnapshot(value, depth) {
    if (depth > 6 || value == null) return value == null ? null : undefined;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string')
      return /^data:image\//.test(value) ? '[embedded image saved in operation SVG]' : value.slice(0, 10000);
    if (Array.isArray(value)) return value.slice(0, 1000).map((v) => safeSnapshot(v, depth + 1));
    if (typeof value === 'object') {
      const o = {};
      for (const [k, v] of Object.entries(value))
        if (
          ![
            'parts',
            'operations',
            'outlineLoops',
            'nestingLoops',
            'image',
            'dataUrl',
            'wordmark',
            'texture',
            'canvas',
            'geometry',
          ].includes(k) &&
          typeof v !== 'function'
        ) {
          const s = safeSnapshot(v, depth + 1);
          if (s !== undefined) o[k] = s;
        }
      return o;
    }
    return undefined;
  }
  function isMetal(board) {
    return board.placements.every(
      (p) =>
        ['metal', 'shim'].includes(p.part.materialKind) ||
        /steel|alumini?um|brass|copper|titanium|metal|shim/i.test(String(p.part.materialKey)),
    );
  }
  function unselectedShim(part) {
    return (
      part.materialKind === 'shim' &&
      /^(shim-stock|shim|unknown|unselected|custom)$/i.test(String(part.materialKey || 'unselected'))
    );
  }
  function validateBoard(board) {
    board.lengthMm = finite(board.lengthMm, 'board length');
    board.widthMm = finite(board.widthMm, 'board width');
    if (board.lengthMm <= 0 || board.widthMm <= 0) throw new Error('Export: board dimensions must be positive.');
    if (!Array.isArray(board.placements)) throw new Error('Export: board placements are missing.');
    for (const pl of board.placements) {
      if (!pl.part || !Array.isArray(pl.part.operations))
        throw new Error('Export: each placed part must retain its complete operation geometry.');
      const b = placementBounds(pl);
      if (b.minX < -1e-4 || b.minY < -1e-4 || b.maxX > board.lengthMm + 1e-4 || b.maxY > board.widthMm + 1e-4)
        throw new Error('Export: part ' + (pl.partId || pl.part.id) + ' extends beyond its assigned stock.');
      if (
        pl.part.materialKey !== board.materialKey ||
        Math.abs(Number(pl.part.thicknessMm) - Number(board.thicknessMm)) > 0.001
      )
        throw new Error('Export: part material or thickness differs from its assigned board.');
    }
  }
  function unplacedGroups(items) {
    const groups = new Map();
    for (let i = 0; i < items.length; i++) {
      const item = items[i],
        p = item.part;
      if (!p || !Array.isArray(p.operations))
        throw new Error(
          'Export: unplaced parts need their full geometry to produce a complete shortage list and templates.',
        );
      // Compare exact manufacturing geometry, not labels or copy IDs.
      const key = JSON.stringify({
        materialKey: p.materialKey,
        materialKind: p.materialKind,
        thicknessMm: p.thicknessMm,
        grainAngleDeg: p.grainAngleDeg,
        operations: p.operations.map((o) => ({
          ...operationSummary(o),
          id: undefined,
          label: undefined,
          loops: o.loops,
          circles: o.circles,
          centers: o.centers,
          image: o.image,
        })),
        outlineLoops: p.outlineLoops,
      });
      if (!groups.has(key)) groups.set(key, { part: p, items: [], quantity: 0 });
      const g = groups.get(key);
      g.items.push(item);
      g.quantity += Math.max(1, Math.floor(Number(item.quantity || p.quantity) || 1));
    }
    return Array.from(groups.values());
  }
  function templateBoard(group, index) {
    const p = group.part;
    const loops =
      p.outlineLoops || p.nestingLoops || p.operations.filter((o) => o.kind === 'cut').flatMap((o) => o.loops || []);
    const pts = transformedLoops({ loops }, [1, 0, 0, 1, 0, 0]).flat();
    if (!pts.length) throw new Error('Export: unplaced template has no outline.');
    const minX = Math.min(...pts.map((p) => p[0])),
      maxX = Math.max(...pts.map((p) => p[0])),
      minY = Math.min(...pts.map((p) => p[1])),
      maxY = Math.max(...pts.map((p) => p[1]));
    return {
      id: 'unplaced-template-' + pad(index + 1),
      materialKey: p.materialKey,
      thicknessMm: p.thicknessMm,
      lengthMm: maxX - minX + 10,
      widthMm: maxY - minY + 10,
      grainAxis: null,
      placements: [{ partId: partId(p), part: p, transform: [1, 0, 0, 1, 5 - minX, 5 - minY], rotationDeg: 0 }],
    };
  }
  function readme(manifest) {
    const flip =
      manifest.secondarySetup.axis === 'y'
        ? 'flip top/bottom about the horizontal board centerline; x stays fixed, y becomes board width minus y'
        : 'flip left/right about the vertical board centerline; x becomes board length minus x, y stays fixed';
    const rows = manifest.boards
      .map(
        (b) =>
          '| ' +
          b.number +
          ' | ' +
          b.id +
          ' | ' +
          b.materialKey +
          ' | ' +
          fmt(b.thicknessMm) +
          ' | ' +
          fmt(b.lengthMm) +
          ' × ' +
          fmt(b.widthMm) +
          ' | ' +
          b.placements.length +
          ' | ' +
          (b.partGapMm == null ? '—' : fmt(b.partGapMm)) +
          ' | ' +
          (b.edgeMarginMm == null ? '—' : fmt(b.edgeMarginMm)) +
          ' |',
      )
      .join('\n');
    const rotated = manifest.boards
      .filter((b) => b.stockRotationDeg)
      .map(
        (b) =>
          'Board ' +
          b.number +
          ' is oriented ' +
          fmt(b.stockRotationDeg) +
          '° relative to the entered stock dimensions (' +
          fmt(b.originalLengthMm) +
          ' × ' +
          fmt(b.originalWidthMm) +
          ' mm). Grain direction has been transformed with the board; keep the exported ' +
          fmt(b.lengthMm) +
          ' × ' +
          fmt(b.widthMm) +
          ' mm page orientation.',
      )
      .join('\n\n');
    const shortage = manifest.unplaced.length
      ? '\n## Unplaced parts — this package is PARTIAL\n\n' +
        manifest.unplacedGroups
          .map(
            (g) =>
              '- ' +
              g.quantity +
              ' × ' +
              g.label +
              ' (' +
              g.materialKey +
              ', ' +
              fmt(g.thicknessMm) +
              ' mm). Template: `' +
              g.prefix +
              '`. ' +
              g.reasons.join('; '),
          )
          .join('\n') +
        '\n\nUNPLACED files are individual geometry templates with a 5 mm page margin, not a material assignment or a packed cut job. Their page size is not a stock recommendation. Supply suitable measured stock or change the design explicitly and repack. Do not treat this ZIP as a complete batch.\n'
      : '';
    const process = manifest.boards
      .concat(manifest.unplacedGroups)
      .flatMap((b) =>
        (b.machineFiles || [])
          .filter((f) => f.colorProcesses)
          .map(
            (f) =>
              '### `' +
              f.name +
              '`\n\n| RGB color | JobControl process | Purpose / target depth |\n| --- | --- | --- |\n' +
              f.colorProcesses
                .map(
                  (p) =>
                    '| ' +
                    p.color +
                    ' | ' +
                    p.process +
                    ' | ' +
                    (p.targetDepthMm != null
                      ? fmt(p.targetDepthMm) + ' mm target; calibrate and measure'
                      : p.purpose || 'See manifest') +
                    ' |',
                )
                .join('\n'),
          ),
      )
      .join('\n\n');
    return (
      '# Logo Sculpture Studio — ' +
      manifest.packageStatus.toUpperCase() +
      ' fabrication package\n\n' +
      '**Package scope:** ' +
      manifest.scope.note +
      '\n\n' +
      'All dimensions are millimeters at 1:1 scale. This package contains ' +
      manifest.counts.placed +
      ' placed parts on ' +
      manifest.boards.length +
      ' stock pieces, with ' +
      manifest.counts.unplaced +
      ' unplaced parts. The layout is the best result found by a finite heuristic search; global optimality is not claimed.\n\n' +
      'Use the numbered files under PREVIEW_ONLY to identify parts and the manifest to match design/copy IDs. Preview files contain board edges, numbers, arrows and manual-operation marks: do not print them to a cutter. Machine SVGs contain only the intended cutting and engraving geometry.\n\n' +
      '## Packed stock\n\n| Board | ID | Material | Thickness (mm) | Length × width (mm) | Parts | Part gap (mm) | Edge margin (mm) |\n| --- | --- | --- | ---: | --- | ---: | ---: | ---: |\n' +
      rows +
      '\n\n' +
      rotated +
      '\n' +
      shortage +
      '\n' +
      '## Dimensional intent, fit and kerf\n\n' +
      'The cutting contours are nominal FINISHED-PART dimensions. Kerf offset applied by this exporter: 0 mm. Joint fit clearances are already included in the model; they are separate from the material removed by a cut. Compensate for kerf exactly once in a verified fabrication workflow. Do not pre-offset these contours and also enable the same compensation in the machine software. No generic kerf value has been assumed.\n\n' +
      'Wood through-cuts: measure the full cut width on matching species/thickness using the intended process. If the verified software workflow supports vector kerf compensation, retain these nominal contours and apply the calibrated value there. Otherwise prepare and verify a separate compensated copy in the graphics/CAM workflow: an exterior beam centerline moves outward by half the full kerf, and an opening centerline moves inward by half the full kerf. Offset whole contours with correct exterior/opening classification, not individual disconnected segments. Confirm dimensions and fit with a test piece. Availability of a particular JobControl compensation feature on Lab64’s installed system has not been established.\n\n' +
      'Filled pocket regions use raster/depth engraving, a different operation from a vector through-cut. Do not apply the through-cut half-kerf rule blindly to pocket fills. Calibrate their lateral fit and depth using the actual material, passes and finish cleanup; nominal model clearance does not predict char, taper or sanding loss.\n\n' +
      'Part gap and edge margin refer to nominal finished outlines. Validation does not simulate the laser beam, compensated trajectories, tabs or lead-ins. Review actual processed paths against neighboring parts, stock edges and the required support web before cutting, particularly after reducing these clearances.\n\n' +
      '## Wood workflow — Trotec SP500\n\n' +
      'Lab64 documents Inkscape → Trotec printer driver → JobControl. Open the SVG in Inkscape and verify its physical page size. Red (#ff0000) contours use a 0.001 mm stroke plus Inkscape Hairline metadata; confirm Hairline, RGB colors and 100% opacity. Filled colors represent engraving regions. Assign each color the process shown below; an SVG color does not set power, speed, passes or a guaranteed depth. In the printer driver use the Lab64 training procedure and in JobControl verify the job scale and origin.\n\n' +
      'Engrave pockets and the wordmark before freeing the parts with through-cuts. If a side has several numbered engraving files, preserve one verified physical stock origin and process all of them before its final cut file. The combined file is intended for engraving before cutting; verify operation order in JobControl. No kerf expansion, common-line cutting, machine lead-ins, tabs, or registration cuts have been added by this exporter. Duplicate identical cut contours are removed.\n\n' +
      'Target pocket depth is fabrication intent. Calibrate on matching stock, measure actual depth, and adjust the process. Density, grain and material condition affect the result. No automatic power settings or general approval to cut the chosen hardwood thickness are supplied. Match measured stock to the design; nominal invoice dimensions are only a starting point. Lab64 lists a 1245 × 710 mm Trotec bed and uses a 48 × 24 in driver setup in its tutorial. Follow the actual machine setup at the lab.\n\n' +
      '## Opposite-face work and registration\n\n' +
      'The primary face is the inner/recess machining face defined for each part in manifest.json. Every secondary file uses one reflection of the ENTIRE assigned board: ' +
      flip +
      '. The outer surface wordmark is embedded as a captured PNG when provided. Its coordinates and face transform are fixed; do not rearrange or independently rotate secondary parts.\n\n' +
      'The same SVG page size alone does not guarantee registration. Lab64’s tutorial enables Minimize to Job Size in the printer driver; cropping can give primary, secondary and separate-depth jobs different origins because their visible geometry bounds differ. Before multi-file or two-sided work, use an operator-verified process that preserves the full page and its fixed origin: disable Minimize to Job Size/cropping if that is supported by the active driver, then verify the page and placement in JobControl. If jobs remain cropped, record and compensate each job’s exact offset from the board origin in the fixture/job placement. Do not align cropped jobs merely by their top-left corners. Do not add a cutting rectangle around the stock as a registration workaround.\n\n' +
      'These files establish a coordinate relationship, not a physical registration fixture or an automatic two-sided setup. Register the stock against a fixed datum or a suitable fixture, verify the flip and origin with a non-cutting preview/test, and keep that verified reference. A secondary operation after through-cutting requires a fixture that holds each freed part in its original position. Alternatively omit the primary cut process until secondary work is complete and return to the primary setup for cutting. Never assume a loose piece retains registration.\n\n' +
      '## Drilling, countersinks and other manual operations\n\n' +
      'Drill and countersink circles/crosshairs appear only in PREVIEW_ONLY reference sheets and in the operation manifest. They are excluded from machine-cut SVGs and DXFs. Use the listed diameter, target depth, face and countersink angle with an appropriate depth-controlled process. These marks are reference coordinates, not automatic toolpaths. Do not convert every circle in a reference sheet into a laser through-cut.\n\n' +
      '### Manual wordmark fallback\n\n' +
      'When a loaded design has no captured wordmark PNG, no replacement text geometry is invented or sent to the laser. Its PREVIEW_ONLY manual sheet prints the required text, typeface/weight, requested capital height, line layout, front placement and front-edge inset. The matching manifest.json manualOperations entry and requestedParts operation retain those fields, the purpose/face, and any available displayMetrics. Match the partId and operation id printed on the sheet. Prepare the outer-face artwork in the graphics editor, preserve the declared registered flip, and verify its dimensions and fit; the requested capital height is not the font-size value. Available displayMetrics may record the model’s fitted size, which can be smaller than the request.\n\n' +
      '## Metal and shims — Fablight FL4500\n\n' +
      'Use the companion *_mm_R12.dxf, not direct SVG import. Lab64 documents DXF → FabCreator 2.2. Select millimeters explicitly on import, verify a known dimension, and move to origin before placement. The DXF uses closed POLYLINE contours and true CIRCLE entities, with CAD Y increasing upward. Assign CUT in FabCreator, select the FL4500 database, exact material and measured thickness, and configure lead-ins/tabs there. Keep the machine kerf compensation enabled unless deliberately using a documented alternative. Very small features may need a join tolerance below the default 0.2 mm. Lab64 identifies the honeycomb area for thin foil and small pieces.\n\n' +
      'The metal SVG is a scale-preserving source/preview of the same contours. No pocket, blind-drill, countersink or text geometry is added to the metal cut file. Sheet thickness and quantity must match the manifest. Unknown scrap or exotic-seconds dimensions have not been invented.\n\n' +
      'Parts labeled shim-stock have an unselected material. Their SVG/DXF files are dimensional templates only; they do not select a Fablight recipe or establish that laser cutting is the appropriate process. Choose the actual shim material/alloy, confirm measured thickness, and choose a suitable cutting or manual fabrication method before using those templates. Such files are flagged requiresMaterialSelection/templateOnly in manifest.json; any assigned stock is kept under MATERIAL_UNSELECTED.\n\n' +
      '## Grain and quantity\n\n' +
      'Stock grain and assembled grain alignment are recorded with placements. A 180° rotation preserves a grain axis. When grain alignment is enabled, rotations are constrained by each part’s assembly mapping; front/back face reflections are accounted for in the part geometry. Alignment concerns direction, not continuous matching of grain figure across separate boards. All requested copies share the same finite inventory. Turning off grain alignment permits additional rotations; it never changes part scale or substitutes material.\n\n' +
      '## Reusable offcuts and inventory\n\n' +
      'Green rectangles occur only in numbered preview maps. Estimated dimensions and trim reserves are recorded in manifest.json and offcuts.csv. They are conservative, disjoint suggestions; the app does not generate remnant separation cuts. Confirm usable lengths, widths and thicknesses after cutting. In the app, Record completed boards subtracts only explicitly selected stock and adds only the measured offcuts you choose. Packing and exporting alone do not consume inventory. Save setup to retain the local cut ledger and its undo history.\n\n' +
      '## Process mapping\n\n' +
      (process || 'Metal cut jobs are configured in FabCreator. See manifest.json for all operations.') +
      '\n\n' +
      '## Source guidance\n\n' +
      '- Lab64 equipment: ' +
      SOURCES.equipment +
      '\n- Lab64 Trotec training: ' +
      SOURCES.wood +
      '\n- Lab64 Fablight training: ' +
      SOURCES.metal +
      '\n- FabCreator manual, kerf compensation section 4.4.4: ' +
      SOURCES.fabcreator +
      '\n- Trotec JobControl product guidance (installed feature availability not confirmed): ' +
      SOURCES.jobcontrol +
      '\n- Inkscape SVG Hairline representation: ' +
      SOURCES.hairline +
      '\n- Trotec vector/hairline guidance: ' +
      SOURCES.trotec +
      '\n'
    );
  }

  function build(result, options) {
    options = options || {};
    if (!result || !Array.isArray(result.boards)) throw new Error('Export: a completed nesting result is required.');
    if (result.status === 'invalid' || !result.validation || result.validation.valid !== true)
      throw new Error(
        'Export: layout validation failed or is missing. Repack or resolve the reported geometry errors before exporting.',
      );
    if (root.FabricationNesting && typeof root.FabricationNesting.validate === 'function') {
      const fresh = root.FabricationNesting.validate(result);
      if (!fresh.valid)
        throw new Error(
          'Export: current layout validation failed. Repack before exporting. ' + (fresh.issues || []).join(' '),
        );
    }
    const unplaced = Array.isArray(result.unplaced) ? result.unplaced : [];
    const axis = options.secondaryFlipAxis === 'y' ? 'y' : 'x';
    const files = [],
      manifest = {
        schemaVersion: 1,
        generator: 'Logo Sculpture Studio ' + VERSION,
        packageStatus:
          unplaced.length || result.status === 'partial' || result.status === 'cancelled' ? 'partial' : 'complete',
        units: 'mm',
        scale: 1,
        geometryIntent: {
          profile: 'nominal-finished-dimensions',
          kerfOffsetAppliedMm: 0,
          fitClearancesAlreadyInModel: true,
          compensateExactlyOnce: true,
          spacingValidation:
            'Nominal finished outlines only; compensated beam paths, tabs and lead-ins require process review.',
        },
        method: result.method || 'finite multi-start nesting heuristic',
        stats: safeSnapshot(result.stats || {}, 0),
        settings: safeSnapshot(options.settings || result.settings || {}, 0),
        batch: safeSnapshot(options.batch || [], 0),
        inventory: safeSnapshot(options.inventory || [], 0),
        secondarySetup: {
          axis,
          reflection: axis === 'y' ? "x'=x; y'=board.widthMm-y" : "x'=board.lengthMm-x; y'=y",
          registration:
            'Whole-board reflection. A fixed physical datum/fixture must be established; no registration cuts are included.',
          printerCropping:
            'Same SVG page size is insufficient if the driver minimizes/crops jobs. Preserve and verify a fixed page origin, or compensate each cropped job offset. See README.',
        },
        counts: { requested: 0, placed: 0, unplaced: 0 },
        requestedParts: [],
        placed: [],
        unplaced: [],
        unplacedGroups: [],
        boards: [],
        manualOperations: [],
        warnings: [],
        notes: safeSnapshot(result.notes || [], 0),
        sources: SOURCES,
      };
    const selected = options.settings || result.settings || {};
    manifest.scope = {
      selectedPartsOnly: true,
      metalIncluded: typeof selected.includeMetal === 'boolean' ? selected.includeMetal : null,
      optionalShimsIncluded: selected.includeShims === true,
      purchasedHardwareIncluded: false,
    };
    manifest.scope.note =
      selected.includeMetal === false
        ? 'WOOD-ONLY: every sculpture still needs its metal insert and purchased hardware. Complete means all selected wood parts are placed.'
        : 'Complete means all selected parts are placed; purchased hardware and manual operations remain separate.';
    if (selected.includeMetal === false) manifest.warnings.push(manifest.scope.note);
    manifest.cutPlanId = result.inventoryPlan?.id || null;
    manifest.offcutIntent =
      'Estimated disjoint rectangles in primary-board coordinates. Preview guides only; measure actual remnants before recording inventory. No separation toolpaths included.';
    if (result.status === 'cancelled')
      manifest.warnings.push('Nesting was cancelled; this is a partial best-so-far layout.');
    for (const warning of [].concat(result.warnings || [], options.warnings || []))
      manifest.warnings.push(typeof warning === 'string' ? warning : JSON.stringify(safeSnapshot(warning, 0)));
    for (let i = 0; i < result.boards.length; i++) {
      const board = Object.assign({}, result.boards[i]);
      if (!board.placements || !board.placements.length) continue;
      validateBoard(board);
      const metal = isMetal(board),
        materialUnselected = board.placements.some((p) => unselectedShim(p.part)),
        stem = 'board_' + pad(i + 1) + '_' + slug(board.materialKey) + '_' + slug(fmt(board.thicknessMm)) + 'mm',
        prefix = (materialUnselected ? 'MATERIAL_UNSELECTED/' : metal ? 'METAL/' : 'WOOD/') + stem;
      const entry = {
        number: i + 1,
        id: board.id || stem,
        stockId: board.stockId || null,
        stockOrdinal: board.stockOrdinal || null,
        materialKey: board.materialKey,
        materialKind: board.placements.every((p) => p.part.materialKind === 'shim') ? 'shim' : metal ? 'metal' : 'wood',
        requiresMaterialSelection: materialUnselected,
        thicknessMm: board.thicknessMm,
        lengthMm: board.lengthMm,
        widthMm: board.widthMm,
        grainAxis: board.grainAxis || null,
        stockRotationDeg: board.stockRotationDeg || 0,
        originalLengthMm: board.originalLengthMm ?? board.lengthMm,
        originalWidthMm: board.originalWidthMm ?? board.widthMm,
        originalGrainAxis: board.originalGrainAxis ?? board.grainAxis,
        partGapMm: board.partGapMm ?? result.settings?.gapMm ?? null,
        edgeMarginMm: board.edgeMarginMm ?? result.settings?.marginMm ?? null,
        spacingProfile: board.spacingProfile || null,
        reusableOffcuts: safeSnapshot(board.reusableOffcuts || [], 0),
        reusableOffcutAreaMm2: board.reusableOffcutAreaMm2 || 0,
        largestOffcutAreaMm2: board.largestOffcutAreaMm2 || 0,
        spacingReference: 'Nominal finished outlines; no beam/lead-in envelope simulated',
        utilization: board.utilization == null ? null : board.utilization,
        placements: [],
        machineFiles: [],
      };
      entry.machineFiles = metal
        ? metalJobs(board, prefix, files)
        : machineJobs(board, prefix, 'primary', axis, files).concat(
            machineJobs(board, prefix, 'secondary', axis, files),
          );
      const map = preview(board, axis, false, 'primary');
      entry.previewFile = 'PREVIEW_ONLY/' + stem + '_numbered_map.svg';
      files.push({ name: entry.previewFile, mime: 'image/svg+xml', text: map.text });
      for (const side of ['primary', 'secondary']) {
        const manual = preview(board, axis, true, side);
        if (manual.manual.length) {
          const name = 'PREVIEW_ONLY/' + stem + '_' + side + '_manual_operations.svg';
          files.push({ name, mime: 'image/svg+xml', text: manual.text });
          manifest.manualOperations.push(
            ...manual.manual.map((o) => Object.assign({ boardId: entry.id, referenceFile: name }, o)),
          );
        }
      }
      for (const pl of board.placements) {
        const id = String(pl.partId || partId(pl.part));
        const p = partSummary(pl.part, id),
          placed = {
            partId: id,
            boardId: entry.id,
            rotationDeg: pl.rotationDeg,
            transform: matrix(pl.transform),
            bounds: placementBounds(pl),
            grainAligned: pl.grainAligned == null ? null : pl.grainAligned,
            grainAxis: pl.grainAxis || null,
          };
        manifest.requestedParts.push(Object.assign({ status: 'placed' }, p));
        manifest.placed.push(placed);
        entry.placements.push(placed);
        manifest.counts.placed++;
      }
      manifest.boards.push(entry);
    }
    const groups = unplacedGroups(unplaced);
    groups.forEach((g, i) => {
      const board = templateBoard(g, i),
        stem = 'template_' + pad(i + 1) + '_' + slug(g.part.label || g.part.id) + '_qty' + g.quantity,
        prefix = 'UNPLACED/' + stem;
      const machineFiles = isMetal(board)
        ? metalJobs(board, prefix, files)
        : machineJobs(board, prefix, 'primary', axis, files).concat(
            machineJobs(board, prefix, 'secondary', axis, files),
          );
      const reasons = Array.from(
        new Set(g.items.map((x) => String(x.message || x.reason || 'No matching stock placement found'))),
      );
      const summary = {
        prefix,
        label: g.part.label || g.part.id,
        quantity: g.quantity,
        materialKey: g.part.materialKey,
        requiresMaterialSelection: unselectedShim(g.part),
        thicknessMm: g.part.thicknessMm,
        partIds: g.items.map((x) => String(x.partId || partId(x.part))),
        reasons,
        machineFiles,
      };
      manifest.unplacedGroups.push(summary);
      for (const side of ['primary', 'secondary']) {
        const manual = preview(board, axis, true, side);
        if (manual.manual.length) {
          const name = 'PREVIEW_ONLY/UNPLACED/' + stem + '_' + side + '_manual_operations.svg';
          files.push({ name, mime: 'image/svg+xml', text: manual.text });
          manifest.manualOperations.push(
            ...manual.manual.map((o) =>
              Object.assign({ template: prefix, quantity: g.quantity, referenceFile: name }, o),
            ),
          );
        }
      }
      for (const item of g.items) {
        const id = String(item.partId || partId(item.part)),
          quantity = Math.max(1, Math.floor(Number(item.quantity || item.part.quantity) || 1));
        manifest.requestedParts.push(Object.assign({ status: 'unplaced' }, partSummary(item.part, id), { quantity }));
        manifest.unplaced.push({
          partId: id,
          quantity,
          reason: item.reason || 'unplaced',
          message: item.message || null,
          template: prefix,
        });
        manifest.counts.unplaced += quantity;
      }
    });
    manifest.counts.requested = manifest.counts.placed + manifest.counts.unplaced;
    if (
      result.stats &&
      Number.isFinite(Number(result.stats.requestedParts)) &&
      Number(result.stats.requestedParts) !== manifest.counts.requested
    )
      throw new Error('Export: requested part counts do not reconcile; refusing a package with missing parts.');
    if (manifest.packageStatus === 'partial')
      manifest.warnings.push(
        'PARTIAL package: missing placements are listed and individual templates are included. This is not a complete packed batch.',
      );
    const unselected = manifest.requestedParts
      .filter((p) => p.requiresMaterialSelection)
      .reduce((n, p) => n + p.quantity, 0);
    if (unselected)
      manifest.warnings.push(
        unselected +
          ' shim part(s) have unselected material: dimensional templates only. Select the actual material/alloy and fabrication method; no Fablight recipe is assigned.',
      );
    manifest.warnings.push(
      'Measured stock dimensions and material-specific cutting/engraving calibration are required. Pocket depths are targets, not automatic laser settings.',
    );
    manifest.warnings = Array.from(new Set(manifest.warnings));
    const offcutRows = [
      [
        'board_id',
        'remnant_id',
        'material',
        'thickness_mm',
        'grain_axis',
        'x_mm',
        'y_mm',
        'estimated_length_mm',
        'estimated_width_mm',
        'trim_reserve_mm',
        'measurement_required',
      ],
    ];
    for (const b of manifest.boards)
      for (const r of b.reusableOffcuts)
        offcutRows.push([
          b.id,
          r.id,
          b.materialKey,
          b.thicknessMm,
          b.grainAxis,
          r.xMm,
          r.yMm,
          r.lengthMm,
          r.widthMm,
          r.trimReserveMm,
          'yes',
        ]);
    if (offcutRows.length > 1) {
      const cell = (v) => {
        let text = String(v ?? '');
        if (typeof v === 'string' && /^[=+@\t\r-]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
      };
      files.push({
        name: 'offcuts.csv',
        mime: 'text/csv',
        text: offcutRows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n',
      });
    }
    files.push({
      name: 'README_' + manifest.packageStatus.toUpperCase() + '.md',
      mime: 'text/markdown',
      text: readme(manifest),
    });
    manifest.files = files
      .map((f) => ({ name: f.name, mime: f.mime }))
      .concat([{ name: 'manifest.json', mime: 'application/json' }]);
    files.push({ name: 'manifest.json', mime: 'application/json', text: JSON.stringify(manifest, null, 2) + '\n' });
    return Object.assign(files, { manifest });
  }

  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC_TABLE[n] = c >>> 0;
  }
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  async function zip(files) {
    if (!Array.isArray(files) || files.length > 65535) throw new Error('ZIP: expected at most 65,535 files.');
    const encoder = new TextEncoder(),
      local = [],
      central = [],
      names = new Set();
    let offset = 0;
    for (const file of files) {
      const name = String(file.name || '').replace(/\\/g, '/');
      if (!name || name.startsWith('/') || name.split('/').some((p) => p === '..' || p === ''))
        throw new Error('ZIP: unsafe or empty file path.');
      if (names.has(name)) throw new Error('ZIP: duplicate file name ' + name);
      names.add(name);
      const filename = encoder.encode(name);
      if (filename.length > 65535) throw new Error('ZIP: file name is too long.');
      let bytes;
      if (file.text != null) bytes = encoder.encode(String(file.text));
      else if (file.bytes instanceof Uint8Array) bytes = file.bytes;
      else if (file.bytes instanceof ArrayBuffer) bytes = new Uint8Array(file.bytes);
      else if (typeof Blob !== 'undefined' && file.bytes instanceof Blob)
        bytes = new Uint8Array(await file.bytes.arrayBuffer());
      else throw new Error('ZIP: file ' + name + ' has no text or bytes.');
      if (bytes.length > 0xffffffff || offset > 0xffffffff)
        throw new Error('ZIP: ZIP64-size packages are not supported.');
      const crc = crc32(bytes),
        header = new Uint8Array(30 + filename.length),
        view = new DataView(header.buffer);
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(4, 20, true);
      view.setUint16(6, 0x0800, true);
      view.setUint16(8, 0, true);
      view.setUint16(10, 0, true);
      view.setUint16(12, 33, true);
      view.setUint32(14, crc, true);
      view.setUint32(18, bytes.length, true);
      view.setUint32(22, bytes.length, true);
      view.setUint16(26, filename.length, true);
      view.setUint16(28, 0, true);
      header.set(filename, 30);
      local.push(header, bytes);
      const entry = new Uint8Array(46 + filename.length),
        cv = new DataView(entry.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 33, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, bytes.length, true);
      cv.setUint32(24, bytes.length, true);
      cv.setUint16(28, filename.length, true);
      cv.setUint32(42, offset, true);
      entry.set(filename, 46);
      central.push(entry);
      offset += header.length + bytes.length;
    }
    const centralSize = central.reduce((n, b) => n + b.length, 0);
    if (offset + centralSize > 0xffffffff) throw new Error('ZIP: ZIP64-size packages are not supported.');
    const end = new Uint8Array(22),
      ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    return new Blob(local.concat(central, [end]), { type: 'application/zip' });
  }
  const api = { version: VERSION, build, zip, crc32 };
  root.FabricationExport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* Measured-remnant inventory and a reversible local cut ledger.
 * Functions return copies; packing and exporting never consume inventory.
 */
(function (global) {
  'use strict';
  const EPS = 1e-6,
    LIMITS = { inventoryRows: 1000, ledgerEntries: 500, boardsPerPlan: 2000 };
  let serial = 0;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const canonical = (value) =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, canonical(value[key])]),
          )
        : value;
  const stable = (value) => JSON.stringify(canonical(value));
  const equal = (a, b) => stable(a) === stable(b);
  const id = (value) =>
    typeof value === 'string' && value.length > 0 && value.length <= 240 && !/[\u0000-\u001f\u007f]/.test(value);
  const positive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const axis = (value) => value === 'length' || value === 'width';
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= EPS;
  const afterRow = (change) => ({ ...clone(change.before), quantity: change.quantityAfter });
  function validateRow(row) {
    assert(row && id(row.id), 'Every stock row needs a stable, unique ID.');
    assert(typeof row.materialKey === 'string' && row.materialKey.length > 0, 'A stock row has no material.');
    assert(
      [row.lengthMm, row.widthMm, row.thicknessMm].every(positive),
      'Stock dimensions must be finite and positive.',
    );
    assert(
      Number.isInteger(row.quantity) && row.quantity >= 0 && row.quantity <= 10000,
      'Stock counts must be whole numbers from 0 to 10,000.',
    );
    assert(axis(row.grainAxis), 'Stock grain must run along length or width.');
  }
  function normalizeLedger(value) {
    if (value == null) return { version: 1, nextSequence: 1, entries: [] };
    const ledger = clone(value);
    assert(
      ledger.version === 1 && Array.isArray(ledger.entries) && ledger.entries.length <= LIMITS.ledgerEntries,
      'Unrecognized or oversized cut ledger.',
    );
    assert(Number.isSafeInteger(ledger.nextSequence) && ledger.nextSequence > 0, 'Invalid cut-ledger sequence.');
    const ids = new Set(),
      recorded = new Set();
    for (const entry of ledger.entries) {
      assert(entry && id(entry.id) && id(entry.layoutId) && !ids.has(entry.id), 'Cut-ledger entries need unique IDs.');
      ids.add(entry.id);
      assert(['recorded', 'undone'].includes(entry.status), 'Invalid cut-ledger status.');
      assert(
        Array.isArray(entry.boards) &&
          entry.boards.length > 0 &&
          entry.boards.length <= LIMITS.boardsPerPlan &&
          Array.isArray(entry.changes) &&
          Array.isArray(entry.addedStock),
        'Invalid cut-ledger record.',
      );
      const boards = new Set(),
        stockCounts = new Map(),
        changed = new Set(),
        added = new Set();
      for (const board of entry.boards) {
        assert(
          board && id(board.boardId) && id(board.stockId) && !boards.has(board.boardId),
          'A cut-ledger record repeats a board.',
        );
        boards.add(board.boardId);
        stockCounts.set(board.stockId, (stockCounts.get(board.stockId) || 0) + 1);
        const key = entry.layoutId + '\n' + board.boardId;
        if (entry.status === 'recorded') {
          assert(!recorded.has(key), 'A board is recorded twice in this cut ledger.');
          recorded.add(key);
        }
      }
      for (const change of entry.changes) {
        validateRow(change.before);
        assert(
          change.stockId === change.before.id && !changed.has(change.stockId),
          'Invalid or repeated stock change.',
        );
        changed.add(change.stockId);
        assert(
          Number.isInteger(change.quantityAfter) &&
            change.quantityAfter >= 0 &&
            change.before.quantity - change.quantityAfter === stockCounts.get(change.stockId),
          'Cut-ledger stock counts do not match its completed boards.',
        );
      }
      assert(changed.size === stockCounts.size, 'A cut-ledger record is missing a stock change.');
      for (const row of entry.addedStock) {
        validateRow(row);
        assert(
          row.quantity === 1 && !added.has(row.id) && !changed.has(row.id),
          'Invalid offcut stock in the cut ledger.',
        );
        added.add(row.id);
      }
    }
    return ledger;
  }
  function normalizeWorkspace(workspace) {
    assert(
      workspace && typeof workspace === 'object' && Array.isArray(workspace.inventory),
      'A fabrication workspace with inventory is required.',
    );
    const next = clone(workspace);
    assert(next.inventory.length <= LIMITS.inventoryRows, 'The inventory has too many stock rows.');
    const ids = new Set();
    for (const row of next.inventory) {
      validateRow(row);
      assert(!ids.has(row.id), 'Stock row IDs must be unique; repair the saved inventory before recording cuts.');
      ids.add(row.id);
    }
    next.cutLedger = normalizeLedger(next.cutLedger);
    return next;
  }
  function inventoryKey(rows) {
    return stable(rows.slice().sort((a, b) => a.id.localeCompare(b.id)));
  }
  function workspaceKey(workspace) {
    const settings = { ...(workspace.settings || {}) };
    for (const key of ['inventoryUnits', 'legacySpacingPreserved', 'maxTrials', 'maxTimeMs']) delete settings[key];
    return stable({ settings, batch: workspace.batch || [] });
  }
  function layoutKey(result) {
    return stable(
      result.boards.map((board) => ({
        id: board.id,
        stockId: board.stockId,
        stockOrdinal: board.stockOrdinal,
        materialKey: board.materialKey,
        thicknessMm: board.thicknessMm,
        lengthMm: board.lengthMm,
        widthMm: board.widthMm,
        grainAxis: board.grainAxis,
        stockRotationDeg: board.stockRotationDeg || 0,
        originalLengthMm: board.originalLengthMm,
        originalWidthMm: board.originalWidthMm,
        originalGrainAxis: board.originalGrainAxis,
        partGapMm: board.partGapMm,
        edgeMarginMm: board.edgeMarginMm,
        placements: board.placements.map((p) => ({
          partId: p.partId,
          transform: p.transform,
          bounds: p.bounds,
          materialKey: p.part?.materialKey,
          thicknessMm: p.part?.thicknessMm,
        })),
        reusableOffcuts: board.reusableOffcuts || [],
      })),
    );
  }
  function placementBounds(placement) {
    const b = placement.bounds;
    assert(
      b && [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite) && b.maxX > b.minX && b.maxY > b.minY,
      'A placed part has invalid bounds.',
    );
    return b;
  }
  function overlaps(a, b, reserve = 0) {
    return (
      a.xMm < b.maxX + reserve - EPS &&
      a.xMm + a.lengthMm > b.minX - reserve + EPS &&
      a.yMm < b.maxY + reserve - EPS &&
      a.yMm + a.widthMm > b.minY - reserve + EPS
    );
  }
  function validateBoard(board, rows, boardIds, physicalIds) {
    assert(board && id(board.id) && !boardIds.has(board.id), 'The layout has duplicate or missing board IDs.');
    boardIds.add(board.id);
    const source = rows.get(board.stockId);
    assert(source, 'The source stock row for ' + board.id + ' is missing.');
    assert(
      Number.isInteger(board.stockOrdinal) && board.stockOrdinal > 0 && board.stockOrdinal <= source.quantity,
      'The layout refers to a stock board that is not available.',
    );
    const physical = board.stockId + '\n' + board.stockOrdinal;
    assert(!physicalIds.has(physical), 'The same stock board is assigned twice.');
    physicalIds.add(physical);
    assert(
      board.materialKey === source.materialKey && near(board.thicknessMm, source.thicknessMm),
      'The layout material or thickness no longer matches its stock row.',
    );
    assert(
      board.stockRotationDeg == null || board.stockRotationDeg === 0 || board.stockRotationDeg === 90,
      'Unsupported stock rotation.',
    );
    const turned = board.stockRotationDeg === 90;
    assert(
      near(board.lengthMm, turned ? source.widthMm : source.lengthMm) &&
        near(board.widthMm, turned ? source.lengthMm : source.widthMm),
      'The layout dimensions no longer match the source stock.',
    );
    assert(
      board.grainAxis === (turned ? (source.grainAxis === 'length' ? 'width' : 'length') : source.grainAxis),
      'The layout grain orientation no longer matches its stock row.',
    );
    if (board.originalLengthMm != null)
      assert(near(board.originalLengthMm, source.lengthMm), 'Original stock length differs from its inventory row.');
    if (board.originalWidthMm != null)
      assert(near(board.originalWidthMm, source.widthMm), 'Original stock width differs from its inventory row.');
    if (board.originalGrainAxis != null)
      assert(board.originalGrainAxis === source.grainAxis, 'Original stock grain differs from its inventory row.');
    assert(
      Array.isArray(board.placements) && board.placements.length > 0,
      'Only boards with placed parts can be recorded as cut.',
    );
    const bounds = board.placements.map(placementBounds),
      rectIds = new Set(),
      rects = board.reusableOffcuts || [];
    assert(Array.isArray(rects) && rects.length <= 100, 'Invalid remnant proposals.');
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      assert(r && id(r.id) && !rectIds.has(r.id), 'A board has duplicate or missing remnant IDs.');
      rectIds.add(r.id);
      assert(
        [r.xMm, r.yMm].every(Number.isFinite) &&
          [r.lengthMm, r.widthMm].every(positive) &&
          r.xMm >= -EPS &&
          r.yMm >= -EPS &&
          r.xMm + r.lengthMm <= board.lengthMm + EPS &&
          r.yMm + r.widthMm <= board.widthMm + EPS,
        'A proposed remnant extends outside its board.',
      );
      assert(Number.isFinite(r.trimReserveMm) && r.trimReserveMm >= 0, 'A remnant proposal has no valid trim reserve.');
      assert(
        (r.sourceBoardId == null || r.sourceBoardId === board.id) &&
          (r.sourceStockId == null || r.sourceStockId === board.stockId),
        'A remnant proposal names another board.',
      );
      assert(
        (r.materialKey == null || r.materialKey === board.materialKey) &&
          (r.thicknessMm == null || near(r.thicknessMm, board.thicknessMm)) &&
          (r.grainAxis == null || r.grainAxis === board.grainAxis),
        'A remnant proposal has inconsistent material or grain metadata.',
      );
      assert(
        !bounds.some((b) => overlaps(r, b, r.trimReserveMm)),
        'A proposed remnant overlaps a part or its trim reserve.',
      );
      for (let j = 0; j < i; j++) {
        const q = rects[j];
        assert(
          !overlaps(r, { minX: q.xMm, minY: q.yMm, maxX: q.xMm + q.lengthMm, maxY: q.yMm + q.widthMm }),
          'Remnant proposals overlap; the same material would be counted twice.',
        );
      }
    }
  }
  function validateResult(result, sourceInventory) {
    assert(
      result && result.validation?.valid === true && ['complete', 'partial'].includes(result.status),
      'Record cuts only from a validated layout. Repack the batch first.',
    );
    assert(
      Array.isArray(result.boards) && result.boards.length <= LIMITS.boardsPerPlan,
      'The layout has no valid assigned-board list.',
    );
    const rows = new Map(sourceInventory.map((row) => [row.id, row])),
      boardIds = new Set(),
      physicalIds = new Set();
    for (const board of result.boards) validateBoard(board, rows, boardIds, physicalIds);
  }
  function capture(workspace, result, options = {}) {
    const current = normalizeWorkspace(workspace);
    validateResult(result, current.inventory);
    const layoutId =
      options.layoutId ||
      'layout-' +
        Date.now().toString(36) +
        '-' +
        (++serial).toString(36) +
        '-' +
        Math.random().toString(36).slice(2, 9);
    assert(id(layoutId) && layoutId.length <= 180, 'The cut plan needs a valid ID of at most 180 characters.');
    assert(
      !current.cutLedger.entries.some((entry) => entry.layoutId === layoutId),
      'Use a fresh layout ID when packing a new job.',
    );
    return {
      format: 'logo-cut-plan',
      version: 1,
      id: layoutId,
      sourceInventory: clone(current.inventory),
      workspaceSignature: workspaceKey(current),
      layoutSignature: layoutKey(result),
    };
  }
  function applyEntry(inventory, entry) {
    const next = clone(inventory),
      map = new Map(next.map((row) => [row.id, row]));
    for (const change of entry.changes) {
      const row = map.get(change.stockId);
      assert(
        row && equal(row, change.before),
        'Recorded cuts cannot be reconciled with this layout. Repack the remaining stock.',
      );
      row.quantity = change.quantityAfter;
    }
    for (const row of entry.addedStock) {
      assert(!map.has(row.id), 'An offcut stock ID is already present.');
      const item = clone(row);
      next.push(item);
      map.set(item.id, item);
    }
    return next;
  }
  function inspect(workspace, result, options = {}) {
    const current = normalizeWorkspace(workspace),
      plan = result?.inventoryPlan;
    assert(
      plan &&
        plan.format === 'logo-cut-plan' &&
        plan.version === 1 &&
        id(plan.id) &&
        Array.isArray(plan.sourceInventory),
      'Pack the batch again before recording completed cuts.',
    );
    const original = normalizeWorkspace({ inventory: plan.sourceInventory });
    validateResult(result, original.inventory);
    assert(
      plan.workspaceSignature === workspaceKey(current),
      'The batch or packing settings changed. Repack before recording cuts from a new layout.',
    );
    assert(
      plan.layoutSignature === layoutKey(result),
      'The board layout changed after its cut plan was prepared. Repack before recording cuts.',
    );
    const prior = current.cutLedger.entries.filter(
        (entry) => entry.status === 'recorded' && entry.layoutId === plan.id,
      ),
      completed = new Set();
    let expected = clone(original.inventory);
    for (const entry of prior) {
      for (const board of entry.boards) {
        assert(
          result.boards.some((b) => b.id === board.boardId),
          'The cut ledger names a board absent from this layout.',
        );
        completed.add(board.boardId);
      }
      expected = applyEntry(expected, entry);
    }
    assert(
      inventoryKey(expected) === inventoryKey(current.inventory),
      'Inventory changed since this layout was packed. Repack the remaining stock before recording further cuts.',
    );
    const selected =
      options.boardIds == null ? result.boards.filter((b) => !completed.has(b.id)).map((b) => b.id) : options.boardIds;
    assert(
      Array.isArray(selected) && selected.every(id) && new Set(selected).size === selected.length,
      'Choose each completed board once.',
    );
    for (const boardId of selected) {
      assert(
        result.boards.some((b) => b.id === boardId),
        'A selected board does not belong to this layout.',
      );
      assert(!completed.has(boardId), 'That board has already been recorded as cut.');
    }
    const selectedSet = new Set(selected),
      bySource = new Map();
    for (const board of result.boards.filter((b) => selectedSet.has(b.id)))
      bySource.set(board.stockId, (bySource.get(board.stockId) || 0) + 1);
    const map = new Map(current.inventory.map((row) => [row.id, row]));
    for (const [stockId, count] of bySource)
      assert(
        map.has(stockId) && map.get(stockId).quantity >= count,
        'There are not enough boards left in the selected stock row.',
      );
    return { current, plan, completed, selected, selectedSet, bySource };
  }
  function previewCommit(workspace, result, options = {}) {
    try {
      const state = inspect(workspace, result, options);
      return {
        valid: true,
        canCommit: state.selected.length > 0,
        errors: [],
        layoutId: state.plan.id,
        completedBoardIds: [...state.completed],
        selectedBoardIds: state.selected.slice(),
        boards: result.boards.map((board) => ({
          boardId: board.id,
          stockId: board.stockId,
          stockOrdinal: board.stockOrdinal,
          materialKey: board.materialKey,
          thicknessMm: board.thicknessMm,
          lengthMm: board.lengthMm,
          widthMm: board.widthMm,
          grainAxis: board.grainAxis,
          completed: state.completed.has(board.id),
          eligible: !state.completed.has(board.id),
          selected: state.selectedSet.has(board.id),
          parts: board.placements.length,
          remnants: clone(board.reusableOffcuts || []),
        })),
        consumption: [...state.bySource].map(([stockId, quantity]) => ({ stockId, quantity })),
      };
    } catch (error) {
      return {
        valid: false,
        canCommit: false,
        errors: [error.message],
        completedBoardIds: [],
        selectedBoardIds: [],
        boards: [],
        consumption: [],
      };
    }
  }
  function commit(workspace, result, options = {}) {
    assert(
      Array.isArray(options.boardIds) && options.boardIds.length > 0,
      'Explicitly select the boards you have finished cutting.',
    );
    const state = inspect(workspace, result, options),
      { current, plan, selected, selectedSet, bySource } = state;
    assert(
      current.cutLedger.entries.length < LIMITS.ledgerEntries,
      'The cut ledger is full. Save this workspace before starting a fresh inventory workspace.',
    );
    const measurements = options.remnants == null ? [] : options.remnants;
    assert(
      Array.isArray(measurements) && measurements.length <= LIMITS.inventoryRows,
      'Invalid measured-remnant list.',
    );
    const timestamp = options.recordedAt || new Date().toISOString();
    assert(typeof timestamp === 'string' && timestamp.length <= 100, 'Invalid cut-record date.');
    const sequence = current.cutLedger.nextSequence,
      transactionId = plan.id + '-record-' + sequence;
    assert(
      id(transactionId) && !current.cutLedger.entries.some((e) => e.id === transactionId),
      'The cut-record ID already exists.',
    );
    const seen = new Set(),
      addedStock = [],
      warnings = [];
    for (let i = 0; i < measurements.length; i++) {
      const measurement = measurements[i];
      assert(
        measurement && selectedSet.has(measurement.boardId),
        'Add remnants only from boards selected as completed.',
      );
      const board = result.boards.find((b) => b.id === measurement.boardId),
        rect = (board.reusableOffcuts || []).find((r) => r.id === measurement.remnantId),
        key = measurement.boardId + '\n' + measurement.remnantId;
      assert(rect && !seen.has(key), 'Choose each proposed remnant once.');
      seen.add(key);
      assert(
        measurement.measured === true,
        'Confirm that every retained remnant was physically measured after cutting.',
      );
      assert(
        [measurement.lengthMm, measurement.widthMm, measurement.thicknessMm].every(positive),
        'Enter measured length, width and thickness for every retained remnant.',
      );
      assert(
        measurement.lengthMm <= rect.lengthMm + EPS && measurement.widthMm <= rect.widthMm + EPS,
        'A measured remnant exceeds its proposed usable rectangle. Enter a smaller verified rectangle, or add other stock manually.',
      );
      const newId = transactionId + '-offcut-' + (i + 1);
      assert(
        id(newId) && !current.inventory.some((row) => row.id === newId),
        'An offcut with this ID already exists or is invalid.',
      );
      if (!near(measurement.thicknessMm, board.thicknessMm))
        warnings.push(
          'Measured offcut thickness ' +
            measurement.thicknessMm +
            ' mm differs from its parent stock entry (' +
            board.thicknessMm +
            ' mm). Future designs must match the measured thickness.',
        );
      addedStock.push({
        id: newId,
        materialKey: board.materialKey,
        thicknessMm: measurement.thicknessMm,
        lengthMm: measurement.lengthMm,
        widthMm: measurement.widthMm,
        quantity: 1,
        grainAxis: board.grainAxis,
        source: ('Measured offcut from ' + board.stockId).slice(0, 70).trim(),
        measurementStatus: 'measured',
        provenance: {
          kind: 'cut-remnant',
          layoutId: plan.id,
          transactionId,
          parentStockId: board.stockId,
          parentBoardId: board.id,
          parentStockOrdinal: board.stockOrdinal,
          parentThicknessMm: board.thicknessMm,
          remnantId: rect.id,
          sourceRect: {
            xMm: rect.xMm,
            yMm: rect.yMm,
            lengthMm: rect.lengthMm,
            widthMm: rect.widthMm,
            trimReserveMm: rect.trimReserveMm,
          },
          stockRotationDeg: board.stockRotationDeg || 0,
          measuredAfterCut: true,
          recordedAt: timestamp,
        },
      });
    }
    assert(
      current.inventory.length + addedStock.length <= LIMITS.inventoryRows,
      'There are too many inventory rows to add these remnants. Remove unused empty rows or retain fewer remnants.',
    );
    const transaction = {
      id: transactionId,
      layoutId: plan.id,
      status: 'recorded',
      recordedAt: timestamp,
      boards: result.boards
        .filter((b) => selectedSet.has(b.id))
        .map((b) => ({
          boardId: b.id,
          stockId: b.stockId,
          stockOrdinal: b.stockOrdinal,
          partIds: b.placements.map((p) => p.partId),
        })),
      changes: [...bySource].map(([stockId, quantity]) => {
        const before = clone(current.inventory.find((row) => row.id === stockId));
        return { stockId, before, quantityAfter: before.quantity - quantity };
      }),
      addedStock,
    };
    const next = clone(current);
    next.inventory = applyEntry(next.inventory, transaction);
    next.cutLedger.entries.push(clone(transaction));
    next.cutLedger.nextSequence = sequence + 1;
    return { workspace: next, transaction: clone(transaction), warnings: [...new Set(warnings)] };
  }
  function inspectUndo(workspace) {
    const current = normalizeWorkspace(workspace),
      transaction = [...current.cutLedger.entries].reverse().find((entry) => entry.status === 'recorded');
    assert(transaction, 'There is no recorded stock update to undo.');
    const rows = new Map(current.inventory.map((row) => [row.id, row]));
    for (const change of transaction.changes)
      assert(
        rows.has(change.stockId) && equal(rows.get(change.stockId), afterRow(change)),
        'A source stock row changed after this cut record. Undo would overwrite later edits.',
      );
    for (const row of transaction.addedStock)
      assert(
        rows.has(row.id) && equal(rows.get(row.id), row),
        'A recorded offcut was edited, removed or consumed. Restore that change before undoing this stock update.',
      );
    return { current, transaction };
  }
  function previewUndo(workspace) {
    try {
      const { transaction } = inspectUndo(workspace);
      return { valid: true, errors: [], transaction: clone(transaction) };
    } catch (error) {
      return { valid: false, errors: [error.message], transaction: null };
    }
  }
  function undo(workspace, options = {}) {
    const { current, transaction } = inspectUndo(workspace),
      next = clone(current),
      removed = new Set(transaction.addedStock.map((row) => row.id)),
      before = new Map(transaction.changes.map((change) => [change.stockId, change.before]));
    next.inventory = next.inventory
      .filter((row) => !removed.has(row.id))
      .map((row) => (before.has(row.id) ? clone(before.get(row.id)) : row));
    const record = next.cutLedger.entries.find((entry) => entry.id === transaction.id);
    record.status = 'undone';
    record.undoneAt = options.recordedAt || new Date().toISOString();
    return { workspace: next, transaction: clone(record), warnings: [] };
  }
  const api = {
    version: '1.0.0',
    limits: LIMITS,
    normalizeWorkspace,
    capture,
    previewCommit,
    commit,
    previewUndo,
    undo,
  };
  global.FabricationInventory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);

/* StockDesigns: bounded proposals verified by the production packer. */
(function (global) {
  'use strict';
  const EPS = 1e-6,
    clone = (x) =>
      Array.isArray(x)
        ? x.map(clone)
        : x && typeof x === 'object'
          ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, clone(v)]))
          : x,
    clock = () => (global.performance?.now ? global.performance.now() : Date.now());
  const PLANAR = [
    'width',
    'web',
    'postWidth',
    'keyWidth',
    ...['left', 'main', 'small'].flatMap((n) => [n + 'CoreLength', n + 'CoreWidth', n + 'WebLength', n + 'WebWidth']),
  ];
  const BASE = ['baseWidth', 'baseDepth', 'hardwareEndInset', 'hardwareSideInset'];
  const angle = (x) => ((x % 180) + 180) % 180;
  const human = (k) =>
    ({
      width: 'Logo width',
      web: 'Metal web width',
      postWidth: 'Post width',
      baseWidth: 'Base width',
      baseDepth: 'Base depth',
      grain: 'Assembled grain direction',
      hardwareEndInset: 'Hardware end inset',
      hardwareSideInset: 'Hardware side inset',
    })[k] || k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  function changes(before, after) {
    return Object.keys(before)
      .filter(
        (k) => typeof before[k] === 'number' && Number.isFinite(after[k]) && Math.abs(before[k] - after[k]) > 1e-7,
      )
      .map((k) => ({
        key: k,
        label: human(k),
        before: before[k],
        after: after[k],
        unit: k === 'grain' ? 'deg' : 'mm',
      }));
  }
  function limits(state) {
    const out = global.LogoModel.controlLimits(state);
    if (state.logo === 'rp' && state.baseScrews !== false && global.BaseHardware?.controlLimits)
      for (const [k, v] of Object.entries(global.BaseHardware.controlLimits(state))) {
        const old = out[k];
        out[k] = old ? { min: Math.max(old.min, v.min), max: Math.min(old.max, v.max) } : v;
      }
    return out;
  }
  function ignored(state) {
    const x = new Set(['explode', 'grain', 'keyWidth']);
    if (state.matchFaces) x.add('backWood');
    if (state.matchBase) x.add('upperWood');
    if (state.matchPost) x.add('postWidth');
    if (state.matchHardwareInsets) x.add('hardwareSideInset');
    if (!state.wordmark) {
      x.add('textHeight');
      x.add('textInset');
    }
    if (state.baseScrews === false)
      for (const k of [
        'screwPairs',
        'screwDiameter',
        'screwClearance',
        'screwHeadDiameter',
        'screwHeadAngle',
        'screwLength',
        'insertOuterDiameter',
        'insertBoreDiameter',
        'insertLength',
        'hardwareEndInset',
        'hardwareSideInset',
      ])
        x.add(k);
    return x;
  }
  function parameterIssues(state) {
    const skip = ignored(state),
      issues = [];
    for (const [k, b] of Object.entries(limits(state))) {
      if (skip.has(k) || state[k] === undefined) continue;
      const v = state[k];
      if (!Number.isFinite(v) || v < b.min - EPS || v > b.max + EPS)
        issues.push(human(k) + ' violates the model fit limits.');
    }
    return issues;
  }
  function candidateState(baseline, scale, grain, resizeBase) {
    const s = clone(baseline),
      allowed = new Set(PLANAR.concat(resizeBase ? BASE : []));
    for (const key of PLANAR) if (Number.isFinite(s[key])) s[key] *= scale;
    if (resizeBase) for (const key of BASE) if (Number.isFinite(s[key])) s[key] *= scale;
    s.grain = grain;
    s.concept = 'custom';
    // Fixed clearance terms can limit connector lengths. Only explicitly allowed
    // planar dimensions move; material thickness and purchased hardware stay fixed.
    for (let pass = 0; pass < 5; pass++) {
      const bounds = limits(s);
      let changed = false;
      for (const key of allowed) {
        if (key === 'width' || !Number.isFinite(s[key]) || !bounds[key]) continue;
        if ((key === 'postWidth' && s.matchPost) || (key === 'hardwareSideInset' && s.matchHardwareInsets)) continue;
        const b = bounds[key];
        if (b.max < b.min) continue;
        const v = Math.max(b.min, Math.min(b.max, s[key]));
        if (Math.abs(v - s[key]) > 1e-8) {
          s[key] = v;
          changed = true;
        }
      }
      if (s.matchPost) s.postWidth = s.web;
      if (s.matchHardwareInsets) s.hardwareSideInset = s.hardwareEndInset;
      if (!changed) break;
    }
    return s;
  }
  function inventoryForMachine(raw) {
    const out = [],
      excluded = [];
    for (const row of raw) {
      if (
        !row ||
        !Number.isFinite(row.quantity) ||
        !Number.isInteger(row.quantity) ||
        row.quantity < 0 ||
        ![row.lengthMm, row.widthMm, row.thicknessMm].every((v) => Number.isFinite(v) && v > 0)
      )
        throw new Error('Stock studies need valid measured dimensions and whole stock quantities.');
      if (!row.quantity) continue;
      const wood = !!global.LogoModel.woods[row.materialKey],
        fits = (l, w) => l <= 1219.2 + EPS && w <= 609.6 + EPS;
      if (!wood || fits(row.lengthMm, row.widthMm)) {
        out.push(clone(row));
        continue;
      }
      if (fits(row.widthMm, row.lengthMm)) {
        out.push({
          ...clone(row),
          lengthMm: row.widthMm,
          widthMm: row.lengthMm,
          grainAxis: row.grainAxis === 'width' ? 'length' : 'width',
          stockRotationDeg: 90,
          originalLengthMm: row.lengthMm,
          originalWidthMm: row.widthMm,
          originalGrainAxis: row.grainAxis,
        });
        continue;
      }
      excluded.push(row.id || 'unnamed stock');
    }
    return { inventory: out, excluded };
  }
  function dimensions(loops, rotation) {
    const r = (rotation * Math.PI) / 180,
      c = Math.cos(r),
      s = Math.sin(r);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const l of loops)
      for (const [x, y] of l) {
        const a = c * x - s * y,
          b = s * x + c * y;
        x0 = Math.min(x0, a);
        x1 = Math.max(x1, a);
        y0 = Math.min(y0, b);
        y1 = Math.max(y1, b);
      }
    return { width: x1 - x0, height: y1 - y0 };
  }
  function rotations(part, board, settings) {
    if (settings.grainAligned !== false && Number.isFinite(part.grainAngleDeg))
      return [(board.grainAxis === 'width' ? 90 : 0) - part.grainAngleDeg];
    const angles = [];
    for (let a = 0; a < 180; a += 15) angles.push(a);
    for (const l of part.nestingLoops)
      for (let i = 0; i < l.length; i++) {
        const p = l[i],
          q = l[(i + 1) % l.length];
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 1)
          angles.push(angle((-Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI));
      }
    return angles;
  }
  function individualFit(parts, stock, settings) {
    const failures = [];
    for (const part of parts) {
      const rows = stock.filter(
        (r) => r.materialKey === part.materialKey && Math.abs(r.thicknessMm - part.thicknessMm) < EPS && r.quantity > 0,
      );
      if (!rows.length) {
        failures.push({
          partId: part.id,
          reason: 'missing-material',
          materialKey: part.materialKey,
          thicknessMm: part.thicknessMm,
        });
        continue;
      }
      const margin = part.materialKind === 'wood' ? settings.woodMarginMm : settings.metalMarginMm;
      const fits = rows.some((b) =>
        rotations(part, b, settings).some((a) => {
          const d = dimensions(part.nestingLoops, a);
          return d.width <= b.lengthMm - 2 * margin + EPS && d.height <= b.widthMm - 2 * margin + EPS;
        }),
      );
      if (!fits)
        failures.push({
          partId: part.id,
          reason: 'individual-outline-fit',
          materialKey: part.materialKey,
          thicknessMm: part.thicknessMm,
        });
    }
    return { valid: !failures.length, failures };
  }
  function proxyParts(baseParts, state, baseline, scale) {
    return baseParts.map((p) => {
      if (p.materialKind !== 'wood') return p;
      const base = p.id === 'base-top' || p.id === 'base-bottom';
      let loops;
      if (base) loops = [global.LogoModel.baseOutline(state).map(([x, y]) => [x, p.id === 'base-top' ? -y : y])];
      else loops = p.nestingLoops.map((l) => l.map(([x, y]) => [x * scale, y * scale]));
      const original = Number.isFinite(p.grainAngleDeg) ? p.grainAngleDeg : 0,
        delta = state.grain - baseline.grain,
        det = p.sourceToPrimary?.matrix
          ? Math.sign(
              p.sourceToPrimary.matrix[0] * p.sourceToPrimary.matrix[3] -
                p.sourceToPrimary.matrix[1] * p.sourceToPrimary.matrix[2],
            )
          : 1;
      return { ...p, nestingLoops: loops, grainAngleDeg: angle(original + det * delta) };
    });
  }
  function copies(parts, quantity, id) {
    const result = [];
    for (let c = 1; c <= quantity; c++)
      for (const p of parts)
        result.push({
          ...p,
          id: id + '-c' + c + '-' + p.id,
          sourcePartId: p.id,
          assemblyId: id + '-copy-' + c,
          designId: id,
          designLabel: 'Stock-fit proposal',
          copyIndex: c,
          quantity: 1,
        });
    return result;
  }
  function score(p) {
    return [
      -p.state.width,
      p.changes.filter((c) => c.key === 'grain').length,
      p.changes.filter((c) => BASE.includes(c.key)).length,
      p.layout.boards.length,
      p.layout.stats.boardAreaMm2,
    ];
  }
  function compare(a, b) {
    const x = score(a),
      y = score(b);
    for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > EPS) return x[i] - y[i];
    return 0;
  }
  async function search(input = {}) {
    if (
      !global.LogoModel?.build ||
      !global.FabricationGeometry?.extract ||
      !global.FabricationNesting?.pack ||
      !global.MassProperties
    )
      throw new Error('The design and fabrication modules must be loaded before a stock study.');
    if (!input.state || !Array.isArray(input.inventory))
      throw new Error('Choose a current design and stock inventory.');
    const state = clone(input.state),
      inventorySnapshot = clone(input.inventory),
      engravingMetrics = input.engravingMetrics ? clone(input.engravingMetrics) : null,
      analysis = input.analysis ? clone(input.analysis) : {};
    if (state.logo !== 'rp')
      throw new Error(
        'This stock-fit study currently supports the freestanding RP design. MoTrPAC can still be packed in the fabrication workspace.',
      );
    const quantity = input.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100)
      throw new Error('Use a whole study quantity from 1 to 100.');
    const minScale = input.minScale ?? 0.5,
      minTiltDeg = input.minTiltDeg ?? 0;
    if (!Number.isFinite(minScale) || minScale < 0.25 || minScale > 1)
      throw new Error('Minimum logo scale must be between 25% and 100%.');
    if (!Number.isFinite(minTiltDeg) || minTiltDeg < 0 || minTiltDeg >= 90)
      throw new Error('Minimum ideal tipping angle must be from 0° to below 90°.');
    const includeMetal = input.includeMetal === true,
      allowGrain = input.allowGrainChange === true,
      allowBase = input.allowBaseResize === true;
    const rawSettings = input.packingSettings || {},
      settings = {
        ...rawSettings,
        woodGapMm: rawSettings.woodGapMm ?? rawSettings.gapMm ?? 6,
        woodMarginMm: rawSettings.woodMarginMm ?? rawSettings.marginMm ?? 10,
        metalGapMm: rawSettings.metalGapMm ?? rawSettings.gapMm ?? 3,
        metalMarginMm: rawSettings.metalMarginMm ?? rawSettings.marginMm ?? 5,
      };
    for (const k of ['woodGapMm', 'woodMarginMm', 'metalGapMm', 'metalMarginMm'])
      if (!Number.isFinite(settings[k]) || settings[k] < 0)
        throw new Error('Study clearances must be finite nonnegative distances.');
    for (const k of ['maxTimeMs', 'maxCandidates', 'maxProposals', 'packTimeMs'])
      if (input[k] !== undefined && (!Number.isFinite(input[k]) || input[k] <= 0))
        throw new Error('Study limits must be finite positive numbers.');
    const pushPercent = analysis.pushPercent ?? 100;
    if (!Number.isFinite(pushPercent) || pushPercent <= 0 || pushPercent > 100)
      throw new Error('Study push height must be above 0% and at most 100% of the assembled height.');
    const timeBudget = Math.max(1000, Math.min(120000, input.maxTimeMs ?? 45000)),
      maxAttempts = Math.max(1, Math.min(30, Math.floor(input.maxCandidates ?? 12))),
      maxProposals = Math.max(1, Math.min(5, Math.floor(input.maxProposals ?? 3))),
      start = clock();
    const diagnostics = {
        screened: 0,
        exactEvaluations: 0,
        packingAttempts: 0,
        rejections: [],
        elapsedMs: 0,
        stockExcluded: [],
        baselineFit: null,
      },
      proposals = [];
    let cancelled = false,
      timedOut = false;
    const stopped = () => {
      if (input.isCancelled?.()) cancelled = true;
      if (clock() - start >= timeBudget) timedOut = true;
      return cancelled || timedOut;
    };
    const progress = (extra) =>
      input.onProgress?.({ phase: 'screening', ...extra, elapsedMs: clock() - start, proposals: proposals.length });
    const checkpoint = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      return stopped();
    };
    const finish = () => {
      diagnostics.elapsedMs = clock() - start;
      return {
        status: cancelled ? 'cancelled' : timedOut ? 'time-budget' : proposals.length ? 'complete' : 'no-proposal',
        proposals: proposals.sort(compare),
        scope: includeMetal ? 'wood-and-metal' : 'wood-only',
        scopeNote: includeMetal
          ? 'All wood and the metal insert are included; optional shims and purchased hardware are excluded.'
          : 'All wood parts are included. The metal insert, purchased hardware and optional shims still need separate provision.',
        quantity,
        diagnostics,
        settings: {
          minScale,
          minTiltDeg,
          allowGrainChange: allowGrain,
          allowBaseResize: allowBase,
          includeMetal,
          packingSettings: settings,
        },
        method:
          'Bounded proposal search with exact source geometry and complete validated stock layouts; no proof of a global maximum.',
        limitations: [
          'Proposals do not consume stock or change the current design.',
          'Logo scaling includes in-plane core, connector and web dimensions; material thicknesses, species, joint clearances and hardware sizes/counts are locked.',
          'Apply a proposal explicitly and recapture its artwork before production.',
          'Fits are geometric estimates; kerf, pocket depth, workholding and joint strength need physical validation.',
        ],
      };
    };
    if (await checkpoint()) return finish();
    const machine = inventoryForMachine(inventorySnapshot),
      stock = machine.inventory;
    diagnostics.stockExcluded = machine.excluded;
    let initial;
    try {
      initial = global.FabricationGeometry.extract(state, { includeMetal, includeShims: false });
    } catch (error) {
      throw new Error('Resolve the starting design before a stock study: ' + error.message);
    }
    if (!initial.valid)
      throw new Error('Resolve the starting design before a stock study: ' + initial.errors.join(' '));
    const firstFit = individualFit(initial.parts, stock, settings);
    diagnostics.baselineFit = firstFit;
    if (firstFit.failures.some((f) => f.reason === 'missing-material')) {
      diagnostics.rejections.push({
        reason: 'Missing matching species or thickness cannot be fixed by resizing the logo.',
        parts: firstFit.failures.filter((f) => f.reason === 'missing-material'),
      });
      return finish();
    }
    if (state.wordmark && !engravingMetrics)
      throw new Error(
        'Measured wordmark dimensions are required. Rebuild the model preview before studying stock fit.',
      );
    const grains = [state.grain];
    if (allowGrain && settings.grainAligned !== false)
      for (let g = 0; g < 180; g += 15) if (!grains.some((x) => Math.abs(angle(x) - g) < EPS)) grains.push(g);
    const seeds = [],
      seen = new Set(),
      baseChoices = allowBase ? [false, true] : [false];
    // Bounding-fit screens are only rejections; reported proposals are packed.
    for (const resizeBase of baseChoices)
      for (const grain of grains) {
        for (let i = 0; i <= 25; i++) {
          const scale = 1 - ((1 - minScale) * i) / 25,
            s = { ...state, width: state.width * scale, grain };
          if (resizeBase) {
            s.baseWidth = state.baseWidth * scale;
            s.baseDepth = state.baseDepth * scale;
          }
          const parts = proxyParts(initial.parts, s, state, scale),
            fit = individualFit(
              parts.filter((p) => p.materialKind === 'wood'),
              stock,
              settings,
            );
          diagnostics.screened++;
          if (fit.valid) {
            const key = [scale.toFixed(9), grain, resizeBase].join('|');
            if (!seen.has(key)) {
              seen.add(key);
              seeds.push({ scale, grain, resizeBase, screenedWidth: s.width });
            }
          }
        }
        if (await checkpoint()) return finish();
      }
    seeds.sort(
      (a, b) =>
        b.scale - a.scale ||
        Number(a.grain !== state.grain) - Number(b.grain !== state.grain) ||
        Number(a.resizeBase) - Number(b.resizeBase) ||
        Math.abs(a.grain - state.grain) - Math.abs(b.grain - state.grain),
    );
    for (const seed of seeds) {
      if (diagnostics.exactEvaluations >= maxAttempts || proposals.length >= maxProposals || (await checkpoint()))
        break;
      diagnostics.exactEvaluations++;
      progress({
        phase: 'geometry',
        candidate: diagnostics.exactEvaluations,
        maxCandidates: maxAttempts,
        widthMm: seed.screenedWidth,
      });
      if (stopped()) break;
      let next, scene, extraction, balance, stability;
      try {
        next = candidateState(state, seed.scale, seed.grain, seed.resizeBase);
        const issues = parameterIssues(next);
        if (issues.length) throw new Error(issues[0]);
        const text = global.OptimizerEvaluator?.engravingCheck(next, engravingMetrics);
        if (next.wordmark && (!text || !text.valid))
          throw new Error(text?.reason || 'Artwork placement could not be verified.');
        extraction = global.FabricationGeometry.extract(next, { includeMetal, includeShims: false });
        if (!extraction.valid) throw new Error(extraction.errors.join(' '));
        if (!individualFit(extraction.parts, stock, settings).valid)
          throw new Error('The exact parts do not individually fit the selected stock.');
        scene = global.LogoModel.build({
          ...next,
          view: 'assembled',
          explode: 0,
          showFront: true,
          showBack: true,
          showMetal: true,
          showBase: true,
        });
        balance = global.MassProperties.estimate(scene.massGeometry, analysis.densityOverrides || {});
        stability = global.MassProperties.stability(balance, {
          pushHeightMm: (scene.massGeometry.assembledHeightMm * pushPercent) / 100,
          angleDeg: 0,
        });
        if (!balance.valid || !stability.valid || !(stability.weakest?.tipForceN > 0))
          throw new Error('The candidate does not have a valid freestanding support margin.');
        if (stability.idealTiltDeg + EPS < minTiltDeg)
          throw new Error('The candidate is below the requested minimum ideal tipping angle.');
      } catch (error) {
        diagnostics.rejections.push({
          widthMm: seed.screenedWidth,
          grain: seed.grain,
          resizeBase: seed.resizeBase,
          reason: error.message,
        });
        continue;
      }
      if (await checkpoint()) break;
      const remaining = timeBudget - (clock() - start),
        packBudget = Math.max(100, Math.min(input.packTimeMs ?? 9000, remaining)),
        id = 'stock-proposal-' + diagnostics.exactEvaluations;
      diagnostics.packingAttempts++;
      progress({ phase: 'packing', candidate: diagnostics.exactEvaluations, widthMm: next.width });
      const layout = await global.FabricationNesting.pack(copies(extraction.parts, quantity, id), stock, {
        ...settings,
        preserveOffcuts: false,
        maxTrials: Math.min(3, settings.maxTrials ?? 3),
        maxTimeMs: packBudget,
        isCancelled: () => stopped(),
        onProgress: (p) => {
          if (p.phase === 'packing')
            progress({
              phase: 'packing',
              candidate: diagnostics.exactEvaluations,
              widthMm: next.width,
              placedParts: p.placedParts,
              totalParts: p.totalParts,
            });
        },
      });
      if (stopped()) break;
      if (
        !layout.validation?.valid ||
        layout.status !== 'complete' ||
        layout.unplaced.length ||
        layout.stats.assembliesComplete !== quantity
      ) {
        diagnostics.rejections.push({
          widthMm: next.width,
          grain: next.grain,
          resizeBase: seed.resizeBase,
          reason: layout.stats?.timedOut
            ? 'The packing time budget ended without a complete layout.'
            : 'No complete stock layout was found for all requested copies.',
          placedParts: layout.stats?.placedParts,
          requestedParts: layout.stats?.requestedParts,
        });
        continue;
      }
      proposals.push({
        id,
        state: next,
        scale: next.width / state.width,
        changes: changes(state, next),
        idealTiltDeg: stability.idealTiltDeg,
        massG: balance.massG,
        weakestTipForceN: stability.weakest.tipForceN,
        assembledHeightMm: scene.massGeometry.assembledHeightMm,
        layout,
        completeSelectedParts: true,
        scope: includeMetal ? 'wood-and-metal' : 'wood-only',
        warnings: [...new Set(extraction.warnings)],
        artworkNeedsRecapture: !!next.wordmark,
        materialAndThicknessPreserved: true,
      });
      progress({ phase: 'proposal', candidate: diagnostics.exactEvaluations, widthMm: next.width });
    }
    return finish();
  }
  global.StockDesigns = { search, individualFit, changes, version: '27.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.StockDesigns;
})(typeof window === 'undefined' ? globalThis : window);

/* Raw, extra-scrap kerf coupon. It never changes production geometry. */
(function (global) {
  'use strict';
  const NOMINAL = 20,
    FRAME = 40,
    PAGE = 60;
  function measured(value) {
    if (typeof value !== 'number' && typeof value !== 'string') return NaN;
    if (typeof value === 'string' && !value.trim()) return NaN;
    return Number(value);
  }
  function estimate(hole, plug) {
    const h = measured(hole),
      p = measured(plug),
      invalid = (message) => ({ valid: false, kerfMm: null, halfKerfMm: null, message });
    if (!Number.isFinite(h) || !Number.isFinite(p)) return invalid('Enter both measured dimensions in millimeters.');
    if (h <= 0 || p <= 0 || h >= FRAME || p >= FRAME)
      return invalid(
        'Measurements must be positive and smaller than the 40 mm coupon frame. Check the units and measurement locations.',
      );
    if (h < p)
      return invalid(
        'The hole cannot be smaller than its raw-cut plug. Check measurements and confirm that compensation was off for this test.',
      );
    const kerf = (h - p) / 2;
    if (kerf >= (FRAME - NOMINAL) / 2)
      return invalid(
        'These measurements imply a cut wider than the remaining coupon frame. Check the units and test settings.',
      );
    return {
      valid: true,
      holeMm: h,
      plugMm: p,
      kerfMm: kerf,
      halfKerfMm: kerf / 2,
      meanSizeMm: (h + p) / 2,
      nominalSizeMm: NOMINAL,
      nominalErrorMm: (h + p) / 2 - NOMINAL,
      message:
        kerf === 0
          ? 'No difference was resolved. Repeat with sufficient measurement resolution; this does not establish a zero-width beam.'
          : 'Estimate from an uncompensated test cut. Use one compensation method for production.',
    };
  }
  function dxf() {
    const rows = [],
      put = (code, value) => rows.push(String(code), String(value));
    put(999, 'Millimeter geometry. RAW KERF TEST ONLY: compensation OFF. Explicitly choose mm on import.');
    put(0, 'SECTION');
    put(2, 'HEADER');
    put(9, '$ACADVER');
    put(1, 'AC1009');
    put(9, '$LUNITS');
    put(70, 2);
    put(9, '$LUPREC');
    put(70, 4);
    put(0, 'ENDSEC');
    put(0, 'SECTION');
    put(2, 'ENTITIES');
    for (const loop of [
      [
        [20, 20],
        [20, 40],
        [40, 40],
        [40, 20],
      ],
      [
        [10, 10],
        [50, 10],
        [50, 50],
        [10, 50],
      ],
    ]) {
      put(0, 'POLYLINE');
      put(8, '0');
      put(66, 1);
      put(10, 0);
      put(20, 0);
      put(30, 0);
      put(70, 1);
      for (const [x, y] of loop) {
        put(0, 'VERTEX');
        put(8, '0');
        put(10, x);
        put(20, y);
        put(30, 0);
        put(70, 0);
      }
      put(0, 'SEQEND');
      put(8, '0');
    }
    put(0, 'ENDSEC');
    put(0, 'EOF');
    return rows.join('\r\n') + '\r\n';
  }
  function files() {
    const svg =
      '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="60mm" viewBox="0 0 60 60">\n<title>RAW kerf test — compensation OFF</title>\n<desc>20 mm inner square and 40 mm outer frame on a 60 mm page. Extra scrap only; no production offsets. Cut the inner square before the outer frame. Explicitly import at 1:1 in millimeters.</desc>\n<path d="M20 20 L20 40 L40 40 L40 20 Z" fill="none" stroke="#ff0000" stroke-width="0.001" opacity="1" style="-inkscape-stroke:hairline"/>\n<path d="M10 10 L50 10 L50 50 L10 50 Z" fill="none" stroke="#ff0000" stroke-width="0.001" opacity="1" style="-inkscape-stroke:hairline"/>\n</svg>\n';
    const readme = `# RAW kerf calibration coupon — test only

This package contains a 20 mm inner square and a 40 mm outer frame on a 60 × 60 mm SVG page. The DXF contains equivalent closed R12 polylines in millimeter coordinates. It is unitless R12 geometry: explicitly choose **millimeters** when importing. Verify that the inner contour measures 20 mm and the outer contour measures 40 mm in the lab software before cutting.

Use separate, appropriate scrap. The coupon is not nested into the production job, included in production part counts, or deducted from your stock inventory. The 60 × 60 mm page is a drawing page, not an automatic stock or clamp-clearance specification. Leave the physical margins required by the actual machine setup.

## Raw measurement procedure

1. Use the same material, measured thickness, lens/focus and approved cutting process planned for production. Recalibrate when those conditions change.
2. For **this raw test only**, turn contour/kerf compensation **OFF**. The supplied paths have no offset. Cut the inner square before the outer frame and retain both the square plug and surrounding frame. This package supplies no power or speed recipe.
3. Let the parts cool. Measure the corresponding inner opening and square plug width in the same direction, at the same measurement height through the cut. Repeat both axes and several locations if appropriate. Taper, char, burrs, melting and sanding can change the dimensions. Keep the measurement/finishing condition consistent with the intended production fit.
4. Let **H** be the opening width and **P** the matching plug width. Estimate full kerf **k = (H − P) / 2**. The usual one-sided contour offset magnitude is **k / 2**, so it is **(H − P) / 4**. For example, H = 20.18 mm and P = 19.82 mm imply k = 0.18 mm and a one-sided magnitude of 0.09 mm.
5. Check the midpoint **(H + P) / 2** against the nominal 20 mm. A discrepancy can indicate scaling, measurement, finishing or process effects; a kerf estimate alone does not correct them. A measured zero difference can be below measurement resolution and does not prove that the beam has zero width.

## Return to production

Use compensation **once** in the production workflow, after confirming the value and which field expects full kerf versus an offset radius. Outside contours and holes require opposite offset directions. Do not enlarge the entire drawing or scale the parts. Do not combine a pre-offset drawing with another machine offset.

Lab64's Fablight workflow uses DXF in FabCreator and instructs users to leave its compensation enabled for production. FabCreator's manual explains kerf compensation in section 4.4.4. Disabling it here is specifically for measuring the raw kerf; restore the appropriate compensated production setup afterward.

Lab64's wood workflow uses Inkscape, the Trotec driver and JobControl. Trotec documents kerf correction in **JobControl Cut**, but availability of that option on Lab64's installed system is unconfirmed. Check the installed software and the actual compensation path with the operator. The production SVGs generated by this app remain nominal, without app-applied offsets.

## Keep these quantities separate

- **Kerf** is material removed by the beam in the plane of a contour cut.
- **Joint clearance** is deliberate space between the intended finished parts. Preserve that allowance when compensating the machining process; do not silently treat it as kerf.
- **Sheet thickness** is measured through the material. Offsetting a metal outline does not change sheet thickness or correct thickness mismatch in its mating slot.
- **Raster pockets** require separate lateral-boundary and measured-depth calibration on the actual material. A through-cut kerf number is not an automatic raster-pocket correction or depth setting.

## References

- Lab64 wood workflow: https://lab64.stanford.edu/tools-equipment/trotec-sp500-laser-cutter
- Lab64 metal workflow: https://lab64.stanford.edu/tools-equipment/fablight-fl4500-laser-cutter
- FabCreator manual, section 4.4.4: https://maker-hub.georgefox.edu/w/images/d/d2/FabCreator_Manual_v3.0.pdf
- Trotec JobControl / JobControl Cut: https://www.troteclaser.com/en/laser-machines/jobcontrol
`;
    const csv =
      'material,measured_stock_thickness_mm,machine,lens_focus,process_settings,measurement_axis,measurement_height,finishing_condition,hole_width_mm,plug_width_mm,full_kerf_mm,half_kerf_mm,midpoint_mm,notes\r\n' +
      Array(14).fill('').join(',') +
      '\r\n';
    return [
      { name: 'kerf_raw_20mm_square.svg', mime: 'image/svg+xml', text: svg },
      { name: 'kerf_raw_20mm_square_mm_R12.dxf', mime: 'application/dxf', text: dxf() },
      { name: 'README_RAW_TEST.md', mime: 'text/markdown', text: readme },
      { name: 'kerf_measurements.csv', mime: 'text/csv', text: csv },
    ];
  }
  function create(options) {
    const host = options.element,
      doc = host?.ownerDocument || global.document;
    if (!host) return null;
    const make = (tag, className, text) => {
      const e = doc.createElement(tag);
      if (className) e.className = className;
      if (text != null) e.textContent = text;
      return e;
    };
    const details = make('details', 'fab-calibration'),
      summary = make('summary', null, 'Kerf test coupon & calculator');
    summary.style.fontWeight = '700';
    summary.style.cursor = 'pointer';
    details.appendChild(summary);
    details.appendChild(
      make(
        'p',
        'fab-help',
        'Use extra scrap to measure an uncompensated test cut. These measurements do not alter the production layouts.',
      ),
    );
    const button = make('button', 'btn', 'Download raw test coupon');
    button.type = 'button';
    button.style.marginTop = '10px';
    details.appendChild(button);
    details.appendChild(
      make(
        'p',
        'fab-help',
        'Coupon: 20 mm inner square, 40 mm outer frame, 60 × 60 mm page. SVG + DXF + instructions. Test compensation OFF; production compensation applied once.',
      ),
    );
    const fields = make('div', 'fab-fields');
    fields.style.gridTemplateColumns = '1fr 1fr';
    function field(label, id) {
      const wrap = make('label', null, label),
        input = make('input');
      input.id = id;
      input.type = 'number';
      input.min = '0';
      input.step = 'any';
      input.value = '';
      input.setAttribute('inputmode', 'decimal');
      wrap.appendChild(input);
      fields.appendChild(wrap);
      return input;
    }
    const hole = field('Hole width H (mm)', 'fab-kerf-hole'),
      plug = field('Matching plug width P (mm)', 'fab-kerf-plug');
    details.appendChild(fields);
    const output = make('p', 'fab-status', 'Enter both measurements to estimate kerf.');
    output.id = 'fab-kerf-result';
    output.setAttribute('role', 'status');
    output.setAttribute('aria-live', 'polite');
    details.appendChild(output);
    const note = make(
      'p',
      'fab-help',
      'Full kerf k = (H − P) / 2. One-sided offset magnitude = k / 2. Measure the same axis and height on the plug and opening.',
    );
    note.id = 'fab-kerf-calculation-note';
    details.appendChild(note);
    details.appendChild(
      make(
        'p',
        'fab-help',
        'Measure each material/thickness/process combination. Keep joint clearance and sheet thickness separate from beam kerf; calibrate raster pocket width and depth separately.',
      ),
    );
    host.replaceChildren(details);
    const format = (n) => Number(n.toPrecision(6)).toString();
    function refresh() {
      const r = estimate(hole.value, plug.value);
      output.dataset.tone = r.valid ? '' : 'warning';
      output.textContent = r.valid
        ? 'Full kerf: ' + format(r.kerfMm) + ' mm · One-sided magnitude: ' + format(r.halfKerfMm) + ' mm'
        : r.message;
      note.textContent = r.valid
        ? r.message +
          ' Measured midpoint: ' +
          format(r.meanSizeMm) +
          ' mm; compare with the 20 mm nominal size to check scale and measurement conditions.'
        : 'Full kerf k = (H − P) / 2. One-sided offset magnitude = k / 2. Measure the same axis and height on the plug and opening.';
      return r;
    }
    hole.addEventListener('input', refresh);
    plug.addEventListener('input', refresh);
    async function download() {
      if (button.disabled) return null;
      button.disabled = true;
      try {
        if (!global.FabricationExport?.zip || typeof options.onDownload !== 'function')
          throw new Error('The calibration download is unavailable.');
        const blob = await global.FabricationExport.zip(files());
        await options.onDownload(blob, 'kerf_calibration_RAW_TEST.zip');
        return blob;
      } catch (error) {
        output.dataset.tone = 'error';
        output.textContent = error.message;
        return null;
      } finally {
        button.disabled = false;
      }
    }
    button.addEventListener('click', download);
    return { refresh, download, element: details };
  }
  global.KerfCalibration = { estimate, files, create, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.KerfCalibration;
})(typeof window === 'undefined' ? globalThis : window);
