import {
  channelOrder,
  convertColorValues,
  isInGamut,
  hexToRgb,
  rgbToXyz,
  GAMUTS,
  normalizeWithRange,
  unscaleWithRange,
  projectToGamut,
} from "../core/colorSpaces.js";
import { clamp } from "../core/util.js";
import { random as sharedRandom, createRandom } from "../core/random.js";
import { nelderMeadAsync } from "./nelderMead.js";
import { createPopulationSearch } from "./populationSearch.js";
import { decodePalette, objectiveInfo, objectiveValue, prepareData } from "./objective.js";
import { aggregateDistances } from "../core/means.js";
import { coordsFromHexForDistanceMetric, coordsFromXyzForDistanceMetric, distanceBetweenCoords } from "../core/distance.js";
import { activeConstraintSets } from "../core/activeConstraints.js";
import { GamutProjectionError, hardModeAtPoint } from "../core/hardConstraints.js";

function logitClamped(p) {
  const t = clamp(p, 1e-6, 1 - 1e-6);
  return Math.log(t / (1 - t));
}

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function wrap01(x) {
  return ((x % 1) + 1) % 1;
}

const TAU = Math.PI * 2;
const DEFAULT_TRAJECTORY_STEPS = 48;

function hueArcFromBounds(boundsH) {
  if (!Array.isArray(boundsH) || boundsH.length < 2) return null;
  const diff = boundsH[1] - boundsH[0];
  const rawSpan = (diff + 1) % 1;
  const span = rawSpan === 0 ? (diff >= 0.999 ? 1 : 1e-6) : rawSpan;
  return {
    startRad: boundsH[0] * TAU,
    spanRad: span * TAU,
    full: span >= 0.999,
  };
}

function channelBoundsForStart(prepLike, ch, scChannel, lightKey) {
  const bounds = prepLike?.bounds || {};
  const constraintSets = activeConstraintSets(bounds, prepLike);
  const topology = prepLike?.constraintTopology || constraintSets?.topology || "contiguous";
  const channelMode = constraintSets?.channels?.[ch]?.mode || "hard";
  const useHard = channelMode === "hard" && topology === "contiguous";
  if (!useHard) return [0, 1];
  if (ch === lightKey) return bounds.boundsByName?.[ch] || bounds.boundsL || [0, 1];
  if (scChannel && ch === scChannel) return bounds.boundsByName?.[ch] || bounds.boundsSc || [0, 1];
  return bounds.boundsByName?.[ch] || [0, 1];
}

function buildRandomParams(dim, rng = sharedRandom) {
  return Array.from({ length: dim }, () => logitClamped(rng()));
}

function pointWindowSummary(constraintSets, channels) {
  const topology = constraintSets?.topology || "contiguous";
  if (topology !== "custom" && topology !== "discontiguous") return null;
  const hardWindows = {};
  let count = 0;
  channels.forEach((ch) => {
    const c = constraintSets?.channels?.[ch];
    if (!c || !Array.isArray(c.pointWindows) || !c.pointWindows.length) return;
    hardWindows[ch] = c.pointWindows.map((w, i) => hardModeAtPoint(c, i) ? w : null);
    count = Math.max(count, c.pointWindows.length);
  });
  return count > 0 ? { count, hardWindows } : null;
}

function normWithinPointWindows(norm, constraintSets, channels, summary) {
  if (!summary?.count) return true;
  for (let i = 0; i < summary.count; i++) {
    let ok = true;
    for (const ch of channels) {
      const windows = summary.hardWindows[ch];
      if (!windows) continue;
      const w = windows[i % windows.length];
      if (!w) continue;
      if (constraintSets.channels[ch]?.type === "hue") {
        const phi = wrap01(norm.h ?? 0) * TAU;
        const d = Math.abs(Math.atan2(Math.sin(phi - w.center), Math.cos(phi - w.center)));
        if (d > Math.max(w.radius, 0) + 1e-10) {
          ok = false;
          break;
        }
      } else {
        const min = Number.isFinite(w.min) ? w.min : Math.max(0, w.center - w.radius);
        const max = Number.isFinite(w.max) ? w.max : Math.min(1, w.center + w.radius);
        const v = norm[ch];
        if (!Number.isFinite(v) || v < min - 1e-10 || v > max + 1e-10) {
          ok = false;
          break;
        }
      }
    }
    if (ok) return true;
  }
  return false;
}

function sampleNormInPointWindow(norm, constraintSets, channels, summary, pointIndex, random) {
  channels.forEach((ch) => {
    const windows = summary?.hardWindows?.[ch];
    const w = windows ? windows[pointIndex % windows.length] : null;
    if (!w) return;
    if (constraintSets.channels[ch]?.type === "hue") {
      const phi = w.center + (random() * 2 - 1) * Math.max(w.radius, 0);
      norm.h = wrap01(phi / TAU);
      return;
    }
    const min = Number.isFinite(w.min) ? w.min : Math.max(0, w.center - w.radius);
    const max = Number.isFinite(w.max) ? w.max : Math.min(1, w.center + w.radius);
    norm[ch] = min + random() * Math.max(max - min, 0);
  });
}

function usesOrderedLightnessRows(prepLike = {}) {
  const rows = prepLike.optimizedRows || [];
  return !(Array.isArray(rows) && rows.some((row) => row?.kind === "tweak"));
}

function encodeNormalizedRowsToParams(normRows, colorSpace, ranges, prepLike = {}) {
  const channels = channelOrder[colorSpace];
  const lightKey = channels.includes("l") ? "l" : channels.includes("jz") ? "jz" : null;
  const scChannel = channels.find((c) => c === "s" || c === "c") || null;
  const hueAnchorRad = Number.isFinite(prepLike?.hueAnchorRad) ? prepLike.hueAnchorRad : 0;
  const constraintSets = activeConstraintSets(prepLike?.bounds, prepLike);
  const topology = prepLike?.constraintTopology || constraintSets?.topology || "contiguous";
  const hueArc = (() => {
    const hueMode = constraintSets?.channels?.h?.mode || "hard";
    const useHard = hueMode === "hard" && topology === "contiguous";
    return useHard ? hueArcFromBounds(prepLike?.bounds?.boundsH) : null;
  })();
  const useOrderedLightness = lightKey && normRows.length > 1 && usesOrderedLightnessRows(prepLike);
  const rows = useOrderedLightness
    ? (() => {
      const [b0, b1] = channelBoundsForStart(prepLike, lightKey, scChannel, lightKey);
      const withY = normRows.map((norm) => {
        const denom = b1 - b0 || 1;
        const t = clamp01((norm[lightKey] - b0) / denom);
        return { norm, y: logitClamped(t) };
      }).sort((a, b) => a.y - b.y);
      const minGap = 1e-4;
      let prevY = null;
      withY.forEach((row, idx) => {
        if (idx === 0) {
          row.yAdj = row.y;
          prevY = row.yAdj;
          return;
        }
        const nextY = Math.max(row.y, prevY + minGap);
        row.yAdj = nextY;
        prevY = nextY;
      });
      return withY;
    })()
    : normRows.map((norm) => ({ norm }));

  const params = [];
  rows.forEach((row, rowIdx) => {
    const encodedBoundsForChannel = (ch) => channelBoundsForStart(prepLike, ch, scChannel, lightKey);
    channels.forEach((ch) => {
      const norm = row.norm;
      if (ch === lightKey) {
        if (useOrderedLightness) {
          if (rowIdx === 0) {
            params.push(row.yAdj);
          } else {
            const prevY = rows[rowIdx - 1].yAdj;
            const diff = Math.max(row.yAdj - prevY, 1e-6);
            params.push(Math.log(diff));
          }
        } else {
          const [b0, b1] = encodedBoundsForChannel(ch);
          const denom = b1 - b0 || 1;
          const t = clamp01((norm[ch] - b0) / denom);
          params.push(logitClamped(t));
        }
        return;
      }

      if (ch === "h") {
        const h01 = wrap01(norm.h ?? 0);
        if (!hueArc || hueArc.full) {
          params.push(h01 * TAU - hueAnchorRad);
          return;
        }
        let phi = h01 * TAU;
        const start = hueArc.startRad;
        const end = hueArc.startRad + hueArc.spanRad;
        while (phi < start) phi += TAU;
        while (phi > end) phi -= TAU;
        if (phi < start) phi = start;
        if (phi > end) phi = end;
        const t = hueArc.spanRad > 0 ? (phi - start) / hueArc.spanRad : 0.5;
        params.push(logitClamped(clamp01(t)));
        return;
      }

      const [b0, b1] = encodedBoundsForChannel(ch);
      const denom = b1 - b0 || 1;
      const t = clamp01((norm[ch] - b0) / denom);
      params.push(logitClamped(t));
    });
  });
  return params;
}

export function buildGamutUniformParams(nColors, colorSpace, gamutPreset, ranges, prepLike = {}) {
  const channels = channelOrder[colorSpace];
  const random = prepLike.random || sharedRandom;
  const samples = [];
  const lightKey = channels.includes("l") ? "l" : channels.includes("jz") ? "jz" : null;
  const scChannel = channels.find((c) => c === "s" || c === "c") || null;
  const hueAnchorRad = Number.isFinite(prepLike?.hueAnchorRad) ? prepLike.hueAnchorRad : 0;
  const gamut = GAMUTS[gamutPreset] || GAMUTS["srgb"];
  const constraintSets = activeConstraintSets(prepLike?.bounds, prepLike);
  const topology = prepLike?.constraintTopology || constraintSets?.topology || "contiguous";
  const pointWindows = pointWindowSummary(constraintSets, channels);
  const hueArc = (() => {
    const hueMode = constraintSets?.channels?.h?.mode || "hard";
    const useHard = hueMode === "hard" && topology === "contiguous";
    return useHard ? hueArcFromBounds(prepLike?.bounds?.boundsH) : null;
  })();

  const isHueAllowed = (h01) => {
    if (!hueArc || hueArc.full) return true;
    const phi = wrap01(h01) * TAU;
    const start = hueArc.startRad;
    const end = hueArc.startRad + hueArc.spanRad;
    if (end <= TAU) return phi >= start && phi <= end;
    return phi >= start || phi <= end - TAU;
  };

  const withinBounds = (norm) => {
    if (pointWindows && !normWithinPointWindows(norm, constraintSets, channels, pointWindows)) return false;
    for (const ch of channels) {
      if (ch === "h") {
        const h01 = wrap01(norm.h ?? 0);
        if (!isHueAllowed(h01)) return false;
        continue;
      }
      const [b0, b1] = channelBoundsForStart(prepLike, ch, scChannel, lightKey);
      const v = norm[ch];
      if (!Number.isFinite(v)) return false;
      if (v < b0 || v > b1) return false;
    }
    return true;
  };

  const sampleNorm = () => {
    const norm = {};
    channels.forEach((ch) => {
      if (ch === "h") {
        if (hueArc && !hueArc.full) {
          const t = random();
          const phi = hueArc.startRad + hueArc.spanRad * t;
          norm.h = wrap01(phi / TAU);
        } else {
          norm.h = random();
        }
        return;
      }
      const [b0, b1] = channelBoundsForStart(prepLike, ch, scChannel, lightKey);
      norm[ch] = b0 + random() * (b1 - b0);
    });
    if (pointWindows?.count) {
      const pointIndex = Math.floor(random() * pointWindows.count);
      sampleNormInPointWindow(norm, constraintSets, channels, pointWindows, pointIndex, random);
    }
    return norm;
  };

  const tryAddSample = (vals) => {
    if (!vals) return false;
    const norm = normalizeWithRange(vals, ranges, colorSpace);
    if (!withinBounds(norm)) return false;
    samples.push({ vals, norm });
    return true;
  };

  const maxAttempts = Math.max(400, nColors * 400);
  let attempts = 0;
  while (samples.length < nColors && attempts < maxAttempts) {
    attempts += 1;
    const norm = sampleNorm();
    const vals = unscaleWithRange(norm, ranges, colorSpace);
    if (!isInGamut(vals, colorSpace, gamutPreset)) continue;
    if (tryAddSample(vals)) continue;
  }

  if (gamut && samples.length < nColors) {
    const rgbAttempts = Math.max(200, nColors * 200);
    let tries = 0;
    while (samples.length < nColors && tries < rgbAttempts) {
      tries += 1;
      try {
        const r = random();
        const g = random();
        const bl = random();
        const xyz = gamut.toXYZ(r, g, bl);
        const vals = convertColorValues(xyz, "xyz", colorSpace);
        if (tryAddSample(vals)) continue;
      } catch (e) {
        // fall through to fallback sampling
      }
    }
  }

  const projectedMaxAttempts = Math.max(1000, nColors * 1000);
  let projectedAttempts = 0;
  while (samples.length < nColors && projectedAttempts < projectedMaxAttempts) {
    projectedAttempts += 1;
    const norm = sampleNorm();
    const vals = unscaleWithRange(norm, ranges, colorSpace);
    const projected = projectToGamut(vals, colorSpace, gamutPreset, colorSpace);
    const projectedNorm = normalizeWithRange(projected, ranges, colorSpace);
    if (!withinBounds(projectedNorm)) continue;
    samples.push({ vals: projected, norm: projectedNorm });
  }

  if (samples.length < nColors) {
    throw new Error(
      `Unable to sample ${nColors} in-gamut start colors within the active ${colorSpace} constraints.`
    );
  }

  return encodeNormalizedRowsToParams(samples.map((row) => row.norm), colorSpace, ranges, prepLike);
}

function buildTweakAnchoredParams(prep) {
  const random = prep.random || sharedRandom;
  const rows = prep.optimizedRows || [];
  if (!rows.some((row) => row?.kind === "tweak" && row.sourceNorm)) return null;
  const channels = channelOrder[prep.colorSpace] || [];
  const normRows = rows.map((role) => {
    if (role?.kind === "tweak" && role.sourceNorm) return { ...role.sourceNorm };
    const norm = {};
    channels.forEach((ch) => {
      norm[ch] = random();
    });
    return norm;
  });
  return encodeNormalizedRowsToParams(normRows, prep.colorSpace, prep.ranges, prep);
}

function generateStartWithInfo(dim, prep, runIndex = 0) {
  if (runIndex === 0) {
    const anchored = buildTweakAnchoredParams(prep);
    if (anchored?.length === dim) {
      const info = objectiveInfo(anchored, prep);
      return { params: anchored, info };
    }
  }
  if (prep.clipToGamutOpt) {
    const params = buildGamutUniformParams(prep.nOptimized ?? prep.nColsToAdd, prep.colorSpace, prep.gamutPreset, prep.ranges, prep);
    const info = objectiveInfo(params, prep);
    return { params, info };
  }
  const params = buildRandomParams(dim, prep.random);
  const info = objectiveInfo(params, prep);
  return { params, info };
}

export async function optimizePalette(palette, config, { onProgress, onVerbose, shouldStop, yieldBudgetMs = 10 } = {}) {
  const colorSpace = config.colorSpace;
  const channels = channelOrder[colorSpace];
  const prep = prepareData(palette, colorSpace, config);
  prep.random = createRandom(config.seed);
  const strategy = config.searchStrategy || "hybrid";
  if (!["random", "adaptive", "hybrid", "population"].includes(strategy)) throw new Error(`Unknown search strategy: ${strategy}`);
  const conditioningHexes = prep.currHex || [];
  const dim = (prep.nOptimized ?? config.nColsToAdd) * channels.length;
  if (dim <= 0) {
    throw new Error("Nothing to optimize: set Colors to add above 0 or mark at least one input color for tweaking.");
  }
  let best = { value: Infinity, par: null, newHex: [], newRaw: [] };
  // Population search spends a nominal evaluation budget on each restart: 30% evolving, the rest polishing.
  const nominalEvaluations = config.maxEvaluationsPerRun ?? Math.max(dim + 6, 2 * (config.nmIterations || 200) + dim + 1);
  const explorationBudget = Math.max(4, Math.floor(nominalEvaluations * 0.3));
  if (strategy === "population" && !(Number.isInteger(nominalEvaluations) && nominalEvaluations >= dim + 1 + explorationBudget)) {
    throw new Error("Search budget must cover the population's exploration and the local simplex.");
  }
  let population = null;
  let evaluations = 0;
  let lastRestartYield = performance.now();
  const trajectorySteps = Math.max(
    1,
    Math.min(
      Math.max(1, config.nmIterations || DEFAULT_TRAJECTORY_STEPS),
      Math.floor(config.trajectorySteps || DEFAULT_TRAJECTORY_STEPS)
    )
  );

  const verboseMeta = {
    distanceMetric: prep.distanceMetric,
    meanType: prep.meanType,
    meanP: prep.meanP,
    colorblindWeights: prep.colorblindWeights,
    cvdModel: prep.cvdModel,
    clipToGamutOpt: prep.clipToGamutOpt,
    gamutPreset: prep.gamutPreset,
  };

  for (let run = 0; run < config.nOptimRuns; run++) {
    if (shouldStop?.()) {
      best.cancelled = true;
      best.meta = { ...(best.meta || {}), reason: "cancelled" };
      break;
    }
    // Short restarts must also let timers/STOP run, even if no solver slice expires.
    if (performance.now() - lastRestartYield >= yieldBudgetMs) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      lastRestartYield = performance.now();
      if (shouldStop?.()) {
        best.cancelled = true;
        best.meta = { ...(best.meta || {}), reason: "cancelled" };
        break;
      }
    }
    const startState = generateStartWithInfo(dim, prep, run);
    let startEvaluations = 1;
    if (strategy === "hybrid" && run % 3 !== 0 && best.par && prep.nOptimized > 1) {
      const incumbent = best.optimizerRaw.map((raw) => normalizeWithRange(raw, prep.ranges, colorSpace));
      const fresh = startState.info.optimizerRaw.map((raw) => normalizeWithRange(raw, prep.ranges, colorSpace));
      const candidates = incumbent.map((_, i) => i);
      for (let attempt = 0; attempt < Math.min(4, incumbent.length); attempt++) {
        const [row] = candidates.splice(Math.floor(prep.random() * candidates.length), 1);
        const rows = incumbent.map((value, i) => i === row ? fresh[i] : value);
        const params = encodeNormalizedRowsToParams(rows, colorSpace, prep.ranges, prep);
        startEvaluations++;
        try {
          const info = objectiveInfo(params, prep);
          if (info.value < startState.info.value) {
            startState.params = params;
            startState.info = info;
          }
        } catch (error) {
          if (!(error instanceof GamutProjectionError)) throw error;
        }
      }
    }
    if (strategy === "population") {
      if (!population) {
        const members = [{ x: startState.params, fx: startState.info.value }];
        const size = Math.min(32, Math.max(4, 4 * dim), explorationBudget);
        while (members.length < size) {
          if (shouldStop?.()) break;
          const candidate = generateStartWithInfo(dim, prep, 1);
          members.push({ x: candidate.params, fx: candidate.info.value });
          startEvaluations++;
        }
        if (members.length < size) {
          evaluations += startEvaluations;
          best.cancelled = true;
          break;
        }
        population = createPopulationSearch(members, prep.random);
      } else population.insert({ x: startState.params, fx: startState.info.value }, true);
      const explored = await population.advance(p => objectiveValue(p, prep),
        Math.max(0, explorationBudget - startEvaluations), shouldStop, yieldBudgetMs);
      startEvaluations += explored.evaluations;
      if (explored.cancelled) {
        evaluations += startEvaluations;
        best.cancelled = true;
        break;
      }
      startState.params = explored.x;
      startState.info = objectiveInfo(explored.x, prep);
    }
    evaluations += startEvaluations;
    const start = startState.params;
    const startInfo = startState.info || objectiveInfo(start, prep);
    const startDetails = attachMeta(
      startInfo.details,
      startInfo.newHex,
      startInfo.newRaw,
      colorSpace,
      conditioningHexes,
      prep
    );
    if (onVerbose) {
      onVerbose({
        ...verboseMeta,
        stage: "start",
        run: run + 1,
        params: start,
        hex: startInfo.newHex,
        raw: startInfo.newRaw,
        optimizerRaw: startInfo.optimizerRaw,
        optimizedRows: startInfo.optimizedRows,
        details: startDetails,
        distance: startInfo.distance,
        penalty: startInfo.penalty,
        paramPenalty: startInfo.paramPenalty,
        gamutPenalty: startInfo.gamutPenalty,
        score: startInfo.score,
        space: prep.colorSpace,
      });
    }
    const res = await nelderMeadAsync((p) => objectiveValue(p, prep), start, {
      maxIterations: config.nmIterations, step: 1.2, trace: true, shouldStop, adaptive: strategy !== "random", yieldBudgetMs,
      maxEvaluations: config.maxEvaluationsPerRun == null && strategy !== "population" ? Infinity : nominalEvaluations - startEvaluations,
    });
    evaluations += res.evaluations;
    if (res.cancelled) {
      best.cancelled = true;
      best.meta = { ...(best.meta || {}), reason: "cancelled" };
      break;
    }
    population?.insert({ x: res.x, fx: res.fx });
    const endInfo = objectiveInfo(res.x, prep);
    const trajectory = onProgress ? buildTrajectory(res.trace, start, res.x, prep, trajectorySteps) : null;
    const endDetails = attachMeta(
      endInfo.details,
      endInfo.newHex,
      endInfo.newRaw,
      colorSpace,
      conditioningHexes,
      prep
    );
    if (onVerbose) {
      onVerbose({
        ...verboseMeta,
        stage: "end",
        reason: res.reason,
        evaluations: res.evaluations + startEvaluations,
        iterations: res.iterations,
        run: run + 1,
        params: res.x,
        hex: endInfo.newHex,
        raw: endInfo.newRaw,
        optimizerRaw: endInfo.optimizerRaw,
        optimizedRows: endInfo.optimizedRows,
        details: endDetails,
        score: -res.fx,
        distance: endInfo.distance,
        penalty: endInfo.penalty,
        paramPenalty: endInfo.paramPenalty,
        gamutPenalty: endInfo.gamutPenalty,
        space: prep.colorSpace,
      });
    }
    if (res.fx < best.value) {
      best = {
        value: res.fx,
        par: res.x,
        newHex: endInfo.newHex,
        newRaw: endInfo.newRaw,
        optimizerRaw: endInfo.optimizerRaw,
        optimizedRows: endInfo.optimizedRows,
        meta: {
          reason: res.reason,
          evaluations: res.evaluations + startEvaluations,
          iterations: res.iterations,
          distance: endInfo.distance,
          penalty: endInfo.penalty,
          paramPenalty: endInfo.paramPenalty,
          gamutPenalty: endInfo.gamutPenalty,
          constraintPenalty: endInfo.constraintPenalty,
        },
      };

      if (onVerbose) {
        onVerbose({
          ...verboseMeta,
          stage: "best",
          run: run + 1,
          params: res.x,
          hex: endInfo.newHex,
          raw: endInfo.newRaw,
          optimizerRaw: endInfo.optimizerRaw,
          optimizedRows: endInfo.optimizedRows,
          details: endDetails,
          score: -res.fx,
          distance: endInfo.distance,
          penalty: endInfo.penalty,
          paramPenalty: endInfo.paramPenalty,
          gamutPenalty: endInfo.gamutPenalty,
          space: prep.colorSpace,
        });
      }
    }
    const bestScore = best.value === Infinity ? 0 : -best.value;
    const pct = Math.round(((run + 1) / config.nOptimRuns) * 100);
    if (onProgress) {
      await onProgress({
        run: run + 1,
        pct,
        bestScore,
        startHex: startInfo.newHex,
        endHex: endInfo.newHex,
        startRaw: startInfo.newRaw || startInfo.optimizerRaw,
        endRaw: endInfo.newRaw || endInfo.optimizerRaw,
        trajectory,
        bestHex: best.newHex || [],
        bestRaw: best.newRaw || best.optimizerRaw || [],
        optimizedRows: best.optimizedRows || [],
        checkpoint: { ...best, evaluations },
      });
    }
  }
  // Final meta for best run (influences, closest)
  if (best.newHex?.length) {
    const metaDetails = computeInfluences(best.newHex, conditioningHexes, prep);
    if (onVerbose) {
      onVerbose({
        ...verboseMeta,
        stage: "final-best",
        run: 0,
        params: best.par,
        hex: best.newHex,
        raw: best.newRaw,
        optimizerRaw: best.optimizerRaw,
        optimizedRows: best.optimizedRows,
        details: metaDetails,
        score: -best.value,
        distance: best.meta?.distance,
        penalty: best.meta?.penalty,
        paramPenalty: best.meta?.paramPenalty,
        gamutPenalty: best.meta?.gamutPenalty,
        space: colorSpace,
      });
    }
  }
  if (best.cancelled) best.meta = { ...(best.meta || {}), reason: "cancelled" };
  return { ...best, evaluations };
}

function buildTrajectory(traceParams, startParams, endParams, prep, maxTraceSamples = DEFAULT_TRAJECTORY_STEPS) {
  const traceLimit = Math.max(1, Math.floor(maxTraceSamples || DEFAULT_TRAJECTORY_STEPS));
  const sampledTrace = downsampleRows(Array.isArray(traceParams) ? traceParams : [], traceLimit);
  const params = [startParams]
    .concat(sampledTrace)
    .concat([endParams])
    .filter((row) => Array.isArray(row));
  const unique = [];
  params.forEach((row) => {
    const prev = unique[unique.length - 1];
    if (!prev || !sameParams(prev, row)) unique.push(row);
  });
  return unique.map((params) => {
    const info = decodePalette(params, prep);
    return {
      hex: info.newHex,
      raw: info.newRaw || info.optimizerRaw,
      optimizedRows: info.optimizedRows || [],
    };
  });
}

function sameParams(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs((a[i] || 0) - (b[i] || 0)) > 1e-10) return false;
  }
  return true;
}

function downsampleRows(rows, maxRows) {
  if (!Array.isArray(rows) || rows.length <= maxRows) return rows || [];
  if (maxRows === 1) return [rows[0]];
  if (maxRows <= 2) return [rows[0], rows[rows.length - 1]];
  const out = [];
  const last = rows.length - 1;
  for (let i = 0; i < maxRows; i++) {
    const idx = Math.round((i / (maxRows - 1)) * last);
    if (out[out.length - 1] !== rows[idx]) out.push(rows[idx]);
  }
  return out;
}

function computeInfluences(hexes, conditioningHexes = [], prepLike = {}) {
  const newHexes = hexes || [];
  const currHexes = conditioningHexes || [];
  const offset = currHexes.length;
  if (newHexes.length === 0) return [];

  const metric = (prepLike.distanceMetric || "de2000").toLowerCase();
  const meanType = prepLike.meanType || "harmonic";
  const meanP = prepLike.meanP;
  const coordsForHex = (h) => {
    const rgb = hexToRgb(h);
    const xyz = rgbToXyz(rgb);
    return coordsFromXyzForDistanceMetric(xyz, metric);
  };
  const currCoords = currHexes.map(coordsForHex);
  const newCoords = newHexes.map(coordsForHex);

  if (currCoords.length + newCoords.length < 2) return newHexes.map((h) => ({ hex: h }));

  const pairwise = [];
  // Match the optimization distance structure: cross(curr,new) + within(new), not within(curr).
  for (let i = 0; i < currCoords.length; i++) {
    for (let j = 0; j < newCoords.length; j++) {
      const d = distanceBetweenCoords(currCoords[i], newCoords[j], metric);
      pairwise.push({ i, j: offset + j, d });
    }
  }
  for (let i = 0; i < newCoords.length; i++) {
    for (let j = i + 1; j < newCoords.length; j++) {
      const d = distanceBetweenCoords(newCoords[i], newCoords[j], metric);
      pairwise.push({ i: offset + i, j: offset + j, d });
    }
  }

  const allAgg = aggregateDistances(pairwise.map((p) => p.d), meanType, meanP);
  const closestByState = computeClosestByState(newHexes, currHexes, prepLike);
  const influences = [];
  for (let localIdx = 0; localIdx < newHexes.length; localIdx++) {
    const i = offset + localIdx;
    const remaining = pairwise.filter((p) => p.i !== i && p.j !== i).map((p) => p.d);
    const aggWithout = remaining.length ? aggregateDistances(remaining, meanType, meanP) : allAgg;
    const closestState = closestByState[localIdx] || {};
    influences.push({
      hex: newHexes[localIdx],
      influence: allAgg - aggWithout,
      closestHex: closestState.closestHex || "",
      closestDist: Number.isFinite(closestState.closestDist) ? closestState.closestDist : null,
      closestDistByState: closestState.closestDistByState || {},
      closestHexByState: closestState.closestHexByState || {},
    });
  }

  const ranked = [...influences].sort((a, b) => (b.influence || 0) - (a.influence || 0));
  ranked.forEach((item, idx) => {
    const target = influences.find((inf) => inf.hex === item.hex && inf.influence === item.influence);
    if (target) target.influenceRank = idx + 1;
  });
  return influences;
}

function coordsFromHexForState(hex, state, prepLike, metric) {
  return coordsFromHexForDistanceMetric(hex, metric, state, prepLike.cvdModel || "legacy");
}

function computeClosestByState(newHexes = [], conditioningHexes = [], prepLike = {}) {
  const states = ["none", "deutan", "protan", "tritan"];
  const allHexes = [...conditioningHexes, ...newHexes];
  const offset = conditioningHexes.length;
  const metric = prepLike.distanceMetric || "de2000";
  if (allHexes.length < 2) {
    return newHexes.map(() => ({
      closestDistByState: {},
      closestHexByState: {},
      closestHex: "",
      closestDist: null,
    }));
  }
  const coordsByState = {};
  states.forEach((state) => {
    coordsByState[state] = allHexes.map((hex) => coordsFromHexForState(hex, state, prepLike, metric));
  });
  return newHexes.map((hex, localIdx) => {
    const idx = offset + localIdx;
    const out = {
      closestDistByState: {},
      closestHexByState: {},
      closestHex: "",
      closestDist: null,
    };
    states.forEach((state) => {
      const coords = coordsByState[state];
      let minDist = Infinity;
      let closestIdx = null;
      for (let j = 0; j < coords.length; j++) {
        if (j === idx) continue;
        const d = distanceBetweenCoords(coords[idx], coords[j], metric);
        if (d < minDist) {
          minDist = d;
          closestIdx = j;
        }
      }
      out.closestDistByState[state] = Number.isFinite(minDist) ? minDist : null;
      out.closestHexByState[state] = closestIdx != null ? allHexes[closestIdx] : "";
      if (state === "none") {
        out.closestDist = Number.isFinite(minDist) ? minDist : null;
        out.closestHex = closestIdx != null ? allHexes[closestIdx] : "";
      }
    });
    return out;
  });
}

function harmonicMean(arr) {
  const eps = 1e-9;
  if (!arr.length) return 0;
  const sum = arr.reduce((acc, v) => acc + 1 / Math.max(v, eps), 0);
  return arr.length / sum;
}

function attachMeta(details, hexes, raws, space, conditioningHexes = [], prepLike = {}) {
  if (!details || !details.length) return details;
  const inf = computeInfluences(hexes, conditioningHexes, prepLike);
  const byHex = {};
  inf.forEach((entry) => {
    byHex[entry.hex] = entry;
  });
  return details.map((d, idx) => {
    const meta = byHex[d.hex] || byHex[hexes[idx]] || {};
    return {
      ...d,
      influence: meta.influence,
      influenceRank: meta.influenceRank,
      closestHex: meta.closestHex,
      closestDist: meta.closestDist,
      closestDistByState: meta.closestDistByState,
      closestHexByState: meta.closestHexByState,
    };
  });
}
