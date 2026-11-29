# Stan Studio

An interactive model explorer and browser interface to the deterministic [Stan2R converter](https://github.com/NikVetr/Stan2R/tree/fix-translation-correctness). It uses Stan's compiler to parse and type-check a model, then the same R translator as the native package to produce generative R code. Models stay on the user's device.

Serve the repository root (`python3 -m http.server 8000`) and open `/stan2r/`. The **Model graph** starts with a normal model. Choosing an example or opening a self-contained Stan file updates the graph and simulations automatically. After editing the source or Data JSON, select **Load** to check the model and refresh both. Open **Export this model** and choose **R · Stan2R converter** for the existing translator, select a conversion mode, then **Generate**. The first successful conversion downloads the pinned webR runtime from `https://webr.r-wasm.org/v0.5.8/`. The generated script can be copied or downloaded; the R converter does not execute that script or fit a model. The explorer runs its own explicit JavaScript prior simulation.

The data and posterior-draw controls accept JSON. Data values may be numbers, numeric vectors, or rectangular numeric matrices. Posterior draws are columns of numbers keyed by CmdStan names (including `theta[1]`). Select a one-based draw number. The converter embeds that parameter draw in the result; the generated script reads data from an R list named `dat` and leaves its results in `out`. Density modes return ordinary densities/probabilities, not log densities.

Text fields keep their native Undo/Redo shortcuts. The Undo/Redo buttons and Ctrl/⌘Z, Ctrl/⌘Shift Z outside text fields restore changes to the model, examples, data, draws, and mode.


## Interactive model explorer

The full-width workspace places source and typeset equations in a resizable left dock, beside the graph and prior predictive histograms. **Code**, **Equations**, and **Focus graph** control the dock; **Hide** beside the distributions gives the graph more height. Drag the divider or focus it and use arrow keys (Shift for larger steps); double-click resets its width. Narrow screens stack the panels. Panel navigation does not consume Undo. Graph layout runs left-to-right in wide panes and top-to-bottom in narrow ones; **Zoom** starts with a fitted overview and reports its effective scale. Fit remains active when nodes open, keeping the diagram inside its panel; fixed scales are available for closer inspection. Drag the canvas background to pan a larger diagram. Nodes use a pointing cursor for expansion and a grabbing cursor while being moved.

Each equation links to its node and declaration line; graphical changes update the equations without rewriting the Stan source. The specification and LaTeX download share the same equation generator. KaTeX compiles those equations to native MathML locally.

The explorer builds a generative dependency graph from Stan's **typed compiler AST**, then draws independent Monte Carlo samples in a browser worker. It needs no webR download. Dependency-flow and plate views share the same model; drag nodes or use arrow keys while a node is focused. Repositioning changes only the drawing, not the model. Shared plates label repeated elements. The compact plate view omits size and declared data-bound arrows; full dependencies remain available in the flow view. Parameter bounds and distribution arguments remain visible dependencies.

The default **Plate diagram** groups repeated variables into shared boxes, using circles for random variables, filled circles for sampled data and diamonds for deterministic transforms. Scalar parents stay outside. **Show sizes & data bounds** restores structural inputs and dashed arrows; the dependency-flow view includes those inputs by default. Selecting a hidden input through the model specification reveals it automatically.

[ELK.js](https://github.com/kieler/elkjs) places variable-size nodes and plate containers and routes edges through separate ports. Its layered layout reduces crossings; small jumps distinguish remaining crossings from junctions. Aggregate and indexed dependencies carry labels. Plate grouping uses matching symbolic dimensions and elementwise dependency paths, rather than assuming equal vector lengths imply matching indices. Gathered and aggregate-dependent repetitions can occupy separate plates. [Daft](https://docs.daft-pgm.org/en/latest/) and [TikZ BayesNet](https://github.com/jluttine/tikz-bayesnet) provide the conventional visual references. Dragging preserves manual offsets; **Arrange** clears those offsets and computes a fresh layout. Layout is presentation only and never changes the model or samples.

Click a node header to expand or collapse its controls; several nodes can remain open together. Adjust literal prior arguments with sliders or number inputs directly inside each node. A linked argument can be explicitly replaced with a constant and then restored; its dependency arrow updates accordingly. Selecting a node highlights its histogram, and selecting a histogram focuses the matching node. Selection and expansion are navigation and do not add an Undo step. Hyperparameters are ordinary selectable nodes, so their changes propagate through the graph. **Fix value** makes a parameter deterministic (a scalar fixed value broadcasts across a vector). This is an explicitly labeled intervention, not posterior conditioning; zero-variance scenarios use Fix instead of passing an invalid zero SD to a distribution. Controls modify an exploration scenario while preserving the original source.

Histograms cover parameters, transformed parameters, and sampled data. Vector elements have separate selectors rather than being pooled. Colored bars show the current scenario; when it changes, a thin outline shows the original distribution on the same axes. Fixed seeds and per-variable random streams make changes easier to compare. Larger graphs scroll horizontally on small screens. Source/data edits mark the graph stale and disable its controls until **Load** updates it. Slider gestures, fixed values, diagram movement and view settings support Undo/Redo; stale worker replies cannot overwrite a newer edit.

**Export this model** gathers R conversion, LaTeX equations, NumPy prior simulation, PyMC fitting models, and graph JSON in one menu. R retains all four conversion modes and remains available even when a model is outside the graphical subset. LaTeX and Python incorporate the current scenario and annotate its interventions. The NumPy export samples the prior. The separate PyMC export attaches the supplied observations and creates a model that can be fitted locally in Python; no fitting runs in the browser. The R converter continues to translate the original Stan source and uses its existing broader support boundary. A hierarchical normal example demonstrates a scale hyperprior and a transformed vector; setting `tau` to zero collapses the group deviations. **Grouped normal** maps several observations to each latent group. **Multilevel beta–binomial** is the original Stan2R README model, with its source preserved unchanged.

### Explorer support

- Scalars, vectors, row vectors and one-dimensional scalar arrays (sampled variables must be nonempty); single defining assignments in transformed data/parameters; arithmetic, scalar indexing, static integer-array gathers such as `theta[group]`, common elementwise transforms and reductions (`min`, `max`, `mean`, `sum`).
- One prior per parameter and one distribution per predicted data variable. Independent full-range loops such as `for (n in 1:N) y[n] ~ normal(theta[n], sigma)` are normalized exactly to their vectorized representation. The same normalization handles static group indexing such as `theta[group[n]]`. Partial, nested, recurrent loops and sampled-variable gather selectors are rejected.
- Normal, lognormal, exponential, gamma (shape/rate), beta, uniform, Student-t, Cauchy, Bernoulli/logit, binomial, beta–binomial and Poisson/log distributions. `std_normal()` is an exact alias. The exports and simulator use the same graph and argument conventions.
- Explicit univariate truncation, independent bounded priors, symmetric half-normal scale hyperpriors, and bounded flat real priors. Parameter-dependent bounds/arguments without the required conditional normalizer are rejected, rather than adopting the R converter's documented approximation. Constraints on observed data validate supplied values but do not implicitly truncate predictions.
- Bounds on transformed parameters are supported when conservative range propagation proves they are redundant, such as `inv_logit(theta)` within `[0,1]` or `40 + 3 * positive_offset` above `2`. This proof is repeated after scenario edits; it never drops, rejects, or reweights draws to enforce a new bound.

This is not a general Stan interpreter. Unsupported constructs include arbitrary `target +=` densities/Jacobians, multiple factors for a variable, cyclic graphs, user functions, matrices/multivariate distributions, generated quantities, unproved constraints on transformed parameters, outcome-dependent transformed-data preprocessing, and other control flow. Unsupported models fail explicitly. Distribution domains and nonfinite arithmetic are checked during execution; invalid draws raise an error rather than being discarded or silently resampled. The support analysis proves the indicated transformed bounds, not every possible numerical property of a model. Limits on model size, returned values and rejection attempts protect browser responsiveness; see [API limits](api.md#graphs-and-javascript-prior-simulation). No analytic shortcut is silently substituted for Monte Carlo.

A Stan distribution statement contributes a density factor; it is not necessarily a generative instruction. The support checks follow that distinction and the normalizing terms needed for truncation. See the [Stan statements reference](https://mc-stan.org/docs/reference-manual/statements.html) and [prior predictive checks guide](https://mc-stan.org/docs/stan-users-guide/posterior-predictive-checks.html).


### Stan syntax versions

Stan syntax is checked with pinned **stanc 2.38.0**. If needed, an official **stanc 2.32.2** canonicalizer modernizes supported older syntax, then 2.38 checks the result. This includes older array declarations, `<-` assignments, `#` comments and supported deprecated density syntax. The legacy compiler loads only when current compilation fails. The app discloses the migration and its normalized source; your original editor text stays unchanged. Line links refer to the normalized source when migration occurred.

The compact syntax note identifies syntax generations, not an exact authoring version; its tooltip reports the compiler used. Compiler versions are pinned rather than user-selectable. Future syntax and historical features unsupported by these compilers fail explicitly. Successful syntax migration does not broaden the graphical simulator’s supported model subset. See [syntax compatibility details and Stan references](api.md#stan-syntax-generations).

### PyMC export

The PyMC option returns a standalone Python script with `build_model(dat=DEFAULT_DATA)`, observed likelihoods, named coordinates for vector elements, and `pm.Deterministic` transforms. It is tested with **PyMC 6.4.0**. It requires all observed data used in the model; the NumPy and browser prior simulators can omit those values. Rebuild the Python model after changing its data. Overrides are exported as explicit model changes; fixing a parameter removes that parameter's prior factor and is not posterior conditioning.

Bounds use PyMC's normalized distributions only where the supported Stan graph establishes equivalence. Log densities can differ from Stan by parameter-independent constants. PyMC index selectors and replication counts must be data-only; parameter-dependent bounds on fixed interventions are not exported. Unsupported PyMC-specific constructs fail with `EXPORT_ERROR`; the original R conversion remains available. The generated file includes commented fitting and posterior-predictive calls, so importing or running it builds the model without launching a fit automatically.

To validate or run these exports in an isolated environment:

```sh
uv venv --python 3.12 tmp/venvs/stan2r-pymc
uv pip install --python tmp/venvs/stan2r-pymc/bin/python pymc==6.4.0
STAN2R_PYMC_PYTHON="$PWD/tmp/venvs/stan2r-pymc/bin/python" node --test stan2r/tests/pymc.test.mjs
```

The PyMC tests compare numerical log densities and prior predictions, including the unchanged original beta–binomial model. They use one compilation/BLAS thread and a project-owned scratch cache. They do not establish MCMC convergence for a user's model. The normal core/browser tests require no PyMC installation; executable PyMC checks explicitly skip when no test environment is configured.

### Original contribution roadmap

This implementation addresses the original README's model-visualization/LaTeX ideas and adds Python simulation and PyMC fitting-model exports. Further work includes Turing exports, matrix/multivariate and more general Stan support, posterior marginal overlays, analytic composition shortcuts verified against Monte Carlo, MCMC-pathology diagnosis, model-based outlier calling, and automated equivalent reparameterizations. Those are not implemented by the current explorer.

## Programmatic use

`window.StanStudio.submit(request)` (also available as `window.Stan2R.submit(request)` and `window.StanTheExplorer.submit(request)` for existing callers) returns a promise for `{code, mode, warnings, compiler, syntax, translator}`. See [api.md](api.md). The CLI shares the request mapping, compiler, R translator, and host adapter:

```sh
node stan2r/cli.mjs request.json
```

The CLI needs Node 22+. R-conversion requests also need `Rscript` on `PATH`; they use base R only, with no CmdStan installation or network access. Graph, simulation and export actions require no R runtime. It can also read a JSON request from stdin. Failures are structured JSON on stderr with a nonzero exit status.

## Implementation

- `core/request.js` validates requests and serializes JSON inputs into R literals.
- `vendor/stanc.js` is Stan's JavaScript compiler, version 2.38.0. Browser parsing runs in `core/compiler-worker.js`.
- `vendor/R/` contains unchanged source from Stan2R commit `f2a3b17`. `vendor/manifest.json` records each source hash.
- `core/bridge.R` replaces the native compiler/process boundary: it accepts the typed AST, constructs the original source-mapped program, and invokes the unchanged translator.
- `core/browser.js` loads webR only after Stan parsing succeeds. It serializes conversions through one R worker and reuses that runtime. The workers wait for messages when idle; there is no polling loop. PostMessage transport works on ordinary static hosting without cross-origin-isolation headers.
- `core/native.mjs` supplies the same bridge through a temporary `Rscript` process; `cli.mjs` is its JSON interface.
- `core/model.js` lowers the typed AST into the checked generative graph; `expressions.js` shares evaluation/rendering, `support.js` checks redundant transformed bounds, and `simulation.js` provides bounded, seeded Monte Carlo. `simulation-worker.js` keeps sampling off the UI thread. `explorer-browser.js` and `explorer-native.mjs` expose the same graph/simulation through browser APIs and CLI actions.
- `core/exports.js` generates LaTeX and executable NumPy code from that graph; `core/pymc.js` shares its expression renderer and numeric validation while generating PyMC models.
- `diagram-projection.js` derives visible dependencies and conservative shared plates; `diagram-layout.js` adapts the pinned ELK engine and draws crossing jumps.
- `explorer.js` owns graph interaction, expandable scenario controls, marginal histograms and stale-response protection. `model-spec.js` renders the shared LaTeX equations as MathML and links selection back to the graph.
- `app.js` owns the source/data inputs, unified exports, model specification and shared history/theme controls. The existing `/stan2r/` URL remains stable.

The browser needs an initial network connection to fetch webR. A failed load is shown in the interface and can be retried. webR's PostMessage transport does not support interrupting R evaluation; conversion is serialized and the interface remains responsive. Current Stan2R limitations are preserved: unsupported constructs produce errors, while the existing bounded-prior and ordered-parameter approximations produce visible warnings. A variable that a mode draws may have only one density factor per element: `x ~ normal(0, 1); x ~ normal(10, 1);`, overlapping statements such as `b ~ ...; b[1] ~ ...`, or a sampling statement repeated in a loop without changing its index fail with `UNSUPPORTED_CONSTRUCT`, because Stan multiplies those factors and drawing them one after another would keep only the last. Factors on elements told apart by literal indices, ranges or loop variables (for example `y[1] ~ ...; for (t in 2:T) y[t] ~ ...`) are accepted, and density modes multiply every factor of an observed variable. A prior with both declared bounds and `T[L, U]` is drawn from their intersection, and density modes give an observation outside `T[L, U]` density 0, as Stan does. A `cholesky_factor_corr` parameter with no prior is drawn uniformly in its below-diagonal entries, which is Stan's model (not LKJ(1) when K > 2). In posterior modes the draws must name every element of each parameter's declared shape exactly once; sizes set by data are checked when the generated script runs. External Stan includes, model fitting, and the package's plotting/flattening workflows are not exposed by this interface. Input arrays above two dimensions are rejected explicitly; they are not flattened silently.

The R runtime uses substantially more memory than a small JavaScript-only tool. In the desktop Chromium check, its renderer process was about 460 MiB with the runtime loaded; after startup settled, three consecutive two-second idle measurements showed no added renderer CPU time. A repeated small conversion took about 140 ms on that host. These are development measurements, not mobile-device guarantees.

## Validation

```sh
node --test stan2r/tests/core.test.mjs
npm run test:browser --prefix stan2r
node --test stan2r/tests/explorer-core.test.mjs stan2r/tests/exports.test.mjs stan2r/tests/explorer-audit.test.mjs stan2r/tests/explorer-cli.test.mjs stan2r/tests/support.test.mjs
```

The export tests execute Python with NumPy; core Monte Carlo checks compare analytical moments, deterministic identities, vector/loop equivalence and explicit error cases. The explorer browser tests check slider/fixed scenarios, graph movement/history, reproducibility, vector histograms, stale worker replies, exports and small-screen layout.

The browser test uses the collection's existing Playwright installation (`name-tags/node_modules/playwright`), or an absolute package path in `PLAYWRIGHT`. It starts its own static server, compares twelve conversions against the original native compiler/package output, checks structured failures, offline-runtime messaging, keyboard history, and desktop/mobile rendering. The core test requires Rscript. Test fixtures cover all four modes for bounded-normal, beta–binomial, and Student-t/user-function models.

To regenerate reference fixtures, point `STAN2R_SOURCE` at the original hardened R checkout and run `node stan2r/tests/refresh-reference.mjs`. This calls native stanc and the original R entry point, independently of the browser bridge.

`npm ci --prefix stan2r` installs development-only Node type declarations. Application code and the CLI have no npm runtime dependencies.
Run the existing TypeScript checker with `tsc --project stan2r/tsconfig.json` to check the UI, adapters, and tests.
