# Statistical intuitions API

The gallery combines interactive figures and longer lessons with small numerical examples and seeded simulations. They share a single entry point, `submit({entry, params}) → {entry, params, result}`. The request and the response are plain JSON. Every page's `window.Intuitions`, the command line and any script call this same function, and the same request (seed included) always gives the same response.

The entries are:

- [`zscore-outliers`](#zscore-outliers): pooled vs stratified z-score outlier removal for two normal groups.
- [`threshold-model`](#threshold-model): discrete traits from a hidden normal liability, one or two traits, and the polychoric fit of a contingency table.
- [`correlation-geometry`](#correlation-geometry) covers correlations as angles between arrows, the feasible range of a matrix entry, and recovery of a weakly measured correlation from noisy pairwise studies.
- [`typical-set`](#typical-set): where the probability mass is, in four views: the chi distribution as density × volume, the original script's cube criterion for six families against sampled radii, one-dimensional mixtures with their highest-density region at a water level, and one coordinate of a uniform point on the sphere.
- [`dag-adjustment`](#dag-adjustment): adjustment sets in linear-Gaussian causal graphs: the regression coefficient each set gives against the causal effect, the adjustment criterion, every path, the front-door estimate, and what conditioning on many colliders does.
- [`null-pvalues`](#null-pvalues): ways to break a p-value: under a true null, the p-values of a common shortcut beside a sound analysis, and the realised false-positive rate at α, in seven scenarios (a batch regressed out first, covariates removed one at a time, a t-test on bootstrap means, autocorrelated series, two-step filtering, paired data tested as independent, and pathway tests kept only where a pathway has a hit).
- [`marchenko-pastur`](#marchenko-pastur): how many principal components are noise, in three views: the eigenvalues of pure noise against the Marchenko–Pastur law, spiked covariances and the BBP threshold for eigenvalues and eigenvectors, and the first principal components of a batch-and-factors model before and after the batch is regressed out.
- [`trait-evolution`](#trait-evolution): traits evolving on a tree, in three views: one trait along every branch under Brownian motion, a trend, Ornstein–Uhlenbeck, an early or late burst, a burst partway through, or a clade shifting to a second optimum; two traits under Brownian motion with a rate matrix; and the Brownian bridge between fixed ends, filled in by midpoints, optionally kept inside a region.
- [`tree-covariance`](#tree-covariance): a tree as a covariance matrix, in three views: the tips' covariance as shared paths with the tips as arrows and simulated tip values, re-rooting with the restricted and ordinary likelihoods, and Felsenstein's pruning step by step against the direct normal likelihood.
- [`backpack-fallacy`](#backpack-fallacy): two *t*-tests with the same p-value and different group sizes: the chance that the smaller study has the larger true difference, at every p-value, when true means are Cauchy or normal, computed exactly; the script's sliding-window average; and each size's distribution of the true difference at one p-value.
- [`samplers`](#samplers): Markov chain Monte Carlo on two-dimensional targets, every state, proposal and HMC trajectory returned for playback, in three views: Neal's funnel sampled in centred, non-centred or quantile coordinates by HMC or random-walk Metropolis; a multiplier move whose Hastings ratio is included, left out or reversed, against the targets those chains actually sample; and a correlated normal (with Gibbs) and an evil smiley; with acceptance, divergences, bulk ESS and KS distances to the exact marginals.
- [`jacobian-adjustment`](#jacobian-adjustment): priors on transformed parameters, in two views: a sum, a sum and a difference, a square and two products, with the Jacobian term included or left out, giving the density over the sampled parameters and each quantity's distribution against the prior stated for it in closed form (or no distribution at all); and two marginal statements against one joint statement, what each makes of the third variable, and its posterior when one variable is data.
- [`probability-puzzles`](#probability-puzzles): four puzzles with seeded play-throughs, exact answers and seeded simulations: the Kruskal count, hiring the best applicant by a cutoff on ranks or a threshold on known qualities, the 100 prisoners following loops or opening boxes at random, and a coin drawn from fair and two-headed ones that has shown *k* heads.
- [`sum-to-zero`](#sum-to-zero) explores population effects and Bayesian interactions across 36 lessons.

The gallery also links to [Hypercube rotation](../hypercube/) and [Forecast Calibration](../forecast-calibration/). These retain their standalone URLs and APIs: see [Hypercube API](../hypercube/api.md) and [Forecast Calibration API](../forecast-calibration/api.md). They are not entry names accepted by `Intuitions.submit()`.

## Ways in

**Command line.** This needs Node 22 and nothing else (no npm install):

```sh
node intuitions/cli.mjs request.json      # response JSON on stdout
node intuitions/cli.mjs < request.json    # or read the request from stdin ("-" also works)
```

The exit status is 0 on success. On failure the CLI writes `{"error": {...}}` (see [Errors](#errors)) to stderr and exits with 1 for an invalid request or invalid JSON, or 2 for a usage problem or an unreadable file.

**ES module.** Nothing here touches the DOM; it runs in Node 22 and in browsers:

```js
import { submit, ENTRIES } from './intuitions/api.js';
const { result } = submit({ entry: 'zscore-outliers', params: { meanDifference: 1.5, z: 3, sweep: null } });
```

Each entry is also importable on its own: `intuitions/<entry>/compute.js` exports `compute(params)` (validates, then returns `result`), `resolveParams(params)` and `DEFAULTS`.

**In a page** (https://vetr.dev/intuitions/ and each entry's page):

| Member | Does |
| --- | --- |
| `submit(request)` | Runs the request and returns the response. On an entry's own page it also shows the request there (controls, figures and the matching view: the sum-to-zero lesson, the threshold model's tab, or the panel of correlation-geometry, typical-set, dag-adjustment, null-pvalues, marchenko-pastur, trait-evolution, tree-covariance, backpack-fallacy, samplers, jacobian-adjustment or probability-puzzles, scrolled into view). An invalid request throws and leaves the page unchanged. It runs on the page's thread, so a large simulation blocks the page until it returns; the null-pvalues, marchenko-pastur, backpack-fallacy, samplers and probability-puzzles pages' own controls run theirs in a Web Worker. |
| `getRequest()` | The request the page's controls currently describe (`null` on the index). |
| `getResult()` | The response for that request (`null` on the index). |
| `entries` | The entry names. |

## Request

| Field | Type | Meaning |
| --- | --- | --- |
| `entry` | string | Required. One of the entry names above. |
| `params` | object | The entry's parameters. Optional: anything left out takes its default, and the response's `params` lists every value used. |

Unknown fields are rejected, both in the request and in `params`. Values are never coerced: `"2.5"` is not a number.

## zscore-outliers

Two normal groups, A and B, are mixed. The **stratified** rule removes values beyond each group's own mean ± *z* SD, so it removes 2Φ(−*z*) of every group. The **pooled** rule removes values beyond the pooled mean ± *z* pooled SD. Units are group A's SD, with the pooled mean at 0.

### Parameters

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `meanDifference` | number 0–6 | `2` | B's mean minus A's, in SDs of A. A negative difference only mirrors the picture. |
| `sdRatio` | number 0.2–5 | `1` | B's SD divided by A's. |
| `proportionA` | number 0.01–0.99 | `0.8` | Share of the data in group A. |
| `z` | number 0.5–6 | `2.5` | The cutoff in SDs. |
| `sweep` | `"meanDifference"`, `"sdRatio"`, `"proportionA"`, `"z"` or `null` | `"meanDifference"` | Parameter to sweep across its whole range (with the others held fixed) for `result.sweep`; `null` skips the sweep. |

### Result

| Field | Meaning |
| --- | --- |
| `pooled` | `{mean, sd, cutoffs}` of the pooled distribution; `cutoffs` are ± *z* × `sd`. |
| `groups[]` | One entry per group, A then B (below). |
| `overall` | `stratifiedRemoved`, `pooledRemoved`, `removedByBoth`, `onlyPooled`, `onlyStratified`, each a share of all the data. |
| `sweep` | `null`, or `{parameter, values, stratified, pooledA, pooledB, pooledOverall}`: 121 values of the swept parameter (log-spaced for `sdRatio`) and, at each, the stratified share and the pooled rule's share of A, of B and of all values. |

Each group has:

| Field | Meaning |
| --- | --- |
| `group` | `"A"` or `"B"`. |
| `proportion`, `mean`, `sd` | The group's share of the data, its mean (pooled mean 0) and SD (A's is 1). |
| `cutoffs` | `[low, high]`, the group's own mean ± *z* SD. |
| `stratifiedRemoved` | Share of the group removed by the stratified rule, 2Φ(−*z*). |
| `pooledRemoved` | Share of the group removed by the pooled rule, split into `pooledRemovedBelow` and `pooledRemovedAbove` the pooled cutoffs. |
| `removedByBoth`, `onlyPooled`, `onlyStratified` | Shares of the group removed by both rules, only by the pooled rule, and only by the stratified rule. |
| `shareOfPooledRemovals` | The group's share of everything the pooled rule removes (`null` if it removes nothing). |

In the R function this follows (`prop_outliers()` in `prop_outliers_zscores_redux.R`, `stratify_direction = TRUE`), `lost` is `overall.onlyPooled`, `gained` is `overall.onlyStratified` and `net` is `overall.stratifiedRemoved − overall.pooledRemoved`.

### Method

Every share is an exact normal interval probability. Each piece (for example the part of a group's kept middle that lies beyond a pooled cutoff) is integrated directly rather than found by subtracting larger probabilities, and upper tails are computed as upper tails, so tiny shares keep their precision. The normal CDF is R's algorithm, and the results match the R redux to about 1e-10 relative error; the redux differs slightly only where it subtracts two upper-tail probabilities in log space.

The first R version, `prop_outliers()` in `prop_outliers_zscores.R`, has two errors that the redux fixed and that this port does not repeat: it sets the second group's weight to `1 - 0.5` whatever the first group's weight is, and its "middle" integrals count the part of a group's kept middle beyond only the nearer pooled cutoff, so a group wider than the pooled SD loses the part beyond the far one.

## threshold-model

An ordered discrete trait arises when a hidden normal liability with SD 1 is cut at thresholds: category *c* is the liability between threshold *c* and threshold *c* + 1. With two traits the liabilities are bivariate normal with correlation `rho`, and the thresholds cut the plane into the cells of a contingency table. Give either a model (`means`, `thresholds`, `rho`, `sample`) or a `table`, not both.

### Parameters: a model

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `means` | array of 1 or 2 numbers, each −3 to 3 | `[0.75, 0.85]` | Latent mean of each trait; its length sets the number of traits. |
| `thresholds` | array with one array per trait, each 1–5 increasing numbers from −4 to 4, at least 0.01 apart | `[[0, 1, 2], [0, 0.8, 1.9]]` (the first entry for one trait) | Thresholds on each trait's liability scale. |
| `rho` | number −1 to 1 | `0.4` | Latent correlation. Two traits only. |
| `sample` | `null` or `{n, seed}`: `n` an integer 1–100,000, `seed` an integer 0–4,294,967,295 (default 1) | `null` | Draw `n` individuals from the two-trait model, tabulate them and fit the table. Two traits only. |

### Parameters: a table

| Field | Type | Meaning |
| --- | --- | --- |
| `table` | array of 2–8 rows of 2–8 counts each (integers ≥ 0) | Rows are trait 1's categories in order, columns trait 2's. No row or column may be all zero. |

### Result

For a model:

| Field | Meaning |
| --- | --- |
| `mode` | `"model"`. |
| `traits[]` | Per trait: `mean`, `thresholds` and `categories[]`, each `{category, lower, upper, probability}` (`null` bounds are infinite). |
| `rho` | Two traits: the latent correlation. |
| `cells` | Two traits: cell probabilities, `cells[i][j]` for trait 1 category *i* and trait 2 category *j*. |
| `codeCorrelation` | Two traits: the Pearson correlation of the category numbers 0, 1, 2, … under `cells`, the attenuated correlation a naive analysis would see (`null` if a trait has no spread). |
| `cosPiApproximation` | Two traits, 2 × 2 only (else `null`): cos(π / (1 + √(*AD*/*BC*))) of the cells. |
| `sample` | `null`, or `{n, seed, counts, fit, unfittable}`: the sampled table (`counts[i][j]` as for `cells`), its fit (as below) and, when a category came out empty so the fit is undefined, `fit: null` with the reason in `unfittable`. |

For a table, `{mode: "table", fit}`. A fit has:

| Field | Meaning |
| --- | --- |
| `n` | Total count. |
| `thresholds` | `[trait 1, trait 2]` thresholds on the standardised liability (mean 0), from the cumulative margins. |
| `rho`, `se` | The two-step polychoric (tetrachoric for 2 × 2) correlation and its standard error. |
| `atBoundary` | `true` when the likelihood is largest at `rho` = ±1, which happens when every count lies on one rising (or falling) staircase of cells, as in a 2 × 2 table with an empty corner or `[[10, 10, 0], [0, 10, 10]]`; `se` is then `null`. Near the boundary the likelihood can be flat to machine precision, so the fit also compares the exact likelihood at ±1 with the best interior value and takes the boundary when it is no worse. |
| `logLikelihood` | Multinomial log-likelihood at the fit, Σ *n*ᵢⱼ log *p*ᵢⱼ. |
| `expected` | Fitted counts, `n` × the cell probabilities. |
| `codeCorrelation` | Pearson correlation of the category numbers in the table. |
| `cosPiApproximation` | 2 × 2 only (else `null`): the cos-π shortcut applied to the counts. |

### Method

- **Cells** are bivariate normal rectangle probabilities from Genz's algorithm (as in R's mvtnorm), accurate to about 1e-15 for every `rho` from −1 to 1.
- **Fitting** is the two-step estimate (Olsson 1979; R's `polycor::polychor` default): thresholds are the normal quantiles of the cumulative margins, then `rho` maximises the likelihood with the thresholds held fixed, to about 1e-10. `se` is the inverse square root of the observed information in `rho` alone, so it treats the thresholds as known, like polycor's two-step `std.err`.
- **Sampling** draws two seeded uniforms per individual (mulberry32) and turns them into liabilities by inversion, so the same seed gives the same individuals in Node and every browser, and changing a mean or `rho` moves each individual continuously.
- **The cos-π shortcut**, used by `rtet()` in the original R, equals the latent correlation only when both traits are split at their medians. It is reported for comparison, not used.
- The original two-trait animation script summed a density grid to get its heatmap and indexed the grid with its axes swapped, so its cells applied trait 1's thresholds to trait 2 and vice versa. The cells here are exact and keep the traits apart.

## correlation-geometry

Centre a variable's observations and scale them to length 1: the variable is an arrow, and the correlation of two variables is the cosine of the angle between their arrows. A correlation matrix is valid (positive semidefinite) exactly when some unit arrows have those angles. The first five views compute the geometry directly. The sixth compares estimates in a seeded simulation. Angles are in degrees.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"arrows"`, `"cone"`, `"cosine-rule"`, `"equicorrelation"`, `"entry-range"` or `"recovery"` | `"arrows"` | Which computation. |

### view "arrows"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `a`, `b` | arrays of 2 or 3 numbers (the same length), each −1,000 to 1,000, not all equal | `[1, 2, 4]`, `[1, 3, 2]` | Two variables' observations. |

Result: `n`; `means`; `vectors`, the two centred unit arrows; `r`, their dot product (Pearson's *r*); `angle` = cos⁻¹ *r*; `circleAngles`, with 3 observations each arrow's position on the great circle where the plane *x* + *y* + *z* = 0 meets the unit sphere (measured from (1, −1, 0)/√2 toward (1, 1, −2)/√6; `null` for 2). With 2 observations every arrow is ±(√½, −√½), so *r* is ±1.

### view "cone"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `b`, `a` | arrays of 3 numbers, not all equal | `[1, 0, -1]`, `[-1, 2, -1]` | Observations of B and of a third variable A (3 observations). |
| `rBC` | number −1 to 1 | `0.6` | The correlation a new variable C must have with B. |

C lies on the cone of half-angle cos⁻¹ `rBC` around B. With three observations it must also lie on the great circle of centred arrows, which the cone meets at two points. Result: `b`, `a` (unit arrows); `halfAngle`; `circle` (`centre` = `rBC`·B and `radius` of the cone's circle on the sphere); `meets`, C's two possible arrows (B turned by ± `halfAngle` within the plane); `rAB`; `withA`, A's correlation with each, and `anglesWithA`; `circleAngles` of `a`, `b` and `meets`. The two values in `withA` are the ends of the `cosine-rule` interval for `rAB` and `rBC`.

### view "cosine-rule"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `rAB`, `rBC` | numbers −1 to 1 | `0.8`, `0.7` | Two correlations. |
| `rAC` | number −1 to 1, or `null` | `null` | A value of the third to test. |

Result: `angles` (`AB`, `BC`); `interval` = [cos(α + β), cos(α − β)] = `rAB`·`rBC` ∓ √((1 − `rAB`²)(1 − `rBC`²)), the values of r_AC that keep the 3 × 3 matrix PSD; its `centre` and `halfWidth`; `forcedSign`, `"positive"` or `"negative"` when the interval excludes 0 (which happens exactly when `rAB`² + `rBC`² > 1, with the sign of `rAB`·`rBC`), else `null`; `detMax`, det *R* at the centre; and `rAC`: `null`, or `{value, det, feasible, angle}` with det *R* = 1 − `rAB`² − `rBC`² − `rAC`² + 2`rAB``rBC``rAC`.

### view "equicorrelation"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `k` | integer 2–100 (3–100 with `zeroPair`) | `3` | Number of variables. |
| `r` | number −1 to 1 | `-0.25` | The common correlation of every pair (with `zeroPair`, of every pair but variables 1 and 2). |
| `zeroPair` | boolean | `false` | Hold the correlation of variables 1 and 2 at 0. |

Result: `range`, the values of `r` for which the matrix is PSD: [−1/(*k* − 1), 1], or with `zeroPair` [(*k* − 3) ∓ √(*k*² + 2*k* − 7)] / (4(*k* − 2)); `feasible`; `eigenvalues`, `{value, multiplicity}` from largest (1 + (*k* − 1)*r* once and 1 − *r* × (*k* − 1); with `zeroPair`, 1, 1 − *r* × (*k* − 3) and the two roots of λ² − (2 + *r*(*k* − 3))λ + 1 + *r*(*k* − 3) − 2(*k* − 2)*r*² = 0); `smallestEigenvalue`; `det`; `angle`; `widestAngle` (cos⁻¹ of the lower end); and `arrows`, for all pairs equal and feasible, `{along, across}`: each arrow's length along the common direction and across it (the parts across are the vertices of a regular simplex; at the lower limit `along` is 0), else `null`.

### view "entry-range"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `matrix` | square array of 2–20 rows; 1s on the diagonal, symmetric, entries −1 to 1, PSD | a 4 × 4 example | A correlation matrix. |
| `cell` | `[row, column]`, two different indices counting from 0 | `[0, 3]` (for 2 or 3 variables, `[0, p − 1]`) | The entry to free. |
| `observations` | integer 3–200 | `6` | *n* for the sample curve in `expectedWidth`. |

With every other entry fixed, entry (*i*, *j*) can take any value in an interval: centre *c* = *r*ᵢᵀ*S*⁺*r*ⱼ ± √((1 − *r*ᵢᵀ*S*⁺*r*ᵢ)(1 − *r*ⱼᵀ*S*⁺*r*ⱼ)), where *S* is the correlation matrix of the other variables, *r*ᵢ and *r*ⱼ their correlations with *i* and *j*, and *S*⁺ the (pseudo-)inverse. Result: `p`; `cell`; `value`; `eigenvalues` (largest first) and `det` of the matrix; `singular` (smallest eigenvalue below 1e-9); `interval`, `centre` (the value that maximises det *R*), `width`, and `position` of `value` in the interval (0 at the lower end, `null` if the width is 0); `unexplained`, the shares of *i* and *j* the other variables leave unexplained (1 − *r*ᵢᵀ*S*⁺*r*ᵢ, 1 − *r*ⱼᵀ*S*⁺*r*ⱼ); `detOthers` (det *S*) and `detMax` (det *R* at the centre), so det *R* = `detOthers` × ((`width`/2)² − (*r* − `centre`)²); `widths`, every entry's interval width (`null` on the diagonal) and their `meanWidth`; and `expectedWidth`: `{observations, dimensions, uniform, sample}`, the expected width of one entry's interval for each *p* from 2 to 200, for a matrix drawn uniformly from all correlation matrices (LKJ, η = 1) and for the sample correlation matrix of `observations` observations of independent normal variables.

### view "recovery"

```json
{"entry":"correlation-geometry","params":{"view":"recovery","explained":0.9,"neighborN":400}}
```

The A–C study has 12 observations. `neighborN` selects 12, 25, 50, 100, 200 or 400 observations for each of the other 27 independent bivariate Gaussian studies. `explained` selects the population R² for each target against the six neighbors, from 0 to 0.9 in increments of 0.1. Defaults are shown above.

`selected` gives target RMSE for the raw pairwise estimate (`pairwise`), the nearest correlation matrix (`equal`) and the nearest matrix weighted by each pair's *n* − 3 (`weighted`). Both projections minimize squared changes on the correlation scale with a PSD constraint and unit diagonal. The weights are a sample-size heuristic. `indefinite` counts raw matrices with a negative eigenvalue. `gainSE` is the paired delta-method Monte Carlo SE of pairwise minus weighted RMSE. `curve` gives these results at each neighbor sample size. The UI and CLI read the same 60 precomputed designs, with `replicates` = 512 and `seed` = 1729. Regenerate them with NumPy using `OPENBLAS_NUM_THREADS=1 python3 intuitions/correlation-geometry/simulate_recovery.py` from the site root.

The neighbors are independent standardized variables. The directions of the two targets' loadings have cosine 0.5. Independent simulations vary the residual correlation uniformly from −0.8 to 0.8. Within a replicate the same residual and Gaussian noise are reused across settings, with nested cohorts when sample sizes increase. The `interval` is the population PSD range with other entries fixed. `example.population` is one such matrix with zero residual correlation and A–C at cell [0, 2]. `example.spectrum` gives its ordered eigenvalues divided by eight. These shares lie on a simplex and can be given a prior in a Bayesian model. The three estimators here are prior-free.

### Method

- **Eigenvalues** come from a cyclic Jacobi decomposition, accurate to rounding for these sizes. A matrix counts as PSD when its smallest eigenvalue is at least −1e-9.
- **The cone's intersections** are B turned by ± cos⁻¹ `rBC` about the normal (1, 1, 1)/√3 of the centred plane. The original script (`correlation-teaching-figures.R`) found them by picking the nearest of 199 samples of the cone's circle, and its circle function divides by the arrow's third coordinate, so it fails when that is 0.
- **The largest common correlation with one pair at 0** is the larger root of 2(*k* − 2)*c*² − (*k* − 3)*c* − 1 = 0 (from the 2 × 2 block of the matrix on 1₁ + 1₂ and the sum of the others); `corrmat_psd_puzzle.R` searched a grid of steps of 0.001.
- **One entry's interval** follows the fixed `coef_bounds()` in `compound-symmetry_correlation_constraint.R`. The copy in `3-way_correlation_constraint.R` returns the interval's centre as its lower end (it sets the free Cholesky entry to 0 instead of to minus the remaining length). Using the pseudo-inverse keeps the formula right when the other variables are linearly dependent, as in a sample matrix with *p* ≥ *n*.
- **Expected widths** are exact. Uniform over correlation matrices, the shares of *i* and *j* left unexplained by the other *p* − 2 are independent products of (1 − ρ²) over independent partial correlations ρ ~ 2 Beta(β, β) − 1, β = 1 + (*p* − 1 − *k*)/2 at C-vine level *k* (Lewandowski, Kurowicka and Joe, 2009), and E√(1 − ρ²) = Γ(β + ½)²/(β Γ(β)²). In a sample matrix of *n* observations each share is Beta((*n* − *p* + 1)/2, (*p* − 2)/2), and 0 once *p* ≥ *n* + 1. The dissertation figure (`valid_range_for_naivecorrelationproposal.R`) estimated the uniform curve by Monte Carlo, stepping the entry by 0.001 until the matrix stopped being positive definite.
- **Facts the scripts state differently:** det *R* is the squared volume of the parallelotope the arrows span (√det *R* is the volume); a full-rank set of *p* centred arrows from *n* observations needs *p* ≤ *n* − 1, so a sample correlation matrix is singular once *p* ≥ *n* (at *p* = *n* each entry sits at an end of its interval, and the intervals have width 0 from *p* = *n* + 1); whitening column-vector data uses the inverse of the transposed (lower) Cholesky factor.

## typical-set

In *k* dimensions a standard normal's density is highest at the mode, but the volume at distance *r* grows like *r*^(*k*−1), so the mass, density × volume, sits in a shell at *r* ≈ √*k*. `params.view` picks one of four computations; the other fields depend on the view. Closed forms throughout; the two optional samples are seeded Monte Carlo.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"shell"`, `"cube"`, `"modes"` or `"sphere"` | `"shell"` | Which computation. |

### view "shell"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `k` | integer 1–1,000 | `10` | Dimensions. |
| `coverage` | number 0.5–0.99 | `0.9` | Share of the mass in the central shell (and in the ball `hdrRadius`). |
| `radius` | number 0–60 | `1` | Radius of a ball around the mode whose mass is reported. |

The distance *R* from the mode is chi-distributed with *k* degrees of freedom (*R*² is chi-square). Result: `mode` = √(*k* − 1), where the mass peaks; `mean` = √2 Γ((*k* + 1)/2)/Γ(*k*/2); `sd`; `median`; `shell`, `{lo, hi, width}`, the central `coverage` interval of *R*; `hdrRadius`, the radius of the ball around the mode holding `coverage` (a normal's highest-density region); `ball`, `{radius, mass, log10Mass}`, P(*R* ≤ `radius`), with its log10 so that a share below the smallest double is still reported (`null` for radius 0); `log10DensityRatio`, log10 of the density at `mode` over the density at the mode, −(*k* − 1)/(2 ln 10); `curve`, 241 radii from 0 with `log10Density` (the *k*-dimensional normal density at that distance), `log10Surface` (the area of the sphere of that radius; `null` at 0 for *k* > 1) and `mass` (the chi density, their product); and `sweep`, for 50 dimensions from 1 to 1,000 (about 20 a decade, rounded), `mode`, `mean`, `sd`, `lo`, `hi` and `hdrRadius`.

### view "cube"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `family` | `"normal"`, `"laplace"`, `"uniform"`, `"logistic"`, `"t3"` or `"cauchy"` | `"normal"` | The distribution of each of *k* independent coordinates: normal, Laplace, uniform and logistic with variance 1; *t* with 3 degrees of freedom and the Cauchy at scale 1. |
| `sample` | `null` or `{n, seed}`: `n` an integer 1–5,000, `seed` an integer 0–4,294,967,295 (default 1) | `null` | Draw `n` points in each dimension and report their distances from the centre. |

`density_x_volume.R` asks which cube [−*a*, *a*]^*k* has the largest minimum density × volume, (2*a* *d*(*a*))^*k*. That is largest at the *a*\* that maximises *a* *d*(*a*), the same for every *k*, so the corner's distance is exactly *a*\*√*k*. Result: `halfWidth` (*a*\*: 1 for the normal, *t* and Cauchy, 1/√2 for the Laplace, √3 for the uniform, 2*su* with *u* tanh *u* = ½ for the logistic); `sd` of one coordinate (`null` for the Cauchy); `withinHalfWidth`, P(|*X*| ≤ *a*\*); `dimensions`, 1 to 1,024 in powers of 2; for each, `distance` (*a*\*√*k*) and `log10CubeMass` (log10 of the cube's mass, *k* log10 `withinHalfWidth`); `exact`, for the normal only, the chi `median`, `lo` (5%) and `hi` (95%) at each dimension (else `null`); and `sample`, `null` or `{n, seed, median, lo, hi}`, the sampled distances' median and 5% and 95% quantiles (R's default type 7) at each dimension.

### view "modes"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `components` | array of 1–3 `{weight, location, scale, shape}`: `weight` 0.001–1,000 (relative), `location` −100 to 100, `scale` 0.001–100, `shape` `"normal"` or `"laplace"` | the "bathtub" mixture below | A mixture. `scale` is the normal's SD or the Laplace's scale *b* (SD √2 *b*). |
| `level` | number 0–1 | `0.5` | The water level as a share of the peak density. |

The three mixtures of `mode_pathologies.R`, with its relative masses as weights: the spike, `[{"weight": 2, "location": 0, "scale": 0.02, "shape": "laplace"}, {"weight": 90, "location": 6, "scale": 1, "shape": "normal"}]`; two bumps, weights 40 and 40 at −6 and 6 with scale 1; and the bathtub, `[{"weight": 0.9, "location": -10, "scale": 10, "shape": "normal"}, {"weight": 0.1, "location": 10, "scale": 1, "shape": "normal"}]`. Result: `weights` (normalised); `mean`, `sd`, `median`; `modes`, every local maximum `{x, density}`, highest first, and `mode` and `peak` from the first; `densityAtMean` and `densityAtMedian` as shares of the peak; `threshold` (`level` × `peak`); `regions`, the highest-density region where the density exceeds `threshold`, as intervals `{lo, hi, mass, containsMode}` (`null` ends are infinite); `covered`, their total mass; `curve`, `{x, density}` on a grid that resolves every component; and `coverage`, `{level, covered}` for levels 0, 0.01, …, 1.

### view "sphere"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `k` | integer 2–1,000 | `10` | Dimensions. |
| `band` | number 0.001–1 | `0.1` | Half-width of a band around the equator, \|*x*₁\| < `band`. |
| `sample` | `null` or `{n, seed}`: `n` an integer 1–20,000 | `null` | Draw `n` uniform points on the sphere (*k* standard normals scaled to length 1). |

One coordinate *x*₁ of a uniform point on the unit sphere in *k* dimensions has density Γ(*k*/2) / (√π Γ((*k* − 1)/2)) (1 − *x*²)^((*k*−3)/2). Result: `sd` (1/√*k*); `bandMass`, P(\|*x*₁\| < `band`) = *I*(`band`²; ½, (*k* − 1)/2), the regularized incomplete beta function, since *x*₁² is Beta(½, (*k* − 1)/2); `normalBandMass`, the same share under the normal approximation *x*₁ ~ N(0, 1/*k*); `curve`, `{x, density}` at 400 cell midpoints in (−1, 1); and `sample`, `null` or `{n, seed, edges, density, bandShare, sd}`: an 80-bin histogram scaled as a density, the sampled share in the band and the sampled root mean square of *x*₁.

### Method

- **Gamma and beta functions** (`lib/special.js`): log-gamma by Lanczos's approximation, the regularized incomplete gamma function by its series or continued fraction (each tail computed directly, and in logs), its inverse by safeguarded Newton steps, and the incomplete beta function by its continued fraction. Against R 4.6 they agree with `lgamma` to 1e-14, `pchisq` and `qchisq` to 1e-12 and `pbeta` to 2e-12 (relative). The chi mean uses Γ(*x* + ½)/Γ(*x*) by recurrence, which keeps the SD accurate at large *k*.
- **Highest-density regions** are found exactly: each crossing of the density and the level is bracketed on the grid and bisected to rounding, and each region's mass is a difference of the mixture's distribution function.
- **Samples** are drawn by inversion from mulberry32 (`shared/rng.js`); the *t* coordinates are a normal over the root of a chi-square of three squared normals. The same seed gives the same points in Node and every browser.
- **What the scripts do differently.** `density_x_volume.R` centres its intervals one grid step left of 0 (on −0.01) and reports the distance to the far end, so each distance is one step (0.01√*k*) too long; its comment says its Laplace has variance 1, but `dexp(abs(x))` has variance 2 (this entry uses the unit-variance Laplace the comment describes); and its unused mass-contained term adds an interval's width where it means the log of the width. The bathtub animation in `mode_pathologies.R` weights its first grid cell by `diff(c(0, x))[1]` = −50 instead of 0.01, which shrinks its normaliser to 0.99934 and puts its printed coverage off the exact value in 19 of 300 frames (3 with equal cells, from the grid alone). `marginal_dist_of_unit_hypersphere.R` computes its constant with `gamma()`, which overflows for *k* ≥ 344 and makes its density NaN there; log-gamma does not. The cube criterion itself is right for what it computes; it does not say where the mass is, since the cube at *a*\* holds a vanishing share of it, and a Cauchy's distance from the centre grows like *k*, not √*k*.

## dag-adjustment

A linear-Gaussian causal graph: each node is Σ *b* × parent + its own normal noise. The graph fixes the covariance of all the nodes, and from it, exactly, the coefficient of the outcome on the exposure in a regression that also includes an adjustment set. That is compared with the causal effect, the sum over directed paths of the products of their coefficients. `params.view` picks one of two computations.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"adjust"` or `"colliders"` | `"adjust"` | Which computation. |

### view "adjust"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `graph` | a preset name, or a graph object (below) | `"confounder"` | The graph. The presets are `"confounder"`, `"mediator"`, `"collider"`, `"m-bias"`, `"front-door"` (backdoor_frontdoor.R's smoking graph, with genotype unobserved) and `"happiness"` (happiness_numeracy.R's graph and simulated coefficients). The response's `params.graph` is always the full object, so it can be edited and sent back. |
| `exposure`, `outcome` | node ids, different, observed | the preset's (required for a graph object) | Whose effect on whom. |
| `adjust` | array of node ids | `[]` | The adjustment set: observed nodes other than the exposure and outcome. |
| `mediator` | a node id or `null` | the preset's (`"Tar"` for `"front-door"`, else `null`) | A mediator for the front-door estimate. |
| `noise` | `"unit"` or `"standardized"` | `"unit"` | `"unit"`: each node's own noise has variance 1. `"standardized"`: each node's noise variance makes its total variance 1, so the coefficients are standardized path coefficients (dagitty's `impliedCovarianceMatrix`); a graph whose coefficients would explain all of a node's variance is rejected. |
| `sample` | `null` or `{n, seed}`: `n` an integer 1–5,000 | `null` | Draw `n` points from the graph. |

A graph object is `{name?, nodes, edges}`: 2–12 `nodes`, each `{id, latent?, x?, y?}` (an `id` of up to 24 letters, digits and underscores starting with a letter; `latent: true` for an unobserved node; `x` and `y` place it for drawing, with *y* downward, and when any is missing the page lays the graph out in layers), and up to 40 `edges`, each `{from, to, coefficient}` with a coefficient from −10 to 10, at most one per pair of nodes, with no directed cycle. An edge with coefficient 0 counts as absent, for the verdicts as well as the numbers.

Result: `nodes` (ids in graph order); `covariance`, the implied covariance of all the nodes, latent ones included; `noiseVariances`; `effect`, the causal effect of the exposure on the outcome; `estimate`, for `adjust`: `coefficient` (of the exposure, regressing the outcome on the exposure and the set), `bias` (`coefficient` − `effect`), `unbiased` (|`bias`| ≤ 1e-9 (1 + |`effect`|)), `valid` (the adjustment criterion of Shpitser, VanderWeele and Robins (2010): the set contains no descendant of a node on a causal path from the exposure to the outcome, listed in `forbidden`, and d-separates them in the graph without the first edges of the causal paths), `r2` (of the outcome on the exposure and the set), `partialCorrelation` and `conditionalCovariance` (of the exposure and the outcome given the set); `paths`, every path between the exposure and the outcome ignoring direction (up to 100, with `pathsTruncated`), each `{nodes, arrows, causal, open, blockedBy, openedBy, openedVia}`: `arrows` gives the direction of each step (`"→"` or `"←"`), `blockedBy` the non-colliders in the set and the colliders with no adjusted descendant that block it, `openedBy` the colliders the set opens, and `openedVia`, for each of those, the variables in the set that open it (the collider itself or its descendants); `sets`, every subset of the observed candidates (when there are at most 6), each `{adjust, coefficient, bias, unbiased, valid}`, else `null`; `frontDoor`, `null` or, with a `mediator` *M*, `{mediator, exposureToMediator, mediatorToOutcome, estimate, bias, unbiased, criterion, conditions}`: the estimate is β(*M* ~ exposure) × β(outcome ~ *M* + exposure), and `criterion` is Pearl's front-door criterion, whose three `conditions` are that *M* intercepts every directed path, that the exposure and *M* share no open back-door path, and that the exposure blocks every back-door path from *M* to the outcome; and `sample`, `null` or `{n, seed, coefficient, points}`: the sample's own regression coefficient and, for each point, the exposure and the outcome with the set regressed out of each (by the Frisch–Waugh theorem their slope is that coefficient). The regression fits an intercept, the exposure and each variable in the set, so with fewer points than that (or a singular fit) `coefficient` is `null` and `points` is empty.

### view "colliders"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `colliders` | integer 1–1,024 | `8` | *p*, the number of colliders. |
| `rYX` | number 0–0.99 | `0.15` | Cor(Y, X*ᵢ*). |
| `share` | number 0–0.999 | `0.5` | Cor(U, X*ᵢ*)² as a share of 1 − `rYX`². |

Y and U are independent with variance 1; each X*ᵢ* is caused by both, with Cor(X*ᵢ*, X*ⱼ*) = `rYX`² + Cor(U, X)² (collider_effects_on_R2.R's setup). Result: `rXX`, `rUX`; `r2`, the share of Y's variance the colliders explain; `partialCorrelation` and `semipartialCorrelation` of Y and U given the colliders, and their conditional `covariance`; and `curves`: `{shares, byCount}`, the script's 101 shares (0 to 0.99 by 0.01, and 0.999) and, for 1, 4, 16, 64, 256 and 1,024 colliders and for `colliders`, `r2` and `partialCorrelation` at each share.

### Method

- **Covariance and regressions.** Σ is built node by node in causal order, which is (*I* − *B*)^−ᵀ Ω (*I* − *B*)^−¹; regression coefficients and conditional covariances solve the normal equations Σ*SS* β = Σ*SY* by Gaussian elimination. Against dagitty 0.3.4 the implied covariances agree to 1e-12, and `valid` matches `isAdjustmentSet` for every set of every preset.
- **Many colliders.** With *d* = 1 + (*p* − 1)`rXX`, the conditional variances are (1 − `rXX` + *p* Cor(U, X)²)/*d* for Y and (1 − `rXX` + *p* `rYX`²)/*d* for U and the covariance −*p* `rYX` Cor(U, X)/*d*, written without the subtraction from 1 that loses digits when the colliders explain nearly all of Y or U.
- **Samples** are drawn in causal order with normal noise by inversion from mulberry32, so a seed gives the same points everywhere.
- **What the scripts do differently.** `happiness_numeracy.R` asks dagitty for the adjustment sets of nodes `"USD"` and `"JOY"`, which are not in its graph, and calls `is_Illnesser`, which does not exist (it looks like `ggdag::is_confounder` after a find-and-replace of "Confound" with "Illness"); both stop with errors, and the corrected call gives `{Illness}`. Its simulation is unseeded with 10,000 draws; seeded with a million, its regressions agree with the exact values within 4 standard errors. `age_causal.R` rounds its implied covariance to four decimals before conditioning (harmless at its coefficients), and its second graph leaves three coefficients for dagitty to draw at random without a seed. `collider_effects_on_R2.R`'s `diag2()` turns a whole-number 1/(1 − `rXX`) of 2 or more into an identity matrix of that size, so with one collider the Sherman–Morrison step fails ("non-conformable arguments"; its own grid never meets such a value), and its 1 − *BC*⁻¹*B*ᵀ loses digits at many colliders: at 1,024 its partial correlation was off by up to 4 × 10⁻⁵ in the cases checked and fell below −1 at `rYX` = 0.95, `share` = 0.999. Its animation interpolated linearly between grid values of `rYX`.

## null-pvalues

When the null hypothesis is true, a valid test's p-value is uniform on [0, 1], so it falls at or below α a share α of the time. Each scenario analyses null data two ways, a common shortcut and a sound analysis, and describes the p-values each gives. `params.scenario` picks the scenario; every scenario takes `alpha`, and its other fields are below. Closed forms where they exist (`"batch"`, `"enrichment"` and the sound analysis of `"stepwise"`); seeded Monte Carlo otherwise.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `scenario` | `"batch"`, `"stepwise"`, `"bootstrap"`, `"autocorrelation"`, `"two-step"`, `"pairing"` or `"enrichment"` | `"batch"` | Which scenario. |
| `alpha` | number 0.0001–0.5 | `0.05` | The threshold for the false-positive rates. |
| `replicates` | integer 100–100,000 | per scenario | Monte Carlo replicates (`"two-step"` has `features` instead). |
| `seed` | integer 0–4,294,967,295 | `1` | Seed of the Monte Carlo (and of `"enrichment"`'s sample). |

A request whose simulation would take more than about a billion random draws is rejected (`too_much_work`). Every result has `scenario`, `alpha`, `simulation` (`null` when exact, else `{replicates, seed}`, or `{features, seed}`) and two analyses, `shortcut` and `sound`, each with:

| Field | Meaning |
| --- | --- |
| `name` | What the analysis does. |
| `method` | `"exact"` or `"monte-carlo"`. |
| `count`, `rejections` | How many p-values were simulated and how many are at or below α (`null` when exact). |
| `rejectionRate` | P(p ≤ α), the realised false-positive rate (the power, in `"pairing"` with a mean change); `null` when there was nothing to test. |
| `se` | Its Monte Carlo standard error (`null` when exact). |
| `histogram` | `{edges, density}`: 20 bins of width 0.05, each (a, b] and the first [0, 0.05], as a density, so a uniform's is 1 in every bin. |
| `curve` | `{threshold, rate}`: the share of p-values at or below each threshold. Exact: 121 thresholds from 10⁻⁴ to 1, evenly spaced in log. Monte Carlo: the empirical distribution function at each of the 20 smallest p-values, then at about 30 ranks a decade. |

### scenario "batch"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `perBatch` | integer 4–100 | `10` | Samples per batch. |
| `batches` | integer 2–8 | `2` | *k*, the number of batches. |
| `treatedShare` | number 0–1 | `0.5` | Share treated in each odd-numbered batch, rounded to whole samples; even-numbered batches have the rest treated. |

The shortcut fits lm(y ~ treatment + batch), subtracts the fitted batch effects from y, then tests the treatment in lm(y − batch effects ~ treatment); the sound analysis is the first model's test. Both give the same coefficient and residuals, and the shortcut's *t* is the model's times `tRatio` = √((*n* − 2)/(*n* − *k* − 1)) / √(1 − *R*²), so its distribution is exact. Result: `n`; `treated`, per batch; `r2`, *R*² of the treatment on the batches; `df`, `{model, shortcut}`; `tRatio`. A design that puts each batch wholly in one arm is rejected (`not_estimable`).

### scenario "stepwise"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 20–500 | `100` | Observations. |
| `steps` | integer 1–200, at most `n` − 3 | `50` | *k*, the noise covariates removed one at a time. |
| `finalDf` | `"fitted"` or `"rescaled"` | `"fitted"` | The final test as lm() fits it, on *n* − 2 df, or with σ rescaled to *n* − 2 − *k* df. |
| `replicates` | | `2000` | |

The treatment and each covariate are genotypes (0, 1 or 2 copies at frequency ½) and y is N(0, 2²). Each step regresses y on the treatment and one new covariate and subtracts the covariate times its coefficient; the shortcut then tests the treatment in lm(y ~ treatment). The sound analysis (exact) is one model with the treatment and all *k* covariates, whose *t* has exactly *n* − 2 − *k* df. Result: `df`, `{final, joint}`.

### scenario "bootstrap"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 5–200 | `50` | Observations in each of two N(0, 1) groups. |
| `resamples` | integer 10–5,000 | `1000` | *B*, bootstrap resamples of each group. |
| `replicates` | | `500` | |

The shortcut is Welch's *t*-test (R's `t.test`) of one group's *B* bootstrap means against the other's. The sound analysis is p = 1 − \|1 − 2*P*\|, with *P* the share of all *B*² pairs of bootstrap means in which the first group's is the larger.

### scenario "autocorrelation"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 20–1,000 | `200` | Length of each of two independent series. |
| `phi` | number 0–0.99 | `0.7` | The AR(1) coefficient of each (stationary, variance 1). |
| `naive` | `"pearson"` or `"fisher"` | `"pearson"` | The shortcut: `cor.test`'s *t* = *r* √((*n* − 2)/(1 − *r*²)) on *n* − 2 df, or Fisher's *z* = atanh(*r*) √(*n* − 3) against the normal. |
| `fix` | `"effective-df"`, `"circular-shift"` or `"newey-west"` | `"effective-df"` | The sound analysis, one of the script's three (see Method). |
| `replicates` | | `2000` | |

Result: `varianceInflation`, (1 + φ²)/(1 − φ²), about how many times the variance of *r* exceeds the 1/*n* the shortcut assumes.

### scenario "two-step"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 30–500 | `100` | Observations per group. |
| `effect` | number 0–1 | `0.1` | The variant's effect in both groups, per SD of the genotype. |
| `features` | integer 100–100,000 | `20000` | Variants simulated. |
| `q` | number 0.001–0.5 | `0.05` | The first step's Benjamini–Hochberg cut. |

In each group of each variant, the genotype is scaled to SD 1 and y = `effect` × genotype + N(0, 1), so there is no interaction. The shortcut keeps the variants whose BH-adjusted p-value in either group's own lm(y ~ x) is below `q`; the sound analysis keeps those whose main effect in lm(y ~ x + group) is. Both then test the interaction, the x:group coefficient of lm(y ~ x × group). Result: `selected`, `{shortcut, sound}`, the variants each keeps; `discoveries`, `{shortcut, sound}`, how many of their interaction tests survive BH at α (all false).

### scenario "pairing"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `pairs` | integer 3–200 | `10` | People, each measured twice. |
| `betweenSD` | number 0–10 | `2` | SD of the people's levels. |
| `changeSD` | number 0–10 | `0.5` | SD of each person's change. |
| `noiseSD` | number 0.01–10 | `1` | SD of the noise added to each measurement. |
| `meanChange` | number −5 to 5 | `0` | The true mean change; 0 is the null. |
| `replicates` | | `10000` | |

The shortcut is Welch's two-sample `t.test(before, after)`; the sound analysis is the one-sample `t.test(after − before)`. Result: `correlation` of a person's two measurements; `bothReject`, the share of replicates in which both tests reject.

### scenario "enrichment"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `genes` | integer 100–100,000 | `20000` | Genes. |
| `de` | integer 1–5,000, fewer than `genes` | `50` | DE genes, chosen at random. |
| `minSize`, `maxSize` | integers 1–1,000, `minSize` ≤ `maxSize` ≤ `genes` | `5`, `50` | Pathway sizes, equally likely. |
| `pathways` | integer 10–20,000 | `2000` | Pathways in the sample. |

Each pathway is tested by the one-sided hypergeometric (Fisher) test, P(X ≥ x) for its overlap x with the DE genes. The p-value's distribution over pathways is computed exactly: the sound analysis takes every pathway, the shortcut only those with at least one hit. Result: `nonEmptyShare`, the share of pathways with a hit; `sample`, one draw of the script's experiment (the DE genes, then `pathways` pathways of distinct genes): `{pathways, seed, nonEmpty, rejections, discoveries}`, the last two `{shortcut, sound}` counts of p ≤ α and of BH-adjusted p-values below α.

### Method

- **Student's *t*** (`lib/special.js`): the two-sided tail as the regularized incomplete beta function *I*(df/(df + *t*²); df/2, ½), for any positive df, and its inverse by bisection in log space on whichever argument keeps its digits. Against R 4.6 they agree with `pt` to 1e-12 and `qt` to 1e-11 (relative).
- **The script's tests, on the same data.** On R's own series and samples the JavaScript reproduces `cor.test`, Fisher's *z*, the script's `cor_test_effdf` (the *t* test of *r* on *n* / (1 + 2 Σ ρₓ(*k*) ρᵧ(*k*)) observations, lags 1 to ⌊*n*^⅓⌋ of R's `acf`), `cor_test_tts` (the middle 80% of *x* against every circular shift of *y*, p = (1 + #\|*r*ₛ\| ≥ \|*r*₀\|)/*n*), `cor_test_hac` (`sandwich::NeweyWest` with lag ⌊4 (*n*/100)^(2/9)⌋, VAR(1) prewhitening by least squares, `adjust = TRUE`, and `lmtest::coeftest`'s *t* on *n* − 2 df), `t.test`, the `lm` p-values of the two-step script and `p.adjust(…, "BH")`, all to 1e-10 or better, and `dhyper`, `phyper` and `fisher.test`'s one-sided p-values to 1e-12. The hypergeometric probabilities come from their ratio recurrence from the mode, normalised.
- **Simulations** draw from mulberry32 (`shared/rng.js`), normals by inversion; the same seed gives the same p-values in Node and every browser. Each scenario's rates agree with the original script's, rerun with seeds, within Monte Carlo error.
- **What the scripts do differently.** `stepwise_regression_inflate_false_disc.R`'s corrected p-value is `(1 - pt(t, df = n-2-50)) * 2` with a signed *t*: it exceeds 1 whenever *t* < 0, half the time, so the script counts one side only and reports about 10% where the procedure rejects about 21%; and the correction changes only the reference df, keeping σ on *n* − 2 (rescaling σ, `finalDf: "rescaled"`, gives about 6.5%). `bootstrap_ttest_demo.R` estimates the bootstrap difference's share from 5,000 random pairings; this entry uses all *B*² pairs. `fisher-cor-pval_deflation.R` defines `cor.sim` twice, and the second definition, which it runs, offers only `cor.test`, so its remedies are never called; its `cor_test_effdf` is NaN when *n*ₑff < 2, where this entry floors *n*ₑff − 2 at 1 as the script already does for the df. `two-step_multiple-testing.R`'s second part selects with `fits` from the first part (columns A and B) instead of its own combined fits (columns x and f), so its interaction p-values are uniform for the wrong reason; its second part also halves the sample, which this entry does not. `test-1s-vs-2s.R` compares a one-sample test of the paired differences with a two-sample test at a true change of 0.25, which measures power; here the change defaults to 0. `hypergeometric_bias.R` draws each pathway's genes with replacement, so about 0.1% repeat; here a pathway has exactly its stated number of distinct genes. `basic_batch_correction_error.R` is right, and its seeded simulation (20,000 replicates) gives 5.77% ± 0.16% against the exact 5.70%.

## marchenko-pastur

For *n* observations of *p* variables, centred, the eigenvalues of the sample covariance of pure noise with variance σ² follow the Marchenko–Pastur law as *n* and *p* grow, with ratio γ = *p*/(*n* − 1): density √((*b* − *x*)(*x* − *a*)) / (2π σ² γ *x*) between the edges *a*, *b* = σ²(1 ∓ √γ)², and, when *p* > *n* − 1, a share 1 − 1/γ of eigenvalues exactly 0. `params.view` picks one of three computations, each seeded Monte Carlo against the law's closed forms.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"noise"`, `"spikes"` or `"pcs"` | `"noise"` | Which computation. |

Every view's result has the law's `gamma`, `lower`, `upper` (also as `edges`, `{lower, upper}`) and `zeroShare`. A request whose eigendecompositions would take more than about 20 billion operations is rejected (`too_much_work`).

### view "noise"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 3–1,000 | `200` | Observations. |
| `p` | integer 1–500 | `20` | Variables. |
| `variance` | number 0.01–100 | `1` | σ², every variable's variance. |
| `replicates` | integer 1–5,000 | `1000` | Samples drawn. |
| `seed` | integer 0–4,294,967,295 | `1` | |

Result: `scriptEdges`, the edges at γ = *p*/*n*, as marchenko–pastur_intuitions.R computes them; `curve`, `{x, density}`, the law's density at 201 points between the edges (closer together near them); and `sample`: `{replicates, seed, histogram, byIndex, largest, smallestBelowEdge, first}`. `histogram` is `{edges, density}`, 60 bins of the non-zero eigenvalues of every sample, scaled to the law's continuous share; `byIndex` gives, for each of the largest 60 eigenvalues, `{index, mean, lo, median, hi, law}`: its mean, 5%, 50% and 95% quantiles (R's type 7) across samples and the law's quantile at 1 − (*k* − ½)/*p*; `largest` is the same for the largest eigenvalue with `aboveEdge`, the share of samples in which it exceeds the upper edge; `smallestBelowEdge` the share in which the smallest falls below the lower edge (`null` when some eigenvalues are 0); `first` the first sample's *p* eigenvalues, largest first.

### view "spikes"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 3–1,000 | `200` | Observations. |
| `p` | integer 2–500 | `100` | Variables. |
| `spikes` | array of 0–5 numbers, each 0–100, at most min(`p`, `n` − 1) of them | `[4, 1, 0.5]` | Spike strengths θ: population eigenvalues 1 + θ, along the first coordinate axes, over noise with variance 1. |
| `replicates` | integer 1–2,000 | `100` | Samples drawn. |
| `seed` | | `1` | |

As *n* and *p* grow, a spike with θ > √γ (the Baik–Ben Arous–Péché threshold) gives a sample eigenvalue beyond the bulk at (1 + θ)(1 + γ/θ), and its sample eigenvector has squared cosine (1 − γ/θ²)/(1 + γ/θ) with the true direction; below the threshold the eigenvalue sits at the upper edge and the cosine is 0. Result: `threshold`, √γ; `curve`, the law's density; `theory`, `{strength, eigenvalue, overlap}`, those limits on 161 strengths from 0; `spikes`, largest first, each `{strength, population, detectable, eigenvalue, overlap, sample}` with the limits and, across samples, the `mean`, `lo`, `median` and `hi` of the matching sample eigenvalue (the largest for the strongest spike, and so on) and the mean squared cosine `overlap`. Equal strengths share a space of directions in which their sample eigenvectors turn freely, so for them `overlap` is the squared length of the true direction's projection onto the span of the group's sample eigenvectors, which has the same limit; for a distinct strength that span is its own eigenvector. `nextLargest`, the same summary for the first eigenvalue after the spikes' (`null` if there is none); and `sample`, `{replicates, seed, first}`.

### view "pcs"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 4–500 | `200` | Samples; the first ⌊*n*/2⌋ are batch 1, the rest batch 2. |
| `p` | integer 2–2,000 | `500` | Features. |
| `factors` | integer 0–100 | `49` | Latent factors, standard normal, each with standard normal effects on every feature. |
| `batchVariance` | number 0–100 | `10` | Variance of the shift batch 2 adds to each feature. |
| `noiseVariance` | number 0.01–100 | `25` | Each feature's own noise. |
| `interactions` | boolean | `true` | Each factor's effect also differs between the batches, by a standard normal times (batch − ½). |
| `seed` | | `1` | |

This is 1st_two_pc_axes.R's model. One data set is drawn and analysed as measured and with the batch regressed out of each feature (each feature minus its batch's mean). Result: `batch`, each sample's batch, 0 or 1; `variance`, `{factors, interactions, batch, noise}`, the variance each part adds to a feature; and `uncorrected` and `corrected`, each `{eigenvalues, aboveEdge, scores, batchDifference}`: the sample covariance's eigenvalues (prcomp's sdev²), how many exceed the noise's upper edge, the first two components' scores scaled to variance 1, `{pc1, pc2}`, and on each of the first 50 components the difference between the batches' mean scores.

### Method

- **The law.** The density is RMTstat's `dmp` with ndf = *n* − 1; the distribution function is its integral in closed form, with *R* = √((*b* − *x*)(*x* − *a*)), *R* + ((*a* + *b*)/2) asin((2*x* − *a* − *b*)/(*b* − *a*)) − √(*ab*) asin(((*a* + *b*)*x* − 2*ab*)/(*x*(*b* − *a*))) from *a*, over 2π σ² γ, and the quantiles invert it by bisection. They agree with R's `integrate()` of `dmp` to 1e-11. RMTstat's own `pmp` and `qmp` are numerical, accurate to about 1e-6 and 1e-4.
- **Eigenvalues** (`lib/linalg.js`): the sample covariance goes through whichever of *X*ᵀ*X* and *X**X*ᵀ is smaller, reduced to tridiagonal form by Householder reflections and solved by the implicit QL method (EISPACK's tred2 and tql2); without eigenvectors, about 8 ms for a 200 × 200 matrix in Node. Principal components agree with `prcomp()` to 1e-10 on the same data, scores up to each axis's sign.
- **Samples** are drawn from mulberry32, normals by inversion. Each simulation agrees with R's (the script's, and a spiked model, at the defaults) within Monte Carlo error.
- **What the scripts do differently.** marchenko–pastur_intuitions.R uses ndf = *n* (`dmp(…, ndf = n_obs)`, and the threshold (1 + √(*p*/*n*))²), but `cov()` centres, which leaves *n* − 1; at its 200 observations of 20 variables its edges are 0.12% low. Its follow-up on random orthonormal matrices and rotations is not ported. 1st_two_pc_axes.R regresses each feature on all 99 simulated variables and subtracts the batch term, an oracle correction that leaves the batch means slightly unequal; this entry regresses on the batch alone, which equalises them exactly. Its held-out discriminant analysis and support vector machines are not ported.

## trait-evolution

A trait starts at the root and evolves down every branch; at a split both daughters inherit the value and go on independently. Each branch is cut into steps, and each step is drawn from the model's exact transition (normal, with the model's mean and variance over that step), so the step count changes the paths' detail but not the tips' distribution. Draws come from mulberry32 with normals by inversion, so the same seed gives the same random steps under every model. `params.view` picks one of three computations.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"tree"`, `"bivariate"` or `"bridge"` | `"tree"` | Which computation. |

A tree is given as `params.tree`: `{tips, seed}`, a pure-birth tree as phytools' `pbtree(n = tips)` draws it (tips 2–64, seed 0–4,294,967,295, default 1), scaled to height 1 and with tips named A, B, C, … in drawing order; or `{newick}`, a Newick tree with a length on every branch (a length after the outer group is a stem), tips named once each, used in its own units. Times are measured from the base of the stem.

### view "tree"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `tree` | `{tips, seed}` or `{newick}` | `{tips: 12, seed: 1}` | The tree. |
| `model` | `"bm"`, `"trend"`, `"ou"`, `"eb"`, `"burst"` or `"shift"` | `"bm"` | The model of change. |
| `sigma2` | number 0.001–100 | `1` | σ², the rate (variance per unit time). |
| `root` | number −100–100 | `0` | The trait at the base of the tree. |
| `drift` | number −50–50 | `2` | `"trend"` only: μ, the mean change per unit time. |
| `alpha` | number 0.001–100 | `4` | `"ou"` and `"shift"`: α, the pull toward the optimum. |
| `theta` | number −100–100 | `1.5` | `"ou"` and `"shift"`: θ (θ₁ outside the clade). |
| `theta2` | number −100–100 | `-1.5` | `"shift"` only: θ₂, the clade's optimum. |
| `clade` | array of tip names | the root's smaller daughter | `"shift"` only: the clade is the smallest holding these tips; it is under θ₂ from the start of its stem branch. |
| `change` | number −20–20 | `-4` | `"eb"` only: *a* in σ²(*t*) = σ² e^(*a t*); below 0 an early burst, above 0 a late one. |
| `burstAt` | number 0–1 | `0.5` | `"burst"` only: the burst time *t*ᵦ, as a share of the tree's height. |
| `delta2` | number 0–1,000 | `5` | `"burst"` only: δ² in σ²(*t*) = σ²(1 + δ² e^(−λ(*t* − *t*ᵦ))) after *t*ᵦ. |
| `lambda` | number 0.01–200 | `8` | `"burst"` only: λ, how fast the burst decays. |
| `steps` | integer 10–5,000 | `300` | Steps across the tree's height (each branch gets at least one). |
| `seed` | integer 0–4,294,967,295 | `1` | |

A field for another model is rejected as `unknown_field`, and a request for more than 200,000 path points as `too_much_work`. Result: `model`; `tree`, `{newick, parent, children, length, label, height}` (node 0 the root; `length[i]` the branch above node *i*; `height` each node's time); `treeHeight`; `clade`, `{node, from, tips}` for a shift (from: when its stem starts), else `null`; `branches`, one per node with a branch, `{node, regime, times, values}` (regime 2 inside the clade); `tips`, `{node, label, value}` in drawing order; `nodeValues`, the trait at every node; and `envelope`, `{times, mean, sd, rate}`: the mean and SD of a single lineage from the root through time and the rate σ²(*t*), with `clade`, the same for a lineage that enters the clade's regime at its `from`.

### view "bivariate"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `tree` | `{tips, seed}` or `{newick}` | `{newick: "((A:0.5,B:0.5):0.5,C:1):0.25;"}` | 3dPlots.R's tree. |
| `rate` | 2 × 2 symmetric positive-definite matrix | `[[1, 0.5], [0.5, 2]]` | *R*: each step's covariance is *R* times its length. |
| `root` | `[x, y]`, each −100–100 | `[4, 4]` | Both traits at the base. |
| `steps` | integer 10–5,000 | `125` | |
| `seed` | | `1` | |

Result: `tree`, `treeHeight`, `correlation` (*R*'s), `branches`, `{node, times, x, y}`, and `tips`, `{node, label, value: [x, y]}`.

### view "bridge"

Between fixed points *a* at time *s* and *b* at time *u*, Brownian motion with rate matrix *R* passes the midpoint time at a normal point with mean (*a* + *b*)/2 and covariance (*u* − *s*)*R*/4. Each path is filled in by such midpoints, level by level, as truncatedBMapprox.R does.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `start`, `end` | `[x, y]`, each −100–100 | `[-5, -4]`, `[4, 4.5]` | The fixed ends. |
| `rate` | 2 × 2 symmetric positive-definite matrix | `[[2, 1], [1, 3]]` | *R*. |
| `length` | number 0.01–1,000 | `50` | The branch's length. |
| `levels` | integer 1–12 | `4` | Levels of refinement: 2^levels − 1 points between the ends. |
| `paths` | integer 1–1,000 | `500` | |
| `region` | `"none"`, `"disc"` or `"dumbbell"` | `"disc"` | Keep the path inside the script's disc (centre (0, 0), radius 10) or its two islands (discs of radius 8 at (±11, 0) joined by the corridor −3.3 < *x* < 3.3, −1 < *y* < 1). The ends must be inside (`outside_region`). |
| `method` | `"stagewise"` or `"whole-path"` | `"stagewise"` | `"stagewise"` redraws each midpoint that falls outside, as the script does: an approximation, which lets paths crowd the edge. `"whole-path"` redraws a whole path whenever any point leaves: exact for the drawn points. |
| `seed` | | `1` | |

A request for more than 120,000 points is rejected (`too_much_work`). A midpoint (or, whole-path, a path) is given up after 10,000 draws, and every path still unfinished when the request has made 2,000,000 normal draws. Result: `region`, `shape` (the region's geometry or `null`), `method`, `points` (per path), `paths` (each an array of `[x, y]`, ends included; the points added at level *k* are the odd multiples of 2^(levels − *k*)), `failed` (paths given up), `attempts` (paths drawn), `exhausted` (whether the 2,000,000 draws ran out), `levels`, each `{level, added, draws, rejected}`, and `midpoint`: `free`, `{mean, cov}` of a free bridge's middle point, and `sample`, `{mean, distance, distanceSE}`, the kept paths' middle points and their mean distance from (0, 0), the centre of both regions (`null` if no path was kept). On the two islands, whole-path rejection keeps almost no path: nearly every free path leaves the corridor somewhere.

### Method

- **Trees.** `lib/tree.js`'s Yule simulation matches `pbtree(n = 10, b = 1)`'s height, total, external and first-split lengths decile by decile over 4,000 trees, and its Newick reads ape's `write.tree()` text and writes text ape reads back to the same covariance.
- **Moments.** On 3dPlots.R's tree, Brownian motion and Ornstein–Uhlenbeck tips over 20,000 seeds have the theoretical means and covariances, as does an R simulation with univariate_brownian_motion_animation.R's exact `rOU`; the early and late burst's integrate σ²e^(*a t*); the burst's tip covariance is middleBurst.R's branch-rate rescaling to 1e-9.
- **What the scripts do differently.** qualifyingExam_animations.R steps Ornstein–Uhlenbeck as *x* + α(θ − *x*) + σ*z*, an Euler approximation, and its argument named sigma2 multiplies the standard normal, so it is σ: its two-optima run (α = 0.1, sigma2 = 0.5) has a long-run variance of 1.32, not the 2.63 a step variance of 0.5 would give. Its early-or-late burst scales each step's SD by e^(−*r t*), this entry's *a* = −2*r*. Here every model uses its exact transition with σ² a variance. The bridge's stagewise rejection is the script's; on its disc the middle point comes out farther from the centre than with whole-path rejection (5.46 ± 0.11 against 4.75 ± 0.10 at the defaults), which the page shows.

## tree-covariance

Under Brownian motion at rate 1, two tips covary by the length of the path they share from the root (a stem counts as shared). `params.view` picks one of three computations. Every view takes `newick`, a tree with a positive length on every branch but the stem, 2 to 64 tips named once each; unnamed internal nodes are named N1, N2, … in drawing order, and a node with more than two children is pruned two at a time, as if joined by branches of length 0. Default: drawingSimple3TipTrees.R's tree, `(A:50,(B:30,C:35)D:40)E;`.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"covariance"`, `"reroot"` or `"pruning"` | `"covariance"` | Which computation. |
| `newick` | string | `"(A:50,(B:30,C:35)D:40)E;"` | The tree. |

### view "covariance"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `arrows` | 2 or 3 tip names | `["A", "B", "C"]` (else the first three) | The tips drawn as arrows. |
| `pair` | 2 tip names, possibly the same tip twice (its variance) | `["B", "C"]` (else the first two) | The tips whose simulated values are returned. |
| `sample` | `{n, seed}` (n 2–5,000) or `null` | `{n: 500, seed: 1}` | Runs of Brownian motion down the tree from 0. |

Result: `tree` (`{newick, parent, children, length, label}`), `tips` (drawing order), `vcv`, `correlation`, `paths` (each tip's branches from the root, by the node below them), `arrows`, `{tips, vectors, lengths, angles}`: 3-D vectors whose dot products are the chosen tips' covariances (rows of its Cholesky factor), their lengths, and for each pair `{tips, shared, correlation, degrees}`; and `sample`, `{n, seed, x, y, correlation}`, or `null`.

### view "reroot"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `values` | object: a number per tip, or an array of 1–4 numbers per tip | `{A: 3, B: -2, C: 1}` | The tip values (traits). |
| `rate` | number 1e-6–1e6, or a *p* × *p* positive-definite matrix for *p* traits | `0.1` (*p* × *p* identity) | σ², or the rate matrix Σ. |
| `root` | `{node, fraction}` | the root, `{node: "E", fraction: 0}` | Hang the unrooted tree from the branch above `node`, `fraction` (0–1) of the way up it; 0 puts the root on the node itself, and at a tip that tip's value is the root's state, observed. |
| `sweep` | 2 tip names | `["A", "C"]` (else the first and last) | The path the root is slid along. |

Result: `tree`, the re-rooted tree (the old root stays as a node with one child); `tips` and `vcv` under this rooting; `observedRoot` (the tip at the root, or `null`); `rootEstimate` and `rootVariance` (μ̂ and its variance over σ², from the matrix); `reml`, the restricted log-likelihood by pruning, and `ml`, the ordinary one at μ̂; `direct`, `{reml, ml}` from the matrix; and `sweep`, `{tips, positions, reml, ml, marks, current}`: both log-likelihoods at 24 points inside each branch along the path (distances from the first tip), the nodes passed `{label, at}`, and where the current root is on the path (`null` if it is not on it).

### view "pruning"

`values` and `rate` as for "reroot". Result: `tree`, `tips`, `vcv`; `steps`, in postorder, each `{node, children, childGroups, values, branches, extensions, lengths, contrast, variance, scaled, estimate, extension, logDensity, total}`: the two children (a merged pair is named "A+B"; `childGroups` lists each child's node names, `[["A", "B"], ["C"]]`, which stay unambiguous when a name contains "+"), their values and branch lengths, the lengthening each carries from earlier steps and the sum, the contrast (first minus second) and its variance over σ², the contrast over the square root of that variance, the node's new value, the lengthening of its own branch *v*₁*v*₂/(*v*₁ + *v*₂), the contrast's log-density and the running total; `root`, `{estimate, variance}`; `reml` and `ml`; `direct`, `{reml, ml, rootEstimate, rootVariance}`; and for one trait `P`, the tips' covariance times σ², and `Q`, the contrasts' variances times σ² (`P` is `null` for several traits).

### Method

- **Likelihoods.** The restricted log-likelihood is log ∫ N(*X*; 1μᵀ, *C* ⊗ Σ) dμ over a flat prior, −½[(*n* − 1)*p* log 2π + *p* log|*C*| + (*n* − 1) log|Σ| + *p* log 1ᵀ*C*⁻¹1 + tr(Σ⁻¹*R*ᵀ*C*⁻¹*R*)] with *R* the tips' deviations from μ̂; pruning gives it as the sum of the contrasts' log-densities, and the ordinary log-likelihood is it minus ½[*p* log 2π + *p* log Var μ̂ + log|Σ|]. *C* and Σ are factored by Cholesky.
- **Parity.** `lib/tree.js`'s covariance matches ape's `vcv` and its contrasts ape's `pic`, node by node, on five trees up to 30 tips. The pruning likelihood matches pruningAlgorithmTestImplementationIThink.R's `BMpruneLL` and the direct formula (and mvtnorm's density) for two and three traits to 1e-8, and in R `BMpruneLL` gives the same on the unrooted and re-rooted trees.
- **What the scripts do differently.** `BMpruneLL` keeps the traits as a matrix that drops to a vector with one trait, so it fails then ("incorrect number of dimensions"); this entry takes one to four. exploringFasterPruning.R's `BMpruneLLuvt` rotates by the eigenvectors of the global `cov`, not its argument `sig`, and is right only when they are equal. demonstratingUVBMonTree.R's covariance [[2.5, 1], [1, 1.5]] is the tree `(x1:1.5,x2:0.5):1;`, whose stem this entry counts.

## backpack-fallacy

Each study compares two groups of *n* people by a two-sample *t*-test (2*n* − 2 df). Every group's true mean is drawn from a Cauchy with scale τ or a normal with SD τ, and people vary around their group's mean with SD 1, so a study's true difference Δ is Cauchy(0, 2τ) or N(0, 2τ²) and its *t* given Δ is noncentral *t* with noncentrality Δ/√(2/*n*). Two studies of different sizes that report the same two-sided p-value: what is the chance that the smaller one has the larger |Δ|? This is backpack_fallacy.R's question, which it answers by simulation; this entry integrates.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `prior` | `"cauchy"` or `"normal"` | `"cauchy"` | How the true group means are drawn (the script's is the Cauchy). |
| `scale` | number 0.01–100 | `1` | τ, their Cauchy scale or normal SD, in units of the people's SD. |
| `sizes` | 2–6 distinct integers 2–100,000 | `[2, 16, 128, 1024, 8192]` | People per group in each kind of study; returned in ascending order. |
| `upTo` | number 1–30 | `6` | The curves run from p = 1 to p = 10^−`upTo`. |
| `window` | number 0–5 | `1` | Half-width, in −log₁₀ p, of the script's sliding average; 0 leaves it out. |
| `at` | number 0–30 | `2` | −log₁₀ of the p-value at which each study's \|Δ\| is described. |

Result:

| Field | Meaning |
| --- | --- |
| `prior`, `scale`, `window` | As given. |
| `x` | −log₁₀ p from 0 to `upTo`, every 0.05. |
| `studies` | One per size: `{n, df, se, density}`, where `se` is √(2/*n*) and `density` the density of −log₁₀ p at each `x` (its distribution over all studies of that size). |
| `pairs` | One per pair of sizes, smaller first: `{smaller, larger, matched, windowed}`. `matched` is P(the smaller study's \|Δ\| is the larger) for two studies with exactly the p-value at each `x`; `windowed` (`null` when `window` is 0) is the script's estimate, the same chance averaged over pairs whose −log₁₀ p lies within ±`window`, weighted as the script's pooled sort pairs them. |
| `at` | `{x, p, studies, pairs}` at the p-value 10^−`at`: each size's `{n, t, quantiles, curve}`, where `t` is the *t* that gives the p-value, `quantiles` `{q05, q25, q50, q75, q95}` of \|Δ\| and `curve` `{log10, density}` the density of log₁₀ \|Δ\| on 241 shared points; and each pair's `{smaller, larger, matched}`. |

### Method

- **The integrals.** Given |*t*| = *t*₀, |Δ| has density proportional to the prior's density times *f*(*t*₀ \| Δ) + *f*(−*t*₀ \| Δ), *f* the noncentral *t*'s. Writing *t* = (δ + *Z*)/*S* with *S*² ~ χ²_ν/ν, *f*(*t* \| δ) = *C*_ν (2π)^−½ *A*^−(ν+1)/2 e^(−δ²ν/2*A*) *I*_ν(*t*δ/√*A*), *A* = ν + *t*², with *I*_ν(μ) = ∫₀^∞ *y*^ν e^(−(*y* − μ)²/2) d*y*; *I*_ν is computed by the trapezoid rule around its peak (in *y*, or in log *y* when the peak is near 0) and tabulated once per ν on asinh(μ/*c*), read by cubic interpolation. Each distribution of |Δ| is found on a coarse grid, then integrated by Simpson's rule on cells placed where it lies, with more cells near 0 when the prior is narrow; P(|Δ₁| > |Δ₂|) is Simpson's rule over the narrower of the two against the other's distribution function. The density of −log₁₀ p is the normalising constant times d*t*₀/d*x* = *p* ln 10 / (2 *f*_ν(*t*₀)). *t* quantiles are Newton steps on log *p*. Against the same computation on cells four times finer, every chance agrees to 1.4 × 10⁻⁵, and to 10⁻⁶ unless a narrow Cauchy meets 2 per group.
- **Against R.** The density of |*T*| matches R's `integrate()` over the mixture to 5 × 10⁻⁶ (R's own `dt(…, ncp)` loses precision far out, where it warns), the quartiles of |Δ| R's `integrate()` and `uniroot()` to 10⁻⁶ and the chances of a larger effect to 10⁻⁶. backpack_fallacy.R, rerun with its ten million draws per size and `set.seed(1)` (and its p-value fixed, below), agrees with `windowed` in all 844 windows holding at least 30 pairs, none more than 3 standard errors away.
- **What the script does differently.** Its two-sided log p-value is `log1p(exp(lp)) + lp`, log(*p*₁(1 + *p*₁)), where log(2*p*₁) was meant, which moves its axis about 0.3 to the right for small p-values without changing the order of the tests or their pairs; this entry uses the two-sided p-value. It shares one draw of true means across the sizes, which leaves the answer unchanged because each size's tests are paired at random. It also plots the log-odds, which this entry does not.

## samplers

One seeded Markov chain on a two-dimensional target, with no warm-up and no tuning, started at `start`. `params.view` picks the target and the samplers on offer. Every view takes:

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"funnel"`, `"hastings"` or `"target"` | `"funnel"` | Which panel. |
| `step` | number 0.001–10 | random-walk Metropolis `1`, HMC `0.2`, the multiplier `0.5` | Random-walk Metropolis: the SD of the normal step in each coordinate. HMC: the leapfrog step size ε. The multiplier: λ, the SD of its log. (Gibbs has none.) |
| `leapfrog` | integer 1–500 | `20` | HMC's leapfrog steps *L* (not in `"hastings"`). |
| `iterations` | integer 10–100,000 | `1000` (`"funnel"`), `2000` | Transitions. |
| `start` | `[x, y]`, numbers −1000 to 1000 | per view | The first state, in the target's own coordinates (positive for `"hastings"`). A start that maps to an infinite coordinate, or to a density of 0, in the coordinates the sampler moves in is rejected. |
| `seed` | integer 0–4,294,967,295 | `1` | |

A request that would store more than 400,000 points (iterations times *L* + 2 for HMC, times 2 otherwise) is rejected (`too_much_work`).

### view "funnel"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `coordinates` | `"centred"`, `"non-centred"` or `"quantile"` | `"centred"` | What the sampler moves in: (*x*, *y*) itself; two standard normals *a*, *b* with *x* = *a* e^(σ*b*), *y* = σ*b*; or two standard logistics *u*, *v*, the logits of the quantiles Φ(*x* e^−*y*) and Φ(*y*/σ), as Stan samples truncated_funnel.R's `real<lower=0, upper=1>` parameters. |
| `sampler` | `"hmc"` or `"rwm"` | `"hmc"` | |
| `sdY` | number 0.25–3 | `1.5` | σ: *y* ~ N(0, σ²), *x* \| *y* ~ N(0, e^(2*y*)). Neal's funnel is σ = 1.5. |

`start` defaults to `[1, 0]`. Extra result fields: `space`, the chain in the sampler's coordinates, `{a, b}` (`null` when centred, where they are `draws`); `exact.y`, `{quantiles: {q05, q50, q95}, mean, sd}`; and `stats.tails`, `{below05, above95}`, the shares of draws of *y* beyond its exact 5% and 95% quantiles.

### view "hastings"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `correction` | `"correct"`, `"missing"` or `"reversed"` | `"missing"` | The Hastings ratio of the move *x*′ = *x* e^(λ*Z*) on both coordinates: *x*′₁*x*′₂/(*x*₁*x*₂), left out (DoIUnderstandMCMC.R), or its inverse (simplex_proposal_distributions.R). |
| `sd` | number 0.1–1.5 | `0.5` | *s*: log *x* ~ N(0, Σ), Σ = *s*²[[1, ρ], [ρ, 1]]. |
| `correlation` | number −0.95–0.95 | `0.6` | ρ. |

`start` defaults to `[1, 1]`. On the log scale the move is a symmetric random walk, so a chain whose ratio is π(*x*′)*h*(*x*′)/π(*x*)*h*(*x*) samples π*h* exactly: *h* = *x*₁*x*₂ gives the log-normal; *h* = 1, log *x* ~ N(−(1 + ρ)*s*²·1, Σ); *h* = 1/(*x*₁*x*₂), N(−2(1 + ρ)*s*²·1, Σ). Extra result fields: `exact`, `{mean, median, settled: {shift, mean, median}}`, the target's mean and median of each coordinate and those of the distribution this chain settles on, with its shift on the log scale (0 when correct); and `stats.settledKs`, the KS distances to that distribution (`null` when correct). `proposals` are on the log scale.

### view "target"

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `target` | `"smiley"` or `"normal"` | `"smiley"` | evil_smiley.stan's mixture with evil_smiley_bug.R's data, 0.75 of a banana (*x* ~ N(0, 1), *y* \| *x* ~ N(*x*², 1)) and 0.125 of each of two blobs N((∓1.5, 4), 0.5²*I*); or MCMC_Demo.R's normal, mean (3, −1.5), covariance [[2, 0.7], [0.7, 1]]. |
| `sampler` | `"rwm"`, `"hmc"` or `"gibbs"` | `"rwm"` | Gibbs, as in MCMC_Demo.R, redraws one coordinate per iteration from its conditional, *y* on odd iterations and *x* on even ones; for the normal only (`not_applicable` otherwise). |

`start` defaults to `[0, 0]`.

### Result

Every view's result has `view`; `sampler` (`"rwm"`, `"hmc"`, `"gibbs"` or `"multiplier"`); `draws`, `{x, y}`, every state in the target's coordinates, the start first (iterations + 1 values); `accepted`, 1 or 0 per transition; `proposals`, the proposed points `{a, b}` in the sampler's coordinates (random-walk Metropolis and the multiplier; else `null`); `trajectories`, for HMC each transition's leapfrog positions `[a₀, b₀, a₁, b₁, …]` in the sampler's coordinates, cut short where it diverged (else `null`); `divergent`, the transitions that diverged; and `stats`: `acceptance`, `divergences`, `gradients` (HMC's gradient evaluations, else `null`), `ess` `{x, y}` (bulk ESS, `null` for a chain that never moved), `ks` `{x, y}` (KS distance of the draws to the exact marginal), `mean` `{x, y}`, and the view's extra fields above.

HMC also returns `integration`: `{threshold, momentum, energy}`. `threshold` is 1000; `momentum` stores each transition's initial standard-normal momentum as `[p₀₁,p₀₂,p₁₁,p₁₂,…]`; `energy[i]` contains that transition's starting total energy and the total after every completed leapfrog step. Its length matches `trajectories[i].length / 2`, including an early divergent endpoint. Other samplers return `integration: null`. These diagnostics record the existing run without changing its random draws, positions, accept/reject decisions, divergence rule or gradient-evaluation count. They add one energy value per stored position and two momentum values per transition. JavaScript retains non-finite values; JSON serialization represents them as `null`, rather than inventing finite energies.

For one transition's detailed updates, import `integrationStages` from `samplers/compute.js` and call `integrationStages(resolvedParams, result, zeroBasedTransition)`. It replays the recorded initial momentum with the same leapfrog-step function as the sampler, without generating randomness. Each stage reports `phase` (`start`, `momentum-first`, `position`, `momentum-last`), `step`, sampler-coordinate `q`, momentum `p`, `gradient` of log density, `potential`, `kinetic`, `total`, and `checked`. Only the initial state and completed steps have `checked: true`; partial updates are not divergence decisions. The page builds these detailed objects only for the inspected transition. The result's `stats.gradients` continues to count the original sampling run, not this explanatory replay.

The energy plot shows total H at completed steps and the actual signed threshold H₀ + 1000. It keeps that threshold visible, labels values outside its vertical axis as off scale, and labels non-finite results. The divergence test is `!(H - H₀ <= 1000)` after each completed step; it is not an absolute-energy or absolute-error test. Previous/Next part and the integration slider pause playback and are included in Undo/Redo. The default centred example's first divergence is transition 32, completed step 13, with H − H₀ ≈ 4234.753; “Inspect first divergence” selects the recorded transition without changing the sampling parameters.

### Method

- **Samplers.** Random-walk Metropolis moves both coordinates by independent normal steps. HMC draws a standard normal momentum, takes *L* leapfrog steps of size ε (half-step momentum, full-step position, half-step momentum) with an identity mass matrix and accepts with probability min(1, e^−Δ*H*); a transition is stopped and rejected when its signed energy increase exceeds 1000 or the comparison is invalid. This is the threshold used by Stan, with the exact predicate described above. Draws come from mulberry32, normals by inversion, so a seed gives the same chain everywhere.
- **Diagnostics.** `ess` is posterior's `ess_bulk` for one chain: split in halves (the middle draw dropped for an odd count), rank-normalised with ties averaged, then Geyer's initial monotone sequence with posterior's cap; it matches `posterior::ess_bulk` to 1e-9 on R's AR(1) series, with ties, odd lengths and antithetic chains. The funnel's marginal of *x* and the smiley's of *y* are trapezoid integrals over the normal they mix, matching R's `integrate()` to 1e-9; the smiley's log density matches evil_smiley_functions.R's `log_posterior` to 1e-12.
- **Against the exact targets.** Long seeded chains, thinned to about one draw per effective sample, pass a KS test at 0.1% on both marginals: the normal (random-walk Metropolis, HMC and Gibbs), the non-centred funnel (HMC and random-walk Metropolis) and the quantile one (HMC), a mild centred funnel (σ = 0.5, random-walk Metropolis), and the smiley (both). The multiplier passes against the log-normal with its ratio and against the shifted log-normals without it or with it reversed, which fail against the target by more than ten times the critical value.
- **The backend.** truncated_funnel.R, funnel_test.R and evil_smiley_bug.R sample with Stan's NUTS (adaptive step size, dynamic trajectory length); this entry's HMC has a fixed ε and *L*, chosen by the request. On the two-dimensional funnel, cmdstan 2.38's NUTS (4 chains, 1,000 warm-up and 1,000 draws each, seed 1) diverges on 355 of 4,000 centred transitions at σ = 1.5 with no draws below *y*'s 5% quantile, and on 310 at σ = 1 with 0.7% there; non-centred and quantile, it has none and 5.3% and 5.4%.
- **What the scripts do differently.** DoIUnderstandMCMC.R proposes *x* × N(1, 0.01²) and leaves out its Hastings ratio, (*x*/*x*′) φ((*x*/*x*′ − 1)/0.01)/φ((*x*′/*x* − 1)/0.01); rerun as written on N(0, 100²) from 35, its chain collapses to a mean of 0.0006 where the half-normal it can reach has 79.8, and with the ratio and a 10% multiplier it gives 79.7 (KS 0.010). This entry's multiplier is e^(λ*Z*), whose ratio is exactly *x*′/*x*. simplex_proposal_distributions.R's `betaMove` returns log forward − log backward, the ratio inverted; on its Beta(3, 5) example, rerun for a million steps, the mean is 0.406 (KS 0.10), and 0.376 (KS 0.007) with the ratio the right way up; for more than two components its rescaling of the others also needs the factor ((1 − *x*′)/(1 − *x*))^(*K* − 2). truncated_funnel.R's truncated centred and non-centred models omit the per-*y* normalisation of *x*'s truncation while its quantile models include it, so they sample different distributions, and its reference draws take *y* from one and *x* from the other; this entry samples only the untruncated funnel. funnel_test.R defines `stan_code_sqrt` twice, so its first (signed-square) model never runs. MCMC_Demo.R's Metropolis step moves one coordinate by a uniform window; random-walk Metropolis here moves both by a normal step.

## jacobian-adjustment

A Stan model samples its parameters; a sampling statement on a quantity computed from them, *c* = *f*(*a*, *b*), multiplies the density over (*a*, *b*) by *p*(*f*(*a*, *b*)). Since (*a*, *c*) has the density of (*a*, *b*) divided by |∂*c*/∂*b*|, the quantities come out as stated only when the model adds log|∂*c*/∂*b*| too (`target += …`). Everything is closed form. `params.view` picks the panel.

### view "transform"

understanding_Jacobian_adjustments.R's transforms, with their Jacobian term included or left out.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"transform"` or `"marginals"` | `"transform"` | Which panel. |
| `transform` | `"sum"`, `"sum-difference"`, `"square"`, `"product-lognormal"` or `"product-normal"` | `"product-lognormal"` | *c* = *a* + *b* with *a* ~ N(0, 1), *c* ~ N(0, √2); *c* = *a* + *b* and *d* = *a* − *b* with *c*, *d* ~ N(0, 1); *b* = *a*², *a* > 0, with *b* ~ χ²(`df`); *c* = *ab*, *a*, *b* > 0, with *a* ~ logN(0, 1), *c* ~ logN(0, √2); *c* = *ab* with *a*, *c* ~ N(0, 1). (Normals are written N(mean, SD), as Stan writes them.) |
| `jacobian` | boolean | `false` | Whether the model adds log of the Jacobian factor (1, 2, 2*a*, *a* and \|*a*\| for the five). |
| `df` | integer 1–10 | `1` | *k*, the degrees of freedom of *b*'s χ²; the square only (`not_applicable` otherwise). |

Result: the request's `view`, `transform` and `jacobian`, and `parameters` (what Stan samples), `computed`, `statements`, `factor` (the Jacobian factor), `constant`, `script` (the term the script adds); `proper`, whether the target over the parameters is a distribution, and `improper`, why not, or `null`; `joint`, the density over the sampled parameters in the plotted coordinates (log *a* and log *b* for the log-normal product): `{kind: "normal", x, y, mean, covariance}` or `{kind: "formula", x, y, logDensity}`, with the `window` drawn and `levels` `{q50, q90}`, the log densities whose regions hold 50% and 90% of the mass (`null` without a distribution); `null` for the square, which has `sampled` `{quantity, kernel, window}` instead; and `quantities`, one per quantity: `{quantity, axis, implied, stated, matches, summary, curve}`. `implied` is its distribution under this model and `stated` the prior written for it, each `{family: "normal", mean, sd}`, `{family: "chi" | "chi-squared", df}` or `{family: "cauchy", location, scale}`, or `null` (no distribution, or no statement); `matches` compares them; `summary` is `{mean, sd, q05, q50, q95}` (`mean` and `sd` `null` for the Cauchy); `curve` is `{x, implied, stated}` on 241 points over the plotted scale (`axis`, such as `"log a"`).

### view "marginals"

jacobian-adjustment_marginal-vs-joint.R: *a* and *b* are meant to be independent, *a* ~ N(0, 1) and *b* ~ N(0, *s*²), so *c* = *a* + *b* ~ N(0, 1 + *s*²).

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `statement` | `"separate"` or `"joint"` | `"separate"` | Two statements, *a* ~ N(0, 1) and *c* ~ N(0, √(1 + *s*²)), as in the script, or one, (*a*, *c*) ~ N(0, [[1, 1], [1, 1 + *s*²]]). |
| `sdB` | number 0.05–5 | `1` | *s*, the SD of *b* meant. |
| `n` | integer 1–2,000 | `100` | Values of *a* drawn as data. |
| `seed` | integer 0–4,294,967,295 | `1` | |

Result: `view`, `statement`, `sdB`, `statements` (as text); `meant` and `stated`, each `{covariance, correlation}`: the 3 × 3 covariance of (*a*, *b*, *c*) and the correlations `{ab, ac, bc}`, as meant and as the statement makes it (two statements make *a* and *c* independent, so *b* has variance 2 + *s*² and covariance −1 with *a*); `conditional`, `{slope, sd}`, *b*'s posterior given *a* when *a* is data, N(`slope` × *a*, `sd`²); and `data`, `{a, b}`: `n` seeded standard normal values of *a* and one draw of each *b* from that posterior.

### Method

- **Closed forms.** With the Jacobian, (*a*, *c*) has the product of the stated densities. Without it the density carries 1/|∂*c*/∂*b*|: for the log-normal product, log *a* ~ N(−1, 1) instead of N(0, 1) (log *c* is unchanged and log *b* ~ N(1, 3)); for the square, *a* ~ χ(*k* − 1) instead of χ(*k*) and *b* ~ χ²(*k* − 1), with no distribution at *k* = 1, where the density of *a* is about 1/*a* near 0; for the normal product, no distribution, since φ(*a*)φ(*ab*) integrates over *b* to φ(*a*)/|*a*|. With it, the normal product's *b* = *c*/*a* is a standard Cauchy. The sums' Jacobians are constants (1 and 2), so the term changes nothing. The normal product's `levels` come from the pair (*a*, *ab*), two independent standard normals: the mass above a level is a one-dimensional integral (Simpson's rule), inverted by bisection. The tests marginalise each model block numerically, independently of these forms, and agree to 2 × 10⁻⁴.
- **Against Stan.** Every model of both scripts was rerun with cmdstan 2.38 (4 chains, 10,000 warm-up and 10,000 draws, 20,000 for the normal product, seed 1), with the Jacobian as written and left out. The draws' means, second moments, cross moments and quantiles agree with the closed forms within 4 Monte Carlo standard errors; without the Jacobian, the log-normal product's log *a* has mean −0.992 ± 0.008 and the χ²(3) square's *a* is the χ(2) (mean 1.261 ± 0.006, against 1.253). The two improper targets cannot be sampled: without 2*a*, 34,632 of 40,000 transitions diverge and the draws of *a* collapse to 0; without |*a*|, *a* sits at 0 while *b*'s median wanders to −124. With *a* as data, the posterior means of the *b*'s are −*a* (two statements) or 0 (one, and the script's non-centred version), with variances 2 and 1.
- **What the scripts do differently.** For *c* = *a* + *b*, *d* = *a* − *b* the script adds `log(abs(-1))`, 0; the map's determinant is −2. Both are constants, so the draws do not change. Its last transform, *d* = *abc* with log|*ab*|, is the normal product with one more factor and is not included. The marginal-vs-joint script's prior on the sample correlation, `t ~ student_t(n-2, 0, sqrt((n-2.0)/(n-4.0)))` on `t = r * sqrt((n-2.0)/1.0-r^2)`, is not ported: by operator precedence its *t* is *r*√(*n* − 2 − *r*²), not *r*√((*n* − 2)/(1 − *r*²)); its *r* omits the centring of a correlation; and the scale it gives is the *t* distribution's SD, √((*n* − 2)/(*n* − 4)), where a *t* statistic's scale is 1. Rerun as written, the posterior mean of *r* is −0.357; with the three corrected, −0.315. A prior on a many-to-one function of the 100 *b*'s has no Jacobian to add in any case: it reweights the posterior rather than giving *r* that distribution.

## probability-puzzles

Four puzzles, each with a seeded play-through (the first round drawn from `seed`), the exact answer where one exists, and a seeded simulation of `replicates` more rounds (0 skips it). `params.view` picks the puzzle; every view takes `seed` (integer 0–4,294,967,295, default `1`) and `replicates`. A simulated share is `{rate, se}`.

### view "kruskal"

card_trick.R's Kruskal count: kids stand on the first cards of a shuffled 52-card deck, and each moves on by the value of the card underfoot until the next move would leave the deck.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `view` | `"kruskal"`, `"secretary"`, `"prisoners"` or `"coins"` | `"kruskal"` | Which puzzle. |
| `deck` | `"exhibit"` or `"kruskal"` | `"exhibit"` | What the cards count: the museum's (A–9 at face value; 10, J, Q, K count 1) or Kruskal's (A 1, 2–10 at face value, J, Q, K 5). |
| `window` | integer 1–10 | `5` | Kids, one on each of the first cards. |
| `replicates` | integer 0–200,000 | `10000` | Deals simulated. |

Result: `deck`, `window`, `exact` (`null`: there is no closed form), `play` and `simulation`. `play` is `{cards, walks, ends, together, merged}`: the deal, each card `{rank, suit, value}`; each kid's cards stood on (0-based positions); their last cards; whether those are all one; and the first card on every kid's path (`null` when they do not all meet). `simulation` is `{replicates, allTogether, pairTogether, byWindow, distinctEnds, pairMeeting}`: the share of deals in which all `window` kids end together; the share in which two of them chosen at random do, as the script samples them; for every i from 1 to 52, the share in which kids on all of the first i cards end together; the distribution of the number of different last cards among the `window` kids; and for the random pair, `{cdf, never}`, the share that have met by each card, and the share that never meet.

### view "secretary"

choice_problem_strategies.R: *n* applicants in random order, each hired or turned away on the spot, the aim to hire the best.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `n` | integer 2–1,000 | `100` | Applicants. |
| `strategy` | `"cutoff"`, `"half"` or `"optimal"` | `"cutoff"` | Ranks only: skip the first `cutoff`, then hire the first best so far. Knowing the distribution of qualities: hire the first best so far whose quality *x* (as a quantile) has *x*^(applicants still to come) ≥ ½, the script's rule with the best-so-far condition it leaves out; or Gilbert and Mosteller's optimal thresholds *b*_*k*, where Σ_{*j*=1}^{*k*} (*b*^−*j* − 1)/*j* = 1 with *k* still to come. |
| `cutoff` | integer 0 to *n* − 1 | ⌊*n*/e⌋ | *r*, the applicants skipped by the cutoff rule (also simulated when another strategy is played). |
| `replicates` | integer 0–100,000 | `10000` | Rounds simulated; *n* × `replicates` may be at most 40 million (`too_much_work`). |

Result: `n`, `strategy`, `cutoff`; `exact`, `{cutoff, curve, best, limit, half, optimal, fullInformationLimit}`: the cutoff rule's chance (*r*/*n*) Σ_{*j*=*r*}^{*n*−1} 1/*j* at `cutoff` and for every *r* from 0 to *n* − 1, the best *r* `{cutoff, probability}`, 1/e, the two threshold rules' chances and their limit, 0.580164; `thresholds`, `{half, optimal}`, each rule's threshold for each applicant (0 for the last); `play`, `{values, records, best, pick, won, thresholds}`: the applicants' qualities as uniform quantiles, the best-so-far positions (0-based), the best, the one the strategy hires (−1 for none), whether it is the best, and the thresholds played (`null` for the cutoff rule); and `simulation`, `{replicates, cutoff, half, optimal}`, all three strategies on the same rounds.

### view "prisoners"

prisonerTicketBoxes.R: *n* boxes hold the tickets 1 to *n* in a random order; each of the first *m* prisoners opens up to *t* boxes to find their own number.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `boxes` | integer 2–200 | `100` | *n*. |
| `prisoners` | integer 1 to `boxes` | `100` (at most `boxes`) | *m*; the script's variant has 5. |
| `attempts` | integer 1 to `boxes` | `50` (at most `boxes`/2) | *t*; the script's variant has 80. |
| `strategy` | `"loops"` or `"random"` | `"loops"` | For the play-through: start at the box with one's own number and open the box numbered by each ticket found, or open boxes at random. Both are simulated. |
| `prisoner` | integer 1 to `prisoners` | `1` | Whose boxes the play-through opens. |
| `replicates` | integer 0–100,000 | `10000` | Shuffles simulated. |

Result: `boxes`, `prisoners`, `attempts`, `strategy`, `prisoner`; `exact`, `{loops, random}`: the chance that all *m* succeed by following the loops (no loop through one of them longer than *t*) and at random, (*t*/*n*)^*m*; `play`, `{tickets, loops, loopOf, opened, found, failing, longest}`: the ticket in each box, the shuffle's loops (from each loop's lowest box), each box's loop (0-based), the boxes opened in order, whether the prisoner's number turned up, how many of the *m* fail by the loops (`null` at random) and the longest loop; and `simulation`, `{replicates, loops, random}`.

### view "coins"

coinflipping.R: a coin drawn from fair and two-headed ones comes up heads *k* times in a row.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `fair` | integer 0–100 | `9` | Fair coins. |
| `twoHeaded` | integer 0–100 | `1` | Two-headed coins; `fair` + `twoHeaded` must be at least 1. |
| `heads` | integer 0–20 | `5` | *k*. |
| `replicates` | integer 0–1,000,000 | `100000` | Draws simulated. |

Result: `fair`, `twoHeaded`, `heads`; `exact`, `{prior, evidence, posterior, nextHead, curve}`: the chance of drawing a two-headed coin, of *k* heads, of a two-headed coin given them, *D*/(*D* + *F* 2^−*k*), and of heads next, and the same for *k* = 0 … 20; `play`, `{trials}`: the first 24 draws, each `{twoHeaded, flips, kept}`, flipped until a tail or *k* heads and once more if kept; and `simulation`, `{replicates, kept, nextHead, twoHeaded}`, among the kept draws.

### Method

- **Exact answers.** The cutoff rule's chance matches all 720 orders of 6 applicants. The threshold rules: with *G*_*i*(*x*) the chance that no one has been hired by applicant *i* and the best so far is below *x*, *G*_*i*(*x*) = *x* *G*_{*i*−1}(*x*) − [*x* > *t*_*i*] ∫_{*t*_*i*}^*x* *G*_{*i*−1}, and the rule wins with Σ_*i* ∫_{*t*_*i*}^1 *G*_{*i*−1}(*x*) *x*^(*n*−*i*) d*x*; trapezoids on 10,000 points even in log(−log *x*) are within 2 × 10⁻⁷ of 100,000. Two applicants give ¾ for both rules; Gilbert and Mosteller's gives 0.6087 for 10 and 0.5804 for 1,000, towards their limit of 0.5802. The prisoners: a loop through a marked element has length *k* with chance 1/*N*, its other *k* − 1 elements are a uniform subset of the rest, and the rest is a uniform permutation, so *q*(*N*, *M*) = (1/*N*) Σ_{*k*≤*t*} Σ_*j* *H*(*j*) *q*(*N* − *k*, *M* − 1 − *j*) with *H* hypergeometric; it matches every permutation of 3, 5 and 7 boxes, and for *t* ≥ *n*/2 the closed form 1 − Σ_{*k*>*t*} (1/*k*)(1 − C(*n* − *m*, *k*)/C(*n*, *k*)). The coins are Bayes' rule.
- **Simulations.** Seeded with mulberry32: the play-through is the first round, the simulation's follow. Every simulated share agrees with its exact answer within 4 standard errors in the tests.
- **Against R.** card_trick.R's second block, rerun with 10,000 deals, agrees with the simulation for every number of kids from 1 to 52 (five: 96.5% against 96.6%), and its coupling block's first shared cards (with `catchup = T`) with `pairMeeting`. choice_problem_strategies.R's `sim_apps_canon`, 100,000 runs: 36.97% ± 0.15% against 37.10% exactly. prisonerTicketBoxes.R as written (5 prisoners, 80 boxes): 78.07% ± 0.13% against 77.81%; with 100 and 50, 30.4% ± 0.3% against 31.18%. coinflipping.R's million draws: 89.03% ± 0.09% against 89.02%.
- **What the scripts do differently.** card_trick.R's first block builds its deck as `c(rep(1:9, 4), rep(rep(1, 5), 4))`, 56 cards, counting the aces twice; its later blocks have 52. Its coupling block's default `catchup = F` counts two kids as coupled only when they stand on the same card after the same number of jumps, 17.5% of pairs, where the trick needs only that their paths meet, 98.4% (`catchup = T`). choice_problem_strategies.R's `sim_apps_omnisc` hires the first applicant with 1 − *x*^(*n*−*i*) < ½ whether or not they are the best so far, though one who is not cannot be the best: 54.1% as written, 58.0% with the condition, as `"half"` here (57.98% exactly). `sim_apps_sample` and `sim_apps_kde` leave out the same condition and estimate the distribution from a sample that includes the applicant; `sim_apps_kde` stops with "object 'i' not found" (it reads `i` outside its loops), and `sim_apps_bayes` repeats `sim_apps_canon`; none is ported. Its cutoff ⌊*n*/e⌋ = 36 for 100 applicants gives 37.101%; 37 gives 37.104%, the best. prisonerTicketBoxes.R and coinflipping.R are right.

## sum-to-zero

The [36 lessons](sum-to-zero/) cover two December 2026 working manuscripts. Paper 1 develops the distinction between a population mean and the mean of a finite set of groups. Paper 2 extends it to interactions, then examines calibration, computation, discovery and prediction. In **All lessons & papers**, search for a term, an appendix (e.g. `Appendix F`) or a section (e.g. `Note 2.7`). You can type `τ` or `tau`, `R̂` or `R-hat`, and either spelling of `non-centered`. Undo and Redo apply to edits since entering the current lesson. Back and Forward return to other lessons with their settings intact. Every lesson has two links, for example [full](sum-to-zero/#scales) and [streamlined](sum-to-zero/#core/scales). The [15-lesson core route](sum-to-zero/#core/sweep) connects the shorter readings. You can also open extra lessons in either version. The choice changes the reading and navigation only. The API and calculations are identical.

Set `params.lesson` to a lesson ID from the table. It defaults to `sweep`. Omit any controls to use their starting values. A successful request returns the resolved controls in `params` and the quantities used by the figure in `result`. An unknown control, including a control from another lesson, raises a validation error.

For `benchmarks`, `design: "applications"` selects the survey comparisons from Paper 2. A row with `ratePairs: 0` has `ratio: null` because neither rate unit can be compared without a qualifying pair.

To reproduce a chart, choose an example, drag a mark or adjust a field, then copy the output of `window.Intuitions.getRequest()` in the browser console. In **Compare**, select **Use A in lesson** or **Use B in lesson** first. The request below reproduces **Equal enrollment**.

```json
{"entry":"sum-to-zero","params":{"lesson":"sweep","shift":0,"pupils":10}}
```

Here all five schools have ten pupils, so the pupil and school averages (`pupilMean` and `theta`) both equal 73. Setting the mean deviation to zero also puts the population mean `alpha` at 73. Set `shift` to 7 and `alpha` falls to 66 while `scores` stays fixed.

The same control definitions drive the page and the API. Read the ranges, choices, labels and defaults from the module in Node or the browser.

```js
import { models, resolveParams, compute } from './intuitions/sum-to-zero/compute.js';
const controls = models.tensor.controls;
const params = resolveParams({ lesson: 'tensor', block: '12', draw: 3 });
const { contributions, covariance } = compute(params);
```

For choices, supply a string key from `options`, including numeric-looking block names. Numeric limits `min` and `max` are inclusive. A `step` of 1 requires integers. Other step sizes control the slider only. Every control has a default `value`. Seeded examples replay the same draws for the same request.

The examples compute small models or illustrate the papers’ designs. Tables of reported estimates, diagnostics and timings are fixed summaries. Changing a control does not rerun the original fits.

### Lesson and section index

| Lesson and ID | Manuscript references | Controls | Result fields |
| --- | --- | --- | --- |
| [Two meanings of the intercept](sum-to-zero/#sweep) `sweep` | Paper 1 · §§1.1–1.2, 2–5 | `shift`, `pupils` | `counts`, `scores`, `theta`, `alpha`, `effects`, `contrasts`, `pupilMean` |
| [Why sampling slows down](sum-to-zero/#ridge) `ridge` | Paper 1 · §§1.2, 5 and Appendix F.1 · Paper 2 · Notes 1.4 and 3.6 | `pupils`, `steps` | `pop`, `s2z`, `ridgeOffset` |
| [Symmetric contrasts](sum-to-zero/#contrasts) `contrasts` | Paper 1 · §1.2, Appendices A.1 and B.1–B.2 | `basis`, `groups`, `shape`, `law` | `Q`, `covariance`, `dimension` plus `R`, `X`, `interaction` for `tensor` |
| [Recovering the population](sum-to-zero/#recover) `recover` | Paper 1 · §§2–4, Appendix A.2, Theorem A.1 | `groups`, `prior`, `tau`, `theta`, `z` | `tau`, `shiftVariance`, `grandVariance`, `weight`, `conditionalMean`, `conditionalSD`, `shift`, `alpha`, `newMean`, `newGroupVariance` |
| [Two fits, one posterior](sum-to-zero/#school-fit) `school-fit` | Paper 1 · §§2–4 and Appendix A.2, Theorem A.1 | `pupils`, `groups`, `tau`, `prior`, `view` | `observed`, `baseline`, `error`, `shift`, `direct`, `fitted`, `plugIn`, `conditional`, `recovered`, `prediction`, `check`, `reused`, `samples` |
| [Joint shifts and slopes](sum-to-zero/#together) `together` | Paper 1 · §5, Appendices C.1–C.2 and D.1–D.2 | `theta`, `innovation`, `xbar`, `rho` | `H`, `S`, `W`, `target`, `priorTotal`, `priorBeta`, `priorMeans`, `beta`, `means`, `conditionalMean`, `covariance` |
| [Unequal scales and heavy tails](sum-to-zero/#scales) `scales` | Paper 1 · §5, Appendices E.1–E.3 and F.2 | `precision`, `contrast`, `prior` | `theta`, `contrasts`, `q`, `P`, `conditionalMean`, `conditionalSD`, `fisher`, `commonInformation`, `probability` |
| [What sweeping removes](sum-to-zero/#information) `information` | Paper 1 · §5 and Appendix F.1 | `first`, `second`, `prior`, `tau` | `conventional`, `swept`, `cross`, `gap`, `A`, `inducedA`, `conventionalR2`, `sweptR2` |
| [How to scale a contrast](sum-to-zero/#centering) `centering` | Paper 1 · §5, Appendix F.3 and Table 1 | `mode`, `tau`, `weak`, `strong` | `weights`, `fractions`, `raw`, `d`, `scaled`, `contrasts`, `logScale`, `logJacobian`, `logPrior`, `physicalPrecision`, `unitPrecision` |
| [Finding the interaction](sum-to-zero/#margins) `margins` | Paper 2 · Fig. 1c, Notes 1.1–1.2 and 4.1 | `cell`, `change`, `pattern` | `row`, `column`, `cells`, `grand`, `rowMeans`, `columnMeans`, `rows`, `columns`, `interaction` |
| [A new setting](sum-to-zero/#row-split) `row-split` | Paper 2 · Fig. 1c, Note 1.1 | `columns`, `rowVariance`, `cellVariance`, `z` | `d`, `fraction`, `mean`, `variance`, `row`, `interaction`, `predictiveVariance`, `probabilityPositive` |
| [Sources of a contrast](sum-to-zero/#tensor) `tensor` | Paper 2 · Eqs. 1–3, Notes 1.2–1.3, 1.5 and 2.1, Table S1 | `block`, `interaction`, `q`, `draw` | `dimensions`, `omega`, `discrepancy`, `contributions`, `covariance` |
| [The common logit shift](sum-to-zero/#softmax-shift) `softmax-shift` | Paper 2 · Online Methods, Notes 1.6 and 2.1 | `contrast`, `shift`, `first`, `second` | `logits`, `probability`, `variance`, `covariance`, `conditionalMean`, `conditionalVariance` |
| [Posterior conditioning](sum-to-zero/#conditioning) `conditioning` | Paper 2 · Fig. 1b,d and Note 1.4 | `replicates`, `variance` | `popBound`, `s2zCondition`, `interceptVariance`, `logInterceptSdInfo` |
| [Elliptical priors](sum-to-zero/#elliptical) `elliptical` | Paper 2 · Online Methods and Note 1.7 | `law`, `fitted`, `direction` | `density`, `radius`, `residual`, `radius90` |
| [Shrinkage on cells](sum-to-zero/#sparse-cells) `sparse-cells` | Paper 2 · Fig. 2a–c, Eqs. 4–5 and Note 1.8 | `angle`, `amplitude`, `rotation` | `x`, `y`, `length`, `densityRatio`, `coefficientRatio` |
| [A matching population model](sum-to-zero/#completion) `completion` | Paper 2 · Fig. 2d–e, Online Methods and Note 1.9 | `contrast`, `h`, `shift`, `scale` | `lower`, `populationLower`, `gamma`, `cells`, `logits`, `populationLogits`, `probabilities`, `cellVariance`, `recovered` |
| [Independent population cells](sum-to-zero/#independent-cells) `independent-cells` | Paper 2 · Notes 1.10 and 2.8, Supplementary Figs. 11 and 15 | `count`, `scale`, `distance` | `logistic`, `weight`, `limit`, `scaleRate` |
| [Partial centering](sum-to-zero/#partial-scaling) `partial-scaling` | Paper 2 · Notes 2.1–2.3 and Supplementary Fig. 1 | `tau`, `n`, `pilot` | `information`, `multipliers`, `weights`, `groupMatrix`, `groupJacobian`, `contrastJacobian`, `rawSd` |
| [Testing a joint draw](sum-to-zero/#check-draw) `check-draw` | Paper 2 · Fig. 1, Fig. 2d–e, Notes 2.4 and 2.8, Table S3 | `mode`, `variance`, `seed` | `points`, `means`, `variance`, `covariance`, `sumSD` |
| [Calibration by ranks](sum-to-zero/#ranks) `ranks` | Paper 2 · Fig. 1, Note 2.5, Supplementary Figs. 10 and 14 | `sampler`, `statistic`, `seed` | `counts`, `distance`, `probability` |
| [Agreement and precision](sum-to-zero/#agreement) `agreement` | Paper 2 · Fig. 1e, Extended Data Fig. 1, Notes 2.6–2.8, Table S2 | `gap`, `direct`, `recovered` | `se`, `z`, `low`, `high`, `inside`, `precise` |
| [Choosing a passing fit](sum-to-zero/#retries) `retries` | Paper 2 · Online Methods, Note 3.1 and 3.3, Tables S4–S5, Supplementary Figs. 1–4, 6 and 16–17 | `checks`, `clock`, `summary` | `choices`, `winners`, `ratio` |
| [Reading the experiments](sum-to-zero/#benchmarks) `benchmarks` | Paper 2 · Figs. 3–4 and 6, Notes 2.8, 3.1–3.4 and 5.3–5.5, Tables S4–S5, Supplementary Figs. 7, 11–12 and 16–21 | `design`, `unit` | `rows` |
| [Refreshing population effects](sum-to-zero/#refresh) `refresh` | Paper 2 · Fig. 4c, Note 3.5, Table S6, Supplementary Figs. 5 and 20 | `rho`, `share`, `seed` | `trace`, `lagOne`, `meanVariance`, `residualVariance`, `inflation` |
| [The HMC metric](sum-to-zero/#metric) `metric` | Paper 2 · Fig. 4b, Note 3.6, Table S4 | `n`, `fraction` | `sum`, `difference`, `frequencyRatio`, `correlation` |
| [Integrating Gaussian effects](sum-to-zero/#integrate) `integrate` | Paper 2 · Fig. 4d–e, Extended Data Fig. 5c–d, Note 3.6 | `n`, `m`, `tau` | `cells`, `rotated`, `correlation`, `contrastWeight` |
| [Planting a pure interaction](sum-to-zero/#signals) `signals` | Paper 2 · Figs. 2 and 5, Note 4.1–4.2 and 4.6, Table S9 | `pattern`, `counts` | `slices`, `active`, `reference`, `medianSE`, `sampleSize`, `reported` |
| [Which signs would you report?](sum-to-zero/#calls) `calls` | Paper 2 · Fig. 5a,b, Note 4.3, Table S7, Supplementary Figs. 14–15 | `threshold`, `budget` | `ranked`, `count`, `expectedFDP` |
| [Screening with likelihood ratios](sum-to-zero/#screening) `screening` | Paper 2 · Fig. 5a, Note 4.3 and 4.5, Extended Data Fig. 7, Supplementary Fig. 13 | `count`, `target` | `adjusted`, `estimate`, `profile`, `nullScore`, `curve` |
| [Power and false discoveries](sum-to-zero/#power) `power` | Paper 2 · Fig. 5a, Note 4.3, Table S7, Extended Data Fig. 7a | `target`, `method` | `limit`, `rows`, `selected` |
| [Whose intervals cover?](sum-to-zero/#coverage) `coverage` | Paper 2 · Fig. 5c–f, Note 4.4 and 4.6, Table S8 | `selection` | `rows` |
| [A fourth laboratory](sum-to-zero/#laboratory) `laboratory` | Paper 2 · Fig. 6a–c, Note 5.1, Tables S10–11, Supplementary Fig. 9 | `difference`, `labs`, `heterogeneity`, `population` | `mean`, `weight`, `populationMean`, `newLab` |
| [Predicting drug response](sum-to-zero/#prism) `prism` | Paper 2 · Fig. 6d–f, Notes 5.2 and 5.6, Tables S10 and S12, Extended Data Fig. 9d–e | `replicates`, `between`, `noise` | `weight`, `mean`, `raw`, `pooled` |
| [A gap in household finances](sum-to-zero/#shed) `shed` | Paper 2 · Fig. 6g–i, Note 5.3, Table S10, Supplementary Fig. 8 | `shift`, `interaction`, `respondents` | `groups`, `gap`, `sd` |
| [Comparing blood pressure gradients](sum-to-zero/#nhanes) `nhanes` | Paper 2 · Fig. 6j–l, Note 5.5, Table S10, Extended Data Fig. 9 | `older`, `change` | `means`, `women`, `men`, `contrast` |

### Comparing sampling and inference

In `ridge`, `pop` and `s2z` each include the two-dimensional precision matrix, its eigenvalues, the leapfrog step size and the positions along a single trajectory starting at the posterior mode. The frequency ratio is the square root of the eigenvalue ratio. The positions are dependent. `quarterSteps` gives the number of steps for a quarter cycle in the slow direction using the leapfrog phase. It can fall between integer steps.

In `recover`, `theta`, `alpha` and `newMean` are offsets from the prior center of 70. A fitted gap of 3 represents a school average of 73. `tau` is the school SD. The starting values use five schools, a population prior SD of 4, a school SD of 6 and the center of the conditional distribution (`z = 0`).

In `school-fit`, `direct` and `recovered` target the population mean. `fitted` describes the mean in the observed schools. `plugIn` omits the conditional variance. Set `view` to `draws` for 2,000 reproducible independent Gaussian simulations (`pop`, `theta`, `shift`, `recovered` per row). All other views return an empty `samples` array. `intervals` compares the fits. `priors` compares the correct induced prior with reusing the old population prior, whose posterior for the fitted average is `reused`. `school` and `pupil` show the predictive variances in `prediction` and their limits in `prediction.exact` for known school means.

With `view: "check"` and `groups: 5`, `check` contains the sum of squared deviations `ss`, the chi-squared statistic `q`, its upper-tail probability `tail` and the predictive mean and central 95% limits (`mean`, `lower`, `upper`) for a new school with an estimated school SD. The latter use a half-normal prior of scale 10 integrated by midpoint quadrature. Other settings return `check: null`. The [Stan program](sum-to-zero/schools.stan) and [data](sum-to-zero/schools.json) reproduce the model at the default settings with fixed scales. For the [estimated-scale model](sum-to-zero/schools-estimated.stan), omit `tau` from the JSON file. Run either model in CmdStan.

In `power`, select `target` as `five` or `ten` and pass a procedure label such as `Mixture EB` for `method`. The reported `power` and `meanFDP` values are percentages. Only the 10% target has reported counts by magnitude, so the 5% rows have `counts: null`. The `selected` index is zero-based.

## Errors

An invalid request throws an `IntuitionsError` (in the CLI, JSON on stderr) that reports every problem at once:

```json
{
  "error": {
    "code": "invalid_request",
    "message": "Invalid request: params.thresholds[0][1]: must exceed the threshold before it by at least 0.01; params.rho: applies only to two traits; give two means",
    "issues": [
      { "code": "out_of_range", "path": "params.thresholds[0][1]", "message": "must exceed the threshold before it by at least 0.01" },
      { "code": "not_applicable", "path": "params.rho", "message": "applies only to two traits; give two means" }
    ]
  }
}
```

That is the response to `{"entry": "threshold-model", "params": {"means": [0.2], "rho": 0.5, "thresholds": [[1, 0.5]]}}`. The top-level `code` is `invalid_request`; in the CLI it can also be `invalid_json`, `usage` or `unreadable_input`, which have no issues. The message names the first three issues.

Each issue has a `code`, a `path` and a `message`. The codes are:

- `unknown_entry`
- `unknown_field`
- `missing_field`
- `wrong_type`
- `out_of_range`
- `conflicting_fields` (a table and a model in one request)
- `not_applicable` (`rho` or `sample` with one trait; Gibbs sampling for a target without exact conditionals; `df` for a transform other than the square)
- `empty_category` (a table row or column with no counts)
- `no_spread` (a variable whose values are all equal has no direction)
- `unknown_node` (a node id that is not in the graph)
- `not_observed` (an unobserved node as the exposure, outcome, mediator or in the adjustment set)
- `duplicate_node`, `duplicate_edge` (two nodes with one id; two edges between one pair of nodes)
- `cyclic` (a directed cycle, or an edge from a node to itself)
- `not_standardizable` (standardized noise, but a node's coefficients explain all of its variance)
- `not_symmetric` (a matrix entry that differs from its mirror)
- `not_positive_semidefinite` (no arrows have these correlations; the message gives the smallest eigenvalue)
- `not_estimable` (a batch design in which treatment and batch cannot be told apart)
- `invalid_newick` (Newick text that cannot be read; the message gives the character where reading stopped)
- `unnamed_tip`, `duplicate_label`, `missing_length` (a tip without a name, a name used twice, a branch without a positive length)
- `unknown_tip`, `duplicate_tip` (a name that is not one of the tree's tips; a tip named twice)
- `not_positive_definite` (a rate matrix with a variance of 0 or less or a correlation of ±1 or beyond)
- `outside_region` (a bridge whose start or end is outside the region it must stay in)
- `duplicate_size` (a group size listed twice)
- `too_much_work` (a simulation of more than about a billion random draws, or than a puzzle allows, eigendecompositions of more than about 20 billion operations, or more path points than an entry allows)

Paths are `entry`, a top-level field, `params`, or a parameter such as `params.z`, `params.thresholds[0][1]`, `params.sample.n`, `params.table[1]` (a row), `params.table[*][1]` (a column), `params.matrix[2][0]`, `params.cell[1]`, `params.components[0].scale`, `params.graph.edges[1].to` `params.adjust[0]`, `params.replicates`, `params.tree.newick`, `params.values.A` or `params.root.fraction`. An empty path means the request as a whole.

## Worked examples

The CLI prints one line; the responses below are shown indented.

**What does a pooled 2.5-SD cutoff do to a group that is 20% of the data and 2 SD away?** `zscore.json`:

```json
{"entry": "zscore-outliers", "params": {"meanDifference": 2, "proportionA": 0.8, "z": 2.5, "sweep": null}}
```

`node intuitions/cli.mjs zscore.json` prints:

```json
{
  "entry": "zscore-outliers",
  "params": { "meanDifference": 2, "sdRatio": 1, "proportionA": 0.8, "z": 2.5, "sweep": null },
  "result": {
    "pooled": { "mean": 0, "sd": 1.2806248474865698, "cutoffs": [-3.2015621187164243, 3.2015621187164243] },
    "groups": [
      {
        "group": "A", "proportion": 0.8, "mean": -0.3999999999999999, "sd": 1, "cutoffs": [-2.9, 2.1],
        "stratifiedRemoved": 0.01241933065155227, "pooledRemoved": 0.00270094787232033,
        "pooledRemovedBelow": 0.0025427924625545228, "pooledRemovedAbove": 0.00015815540976580751,
        "removedByBoth": 0.00270094787232033, "onlyPooled": 0, "onlyStratified": 0.00971838277923194,
        "shareOfPooledRemovals": 0.1651177880823706
      },
      {
        "group": "B", "proportion": 0.19999999999999996, "mean": 1.6, "sd": 1, "cutoffs": [-0.8999999999999999, 4.1],
        "stratifiedRemoved": 0.01241933065155227, "pooledRemoved": 0.05462702377752534,
        "pooledRemovedBelow": 7.871632765612767e-7, "pooledRemovedAbove": 0.05462623661424878,
        "removedByBoth": 0.006210452489052703, "onlyPooled": 0.04841657128847264, "onlyStratified": 0.006208878162499574,
        "shareOfPooledRemovals": 0.8348822119176293
      }
    ],
    "overall": {
      "stratifiedRemoved": 0.01241933065155227, "pooledRemoved": 0.01308616305336133,
      "removedByBoth": 0.003402848795666804, "onlyPooled": 0.009683314257694526, "onlyStratified": 0.009016481855885466
    },
    "sweep": null
  }
}
```

The pooled rule removes 1.31% of all values, close to the 1.24% intended, which hides what it does to each group: it removes 5.46% of B (4.4 times the intended share) and 0.27% of A, so B, one fifth of the data, makes up 83% of what is removed.

**A two-trait model with a sample.** `model.json`:

```json
{"entry": "threshold-model", "params": {"means": [0, 0.5], "thresholds": [[0.5], [1]], "rho": 0.5, "sample": {"n": 200, "seed": 7}}}
```

`node intuitions/cli.mjs model.json` prints:

```json
{
  "entry": "threshold-model",
  "params": { "means": [0, 0.5], "thresholds": [[0.5], [1]], "rho": 0.5, "sample": { "n": 200, "seed": 7 } },
  "result": {
    "mode": "model",
    "traits": [
      {
        "mean": 0, "thresholds": [0.5],
        "categories": [
          { "category": 0, "lower": null, "upper": 0.5, "probability": 0.691462461274013 },
          { "category": 1, "lower": 0.5, "upper": null, "probability": 0.30853753872598694 }
        ]
      },
      {
        "mean": 0.5, "thresholds": [1],
        "categories": [
          { "category": 0, "lower": null, "upper": 1, "probability": 0.691462461274013 },
          { "category": 1, "lower": 1, "upper": null, "probability": 0.30853753872598694 }
        ]
      }
    ],
    "rho": 0.5,
    "cells": [[0.5462444438570894, 0.14521801741692353], [0.14521801741692353, 0.16331952130906338]],
    "codeCorrelation": 0.3193185978215757,
    "cosPiApproximation": 0.5167558564768534,
    "sample": {
      "n": 200, "seed": 7,
      "counts": [[96, 40], [32, 32]],
      "fit": {
        "n": 200,
        "thresholds": [[0.46769879911450835], [0.35845879325119373]],
        "rho": 0.3216458561930828, "se": 0.10863954041375079, "atBoundary": false,
        "logLikelihood": -252.12377098495512,
        "expected": [[96.00000000000001, 40], [31.999999999999996, 31.999999999999996]],
        "codeCorrelation": 0.20008168266626034,
        "cosPiApproximation": 0.3319870848689476
      },
      "unfittable": null
    }
  }
}
```

Both traits are split at their 69th percentile, so a latent correlation of 0.5 shows up as a correlation of 0.32 between the 0/1 codes, and the cos-π shortcut says 0.52. This sample of 200 happens to land 1.6 standard errors below the true 0.5.

**Fitting a table.** `table.json`:

```json
{"entry": "threshold-model", "params": {"table": [[70, 5], [15, 10]]}}
```

`node intuitions/cli.mjs table.json` prints:

```json
{
  "entry": "threshold-model",
  "params": { "table": [[70, 5], [15, 10]] },
  "result": {
    "mode": "table",
    "fit": {
      "n": 100,
      "thresholds": [[0.6744897501960817], [1.0364333894937894]],
      "rho": 0.6606050832082203, "se": 0.13077617349259493, "atBoundary": false,
      "logLikelihood": -91.42855814670992,
      "expected": [[70, 4.999999999999999], [14.999999999999996, 10]],
      "codeCorrelation": 0.4042260417272216,
      "cosPiApproximation": 0.7146058932792196
    }
  }
}
```

The tetrachoric correlation is 0.66 ± 0.13. With margins of 75/25 and 85/15 the cos-π shortcut overstates it at 0.71, and the 0/1 codes correlate at only 0.40.

**Can A and C be uncorrelated when A~B is 0.8 and B~C is 0.7?** `cosine.json`:

```json
{"entry": "correlation-geometry", "params": {"view": "cosine-rule", "rAB": 0.8, "rBC": 0.7, "rAC": 0}}
```

`node intuitions/cli.mjs cosine.json` prints:

```json
{
  "entry": "correlation-geometry",
  "params": { "view": "cosine-rule", "rAB": 0.8, "rBC": 0.7, "rAC": 0 },
  "result": {
    "view": "cosine-rule", "rAB": 0.8, "rBC": 0.7,
    "angles": { "AB": 36.86989764584401, "BC": 45.5729959991943 },
    "interval": [0.131514294287429, 0.9884857057125709],
    "centre": 0.5599999999999999, "halfWidth": 0.42848570571257094,
    "forcedSign": "positive", "detMax": 0.18359999999999996,
    "rAC": { "value": 0, "det": -0.13000000000000006, "feasible": false, "angle": 90 }
  }
}
```

No: the arrows are 36.9° and 45.6° apart, so A and C are at most 82.4° apart and r_AC is at least 0.13. With r_AC = 0, det *R* would be −0.13.

**The feasible-correlation calculator.** `entry.json` frees entry (0, 2) of a 3 × 3 matrix:

```json
{"entry": "correlation-geometry", "params": {"view": "entry-range", "matrix": [[1, 0.7, 0.5], [0.7, 1, 0.6], [0.5, 0.6, 1]], "cell": [0, 2]}}
```

`node intuitions/cli.mjs entry.json` prints (abridged: `expectedWidth`'s four arrays run to p = 200 and are cut here to their first three values):

```json
{
  "entry": "correlation-geometry",
  "params": { "view": "entry-range", "matrix": [[1, 0.7, 0.5], [0.7, 1, 0.6], [0.5, 0.6, 1]], "cell": [0, 2], "observations": 6 },
  "result": {
    "view": "entry-range", "p": 3, "cell": [0, 2], "value": 0.5,
    "eigenvalues": [2.2037112930360805, 0.5135104761655941, 0.2827782307983255],
    "det": 0.32000000000000006, "singular": false,
    "interval": [-0.15131427428342809, 0.991314274283428],
    "centre": 0.42, "width": 1.1426285485668561, "position": 0.5700140042014006,
    "unexplained": [0.51, 0.64], "detOthers": 1, "detMax": 0.3264000000000001,
    "widths": [[null, 1.3856406460551018, 1.1426285485668561], [1.3856406460551018, null, 1.2369316876852983], [1.1426285485668561, 1.2369316876852983, null]],
    "meanWidth": 1.2550669607690854,
    "expectedWidth": { "observations": 6, "dimensions": [2, 3, 4], "uniform": [2, 1.4410123895799147, 1.1249999999999998], "sample": [2, 1.5614022587660903, 1.1250000000000004] }
  }
}
```

Given r_AB = 0.7 and r_BC = 0.6, r_AC can be anything from −0.15 to 0.99; 0.5 sits 57% of the way up. The centre 0.42 = 0.7 × 0.6 is the completion with the largest determinant. A matrix that is not positive semidefinite, such as `[[1, 0.9, 0.9], [0.9, 1, -0.9], [0.9, -0.9, 1]]`, is rejected with exit status 1 and the issue `{"code": "not_positive_semidefinite", "path": "params.matrix", "message": "is not positive semidefinite (its smallest eigenvalue is -0.8), so no set of arrows has these correlations"}`.

**Where is a 100-dimensional normal's mass?** `shell.json`:

```json
{"entry": "typical-set", "params": {"view": "shell", "k": 100, "radius": 7}}
```

`node intuitions/cli.mjs shell.json` prints (abridged: `curve`'s arrays have 241 values and `sweep`'s 50, cut here to two):

```json
{
  "entry": "typical-set",
  "params": { "view": "shell", "k": 100, "coverage": 0.9, "radius": 7 },
  "result": {
    "view": "shell", "k": 100, "coverage": 0.9,
    "mode": 9.9498743710662, "mean": 9.97503163955105, "sd": 0.7062179479137426, "median": 9.966650853520875,
    "shell": { "lo": 8.827766714465069, "hi": 11.150879490157001, "width": 2.323112775691932 },
    "hdrRadius": 10.885678840157926,
    "ball": { "radius": 7, "mass": 0.0000041007655781351365, "log10Mass": -5.3871350566165 },
    "log10DensityRatio": -21.497576854210962,
    "curve": { "radius": [0, 0.05623098090802725], "log10Density": [-39.908993417905755, -39.90968002080775], "log10Surface": [null, -161.37799094501784], "mass": [0, 5.156191447484109e-202] },
    "sweep": { "k": [1, 2], "mode": [0, 1], "mean": [0.7978845608028654, 1.2533141373155003], "sd": [0.6028102749890869, 0.6551363775620335], "lo": [0.06270677794321378, 0.3202914122718575], "hi": [1.9599639845400545, 2.447746830680816], "hdrRadius": [1.6448536269514726, 2.1459660262893476] }
  }
}
```

90% of the mass lies between 8.8 and 11.2 from the mode, where the density is 10⁻²¹·⁵ of its value at the mode. A ball of radius 7 around the mode, reaching seven SDs out along every axis, holds 0.0004% of it.

**Does adjusting for income show what numeracy does to satisfaction?** `numeracy.json`, on happiness_numeracy.R's graph:

```json
{"entry": "dag-adjustment", "params": {"graph": "happiness", "exposure": "Numeracy", "adjust": ["Income"]}}
```

`node intuitions/cli.mjs numeracy.json` prints (abridged: `params.graph` is the full graph object, and `covariance` and `noiseVariances` are left out):

```json
{
  "entry": "dag-adjustment",
  "params": { "view": "adjust", "graph": { "name": "happiness", "nodes": ["…"], "edges": ["…"] }, "exposure": "Numeracy", "outcome": "Satisfaction", "adjust": ["Income"], "mediator": null, "noise": "unit", "sample": null },
  "result": {
    "view": "adjust", "nodes": ["Numeracy", "Satisfaction", "Income", "Illness"],
    "effect": 4,
    "estimate": {
      "adjust": ["Income"], "coefficient": -2, "bias": -6, "unbiased": false, "valid": false, "forbidden": ["Income"],
      "r2": 0.918918918918919, "partialCorrelation": -0.5547001962252289,
      "conditionalCovariance": [[0.33333333333333337, -0.6666666666666661], [-0.6666666666666661, 4.333333333333329]]
    },
    "paths": [
      { "nodes": ["Numeracy", "Income", "Satisfaction"], "arrows": ["→", "→"], "causal": true, "open": false, "blockedBy": ["Income"], "openedBy": [], "openedVia": [] },
      { "nodes": ["Numeracy", "Income", "Illness", "Satisfaction"], "arrows": ["→", "←", "→"], "causal": false, "open": true, "blockedBy": [], "openedBy": ["Income"], "openedVia": [["Income"]] }
    ],
    "pathsTruncated": false,
    "sets": [
      { "adjust": [], "coefficient": 4, "bias": 0, "unbiased": true, "valid": true },
      { "adjust": ["Income"], "coefficient": -2, "bias": -6, "unbiased": false, "valid": false },
      { "adjust": ["Illness"], "coefficient": 4, "bias": 0, "unbiased": true, "valid": true },
      { "adjust": ["Income", "Illness"], "coefficient": 0, "bias": -4, "unbiased": false, "valid": false }
    ],
    "frontDoor": null,
    "sample": null
  }
}
```

No. Numeracy's effect, all through income, is +4. Adjusting for income blocks that path and opens Numeracy → Income ← Illness → Satisfaction, where income is a collider, so the coefficient comes out −2. Adjusting for nothing, or for illness, gives 4.

**How wrong is it to regress out a batch first when the treatment is unbalanced across batches?** `batch.json`:

```json
{"entry": "null-pvalues", "params": {"scenario": "batch", "treatedShare": 0.8}}
```

`node intuitions/cli.mjs batch.json` prints (abridged: each `histogram` has 21 edges and 20 densities and each `curve` 121 points, cut here to two):

```json
{
  "entry": "null-pvalues",
  "params": { "scenario": "batch", "alpha": 0.05, "perBatch": 10, "batches": 2, "treatedShare": 0.8 },
  "result": {
    "scenario": "batch", "alpha": 0.05, "simulation": null,
    "n": 20, "treated": [8, 2], "r2": 0.36000000000000004, "df": { "model": 17, "shortcut": 18 }, "tRatio": 1.2862393885688164,
    "shortcut": {
      "name": "Batch regressed out first", "method": "exact", "count": null, "rejections": null,
      "rejectionRate": 0.12077052485856765, "se": null,
      "histogram": { "edges": [0, 0.05], "density": [2.415410497171353, 1.490498250112895] },
      "curve": { "threshold": [0.0001, 0.00010797751623277097], "rate": [0.0012543786893703596, 0.0013315511380306384] }
    },
    "sound": {
      "name": "Batch in the model", "method": "exact", "count": null, "rejections": null,
      "rejectionRate": 0.05, "se": null,
      "histogram": { "edges": [0, 0.05], "density": [1, 1] },
      "curve": { "threshold": [0.0001, 0.00010797751623277097], "rate": [0.0001, 0.00010797751623277097] }
    }
  }
}
```

With 8 of 10 treated in one batch and 2 of 10 in the other, the batch accounts for 36% of the treatment's variance. Regressing it out first inflates the treatment's *t* by 1.29, and a test at 0.05 rejects a true null 12.1% of the time; at 0.0001 it rejects 12.5 times too often.

**When does a spike leave the noise?** `spikes.json`:

```json
{"entry": "marchenko-pastur", "params": {"view": "spikes", "n": 400, "p": 200, "spikes": [3, 0.5], "replicates": 50}}
```

`node intuitions/cli.mjs spikes.json` prints (abridged: `curve`, `theory` and `sample.first` are left out):

```json
{
  "entry": "marchenko-pastur",
  "params": { "view": "spikes", "n": 400, "p": 200, "spikes": [3, 0.5], "replicates": 50, "seed": 1 },
  "result": {
    "view": "spikes", "gamma": 0.5012531328320802, "lower": 0.08526848202250285, "upper": 2.9172377836416574, "zeroShare": 0,
    "threshold": 0.7079923254047886,
    "spikes": [
      {
        "strength": 3, "population": 4, "detectable": true, "eigenvalue": 4.668337510442774, "overlap": 0.809114769744691,
        "sample": { "mean": 4.672736197563716, "lo": 4.245131727095144, "median": 4.66284000196525, "hi": 5.115117674897262, "overlap": 0.8095292107380715 }
      },
      {
        "strength": 0.5, "population": 1.5, "detectable": false, "eigenvalue": 2.9172377836416574, "overlap": 0,
        "sample": { "mean": 2.8646385868258646, "lo": 2.7890544400015087, "median": 2.86201442593891, "hi": 2.9692747410820277, "overlap": 0.03946226213549479 }
      }
    ],
    "nextLargest": { "mean": 2.776920094688793, "lo": 2.702897786723017, "median": 2.778733874482074, "hi": 2.8382656015992005 }
  }
}
```

With 400 observations of 200 variables, γ ≈ 0.5 and the threshold is 0.71. A population eigenvalue of 4 comes out near 4.67, well clear of the bulk's edge at 2.92, and its eigenvector is at a squared cosine of 0.81 with the truth. One of 1.5 comes out at 2.86, inside the bulk, indistinguishable from the largest noise eigenvalue, and its eigenvector is close to random (0.04).

**Felsenstein's pruning on the script's three-tip tree.** `pruning.json`:

```json
{"entry": "tree-covariance", "params": {"view": "pruning"}}
```

`node intuitions/cli.mjs pruning.json` prints (abridged: `tree` keeps only its Newick, and each step's `values`, `extensions` and `scaled` are left out):

```json
{
  "entry": "tree-covariance",
  "params": { "view": "pruning", "newick": "(A:50,(B:30,C:35)D:40)E;", "values": { "A": 3, "B": -2, "C": 1 }, "rate": 0.1 },
  "result": {
    "view": "pruning", "tree": { "newick": "(A:50,(B:30,C:35)D:40)E;" }, "tips": ["A", "B", "C"],
    "vcv": [[50, 0, 0], [0, 70, 40], [0, 40, 75]],
    "steps": [
      { "node": "D", "children": ["B", "C"], "branches": [30, 35], "lengths": [30, 35], "contrast": [-3], "variance": 65,
        "estimate": [-0.6153846153846154], "extension": 16.153846153846153, "logDensity": -2.54714731396316, "total": -2.54714731396316 },
      { "node": "E", "children": ["A", "D"], "branches": [50, 40], "lengths": [50, 56.15384615384615], "contrast": [3.6153846153846154], "variance": 106.15384615384616,
        "estimate": [1.297101449275362], "extension": 26.44927536231884, "logDensity": -2.7157540192375684, "total": -5.262901333200729 }
    ],
    "root": { "estimate": [1.297101449275362], "variance": 26.44927536231884 },
    "reml": -5.262901333200729, "ml": -6.668161700618045,
    "direct": { "reml": -5.262901333200729, "ml": -6.668161700618045, "rootEstimate": [1.297101449275362], "rootVariance": 26.44927536231884 },
    "P": [[5, 0, 0], [0, 7, 4], [0, 4, 7.5]], "Q": [6.5, 10.615384615384617]
  }
}
```

B and C, the cherry, differ by −3 with variance σ²(30 + 35) = 6.5; D′ takes their weighted average, −0.62, and D's branch grows from 40 to 56.15. A and D′ then differ by 3.62 with variance 10.6. The two log-densities add up to −5.263, the same restricted log-likelihood as the three tips' normal density with covariance σ²·vcv, and the root's estimate, 1.30, is what is left at the root.
