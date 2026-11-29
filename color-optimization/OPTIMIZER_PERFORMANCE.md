# Optimizer implementation and performance

## Implementation

- The asynchronous Nelder–Mead solver yields after approximately 10 ms of computation, replacing the fixed five-iteration timer cadence. Restart boundaries also yield when needed, including when individual solves finish within one slice. This is cooperative scheduling: an individual objective evaluation or initialization can exceed the target, and browsers can throttle hidden tabs.
- Search progress updates state immediately. Intermediate path drawing is scheduled independently, at most approximately every 120 ms, and never awaited by the solver. Completion paints the final result even when animation frames are suspended. STOP/RESET cancel or invalidate pending paints.
- A bounded, per-run cache stores up to 20,000 metric-coordinate entries keyed by exported hex and vision state. Metric and CVD model are fixed in that run's closure. Role-specific constraint bindings are prepared once. Trajectory samples use the shared decoder/projection pipeline without recomputing distance scores or penalties.
- Gamut projection boundaries and extents each have a 32-entry cache keyed by all their arguments, including constraint ranges and sampling resolution. Full and constraint-aware geometry remain distinct. Cached values are read-only to callers; changed ranges generate new keys.
- Each optimization owns its seeded random stream, so overlapping asynchronous searches do not interfere. Classic seeded runs preserve their original results.

The objective still scores exact exported sRGB hex and the same quantized CVD previews. Constraint penalties, hard/gamut projection, tweak identities and final ranking are unchanged.

## Search choices

The UI's **Search strategy** control offers:

1. **Classic random restarts**: the original local search and start distribution.
2. **Adaptive random restarts**: expansion, contraction and shrink coefficients depend on dimension using [Gao & Han (2012)](https://doi.org/10.1007/s10589-010-9329-3). For dimension n > 1, the coefficients are 1 + 2/n, 0.75 − 0.5/n and 1 − 1/n; reflection remains 1.
3. **Hybrid color exploration** (default): adaptive local search plus up to four distinct one-color replacement candidates built from the current best palette and a fresh sampled palette. The best exact penalized candidate, including the fresh start, seeds local refinement. Every third start remains fresh; the first tweak start remains source-anchored. Candidates use the same role-aware encoding and feasibility checks as ordinary search. This is a heuristic exploration strategy, not a global-optimum guarantee.
4. **Population search + polish**: differential evolution (DE/rand/1/bin, F ∈ [0.5, 1], crossover 0.7; [Storn & Price 1997](https://doi.org/10.1023/A:1008202821328)) over the optimizer's parameters, followed by adaptive Nelder–Mead from the population's best member. The population (up to 32 members, at least four) persists across restarts; each restart inserts its fresh start in place of the worst member, spends 30% of its nominal evaluations on evolution and the rest on polishing, and returns its polished result in place of the worst member when it is better. Each restart's nominal budget is the API cap, or 2 × iterations + dimension + 1 without one.

Hybrid replaced Classic as the default in November 2026, and the page says so beside the control: a seed used before then gives different colors unless Classic is chosen. The app keeps no links or saved settings, so no earlier state needs migrating.

The optimizer runs in a module worker (`optimizer/worker.js`, `workerClient.js`), so the page stays responsive without timer yields inside the search. STOP terminates the worker and keeps the last completed restart it reported; the worker and a direct call return identical results for the same seed.

Verbose output records each restart's stopping reason, search evaluation count and iteration count. The API's optional `maxEvaluationsPerRun` limits start screening plus local objective calls. Final diagnostic recomputation is excluded from that search count. The solver preserves its best evaluated point when an evaluation cap interrupts an iteration.

## Speed validation

Measured 2026-09-05 in headless Chromium 143.0.7499.4 against archived application revision `e30e53b`. The fixed workload extends `#4477AA, #CC6677` by three colors: OKLab search, CIEDE2000, Machado simulations, equal vision weights, harmonic aggregation, sRGB clipping, hard L width 0.65, unrestricted a/b, 260 iterations and 48 trajectory samples.

| Workload, Classic strategy | Previous | Current |
| --- | ---: | ---: |
| Engine, 12 restarts, median of seeds 45 / 2026 / 910 | 2.82 s | 0.28 s |
| Complete UI, 12 restarts, seed 2026 | 3.63 s | 0.48 s |
| Complete UI, 48 restarts, seed 2026 | 13.48 s | 1.90 s |

Engine best palettes, scores, every restart score and objective-evaluation counts matched exactly. UI best palettes and scores also matched. Path drawing fell from 0.56 to 0.019 s for 12 restarts and from 2.17 to 0.135 s for 48, through geometry reuse and fewer intermediate paints. These timings are illustrative measurements, not universal speed factors or confidence intervals; instrumentation, warm-up, machine load and browser scheduling affect elapsed time.

An additional 252 objective-info snapshots matched the previous revision exactly across seven search spaces, six distance metrics and contiguous/discontiguous hard constraints. The permanent tests cover all six metrics with caching enabled/disabled, trajectory decoding, changed gamut constraints, concurrent seeds, evaluation caps, cancellation and source-anchored tweaks.

## Search-quality validation

Measured 2026-11-29 with Node 22.22 on a shared Linux host under heavy load (load average about 35 on 32 cores; four niced benchmark processes), so elapsed times are noisy; evaluation counts and scores are exact and seed-reproducible. Seeds 1001 onward were not used for any tuning. Before timing, the benchmark checks that the current Classic and Hybrid reproduce the archived application (`c5e5314ed`) exactly, in score, palette and evaluation count, so those rows are the published optimizer.

Nine cases: the six earlier ones (two-color extension, empty palette, soft constraints, tweaks, disconnected custom windows, OKLCh/CAM16-UCS) plus **narrow channels** (every OKLab channel hard-limited, tightening 0.88/0.82/0.90), **fixed lightness** (OKLCh, lightness tightened 0.9, chroma and hue free) and **large** (six inputs plus six new colors, 18 parameters). Two budgets:

- **App defaults**: 100 restarts × 260 iterations, no evaluation cap; 20 paired seeds per case. Strategies then use different numbers of evaluations.
- **Equal evaluations**: 8 restarts × 500 evaluations (4,000 per search); 30 paired seeds.

Each cell is the mean paired score difference ± its standard error across seeds, with wins/losses in parentheses; positive is better. Scores compare only within a case.

| Case | Hybrid − Classic, defaults | Hybrid − Classic, equal evals | Population − Hybrid, defaults | Population − Hybrid, equal evals |
| --- | ---: | ---: | ---: | ---: |
| Extension | +0.311 ± 0.038 (20/0) | +0.120 ± 0.123 (19/11) | −0.067 ± 0.118 (15/5) | +0.099 ± 0.163 (19/11) |
| Empty palette | +0.192 ± 0.047 (19/1) | +0.461 ± 0.125 (25/5) | +0.030 ± 0.038 (15/5) | −0.023 ± 0.047 (14/16) |
| Soft constraints | +0.244 ± 0.045 (20/0) | +0.400 ± 0.107 (23/7) | −0.217 ± 0.140 (12/8) | −0.441 ± 0.158 (10/20) |
| Tweaks | +0.069 ± 0.012 (18/2) | +0.196 ± 0.050 (26/4) | −0.068 ± 0.031 (13/7) | −0.297 ± 0.102 (13/17) |
| Disconnected windows | +0.015 ± 0.004 (16/4) | +0.108 ± 0.156 (18/12) | +0.041 ± 0.002 (20/0) | −0.014 ± 0.106 (10/20) |
| Polar search | +0.076 ± 0.012 (17/3) | +0.147 ± 0.260 (21/9) | −0.279 ± 0.155 (8/12) | −0.596 ± 0.326 (10/20) |
| Narrow channels | +0.072 ± 0.012 (19/1) | +0.090 ± 0.087 (17/13) | +0.025 ± 0.005 (20/0) | +0.440 ± 0.070 (26/4) |
| Fixed lightness | +0.128 ± 0.015 (19/1) | +1.034 ± 0.233 (25/5) | −0.204 ± 0.051 (5/15) | −0.290 ± 0.183 (11/19) |
| Large palette | +0.604 ± 0.094 (18/2) | +0.252 ± 0.156 (18/12) | +0.121 ± 0.090 (15/5) | +0.090 ± 0.168 (19/11) |

**Hybrid against Classic.** At the app's defaults Hybrid scored higher in every case, by at least 3.7 standard errors, and in 16–20 of 20 seeds. It also used 43–97% more evaluations there (adaptive coefficients take more evaluations per iteration) and 18–48% more time. With equal evaluations Hybrid was still ahead in all nine cases, by more than two standard errors in four of them, and its seed-to-seed spread was smaller in eight of nine cases at the defaults. Hybrid reached Classic's median final score within 8,700–18,900 evaluations, about a fifth to two-fifths of a Classic run.

**Population search against Hybrid.** The effect depends on the problem. Population search was better with narrow channel limits (+0.440 ± 0.070, 26 of 30 seeds, with equal evaluations), disconnected windows at the defaults (20 of 20), and worse with soft constraints, tweaks, polar search and fixed lightness (for example −0.204 ± 0.051 for fixed lightness at the defaults). Its results are bimodal: the median was often higher than Hybrid's, but some seeds converge early into a poor region that every later restart then polishes again (extension seed 1013 ended at 40.25 against Hybrid's 42.20), so its seed-to-seed standard deviation at the defaults was 2–58 times Hybrid's in six of nine cases. At the defaults it caps each restart at the nominal evaluations and finished in 32–57% less time than Hybrid, with 18–33% fewer evaluations that were also cheaper on average.

A prioritized-effort allocation, which screened every start and refined promising ones from a shared budget, was measured in the same study and not adopted: with equal evaluations it scored lower than equal effort in six of nine cases (significantly for the empty palette, −0.053 ± 0.023), and its savings at the defaults reflected its fixed budget rather than better allocation.

Across all 2,250 searches every result satisfied its role-specific hard constraints and gamut, and no palette contained duplicate colors. The benchmark also records the weakest complete-palette pair for each vision state; an aggregate-score improvement does not guarantee improvement to each pair. These studies assess search reliability, not uncertainty about human observers.

## Worker responsiveness

`profile-optimizer-ui.cjs` ran the complete page three times on the same loaded host, comparing the application at `2ea92cf58` (search on the main thread) with the worker, both with Hybrid and seed 2026. Palettes and scores matched exactly.

| Workload | Main thread, median of 3 | Worker, median of 3 |
| --- | ---: | ---: |
| 12 restarts, elapsed | 2.60 s | 1.75 s |
| 48 restarts, elapsed | 9.33 s | 5.22 s |
| 12 restarts, 95th-percentile timer delay | 33 ms | 16 ms |
| 48 restarts, 95th-percentile timer delay | 40 ms | 19 ms |

The worst single timer delay stayed between 0.27 and 0.51 s in both versions; they do not come from the search, which no longer runs on the main thread.

## Reproduce

From `color-optimization/`, serve the site root in one terminal (the app imports `../shared/`):

```sh
node node_modules/http-server/bin/http-server .. -p 18081 -c-1 -s
```

In another terminal, run the current implementation:

```sh
node scripts/profile-optimizer.cjs http://localhost:18081/color-optimization/ /tmp/color-engine.json
node scripts/profile-optimizer-ui.cjs http://localhost:18081/color-optimization/ /tmp/color-ui.json
```

To compare an archived application, extract it (for example `git archive 2ea92cf58 color-optimization | tar -x -C /tmp/base`) and pass its `color-optimization/` folder as the final argument to either profiling script. Playwright substitutes the archived JavaScript only inside the baseline browser session and asserts equal results.

The search benchmark needs no server. One case and budget per process keeps runs parallel and bounded; the baseline folder needs only the archived `optimizer/` and `core/`:

```sh
node scripts/benchmark-search.mjs /tmp/ui-polar.json 1001 --seeds=20 --budget=ui --cases=polar --baseline=/tmp/base/color-optimization
node scripts/benchmark-search.mjs /tmp/cap-polar.json 1001 --seeds=30 --budget=cap --cases=polar --baseline=/tmp/base/color-optimization
node scripts/summarize-benchmark.mjs /tmp/ui-*.json /tmp/cap-*.json
```

A third positional argument gives each search a wall-time target in milliseconds instead (`node scripts/benchmark-search.mjs /tmp/wall.json 121 300`); timing-dependent stopping is not seed-reproducible. Run timing studies serially or on an idle machine. Raw measurements stay outside the repository.
